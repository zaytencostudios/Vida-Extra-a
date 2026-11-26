/**
 * Motor de sincronización entre la caché local y la nube.
 *
 * Reglas:
 *  - Lo local se escribe siempre primero (el juego funciona sin conexión).
 *  - Un mundo "dirty" tiene cambios sin subir. Si la nube también cambió
 *    desde la última sincronización, gana la versión más reciente.
 *  - Un mundo que estaba sincronizado y ya no existe en la nube se borró
 *    desde otro dispositivo, y se elimina también aquí.
 *  - Los borrados locales se guardan como "lápidas" hasta poder subirlos.
 *  - Si durante la sincronización el juego guarda algo nuevo, ese cambio no
 *    se pisa: queda pendiente para la siguiente pasada.
 *
 * `backend` implementa: fetchWorlds, upsertWorld, deleteWorld,
 * fetchCharacter, upsertCharacter, fetchWardrobe (ver Cloud.js).
 */

const STATE_KEYS = ['player', 'time', 'weather', 'playSeconds', 'npcRel', 'mapVersion', 'money', 'properties', 'career', 'crime', 'needs', 'inventory', 'economy', 'rels'];

const ts = (v) => (typeof v === 'number' ? v : v ? Date.parse(v) : 0);

export function worldToRow(w) {
  const state = {};
  for (const k of STATE_KEYS) if (w[k] !== undefined) state[k] = w[k];
  return {
    id: w.id,
    name: String(w.name || 'Mi mundo').slice(0, 40),
    settings: w.settings || {},
    state,
    last_played: new Date(w.lastPlayed || Date.now()).toISOString(),
  };
}

export function rowToWorld(r, uid) {
  return {
    id: r.id,
    name: r.name,
    settings: r.settings || {},
    ...(r.state || {}),
    createdAt: ts(r.created_at),
    lastPlayed: ts(r.last_played),
    updatedAt: ts(r.updated_at),
    cloudUpdatedAt: ts(r.updated_at),
    role: r.owner === uid ? 'owner' : r.role || 'member',
    dirty: false,
    synced: true,
  };
}

export class Sync {
  constructor(store, backend) {
    this.store = store;
    this.backend = backend;
    this.running = null;
  }

  /** Ejecuta una sincronización (si ya hay una en curso, devuelve esa). */
  run(uid) {
    if (!this.running) this.running = this._run(uid).finally(() => (this.running = null));
    return this.running;
  }

  async _run(uid) {
    const { store, backend } = this;
    const stats = { up: 0, down: 0, deleted: 0, conflicts: 0 };

    // 1. Borrados pendientes
    const tomb = store.readTombstones();
    const pendingTomb = [];
    for (const id of tomb) {
      try {
        await backend.deleteWorld(id);
        stats.deleted++;
      } catch (e) {
        pendingTomb.push(id);
        if (!isNotFound(e)) throw e;
      }
    }
    store.writeTombstones(pendingTomb);

    // 2. Mundos
    const snapshot = store.readWorlds();
    const before = new Map(snapshot.map((w) => [w.id, w.updatedAt || 0]));
    const remote = await backend.fetchWorlds();
    const remoteIds = new Set(remote.map((r) => r.id));
    const merged = [];
    for (const r of remote) {
      if (tomb.includes(r.id)) continue;
      const l = snapshot.find((w) => w.id === r.id);
      const rTime = ts(r.updated_at);
      if (l && l.dirty) {
        const changedRemotely = l.cloudUpdatedAt && rTime > l.cloudUpdatedAt;
        if (changedRemotely) stats.conflicts++;
        if (!changedRemotely || (l.updatedAt || 0) >= rTime) {
          if (l.role === 'member') {
            merged.push(rowToWorld(r, uid));
            continue;
          }
          const saved = await backend.upsertWorld(worldToRow(l));
          merged.push(rowToWorld(saved, uid));
          stats.up++;
          continue;
        }
      }
      merged.push(rowToWorld(r, uid));
      if (!l || rTime !== l.cloudUpdatedAt) stats.down++;
    }
    for (const l of snapshot) {
      if (remoteIds.has(l.id)) continue;
      if (l.synced && !l.dirty) {
        stats.deleted++; // borrado en otro dispositivo
        continue;
      }
      if (l.role && l.role !== 'owner') continue;
      const saved = await backend.upsertWorld(worldToRow(l));
      merged.push(rowToWorld(saved, uid));
      stats.up++;
    }
    // No pisar lo que el juego haya guardado mientras sincronizábamos
    const current = store.readWorlds();
    for (const c of current) {
      const prev = before.get(c.id);
      if (prev === undefined || (c.updatedAt || 0) > prev) {
        const i = merged.findIndex((m) => m.id === c.id);
        const keep = { ...c, dirty: true, cloudUpdatedAt: i >= 0 ? merged[i].cloudUpdatedAt : c.cloudUpdatedAt };
        if (i >= 0) merged[i] = keep;
        else merged.push(keep);
      }
    }
    const lateTomb = new Set(store.readTombstones());
    store.writeWorlds(merged.filter((m) => !lateTomb.has(m.id)));

    // 3. Personaje
    const { appearance, meta } = store.readCharacter();
    const rc = await backend.fetchCharacter();
    if (meta?.dirty && appearance) {
      if (!rc || (meta.updatedAt || 0) >= ts(rc.updated_at)) {
        const saved = await backend.upsertCharacter(appearance);
        store.writeCharacter(null, { updatedAt: meta.updatedAt, dirty: false, cloudUpdatedAt: ts(saved?.updated_at) });
        stats.up++;
      } else {
        store.writeCharacter(rc.appearance, { updatedAt: ts(rc.updated_at), dirty: false, cloudUpdatedAt: ts(rc.updated_at) });
        stats.down++;
      }
    } else if (rc && ts(rc.updated_at) !== meta?.cloudUpdatedAt) {
      store.writeCharacter(rc.appearance, { updatedAt: ts(rc.updated_at), dirty: false, cloudUpdatedAt: ts(rc.updated_at) });
      stats.down++;
    }

    // 4. Armario (sólo lectura: lo escribe el servidor)
    const wardrobe = await backend.fetchWardrobe();
    store.writeWardrobe(wardrobe);

    store.notify('synced');
    return stats;
  }
}

function isNotFound(e) {
  return e && (e.code === 'PGRST116' || e.status === 404);
}
