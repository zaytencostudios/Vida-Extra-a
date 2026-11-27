import { scrypt as _scrypt, randomBytes, timingSafeEqual, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import {
  NET,
  MAP_SIZE,
  makeInviteCode,
  normalizeCode,
  sanitizeWorldSettings,
  sanitizeName,
  sanitizeChat,
  validateMove,
  validateTeleport,
  PLAYER_SOCIAL,
  COUPLE_STEPS,
  coupleStepBlocked,
  applyCoupleStep,
} from '@vida/shared';

const scrypt = promisify(_scrypt);
const WEATHERS = [
  ['despejado', 5],
  ['nublado', 3],
  ['lluvia', 2],
  ['niebla', 1],
  ['tormenta', 1],
];
const MINUTES_PER_SECOND = 1; // un día de juego = 24 minutos reales
const SAVE_EVERY_MS = 20000;
const EMPTY_ROOM_MS = 60000;
const MAX_JSON = { appearance: 8 * 1024, prop: 96 * 1024, player: 200 * 1024 };

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scrypt(String(pw), salt, 32);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function checkPassword(pw, stored) {
  if (!stored) return true;
  const [salt, hash] = stored.split(':');
  const key = await scrypt(String(pw || ''), Buffer.from(salt, 'hex'), 32);
  return timingSafeEqual(key, Buffer.from(hash, 'hex'));
}

const jsonSize = (v) => {
  try {
    return JSON.stringify(v).length;
  } catch {
    return Infinity;
  }
};

/** Una sala = un mundo en línea con jugadores conectados. */
class Room {
  constructor(world, ctx) {
    this.ctx = ctx;
    this.id = world.id;
    this.name = world.name;
    this.owner = world.owner;
    this.settings = world.settings;
    const st = world.state || {};
    this.shared = {
      time: { day: st.time?.day || 1, minutes: st.time?.minutes ?? 8 * 60 },
      weather: st.weather || 'despejado',
      properties: st.properties || {},
      couples: st.couples || {}, // parejas entre jugadores y sus hijos
    };
    this.players = new Map(); // userId → jugador
    this.unblocked = new Set(); // carteles «Se vende» retirados (terrenos comprados)
    for (const lotId of Object.keys(this.shared.properties)) this.unblockSign(lotId);
    this.dirty = false;
    this.weatherLeft = 600 + Math.random() * 900;
    this.lastSave = Date.now();
    this.pending = new Map(); // solicitudes de interacción
  }

  isBlocked = (x, y) => this.ctx.city.isBlocked(x, y) && !this.unblocked.has(x + ',' + y);

  unblockSign(lotId) {
    for (const o of this.ctx.city.objects) {
      if (o.type !== 'sale_sign' || String(o.lot) !== String(lotId)) continue;
      for (let j = o.y; j < o.y + o.d; j++) for (let i = o.x; i < o.x + o.w; i++) this.unblocked.add(i + ',' + j);
    }
  }

  get io() {
    return this.ctx.io.to(this.id);
  }

  meta(role) {
    return { id: this.id, name: this.name, owner: this.owner, code: this.settings.code, role, maxPlayers: this.settings.maxPlayers, build: this.settings.build, hasPassword: !!this.settings.hasPassword };
  }

  publicPlayer(p) {
    return { id: p.uid, name: p.name, user: p.user, ap: p.ap, x: p.x, y: p.y, dir: p.dir, anim: p.anim, role: p.role, jail: p.jail || null };
  }

  roster() {
    return [...this.players.values()].map((p) => ({ id: p.uid, name: p.name, user: p.user, role: p.role, jail: p.jail || null }));
  }

  /** Avanza el reloj y el clima compartidos. */
  tick(dt) {
    const t = this.shared.time;
    t.minutes += dt * MINUTES_PER_SECOND;
    while (t.minutes >= 1440) {
      t.minutes -= 1440;
      t.day++;
    }
    this.weatherLeft -= dt;
    if (this.weatherLeft <= 0) {
      this.weatherLeft = 600 + Math.random() * 900;
      const total = WEATHERS.reduce((a, [, w]) => a + w, 0);
      let r = Math.random() * total;
      for (const [w, k] of WEATHERS) {
        r -= k;
        if (r <= 0) {
          this.shared.weather = w;
          break;
        }
      }
      this.io.emit('world:time', this.timeMsg());
    }
    if (this.dirty && Date.now() - this.lastSave > SAVE_EVERY_MS) this.save();
  }

  timeMsg() {
    return { day: this.shared.time.day, minutes: this.shared.time.minutes, weather: this.shared.weather };
  }

  snapshot() {
    const p = [];
    for (const pl of this.players.values()) p.push([pl.uid, +pl.x.toFixed(3), +pl.y.toFixed(3), pl.dir, pl.anim, pl.emote || 0, pl.seated ? 1 : 0, pl.hidden ? 1 : 0]);
    return { t: Date.now(), p };
  }

  async save() {
    this.dirty = false;
    this.lastSave = Date.now();
    try {
      await this.ctx.store.saveWorldState(this.id, this.shared);
    } catch (e) {
      this.dirty = true;
      console.error('[mundo] no se pudo guardar', this.id, e.message);
    }
  }
}

/**
 * Engancha la lógica multijugador a un servidor Socket.IO.
 * ctx: { io, store, city, verifyToken(token) → {id, user} | null, allowGuests }
 */
export function attachMultiplayer(ctx) {
  const { io, store } = ctx;
  const rooms = new Map();
  ctx.rooms = rooms;

  async function loadRoom(id) {
    let room = rooms.get(id);
    if (room) {
      clearTimeout(room.disposeTimer);
      return room;
    }
    const w = await store.getWorld(id);
    if (!w) return null;
    room = rooms.get(id) || new Room(w, ctx);
    rooms.set(id, room);
    return room;
  }

  // reloj, clima e instantáneas de posiciones
  let last = Date.now();
  const loop = setInterval(() => {
    const now = Date.now();
    const dt = (now - last) / 1000;
    last = now;
    for (const room of rooms.values()) {
      room.tick(dt);
      if (room.players.size > 1) room.io.emit('snap', room.snapshot());
    }
  }, 1000 / NET.SNAPSHOT_HZ);
  const timeSync = setInterval(() => {
    for (const room of rooms.values()) if (room.players.size) room.io.emit('world:time', room.timeMsg());
  }, 5000);

  io.use(async (socket, next) => {
    const a = socket.handshake.auth || {};
    try {
      if (a.token && ctx.store.persistent) {
        const u = await ctx.verifyToken(a.token);
        if (u === 'config') return next(new Error('servidor_sin_cuentas'));
        if (!u) return next(new Error('sesion_invalida'));
        socket.data.user = { id: u.id, user: u.user, name: sanitizeName(a.name, u.user || 'Jugador') };
      } else if (ctx.allowGuests) {
        // sin Supabase en el servidor (modo memoria) también entran jugadores con cuenta, como invitados
        const gid = /^[a-zA-Z0-9-]{8,40}$/.test(a.guestId || '') ? 'g-' + a.guestId : 'g-' + socket.id;
        socket.data.user = { id: gid, user: null, guest: true, name: sanitizeName(a.name, 'Invitado') };
      } else return next(new Error('cuenta_requerida'));
      next();
    } catch (e) {
      next(new Error('error_autenticacion'));
    }
  });

  io.on('connection', (socket) => {
    const me = socket.data.user;
    let room = null;
    let player = null;
    let joinTries = [];
    const ok = (cb, data) => typeof cb === 'function' && cb({ ok: true, ...data });
    const fail = (cb, error) => typeof cb === 'function' && cb({ ok: false, error });

    socket.emit('server:info', { version: '1.0.0', persistent: store.persistent, guest: !!me.guest });

    socket.on('net:ping', (t, cb) => typeof cb === 'function' && cb({ t, server: Date.now() }));

    socket.on('world:create', async (opts = {}, cb) => {
      try {
        if (me.guest && store.persistent) return fail(cb, 'Necesitas una cuenta para crear mundos en línea.');
        const name = sanitizeName(opts.name, 'Mundo de ' + me.name).slice(0, 40);
        const s = sanitizeWorldSettings(opts);
        const pw = String(opts.password || '').slice(0, 64);
        let created = null;
        for (let i = 0; i < 6 && !created; i++) {
          const code = makeInviteCode();
          if (await store.findByCode(code)) continue;
          const state = { time: { day: 1, minutes: 8 * 60 }, weather: 'despejado', properties: {} };
          created = await store.createWorld({ owner: me.id, name, settings: { online: true, code, ...s, hasPassword: !!pw }, state });
        }
        if (!created) return fail(cb, 'No se pudo crear el mundo. Inténtalo de nuevo.');
        if (pw) await store.setPwHash(created.id, await hashPassword(pw));
        ok(cb, { id: created.id, code: created.settings.code });
      } catch (e) {
        console.error('[crear]', e.message);
        fail(cb, 'No se pudo crear el mundo.');
      }
    });

    socket.on('world:list', async (cb) => {
      try {
        const list = await store.worldsOf(me.id);
        ok(cb, { worlds: list.map((w) => ({ ...w, online: rooms.get(w.id)?.players.size || 0 })) });
      } catch {
        fail(cb, 'No se pudo cargar la lista.');
      }
    });

    socket.on('world:join', async (opts = {}, cb) => {
      try {
        const now = Date.now();
        joinTries = joinTries.filter((t) => now - t < 60000);
        if (joinTries.length >= 8) return fail(cb, 'Demasiados intentos. Espera un minuto.');
        joinTries.push(now);
        let w = null;
        if (opts.code) {
          const code = normalizeCode(opts.code);
          if (!code) return fail(cb, 'El código no es válido (formato ABCD-2345).');
          w = await store.findByCode(code);
        } else if (opts.id) w = await store.getWorld(String(opts.id));
        if (!w) return fail(cb, 'No existe ningún mundo con ese código.');
        let role = await store.role(w.id, me.id);
        if (!role) {
          if (w.settings.hasPassword && !(await checkPassword(opts.password, await store.getPwHash(w.id)))) return fail(cb, w.settings.hasPassword && !opts.password ? 'Este mundo tiene contraseña.' : 'Contraseña incorrecta.');
        }
        const r = await loadRoom(w.id);
        if (!r) return fail(cb, 'No se pudo abrir el mundo.');
        if (!r.players.has(me.id) && r.players.size >= r.settings.maxPlayers) return fail(cb, `El mundo está lleno (${r.settings.maxPlayers} jugadores).`);
        if (!role) {
          await store.addMember(w.id, me.id, 'member');
          role = 'member';
        }
        if (room) leave();
        // la misma cuenta desde otro dispositivo: se cierra la sesión anterior
        const prev = r.players.get(me.id);
        if (prev && prev.sid !== socket.id) {
          io.to(prev.sid).emit('kicked', 'Has entrado a este mundo desde otro dispositivo.');
          io.sockets.sockets.get(prev.sid)?.leave(r.id);
          r.players.delete(me.id);
        }
        const saved = (await store.getPlayer(w.id, me.id)) || {};
        const ap = opts.appearance && jsonSize(opts.appearance) < MAX_JSON.appearance ? opts.appearance : null;
        const pos = saved.player && validateTeleport(saved.player, r.isBlocked, MAP_SIZE) ? saved.player : opts.spawn || { x: 62.5, y: 82.5 };
        player = { uid: me.id, sid: socket.id, name: sanitizeName(opts.name || me.name), user: me.user, ap, role, x: pos.x, y: pos.y, dir: saved.player?.dir ?? 2, anim: 'idle', emote: 0, seated: false, t: Date.now(), chat: [], lastSave: 0 };
        room = r;
        r.players.set(me.id, player);
        socket.join(r.id);
        socket.to(r.id).emit('room:join', r.publicPlayer(player));
        io.to(r.id).emit('room:roster', r.roster());
        ok(cb, {
          world: r.meta(role),
          shared: { properties: r.shared.properties, couples: r.shared.couples, ...r.timeMsg() },
          me: saved,
          you: me.id,
          players: [...r.players.values()].filter((p) => p !== player).map((p) => r.publicPlayer(p)),
        });
      } catch (e) {
        console.error('[unirse]', e.message);
        fail(cb, 'No se pudo entrar al mundo.');
      }
    });

    // movimiento compacto: { x, y, d (dirección), a (animación), e (gesto), s (sentado), h (oculto), tp (viaje) }
    socket.on('p', (m = {}) => {
      if (!room || !player) return;
      const now = Date.now();
      if (m.tp) {
        if (validateTeleport(m, room.isBlocked, MAP_SIZE)) {
          player.x = m.x;
          player.y = m.y;
        } else socket.emit('move:fix', { x: player.x, y: player.y });
      } else {
        const v = validateMove(player, m, now, room.isBlocked, MAP_SIZE);
        player.x = v.x;
        player.y = v.y;
        if (!v.ok) socket.emit('move:fix', { x: v.x, y: v.y });
      }
      player.t = now;
      player.dir = Number.isInteger(m.d) && m.d >= 0 && m.d < 8 ? m.d : player.dir;
      player.anim = ['idle', 'walk', 'run', 'sit', 'wave', 'talk', 'dance'].includes(m.a) ? m.a : 'idle';
      player.emote = typeof m.e === 'string' && m.e.length < 12 ? m.e : 0;
      player.seated = !!m.s;
      player.hidden = !!m.h; // trabajando, durmiendo, en la cárcel…
    });

    socket.on('player:save', async (state, cb) => {
      if (!room || !player) return fail(cb, 'Sin mundo');
      if (jsonSize(state) > MAX_JSON.player) return fail(cb, 'Datos demasiado grandes');
      const now = Date.now();
      if (now - player.lastSave < 8000 && !state?.final) return ok(cb, { skipped: true });
      player.lastSave = now;
      try {
        await store.savePlayer(room.id, me.id, { ...state, player: { x: player.x, y: player.y, dir: player.dir } });
        ok(cb, {});
      } catch {
        fail(cb, 'No se pudo guardar');
      }
    });

    socket.on('player:ap', (ap) => {
      if (!room || !player || jsonSize(ap) > MAX_JSON.appearance) return;
      player.ap = ap;
      socket.to(room.id).emit('player:ap', { id: me.id, ap });
    });

    socket.on('chat', (text) => {
      if (!room || !player) return;
      const t = sanitizeChat(text);
      if (!t) return;
      const now = Date.now();
      player.chat = player.chat.filter((x) => now - x < 10000);
      if (player.chat.length >= NET.CHAT_PER_10S) return socket.emit('chat', { id: null, name: 'Sistema', text: 'Vas muy rápido: espera unos segundos.', t: now });
      player.chat.push(now);
      io.to(room.id).emit('chat', { id: me.id, name: player.name, text: t, t: now });
    });

    // propiedades compartidas (comprar terreno y construir)
    socket.on('prop:set', ({ lotId, prop } = {}, cb) => {
      if (!room || !player) return fail(cb, 'Sin mundo');
      const lot = ctx.city.lots.find((l) => String(l.id) === String(lotId));
      if (!lot || !prop || typeof prop !== 'object') return fail(cb, 'Terreno no válido');
      if (jsonSize(prop) > MAX_JSON.prop) return fail(cb, 'La casa es demasiado grande');
      const cur = room.shared.properties[lotId];
      const admin = player.role === 'owner' || player.role === 'admin';
      if (cur) {
        const shared = (cur.sharedWith || []).some((s) => s === me.id || (me.user && s === me.user));
        if (cur.owner !== me.id && !shared && !admin) {
          socket.emit('prop:set', { lotId, prop: cur });
          return fail(cb, 'Este terreno es de otro jugador.');
        }
        prop.owner = cur.owner; // el dueño no cambia
      } else {
        if (room.settings.build === 'admins' && !admin) return fail(cb, 'En este mundo sólo el dueño y los administradores compran terrenos.');
        prop.owner = me.id;
        room.unblockSign(lotId);
      }
      room.shared.properties[lotId] = prop;
      room.dirty = true;
      socket.to(room.id).emit('prop:set', { lotId, prop, by: me.id });
      ok(cb, { owner: prop.owner });
    });

    // interacciones entre jugadores (con aceptación)
    socket.on('social', ({ to, kind } = {}, cb) => {
      if (!room || !player) return;
      const S = PLAYER_SOCIAL[kind];
      const target = room.players.get(to);
      if (!S || !target || to === me.id) return fail(cb, 'No disponible');
      if (Math.hypot(target.x - player.x, target.y - player.y) > 4) return fail(cb, 'Acércate más a esa persona.');
      if (!S.ask) {
        io.to(room.id).emit('social:do', { from: me.id, to, kind });
        return ok(cb, {});
      }
      const id = randomUUID();
      room.pending.set(id, { from: me.id, to, kind, at: Date.now() });
      setTimeout(() => room?.pending.delete(id), 25000);
      io.to(target.sid).emit('social:ask', { id, from: me.id, name: player.name, kind });
      ok(cb, { asked: true });
    });

    socket.on('social:answer', ({ id, accept } = {}) => {
      if (!room) return;
      const req = room.pending.get(id);
      if (!req || req.to !== me.id) return;
      room.pending.delete(id);
      const from = room.players.get(req.from);
      if (!from) return;
      if (accept) io.to(room.id).emit('social:do', { from: req.from, to: me.id, kind: req.kind });
      else io.to(from.sid).emit('social:no', { by: me.id, name: player.name, kind: req.kind });
    });

    // ───── parejas entre jugadores (con aceptación) ─────
    socket.on('rel:ask', ({ to, kind } = {}, cb) => {
      if (!room || !player) return fail(cb, 'Sin mundo');
      const target = room.players.get(to);
      const day = room.shared.time.day;
      if (!COUPLE_STEPS[kind]) return fail(cb, 'No disponible');
      const why = coupleStepBlocked(room.shared.couples, me.id, to, kind, day);
      if (why) return fail(cb, why);
      if (kind === 'break_up') {
        room.shared.couples = applyCoupleStep(room.shared.couples, me.id, to, kind, day);
        room.dirty = true;
        io.to(room.id).emit('couples', room.shared.couples);
        io.to(room.id).emit('rel:done', { from: me.id, to, kind, fromName: player.name, toName: target?.name || '' });
        return ok(cb, {});
      }
      if (!target) return fail(cb, 'Esa persona no está conectada.');
      if (Math.hypot(target.x - player.x, target.y - player.y) > 6) return fail(cb, 'Acércate más a esa persona.');
      const id = randomUUID();
      room.pending.set(id, { from: me.id, to, kind, rel: true });
      setTimeout(() => room?.pending.delete(id), 30000);
      io.to(target.sid).emit('rel:ask', { id, from: me.id, name: player.name, kind });
      ok(cb, { asked: true });
    });

    socket.on('rel:answer', ({ id, accept } = {}) => {
      if (!room) return;
      const req = room.pending.get(id);
      if (!req || !req.rel || req.to !== me.id) return;
      room.pending.delete(id);
      const from = room.players.get(req.from);
      if (!accept) return from && io.to(from.sid).emit('rel:no', { by: me.id, name: player.name, kind: req.kind });
      const day = room.shared.time.day;
      if (coupleStepBlocked(room.shared.couples, req.from, me.id, req.kind, day)) return;
      room.shared.couples = applyCoupleStep(room.shared.couples, req.from, me.id, req.kind, day, Math.floor(Math.random() * 1e9));
      room.dirty = true;
      io.to(room.id).emit('couples', room.shared.couples);
      io.to(room.id).emit('rel:done', { from: req.from, to: me.id, kind: req.kind, fromName: from?.name || '', toName: player.name });
    });

    // ───── cárcel y fianzas entre jugadores ─────
    socket.on('jail:status', ({ jailed, bail } = {}) => {
      if (!room || !player) return;
      player.jail = jailed ? { bail: Math.max(0, Math.min(100000, Math.floor(Number(bail) || 0))) } : null;
      io.to(room.id).emit('room:roster', room.roster());
    });

    socket.on('bail:request', () => {
      if (!room || !player?.jail) return;
      socket.to(room.id).emit('bail:request', { from: me.id, name: player.name, bail: player.jail.bail });
    });

    socket.on('bail:pay', ({ to } = {}, cb) => {
      if (!room || !player) return fail(cb, 'Sin mundo');
      const target = room.players.get(to);
      if (!target?.jail) return fail(cb, 'Esa persona ya no está en la cárcel.');
      if (to === me.id) return fail(cb, 'Usa el botón de pagar tu fianza.');
      const amount = target.jail.bail;
      target.jail = null;
      io.to(target.sid).emit('bail:paid', { from: me.id, name: player.name, amount });
      io.to(room.id).emit('room:roster', room.roster());
      ok(cb, { amount });
    });

    // transferencias de dinero entre jugadores
    socket.on('money', ({ to, amount } = {}, cb) => {
      if (!room || !player) return fail(cb, 'Sin mundo');
      const n = Math.floor(Number(amount));
      const target = room.players.get(to);
      if (!target || to === me.id) return fail(cb, 'Esa persona no está conectada.');
      if (!(n >= 1 && n <= 1000000)) return fail(cb, 'Cantidad no válida.');
      io.to(target.sid).emit('money:in', { from: me.id, name: player.name, amount: n });
      ok(cb, { amount: n });
    });

    // el dueño nombra administradores
    socket.on('member:role', async ({ id, role } = {}, cb) => {
      if (!room || player?.role !== 'owner' || !['admin', 'member'].includes(role) || id === me.id) return fail(cb, 'Sin permiso');
      await store.setRole(room.id, id, role);
      const p = room.players.get(id);
      if (p) p.role = role;
      io.to(room.id).emit('room:roster', room.roster());
      ok(cb, {});
    });

    function leave() {
      if (!room || !player) return;
      const r = room;
      if (r.players.get(me.id) === player) {
        r.players.delete(me.id);
        io.to(r.id).emit('room:leave', { id: me.id });
        io.to(r.id).emit('room:roster', r.roster());
      }
      socket.leave(r.id);
      room = null;
      player = null;
      if (!r.players.size) {
        r.save();
        r.disposeTimer = setTimeout(() => {
          if (!r.players.size) rooms.delete(r.id);
        }, EMPTY_ROOM_MS);
      }
    }

    socket.on('world:leave', (cb) => {
      leave();
      ok(cb, {});
    });
    socket.on('disconnect', () => leave());
  });

  return {
    rooms,
    async close() {
      clearInterval(loop);
      clearInterval(timeSync);
      for (const r of rooms.values()) if (r.dirty) await r.save();
    },
  };
}
