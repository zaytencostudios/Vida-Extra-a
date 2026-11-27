import {
  WALK_SPEED,
  RUN_SPEED,
  NEEDS,
  ACTIVITIES,
  ITEMS,
  normalizeNeeds,
  normalizeInventory,
  tickNeeds,
  applyEffects,
  activityMinutes,
  moodFor,
  speedFactor,
  addItem,
  removeItem,
  countItem,
} from '@vida/shared';
import { input } from './Input.js';
import { toast } from '../ui/Toast.js';
import { ActivityOverlay } from '../ui/LifeUI.js';

/** Actividades en las que el personaje «entra» y no se ve (baño, cama, edificios). */
const HIDDEN = new Set(['sleep', 'nap', 'shower', 'bath', 'toilet', 'restroom', 'doctor', 'cinema', 'hotel', 'exercise', 'library', 'eat_out']);
const HOSPITAL_BILL = 500;
const WARN_AT = 22;

/**
 * Vida del jugador (Fase 5): necesidades que bajan con el tiempo de juego,
 * estado de ánimo, actividades (dormir, ducharse, comer…) e inventario.
 */
export class Life {
  constructor(scene, save) {
    this.scene = scene;
    this.needs = normalizeNeeds(save.needs);
    this.inventory = normalizeInventory(save.inventory);
    this.activity = null;
    this.lastAbs = null;
    this.warned = {};
    this.mood = moodFor(this.needs);
  }

  get busy() {
    return !!this.activity;
  }

  get gender() {
    return this.scene.player?.appearance?.gender;
  }

  moodBonus() {
    return { radiante: 0.15, feliz: 0.1, bien: 0 }[this.mood] ?? -0.1;
  }

  /** Modo actual para el desgaste de necesidades. */
  mode() {
    const s = this.scene;
    if (this.activity) return this.activity.mode || 'idle';
    if (s.careers?.shift) return 'work';
    if (s.careers?.jailed) return 'jail';
    const p = s.inside && s.interior?.player ? s.interior.player : s.player;
    if (p.seated) return 'sit';
    if (p.path.length || p.movedRecently) return p.running ? 'run' : 'walk';
    return 'idle';
  }

  // ───────────── bucle ─────────────

  update(dt) {
    const s = this.scene;
    const now = s.clock.abs;
    if (this.lastAbs === null) this.lastAbs = now;
    let dm = now - this.lastAbs;
    this.lastAbs = now;
    if (dm <= 0) return;
    dm = Math.min(dm, 24 * 60);
    if (this.activity) this.progress(dm);
    const r = tickNeeds(this.needs, dm / 60, this.mode());
    this.needs = r.needs;
    if (s.relations?.socialBoost) this.needs = applyEffects(this.needs, { social: s.relations.socialBoost * (dm / 60) });
    for (const ev of r.events) this.onEvent(ev);
    this.mood = moodFor(this.needs);
    // el cansancio extremo hace caminar más lento
    const f = speedFactor(this.needs);
    for (const pl of [s.player, s.interior?.player]) {
      if (!pl) continue;
      pl.speed = WALK_SPEED * f;
      pl.runSpeed = RUN_SPEED * (this.needs.energy < 8 ? 0.6 : f);
    }
    this.warnings();
  }

  warnings() {
    if (this.activity || this.scene.careers?.busy) return;
    const msg = { hunger: 'Tienes hambre: come algo', thirst: 'Tienes sed: bebe algo', energy: 'Estás muy cansado: duerme un poco', hygiene: 'Necesitas una ducha', fun: 'Te aburres: busca algo divertido', social: 'Te sientes solo: habla con alguien', bladder: '¡Necesitas ir al baño!', health: 'No te encuentras bien: ve al médico o toma medicina' };
    for (const n of NEEDS) {
      const v = this.needs[n.id];
      if (v < WARN_AT && !this.warned[n.id]) {
        this.warned[n.id] = true;
        toast(msg[n.id], 'warn', 3400);
      } else if (v > WARN_AT + 15) this.warned[n.id] = false;
    }
  }

  onEvent(ev) {
    const s = this.scene;
    if (ev === 'accident') {
      this.needs = applyEffects(this.needs, { bladder: 100, hygiene: -100, fun: -20 });
      toast('¡Qué vergüenza! No llegaste al baño. Necesitas una ducha.', 'warn', 4200);
      s.bubbles?.say(s.player, '¡Ay, no!', 2200);
    } else if (ev === 'faint' && !this.activity && !s.careers?.busy) {
      toast('Te desmayaste de cansancio…', 'warn', 3600);
      this.start('sleep', { title: 'Desmayado', sub: 'Te quedaste dormido donde estabas', forced: true });
    } else if (ev === 'collapse') {
      this.hospitalize();
    }
  }

  /** Salud a 0: ambulancia al hospital, factura y recuperación parcial. */
  hospitalize() {
    const s = this.scene;
    s.exitInterior?.();
    if (this.activity) this.stop(false);
    const hosp = s.map.objects.find((o) => o.type === 'hospital' && o.door);
    const bill = Math.min(HOSPITAL_BILL, s.money + (s.economy?.econ.bank || 0));
    const fromCash = Math.min(bill, s.money);
    s.setMoney(s.money - fromCash);
    if (bill > fromCash && s.economy) s.economy.econ.bank -= bill - fromCash;
    this.needs = applyEffects(this.needs, { health: 60, hunger: 40, thirst: 50, energy: 40 });
    if (hosp && !s.careers?.busy) {
      s.player.stop();
      s.player.standUp();
      s.player.x = hosp.door.x + 0.5;
      s.player.y = hosp.door.y + 1.5;
      s.camCtl.recenter();
    }
    s.clock.advance(180);
    toast(`Te desmayaste y te llevaron al hospital. Factura: § ${bill.toLocaleString('es')}`, 'warn', 5000);
  }

  // ───────────── actividades ─────────────

  /**
   * Empieza una actividad.
   * opts: { title, sub, cost, effects, minutes, onDone(done), forced, hide, companion }
   */
  start(id, opts = {}) {
    const s = this.scene;
    const A = ACTIVITIES[id];
    if (!A || this.activity) return false;
    const cost = opts.cost ?? A.cost ?? 0;
    if (cost > s.money) {
      toast(`No te alcanza: cuesta § ${cost.toLocaleString('es')}`, 'warn');
      return false;
    }
    if (cost) s.setMoney(s.money - cost);
    const p = s.player;
    p.stop();
    p.setEmoteOff();
    const hide = opts.hide ?? HIDDEN.has(id);
    if (hide) {
      p.standUp();
      p.visible = false;
      p.hidden = true;
    }
    input.enabled = false;
    const total = opts.minutes ?? activityMinutes(id, this.needs);
    const effects = opts.effects || (A.untilFull ? null : A.effects);
    this.activity = { id, A, total, done: 0, applied: {}, effects, perHour: A.untilFull ? A.perHour : null, untilFull: A.untilFull, mode: A.mode, hide, onDone: opts.onDone, x: p.x, y: p.y };
    s.clock.speedOverride = A.rate || 20;
    if (!hide && !p.seated && ['tv', 'computer', 'read'].includes(id)) p.play('idle', true);
    this.overlay = new ActivityOverlay({
      title: opts.title || A.verb + '…',
      sub: opts.sub || (cost ? `Pagaste § ${cost.toLocaleString('es')}` : ''),
      onStop: opts.forced ? null : () => this.stop(false),
      stopLabel: id === 'sleep' || id === 'hotel' ? 'Despertarse' : 'Parar',
    });
    if (id === 'sleep' || id === 'nap' || id === 'hotel') s.bubbles?.say(p, 'Zzz…', 1800);
    return true;
  }

  progress(dm) {
    const a = this.activity;
    a.done += dm;
    // efectos proporcionales al tiempo transcurrido
    if (a.perHour) {
      this.needs = applyEffects(this.needs, a.perHour, dm / 60);
    } else if (a.effects) {
      const k = Math.min(1, a.done / a.total);
      for (const [key, v] of Object.entries(a.effects)) {
        const target = v * k;
        const d = target - (a.applied[key] || 0);
        a.applied[key] = target;
        this.needs = applyEffects(this.needs, { [key]: d });
      }
    }
    const frac = a.untilFull ? Math.max(a.done / a.total, this.needs[a.untilFull] / 100) : a.done / a.total;
    const left = Math.max(0, Math.round(a.total - a.done));
    this.overlay?.update(frac, a.untilFull ? `${NEEDS.find((n) => n.id === a.untilFull).label}: ${Math.round(this.needs[a.untilFull])} %` : `${left} min restantes`);
    if (a.done >= a.total || (a.untilFull && this.needs[a.untilFull] >= 99.5)) this.stop(true);
  }

  stop(completed) {
    const s = this.scene;
    const a = this.activity;
    if (!a) return;
    this.activity = null;
    this.overlay?.close();
    this.overlay = null;
    s.clock.speedOverride = null;
    const p = s.player;
    if (a.hide) {
      p.visible = true;
      p.hidden = false;
    }
    input.enabled = true;
    a.onDone?.(completed, a);
    if (completed && ['sleep', 'hotel'].includes(a.id)) toast('¡Qué bien dormiste! Energía al máximo', 'ok', 2600);
  }

  // ───────────── inventario ─────────────

  give(id, qty = 1) {
    const r = addItem(this.inventory, id, qty);
    this.inventory = r.inv;
    return r.added;
  }

  has(id) {
    return countItem(this.inventory, id) > 0;
  }

  take(id, qty = 1) {
    const r = removeItem(this.inventory, id, qty);
    if (!r) return false;
    this.inventory = r;
    return true;
  }

  /** Usa (come, bebe, lee…) un objeto del inventario. */
  use(id) {
    const it = ITEMS[id];
    if (!it?.effects) return toast(it?.gift ? 'Es un regalo: dáselo a alguien hablando con él' : 'No se puede usar', 'info');
    if (this.activity || this.scene.careers?.busy) return toast('Ahora no puedes', 'info');
    if (it.minutes) {
      // libros: actividad de lectura (no se gastan)
      return this.start('read', { title: `Leyendo «${it.name}»`, effects: it.effects, minutes: it.minutes, hide: false });
    }
    if (!this.take(id)) return;
    this.needs = applyEffects(this.needs, it.effects);
    this.scene.bubbles?.say(this.scene.player, it.cat === 'bebida' ? '¡Glup!' : it.cat === 'comida' ? '¡Ñam!' : '¡Mejor!', 1400);
    toast(`${it.cat === 'bebida' ? 'Bebiste' : it.cat === 'comida' ? 'Comiste' : 'Usaste'}: ${it.name.toLowerCase()}`, 'ok', 1800);
  }

  drop(id) {
    this.take(id);
  }

  /** Consumir en el local (sin pasar por el inventario). */
  eatHere(id) {
    const it = ITEMS[id];
    if (this.scene.money < it.price) return toast('No te alcanza', 'warn');
    return this.start('eat_out', { title: `${it.cat === 'bebida' ? 'Tomando' : 'Comiendo'}: ${it.name.toLowerCase()}`, cost: it.price, effects: { ...it.effects, social: 3 }, minutes: it.cat === 'bebida' ? 15 : 30 });
  }

  serialize() {
    return { needs: { ...this.needs }, inventory: this.inventory.map((s) => ({ ...s })) };
  }

  destroy() {
    this.overlay?.close();
    if (this.activity) this.scene.clock && (this.scene.clock.speedOverride = null);
  }
}
