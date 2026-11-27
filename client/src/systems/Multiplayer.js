import { NET, PLAYER_SOCIAL, MAP_VERSION, dirFromVector, applyEffects, COUPLE_STEPS, coupleKey, coupleOf, coupleStepBlocked } from '@vida/shared';
import { Character } from '../entities/Character.js';
import { artService } from '../art/ArtService.js';
import { appearanceKey, normalizeAppearance, PLAYER_ANIMS } from '../art/characterArt.js';
import { net } from './Net.js';
import { cloud } from './Cloud.js';
import { toast } from '../ui/Toast.js';
import { ChatBox, RosterChip, openRoster, askPrompt } from '../ui/MultiplayerUI.js';

/** Jugador de otra persona: sprite con interpolación entre instantáneas del servidor. */
class RemotePlayer extends Character {
  constructor(scene, world, key, info) {
    super(scene, world, key, info.x, info.y, info.dir ?? 2);
    this.id = info.id;
    this.name = info.name;
    this.user = info.user;
    this.isRemote = true;
    this.buffer = [];
    this.hiddenByServer = false;
    this.setAppearance(info.ap);
  }

  setAppearance(ap) {
    if (!ap) return;
    const a = normalizeAppearance(ap);
    const key = `chr:rp:${appearanceKey(a)}`;
    artService.ensure(key, 'character', { appearance: a, anims: PLAYER_ANIMS }).then(() => {
      if (!this.sprite.scene) return;
      artService.createCharacterAnims(this.scene.anims, key);
      this.sheetKey = key;
      this.play(this.anim, true);
    });
  }

  push(s, now) {
    this.buffer.push({ ...s, at: now });
    if (this.buffer.length > 20) this.buffer.shift();
  }

  /** Posición interpolada NET.INTERP_MS en el pasado (movimiento suave aunque haya latencia). */
  step(now) {
    const b = this.buffer;
    if (!b.length) return;
    const rt = now - NET.INTERP_MS;
    let a = b[0];
    let c = b[b.length - 1];
    for (let i = 0; i < b.length - 1; i++) {
      if (b[i].at <= rt && b[i + 1].at >= rt) {
        a = b[i];
        c = b[i + 1];
        break;
      }
    }
    if (rt >= c.at || a === c) {
      this.x = c.x;
      this.y = c.y;
    } else {
      const k = (rt - a.at) / Math.max(1, c.at - a.at);
      // un salto grande (autobús, taxi) no se interpola
      if (Math.hypot(c.x - a.x, c.y - a.y) > 4) {
        this.x = c.x;
        this.y = c.y;
      } else {
        this.x = a.x + (c.x - a.x) * k;
        this.y = a.y + (c.y - a.y) * k;
      }
    }
    const last = b[b.length - 1];
    this.dir = last.dir;
    this.hiddenByServer = !!last.hidden;
    this.visible = !this.hiddenByServer;
    this.play(last.seated ? 'sit' : last.anim || 'idle');
    this.sync();
  }
}

/**
 * Multijugador dentro de WorldScene: conecta la escena con el servidor.
 * online = respuesta de «world:join» ({ world, shared, me, you, players }).
 */
export class Multiplayer {
  constructor(scene, online) {
    this.scene = scene;
    this.world = online.world;
    this.you = online.you;
    this.remotes = new Map();
    this.roster = [];
    this.unsubs = [];
    this.sendT = 0;
    this.lastSent = null;
    this.saveT = 0;
    this.initial = online;
    this.couples = online.shared?.couples || {};
  }

  start() {
    const s = this.scene;
    s.properties.me = this.you;
    s.properties.meUser = cloud.profile?.username || null;
    s.clock.online = true;
    s.clock.onlineRate = 1;
    s.weather.locked = true;
    this.chat = new ChatBox((t) => net.emit('chat', t));
    this.chip = new RosterChip(() => openRoster(this));
    for (const p of this.initial.players) this.addRemote(p);
    this.roster = [{ id: this.you, name: s.player ? `${s.player.appearance.firstName || ''} ${s.player.appearance.lastName || ''}`.trim() : 'Tú', role: this.world.role }, ...this.initial.players.map((p) => ({ id: p.id, name: p.name, user: p.user, role: p.role }))];
    this.chip.set(this.roster.length, net.status);
    this.applyTime(this.initial.shared);

    const on = (ev, fn) => this.unsubs.push(net.on(ev, fn));
    on('snap', (snap) => this.onSnap(snap));
    on('room:join', (p) => {
      this.addRemote(p);
      this.chat.add({ system: true, text: `${p.name} entró al mundo` });
    });
    on('room:leave', ({ id }) => {
      const r = this.remotes.get(id);
      if (r) this.chat.add({ system: true, text: `${r.name} salió del mundo` });
      this.removeRemote(id);
    });
    on('room:roster', (list) => {
      this.roster = list;
      const me = list.find((p) => p.id === this.you);
      if (me) this.world.role = me.role;
      this.chip.set(list.length, net.status);
      this.rosterModal?.render?.();
    });
    on('player:ap', ({ id, ap }) => this.remotes.get(id)?.setAppearance(ap));
    on('chat', (m) => this.onChat(m));
    on('prop:set', ({ lotId, prop }) => s.properties.applyRemote(lotId, prop));
    on('world:time', (t) => this.applyTime(t));
    on('move:fix', ({ x, y }) => {
      s.player.stop();
      s.player.x = x;
      s.player.y = y;
    });
    on('social:ask', (q) => this.onAsk(q));
    on('social:do', (d) => this.onSocial(d));
    on('social:no', ({ name, kind }) => toast(`${name} rechazó: ${PLAYER_SOCIAL[kind]?.label.toLowerCase()}`, 'info', 2600));
    on('money:in', ({ name, amount }) => {
      s.setMoney(s.money + amount);
      toast(`${name} te envió § ${amount.toLocaleString('es')}`, 'ok', 3500);
    });
    // ───── parejas entre jugadores ─────
    on('couples', (c) => {
      this.couples = c || {};
      this.rosterModal?.render?.();
    });
    on('rel:ask', (q) => this.onRelAsk(q));
    on('rel:done', (d) => this.onRelDone(d));
    on('rel:no', ({ name, kind }) => toast(`${name} dijo que no: ${COUPLE_STEPS[kind]?.label.toLowerCase()}`, 'info', 3000));
    // ───── fianzas ─────
    on('bail:request', ({ from, name, bail }) =>
      askPrompt(`${name} está en la cárcel y te pide que pagues su fianza (§ ${bail.toLocaleString('es')})`, (yes) => yes && this.payBail(from, name, bail), 20000)
    );
    on('bail:paid', ({ name }) => s.careers.release(`${name} pagó tu fianza. ¡Eres libre!`));
    on('kicked', (msg) => {
      toast(msg, 'warn', 5000);
      this.leaveToMenu(false);
    });
    on('disconnect', () => {
      this.chip.set(this.roster.length, 'connecting');
      toast('Se perdió la conexión. Reconectando…', 'warn', 3000);
    });
    on('connect', () => this.rejoin());
    // cambios en tus casas → al servidor
    this.unsubs.push(
      s.properties.onChange((lotId) => {
        if (s.properties.remote) return;
        const prop = s.properties.props[lotId];
        if (!prop) return;
        net.call('prop:set', { lotId, prop }).then((r) => {
          if (!r.ok) toast(r.error, 'warn', 3200);
        });
      })
    );
    this.unsubs.push(net.onStatus((st) => this.chip.set(this.roster.length, st)));
  }

  inviteLink() {
    return net.inviteLink(this.world.code);
  }

  setRole(id, role) {
    return net.call('member:role', { id, role });
  }

  applyTime(t) {
    if (!t) return;
    this.scene.clock.sync(t.day, t.minutes);
    if (t.weather && this.scene.weather.type !== t.weather) this.scene.weather.setType(t.weather);
  }

  /** Tras reconectar: volver a entrar en el mundo y ponerse al día. */
  async rejoin() {
    const s = this.scene;
    const ap = s.player.appearance;
    const r = await net.call('world:join', { id: this.world.id, name: `${ap.firstName || ''} ${ap.lastName || ''}`.trim(), appearance: ap });
    if (!r.ok) {
      toast(r.error || 'No se pudo volver a entrar al mundo', 'warn', 4000);
      return;
    }
    for (const id of [...this.remotes.keys()]) this.removeRemote(id);
    for (const p of r.players) this.addRemote(p);
    for (const [lotId, prop] of Object.entries(r.shared.properties || {})) s.properties.applyRemote(lotId, prop);
    this.applyTime(r.shared);
    this.couples = r.shared.couples || {};
    if (s.careers.jailed) this.jailStatus(true, s.careers.bailAmount());
    this.lastSent = null;
    toast('Conexión recuperada', 'ok', 1800);
  }

  addRemote(p) {
    if (p.id === this.you || this.remotes.has(p.id)) return;
    const s = this.scene;
    const placeholder = s.registry.get('npcKeys')[0];
    const r = new RemotePlayer(s, s.world, placeholder, p);
    r.push({ x: p.x, y: p.y, dir: p.dir, anim: p.anim }, performance.now());
    this.remotes.set(p.id, r);
  }

  removeRemote(id) {
    const r = this.remotes.get(id);
    if (!r) return;
    this.scene.bubbles.tag(r, '', false);
    r.destroy();
    this.remotes.delete(id);
  }

  onSnap(snap) {
    const now = performance.now();
    for (const [id, x, y, dir, anim, emote, seated, hidden] of snap.p) {
      if (id === this.you) continue;
      this.remotes.get(id)?.push({ x, y, dir, anim, emote, seated, hidden }, now);
    }
  }

  onChat(m) {
    const self = m.id === this.you;
    this.chat.add({ name: m.name, text: m.text, system: m.id === null, self });
    const who = self ? this.scene.player : this.remotes.get(m.id);
    if (who) this.scene.bubbles.say(who, m.text.length > 60 ? m.text.slice(0, 57) + '…' : m.text, 4500);
  }

  // ───────────── interacciones entre jugadores ─────────────

  remoteNear(x, y, r = 1.8) {
    let best = null;
    let bd = r;
    for (const p of this.remotes.values()) {
      if (!p.visible) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  remoteAt(wx, wy) {
    for (const p of this.remotes.values()) {
      if (!p.visible) continue;
      const b = p.sprite.getBounds();
      if (wx >= b.centerX - 9 && wx <= b.centerX + 9 && wy >= b.bottom - 24 && wy <= b.bottom) return p;
    }
    return null;
  }

  /** Menú de interacción con otro jugador. */
  openSocial(r) {
    const s = this.scene;
    const opts = Object.entries(PLAYER_SOCIAL).map(([kind, S]) => ({
      label: S.label + (S.r ? ' ❤' : ''),
      run: async () => {
        const res = await net.call('social', { to: r.id, kind });
        if (!res.ok) return toast(res.error, 'warn');
        if (res.asked) toast(`Esperando la respuesta de ${r.name}…`, 'info', 2000);
      },
    }));
    for (const amt of [100, 500, 1000])
      opts.push({
        label: `Dar § ${amt.toLocaleString('es')}`,
        run: async () => {
          if (!s.economy.pay(amt, `Transferencia a ${r.name}`)) return toast('No te alcanza', 'warn');
          const res = await net.call('money', { to: r.id, amount: amt });
          if (!res.ok) {
            s.setMoney(s.money + amt); // devolver
            return toast(res.error, 'warn');
          }
          toast(`Enviaste § ${amt.toLocaleString('es')} a ${r.name}`, 'ok');
        },
      });
    // pareja, compromiso, boda, bebé
    const c = this.couples[coupleKey(this.you, r.id)];
    const day = s.clock.day;
    for (const [kind, S] of Object.entries(COUPLE_STEPS)) {
      const st = c?.s || 'none';
      if (kind === 'break_up' ? st === 'none' : S.from !== st) continue;
      const why = this.coupleCheck(r, kind, day);
      opts.push({
        label: S.label + (S.cost ? ` (§ ${S.cost.toLocaleString('es')})` : '') + (kind === 'baby' ? ' 👶' : ' ❤'),
        right: why ? '🔒' : '',
        run: async () => {
          const w = this.coupleCheck(r, kind, s.clock.day);
          if (w) return toast(w, 'info', 3000);
          const res = await net.call('rel:ask', { to: r.id, kind });
          if (!res.ok) return toast(res.error, 'warn', 3000);
          if (res.asked) toast(`Esperando la respuesta de ${r.name}…`, 'info', 2200);
        },
      });
    }
    s.choices.open(r.name, opts);
  }

  /** Comprobaciones locales antes de pedir un paso de pareja (anillo, dinero, cariño). */
  coupleCheck(r, kind, day) {
    const s = this.scene;
    const S = COUPLE_STEPS[kind];
    const why = coupleStepBlocked(this.couples, this.you, r.id, kind, day);
    if (why) return why;
    if (S.minR && (s.relations.rels['pl:' + r.id]?.r || 0) < S.minR) return `Necesitáis más romance (coquetear, besos…).`;
    if (S.needs && !s.life.has(S.needs)) return 'Necesitas un anillo de compromiso (centro comercial o tienda en línea).';
    if (S.cost && s.money < S.cost) return `La boda cuesta § ${S.cost.toLocaleString('es')}.`;
    return null;
  }

  nameOf(id) {
    return this.remotes.get(id)?.name || this.roster.find((p) => p.id === id)?.name || 'tu pareja';
  }

  myCouple() {
    return coupleOf(this.couples, this.you);
  }

  onRelAsk({ id, name, kind }) {
    const text = {
      ask_out: `${name} quiere que seáis pareja ❤`,
      propose: `💍 ${name} te pide matrimonio. ¿Aceptas?`,
      marry: `${name} quiere celebrar la boda ahora 💒`,
      baby: `${name} quiere tener un bebé contigo 👶`,
    }[kind];
    askPrompt(text || `${name}: ${COUPLE_STEPS[kind]?.label}`, (accept) => net.emit('rel:answer', { id, accept }), 25000);
  }

  onRelDone({ from, to, kind, fromName, toName }) {
    const s = this.scene;
    const mine = from === this.you || to === this.you;
    const other = from === this.you ? toName : fromName;
    if (!mine) {
      if (kind === 'marry') this.chat.add({ system: true, text: `💒 ¡${fromName} y ${toName} se casaron!` });
      return;
    }
    // quien lo propuso pone el anillo y paga la boda
    if (from === this.you && kind === 'propose') s.life.take('anillo');
    if (from === this.you && kind === 'marry') s.economy.pay(COUPLE_STEPS.marry.cost, `Boda con ${other}`);
    const rel = s.relations.rel('pl:' + (from === this.you ? to : from));
    rel.name = other;
    const msg = {
      ask_out: `¡${other} y tú ahora sois pareja! ❤`,
      propose: `💍 ¡Estáis prometidos! ${other} dijo que sí.`,
      marry: `💒 ¡Felicidades! Te casaste con ${other}.`,
      baby: `👶 ¡Habéis tenido un bebé! Lo verás en tu casa.`,
      break_up: `Tú y ${other} habéis terminado.`,
    }[kind];
    toast(msg, kind === 'break_up' ? 'info' : 'ok', 5000);
    if (kind !== 'break_up') {
      s.player.setEmote('dance');
      s.time.delayedCall(2000, () => s.player.setEmoteOff());
      s.bubbles.say(s.player, '❤ ❤', 2000);
    }
    s.saveGame();
  }

  // ───── cárcel ─────
  jailStatus(jailed, bail = 0) {
    net.emit('jail:status', { jailed, bail });
  }

  requestBail() {
    net.emit('bail:request');
    toast('Pediste a los demás jugadores que paguen tu fianza', 'info', 2600);
  }

  async payBail(id, name, bail) {
    const s = this.scene;
    if (s.money < bail) return toast('No te alcanza para pagar esa fianza', 'warn');
    const res = await net.call('bail:pay', { to: id });
    if (!res.ok) return toast(res.error, 'warn');
    s.economy.pay(res.amount, `Fianza de ${name}`);
    toast(`Pagaste la fianza de ${name} (§ ${res.amount.toLocaleString('es')})`, 'ok', 3500);
  }

  onAsk({ id, name, kind }) {
    const S = PLAYER_SOCIAL[kind];
    askPrompt(`${name} quiere ${S.label.toLowerCase()} contigo`, (accept) => net.emit('social:answer', { id, accept }));
  }

  onSocial({ from, to, kind }) {
    const s = this.scene;
    const S = PLAYER_SOCIAL[kind];
    if (!S) return;
    const other = from === this.you ? this.remotes.get(to) : to === this.you ? this.remotes.get(from) : null;
    if (!other) return;
    const p = s.player;
    if (!p.seated) {
      p.face(dirFromVector(other.x - p.x, other.y - p.y));
      p.setEmote(S.emote);
      s.time.delayedCall(2200, () => p.setEmoteOff());
    }
    s.bubbles.say(p, S.r ? '❤' : '¡Ey!', 1600);
    // relación con otros jugadores (se guarda con tus datos personales)
    const rel = s.relations.rel('pl:' + other.id);
    rel.name = other.name;
    rel.f = Math.min(60, (rel.f || 0) + (S.f || 0));
    rel.r = Math.min(100, (rel.r || 0) + (S.r || 0));
    s.life.needs = applyEffects(s.life.needs, { social: S.social });
  }

  // ───────────── bucle y guardado ─────────────

  update(dt) {
    const s = this.scene;
    const now = performance.now();
    for (const r of this.remotes.values()) {
      r.step(now);
      const d = Math.hypot(r.x - s.player.x, r.y - s.player.y);
      s.bubbles.tag(r, r.name, r.visible && d < 12);
    }
    // enviar tu estado 10 veces por segundo (o cada segundo si no cambia)
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / NET.SEND_HZ;
      const p = s.player;
      const msg = { x: +p.x.toFixed(3), y: +p.y.toFixed(3), d: p.dir, a: p.anim, e: p.emote || 0, s: p.seated ? 1 : 0, h: p.visible ? 0 : 1 };
      const L = this.lastSent;
      const changed = !L || L.x !== msg.x || L.y !== msg.y || L.d !== msg.d || L.a !== msg.a || L.s !== msg.s || L.h !== msg.h;
      if (changed || now - (this.lastSentAt || 0) > 1000) {
        if (L && Math.hypot(msg.x - L.x, msg.y - L.y) > 3) msg.tp = 1; // autobús, taxi, cárcel…
        net.emit('p', msg);
        this.lastSent = msg;
        this.lastSentAt = now;
      }
    }
    this.saveT -= dt;
    if (this.saveT <= 0) {
      this.saveT = 30;
      this.save();
    }
  }

  /** Datos personales del jugador en este mundo (el servidor añade la posición). */
  personalState() {
    const s = this.scene;
    return {
      mapVersion: MAP_VERSION,
      playSeconds: Math.round(s.playSeconds),
      npcRel: s.npcRel,
      money: s.money,
      ...s.careers.serialize(),
      ...s.life.serialize(),
      ...s.economy.serialize(),
      ...s.relations.serialize(),
    };
  }

  save(final = false) {
    net.emit('player:save', { ...this.personalState(), final });
  }

  async leave() {
    this.save(true);
    await net.call('world:leave', undefined, 3000);
  }

  leaveToMenu(save = true) {
    const s = this.scene;
    if (save) this.save(true);
    s.cameras.main.fadeOut(300, 10, 14, 30);
    s.cameras.main.once('camerafadeoutcomplete', () => s.scene.restart({ mode: 'menu' }));
  }

  destroy() {
    for (const u of this.unsubs) u?.();
    this.unsubs = [];
    for (const id of [...this.remotes.keys()]) this.removeRemote(id);
    this.chat?.destroy();
    this.chip?.destroy();
    this.rosterModal = null;
  }
}
