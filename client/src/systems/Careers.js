import {
  MINIGAMES,
  makeMinigame,
  minigameBonus,
  tasksAvailable,
  lockpickMultiplier,
  JOBS,
  ROBBERY_TARGETS,
  normalizeCareer,
  normalizeCrime,
  shiftStatus,
  finishShift,
  shiftPay,
  levelTitle,
  jobTitle,
  robberyBlocked,
  robberyLoot,
  robberySeconds,
  addHeist,
  registerArrest,
  arrestFine,
  bailFor,
  pickpocketChance,
  pickpocketLoot,
  absMinutes,
  canTakeJob,
  CATCH_REWARD,
  fmtHour,
} from '@vida/shared';
import { input } from './Input.js';
import { toast } from '../ui/Toast.js';
import { WorkOverlay, JailOverlay } from '../ui/CareerUI.js';
import { openMinigame } from '../ui/Minigames.js';

/** Minutos de juego por segundo real mientras trabajas o cumples condena. */
const WORK_RATE = 40;
const JAIL_RATE = 60;

/**
 * Carrera del jugador: empleo con turnos y ascensos, carrera de ladrón
 * (asaltos y carteras) y cárcel. Se guarda en el mundo como `career` y `crime`.
 */
export class Careers {
  constructor(scene, save) {
    this.scene = scene;
    this.map = scene.map;
    this.career = normalizeCareer(save.career);
    this.crime = normalizeCrime(save.crime);
    this.shift = null;
    this.robbery = null;
    this.jailed = false;
    this.places = this.map.objects.filter((o) => o.cat === 'building' && o.door && (ROBBERY_TARGETS[o.type] || Object.values(JOBS).some((j) => j.place === o.type)));
  }

  get gender() {
    return this.scene.player?.appearance?.gender;
  }

  get busy() {
    return !!(this.shift || this.jailed);
  }

  get job() {
    return this.career.job ? JOBS[this.career.job] : null;
  }

  title() {
    if (!this.career.job) return 'Sin empleo';
    return levelTitle(this.career.job, this.career.level, this.gender);
  }

  nowAbs() {
    return absMinutes(this.scene.clock.day, this.scene.clock.minutes);
  }

  /** Edificio con puerta a menos de r baldosas del jugador que cumpla `filter`. */
  placeNear(x, y, filter, r = 2.2) {
    let best = null;
    let bd = r;
    for (const b of this.places) {
      if (!filter(b)) continue;
      const d = Math.hypot(b.door.x + 0.5 - x, b.door.y + 0.5 - y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  /** Lugares de trabajo del empleo actual, ordenados por distancia a (x,y). */
  workplaces(x, y) {
    const J = this.job;
    if (!J?.place) return [];
    return this.places.filter((b) => b.type === J.place).sort((a, b) => Math.hypot(a.door.x - x, a.door.y - y) - Math.hypot(b.door.x - x, b.door.y - y));
  }

  /** Opción de trabajo o de asalto en la puerta de un edificio (o null). */
  doorOption(b) {
    if (this.busy || this.robbery) return null;
    const J = this.job;
    if (!J || !b?.door) return null;
    if (J.criminal) {
      if (!ROBBERY_TARGETS[b.type]) return null;
      const why = robberyBlocked(b, this.career, this.crime, this.scene.clock.day);
      if (why && this.career.level >= ROBBERY_TARGETS[b.type].minLevel) return null; // en alerta tras un golpe reciente
      return {
        label: why ? `Asaltar · requiere ${levelTitle('ladron', ROBBERY_TARGETS[b.type].minLevel, this.gender).toLowerCase()}` : `Asaltar ${b.name}`,
        danger: true,
        run: () => this.startRobbery(b),
      };
    }
    if (b.type !== J.place) return null;
    return { label: `Entrar a trabajar · ${jobTitle(this.career.job, this.gender)}`, run: () => this.startShift(b) };
  }

  // ───────────── empleo ─────────────

  takeJob(id) {
    const reason = canTakeJob(id, this.crime, this.scene.clock.day);
    if (reason) {
      toast(reason, 'warn', 3500);
      return false;
    }
    const prev = this.career;
    // cambiar de trabajo empieza una carrera nueva (el dinero ganado se conserva en el historial)
    this.career = { ...normalizeCareer(null), job: id, earned: prev.earned || 0, examFails: prev.examFails || {} };
    const J = JOBS[id];
    toast(J.criminal ? `Ahora eres ${levelTitle(id, 0, this.gender).toLowerCase()}. Cuidado con la policía…` : `¡Contratado! Empiezas como ${levelTitle(id, 0, this.gender).toLowerCase()}. Turno de ${fmtHour(J.start)} a ${fmtHour(J.end)}.`, 'ok', 4200);
    this.scene.saveGame();
    return true;
  }

  quitJob() {
    if (!this.career.job) return;
    this.career = { ...normalizeCareer(null), earned: this.career.earned || 0, examFails: this.career.examFails || {} };
    toast('Has dejado tu trabajo', 'info');
    this.scene.saveGame();
  }

  startShift(b) {
    const s = this.scene;
    if (s.police?.wanted > 0) return toast('No puedes trabajar mientras te busca la policía.', 'warn', 3000);
    if (s.life && s.life.needs.energy < 10) return toast('Estás demasiado cansado para trabajar: duerme primero', 'warn', 3200);
    const st = shiftStatus(this.career, s.clock.day, s.clock.hour);
    if (!st.ok) return toast(st.reason, 'info', 3200);
    const J = this.job;
    const p = s.player;
    p.stop();
    p.standUp();
    p.setEmoteOff();
    p.visible = false;
    p.hidden = true;
    input.enabled = false;
    s.clock.speedOverride = WORK_RATE;
    this.shift = { b, day: s.clock.day, from: Math.max(s.clock.hour, J.start), end: J.end, startAbs: s.clock.abs, tasks: 0, bonus: 0 };
    this.overlay = new WorkOverlay({
      place: b.name,
      title: this.title(),
      from: this.shift.from,
      end: J.end,
      onLeave: () => this.endShift(false),
      task: MINIGAMES[J.id]?.title,
      onTask: () => this.openTask(),
    });
    toast(`Durante el turno aparecerán tareas (⭐ ${MINIGAMES[J.id]?.title || ''}): hazlas bien para ganar un extra`, 'info', 4200);
  }

  workedHours() {
    const sh = this.shift;
    return sh ? Math.max(0, Math.min(sh.end - sh.from, (this.scene.clock.abs - sh.startAbs) / 60)) : 0;
  }

  /** Minijuego del trabajo: el reloj va a velocidad normal mientras juegas. */
  openTask() {
    const s = this.scene;
    const sh = this.shift;
    if (!sh || sh.playing || tasksAvailable(this.workedHours(), sh.tasks) <= 0) return;
    const job = this.career.job;
    const level = this.career.level;
    const G = MINIGAMES[job];
    sh.playing = true;
    s.clock.speedOverride = null;
    openMinigame({
      title: G.title,
      help: G.help,
      rounds: makeMinigame(job, Math.floor(Math.random() * 1e9), level),
      result: (score) => {
        const bonus = minigameBonus(job, level, score);
        return bonus ? `Ganas un extra de § ${bonus.toLocaleString('es')}.` : 'Esta vez no hay extra. ¡La próxima saldrá mejor!';
      },
      onDone: (score) => {
        sh.playing = false;
        if (this.shift === sh) s.clock.speedOverride = WORK_RATE;
        if (score === null) return;
        sh.tasks++;
        const bonus = minigameBonus(job, level, score);
        if (bonus) {
          sh.bonus += bonus;
          this.career.earned = (this.career.earned || 0) + bonus;
          s.setMoney(s.money + bonus);
          toast(`Extra por la tarea: § ${bonus.toLocaleString('es')}`, 'ok', 2600);
        }
        s.saveGame();
      },
    });
  }

  updateShift() {
    const s = this.scene;
    const sh = this.shift;
    // horas trabajadas según el tiempo propio (en línea el reloj compartido no se acelera)
    const worked = Math.max(0, Math.min(sh.end - sh.from, (s.clock.abs - sh.startAbs) / 60));
    this.overlay.update({ hour: sh.from + worked, worked, pay: shiftPay(this.career.job, this.career.level, worked, false), bonus: sh.bonus, tasks: sh.playing ? 0 : tasksAvailable(worked, sh.tasks) });
    if (sh.from + worked >= sh.end - 1e-6) this.endShift(true);
  }

  endShift(completed) {
    const s = this.scene;
    const sh = this.shift;
    if (!sh) return;
    const worked = Math.max(0, Math.min(sh.end - sh.from, (s.clock.abs - sh.startAbs) / 60));
    const r = finishShift(this.career, sh.day, worked, completed);
    this.career = r.career;
    // el estado de ánimo influye en el rendimiento (y en el sueldo)
    const bonus = s.life ? s.life.moodBonus() : 0;
    const extra = Math.round(r.pay * bonus);
    r.pay += extra;
    this.career.earned += extra;
    this.shift = null;
    this.overlay?.close();
    this.overlay = null;
    s.clock.speedOverride = null;
    this.showPlayerAt(sh.b.door);
    s.setMoney(s.money + r.pay);
    const moodTxt = extra ? ` (${extra > 0 ? '+' : '−'}§ ${Math.abs(extra)} por tu ánimo)` : '';
    const taskTxt = sh.bonus ? ` · extras por tareas: § ${sh.bonus.toLocaleString('es')}` : '';
    toast((completed ? `Turno terminado: cobraste § ${r.pay.toLocaleString('es')}` : `Saliste antes: cobraste § ${r.pay.toLocaleString('es')}`) + moodTxt + taskTxt, 'ok', 4200);
    if (r.promoted) setTimeout(() => toast(`¡Ascenso! Ahora eres ${this.title().toLowerCase()}`, 'ok', 4500), 600);
    s.saveGame();
  }

  showPlayerAt(door) {
    const p = this.scene.player;
    p.x = door.x + 0.5;
    p.y = door.y + 0.5;
    p.visible = true;
    p.hidden = false;
    input.enabled = true;
    this.scene.camCtl.recenter();
  }

  // ───────────── delincuencia ─────────────

  startRobbery(b) {
    const s = this.scene;
    const why = robberyBlocked(b, this.career, this.crime, s.clock.day);
    if (why) return toast(why, 'warn', 3200);
    const T = ROBBERY_TARGETS[b.type];
    if (this.robbery || this.lockpicking) return;
    // primero hay que forzar la caja: cuanto mejor, más botín
    this.lockpicking = true;
    const G = MINIGAMES.ladron;
    openMinigame({
      title: G.title,
      help: G.help,
      rounds: makeMinigame('ladron', Math.floor(Math.random() * 1e9), this.career.level),
      result: (score) => `Botín ×${lockpickMultiplier(score).toFixed(1)}. ¡Ahora vacía la caja sin alejarte!`,
      onDone: (score) => {
        this.lockpicking = false;
        if (score === null) return toast('Te echaste atrás', 'info');
        this.beginRobbery(b, T, lockpickMultiplier(score));
      },
    });
  }

  beginRobbery(b, T, mult) {
    const s = this.scene;
    s.player.stop();
    s.player.standUp();
    s.player.setEmoteOff();
    this.robbery = { b, t: 0, dur: robberySeconds(b.type, this.career.level), mult };
    if (T.alarmStars) {
      s.police.setWanted(Math.max(s.police.wanted, T.alarmStars), s.player);
      toast('¡Saltó la alarma! La policía viene en camino', 'warn', 3000);
    } else toast(`Asaltando ${b.name}… no te alejes de la puerta`, 'info', 2400);
  }

  updateRobbery(dt) {
    const s = this.scene;
    const rb = this.robbery;
    const p = s.player;
    if (Math.hypot(rb.b.door.x + 0.5 - p.x, rb.b.door.y + 0.5 - p.y) > 2.8) {
      this.robbery = null;
      s.hud.setProgress(null);
      toast('Asalto cancelado: te alejaste', 'warn');
      return;
    }
    rb.t += dt;
    s.hud.setProgress(rb.t / rb.dur, `Asaltando ${rb.b.name}…`);
    if (rb.t < rb.dur) return;
    this.robbery = null;
    s.hud.setProgress(null);
    const T = ROBBERY_TARGETS[rb.b.type];
    const loot = Math.round(robberyLoot(rb.b.type, this.career.level, Math.random()) * (rb.mult || 1));
    s.setMoney(s.money + loot);
    this.crime.cooldowns[rb.b.id] = s.clock.day + T.cooldownDays;
    this.crime.heists = (this.crime.heists || 0) + 1;
    this.heist();
    s.police.setWanted(Math.max(s.police.wanted, T.stars), p);
    toast(`¡Botín: § ${loot.toLocaleString('es')}! Huye de la policía`, 'ok', 3800);
    s.saveGame();
  }

  heist() {
    const r = addHeist(this.career);
    this.career = r.career;
    if (r.promoted) setTimeout(() => toast(`Subes de nivel: ahora eres ${this.title().toLowerCase()}`, 'ok', 4200), 500);
  }

  /** Intenta robar la cartera a un vecino. Devuelve { ok, loot, seen }. */
  pickpocket() {
    const s = this.scene;
    const p = s.player;
    const ok = Math.random() < pickpocketChance(this.career.level);
    const seen = s.police.witness(p.x, p.y, 7);
    if (ok) {
      const loot = pickpocketLoot(this.career.level, Math.random());
      s.setMoney(s.money + loot);
      this.heist();
      if (seen) s.police.setWanted(Math.max(s.police.wanted, 1), p);
      return { ok, loot, seen };
    }
    s.police.setWanted(Math.max(s.police.wanted, seen ? 2 : 1), p);
    return { ok, loot: 0, seen };
  }

  /** El jugador atrapó a un ladrón vecino en plena huida. */
  catchThief(ev) {
    const s = this.scene;
    const isCop = this.job?.police;
    s.police.arrestThief(ev, s.player);
    const reward = isCop ? CATCH_REWARD.police * (1 + this.career.level * 0.5) : CATCH_REWARD.citizen;
    s.setMoney(s.money + reward);
    this.career.catches = (this.career.catches || 0) + 1;
    toast(isCop ? `¡Buen trabajo, ${this.title().toLowerCase()}! Recompensa: § ${reward.toLocaleString('es')}` : `¡Atrapaste al ladrón! Recompensa ciudadana: § ${reward}`, 'ok', 4000);
  }

  // ───────────── cárcel ─────────────

  arrested(stars) {
    const s = this.scene;
    if (this.robbery) {
      this.robbery = null;
      s.hud.setProgress(null);
    }
    const fine = arrestFine(stars, s.money);
    s.setMoney(s.money - fine);
    this.crime = registerArrest(this.crime, s.clock.day, stars, this.nowAbs());
    this.crime.lastFine = fine;
    s.player.stop();
    s.cameras.main.fadeOut(400, 10, 14, 30);
    s.cameras.main.once('camerafadeoutcomplete', () => {
      this.goToJail();
      s.cameras.main.fadeIn(500, 10, 14, 30);
    });
  }

  nearestStation(x, y) {
    const st = this.map.objects.filter((o) => o.type === 'police' && o.door);
    st.sort((a, b) => Math.hypot(a.door.x - x, a.door.y - y) - Math.hypot(b.door.x - x, b.door.y - y));
    return st[0];
  }

  /** Encierra al jugador (también al cargar una partida guardada durante una condena). */
  goToJail() {
    const s = this.scene;
    s.exitInterior?.();
    const j = this.crime.jail;
    if (!j) return;
    if (this.shift) this.endShift(false);
    const p = s.player;
    const st = this.nearestStation(p.x, p.y);
    this.jailStation = st;
    if (st) {
      p.x = st.door.x + 0.5;
      p.y = st.door.y + 0.5;
    }
    p.stop();
    p.standUp();
    p.visible = false;
    p.hidden = true;
    input.enabled = true;
    this.jailed = true;
    this.bailAsked = new Set();
    s.police.clearWanted(p);
    s.camCtl.recenter();
    s.clock.speedOverride = JAIL_RATE;
    this.jailUi = new JailOverlay({
      station: st?.name || 'Estación de Policía',
      stars: j.stars,
      fine: this.crime.lastFine || 0,
      bail: bailFor(j.stars),
      canPay: () => s.money >= bailFor(j.stars),
      onBail: () => this.payBail(),
      onAsk: () => this.askForBail(),
    });
    // dentro de la cárcel: celda, presos y guardias; puedes caminar por el patio
    if (st) s.enterInterior?.(s.jailBuilding(st), { jailed: true, instant: true });
    s.mp?.jailStatus(true, bailFor(j.stars));
    s.saveGame();
  }

  bailAmount() {
    return bailFor(this.crime.jail?.stars || 1);
  }

  /** Pide a amigos, tu pareja u otros jugadores en línea que paguen tu fianza. */
  askForBail() {
    const s = this.scene;
    if (!this.jailed) return;
    const asked = [];
    if (s.mp && !this.bailAsked.has('online')) {
      this.bailAsked.add('online');
      s.mp.requestBail();
      asked.push('los jugadores conectados');
    }
    // vecinos con buena amistad o tu pareja (una vez por condena cada uno)
    const R = s.relations;
    const partner = R.partnerId();
    const cands = Object.keys(s.npcRel || {})
      .map((id) => ({ id: +id || id, f: s.npcRel[id] }))
      .filter((c) => (c.f >= 30 || String(c.id) === String(partner)) && !this.bailAsked.has(String(c.id)) && R.npc(c.id))
      .sort((a, b) => b.f - a.f)
      .slice(0, 3);
    if (!cands.length && !asked.length) return toast('No tienes a nadie a quien pedírselo (haz amigos con buena relación)', 'info', 3200);
    for (const c of cands) {
      this.bailAsked.add(String(c.id));
      asked.push(R.npc(c.id).profile.first);
    }
    toast(`Llamaste a ${asked.join(', ')} para pedir la fianza…`, 'info', 3000);
    // cada vecino decide según la relación (la pareja casi siempre ayuda)
    const helper = cands.find((c) => Math.random() < (String(c.id) === String(partner) ? 0.85 : Math.min(0.7, c.f / 90)));
    s.time.delayedCall(2500 + Math.random() * 2000, () => {
      if (!this.jailed) return;
      if (helper) this.release(`${R.npc(helper.id).profile.first} pagó tu fianza. ¡Eres libre!`);
      else if (cands.length) toast('Nadie de tus contactos pudo pagar la fianza esta vez', 'warn', 3000);
    });
  }

  payBail() {
    const s = this.scene;
    const bail = this.bailAmount();
    if (!this.jailed) return;
    if (s.money < bail) return toast('No tienes dinero suficiente para la fianza', 'warn');
    s.setMoney(s.money - bail);
    this.release(`Pagaste la fianza (§ ${bail.toLocaleString('es')}). Eres libre.`);
  }

  updateJail() {
    const left = this.crime.jail.until - this.nowAbs();
    this.jailUi?.update(Math.max(0, left));
    if (left <= 0) this.release('Cumpliste tu condena. ¡Pórtate bien!');
  }

  release(msg) {
    const s = this.scene;
    if (!this.jailed) return;
    if (s.inside) s.exitInterior();
    s.mp?.jailStatus(false);
    this.crime.jail = null;
    this.jailed = false;
    this.jailUi?.close();
    this.jailUi = null;
    s.clock.speedOverride = null;
    const st = this.jailStation || this.nearestStation(s.player.x, s.player.y);
    if (st) this.showPlayerAt({ x: st.door.x, y: st.door.y + 1 });
    else {
      s.player.visible = true;
      s.player.hidden = false;
      input.enabled = true;
    }
    toast(msg, 'ok', 3800);
    s.saveGame();
  }

  // ───────────── bucle y guardado ─────────────

  update(dt) {
    if (this.jailed) this.updateJail();
    else if (this.shift) this.updateShift();
    else if (this.robbery) this.updateRobbery(dt);
  }

  /** Al entrar en la partida: retomar una condena pendiente. */
  resume() {
    if (this.crime.jail && this.crime.jail.until > this.nowAbs()) this.goToJail();
    else this.crime.jail = null;
  }

  serialize() {
    return { career: { ...this.career }, crime: { ...this.crime, cooldowns: { ...this.crime.cooldowns } } };
  }

  destroy() {
    this.overlay?.close();
    this.jailUi?.close();
    if (this.scene.clock) this.scene.clock.speedOverride = null;
    input.enabled = true;
  }
}
