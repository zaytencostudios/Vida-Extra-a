/**
 * Simulador de Supabase en memoria (sólo para pruebas y desarrollo).
 * Implementa el subconjunto de supabase-js que usa el juego y aplica las
 * mismas reglas de acceso que las políticas RLS de la migración SQL.
 * Con `persistKey` guarda la "base de datos" en localStorage para simular
 * varios dispositivos (se borra la caché del juego pero no la nube).
 */
export function createFakeSupabase({ persistKey = null, latency = 30 } = {}) {
  const empty = () => ({ users: [], profiles: [], characters: [], worlds: [], world_members: [], wardrobe: [] });
  const load = () => {
    if (!persistKey) return empty();
    try {
      return JSON.parse(localStorage.getItem(persistKey)) || empty();
    } catch {
      return empty();
    }
  };
  const db = load();
  const persist = () => persistKey && localStorage.setItem(persistKey, JSON.stringify(db));
  const sessKey = persistKey ? persistKey + '.session' : null;
  let session = sessKey ? JSON.parse(localStorage.getItem(sessKey) || 'null') : null;
  const listeners = [];
  const wait = () => new Promise((r) => setTimeout(r, latency));
  const now = () => new Date(Date.now()).toISOString();
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
  const setSession = (s, event) => {
    session = s;
    if (sessKey) localStorage.setItem(sessKey, JSON.stringify(s));
    for (const cb of listeners) cb(event, s);
  };
  const uid = () => session?.user?.id || null;
  const isMember = (wid, roles = ['owner', 'admin', 'member']) => db.world_members.some((m) => m.world_id === wid && m.user_id === uid() && roles.includes(m.role));

  // ── Reglas de acceso (equivalentes a RLS)
  const canRead = {
    profiles: () => !!uid(),
    characters: (r) => r.owner === uid(),
    worlds: (r) => r.owner === uid() || isMember(r.id),
    world_members: (r) => r.user_id === uid() || isMember(r.world_id),
    wardrobe: (r) => r.user_id === uid(),
  };
  const canWrite = {
    profiles: (r) => r.id === uid(),
    characters: (r) => r.owner === uid(),
    worlds: (r, existing) => (existing ? isMember(existing.id, ['owner', 'admin']) && r.owner === existing.owner : r.owner === uid()),
    world_members: () => false,
    wardrobe: () => false,
  };
  const canDelete = { worlds: (r) => r.owner === uid(), characters: (r) => r.owner === uid() };

  function query(table) {
    const q = { table, filters: [], op: 'select', order: null, single: false, maybe: false, payload: null, conflict: null, ret: false };
    const b = {
      select() {
        if (q.op !== 'select') q.ret = true;
        return b;
      },
      eq(col, val) {
        q.filters.push([col, val]);
        return b;
      },
      order(col, { ascending = true } = {}) {
        q.order = [col, ascending];
        return b;
      },
      single() {
        q.single = true;
        return b;
      },
      maybeSingle() {
        q.maybe = true;
        return b;
      },
      upsert(row, { onConflict = 'id' } = {}) {
        q.op = 'upsert';
        q.payload = row;
        q.conflict = onConflict.split(',');
        return b;
      },
      insert(row) {
        q.op = 'upsert';
        q.payload = row;
        q.conflict = ['id'];
        return b;
      },
      update(patch) {
        q.op = 'update';
        q.payload = patch;
        return b;
      },
      delete() {
        q.op = 'delete';
        return b;
      },
      then(res, rej) {
        return run().then(res, rej);
      },
    };
    async function run() {
      await wait();
      if (!uid()) return { data: null, error: { message: 'JWT expired', code: '401' } };
      const rows = db[table];
      const match = (r) => q.filters.every(([c, v]) => r[c] === v);
      if (q.op === 'select') {
        let out = rows.filter((r) => canRead[table](r) && match(r)).map((r) => ({ ...r }));
        if (table === 'worlds') out = out.map((r) => ({ ...r }));
        if (q.order) out.sort((a, b) => (a[q.order[0]] < b[q.order[0]] ? -1 : 1) * (q.order[1] ? 1 : -1));
        if (q.single || q.maybe) {
          if (out.length > 1) return { data: null, error: { message: 'multiple rows' } };
          if (!out.length) return q.single ? { data: null, error: { message: 'no rows', code: 'PGRST116' } } : { data: null, error: null };
          return { data: out[0], error: null };
        }
        return { data: out, error: null };
      }
      if (q.op === 'upsert') {
        const row = { ...q.payload };
        const existing = rows.find((r) => q.conflict.every((c) => r[c] === row[c]));
        if (!canWrite[table](row, existing)) return { data: null, error: { message: 'new row violates row-level security policy', code: '42501' } };
        let saved;
        if (existing) {
          Object.assign(existing, row, { updated_at: now() });
          saved = existing;
        } else {
          saved = { id: row.id || uuid(), created_at: now(), updated_at: now(), ...row };
          if (table === 'worlds') saved.last_played = row.last_played || now();
          rows.push(saved);
          if (table === 'worlds') db.world_members.push({ world_id: saved.id, user_id: saved.owner, role: 'owner' });
        }
        persist();
        return { data: q.ret ? { ...saved } : null, error: null };
      }
      if (q.op === 'update') {
        for (const r of rows.filter(match)) if (canWrite[table]({ ...r, ...q.payload }, r)) Object.assign(r, q.payload, { updated_at: now() });
        persist();
        return { data: null, error: null };
      }
      if (q.op === 'delete') {
        const del = rows.filter((r) => match(r) && canDelete[table]?.(r));
        db[table] = rows.filter((r) => !del.includes(r));
        if (table === 'worlds') db.world_members = db.world_members.filter((m) => !del.some((d) => d.id === m.world_id));
        persist();
        return { data: null, error: null };
      }
      return { data: null, error: { message: 'operación no soportada' } };
    }
    return b;
  }

  const client = {
    _db: db,
    auth: {
      async getSession() {
        return { data: { session } };
      },
      onAuthStateChange(cb) {
        listeners.push(cb);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signUp({ email, password, options }) {
        await wait();
        if (db.users.some((u) => u.email === email)) return { data: {}, error: { message: 'User already registered' } };
        const user = { id: uuid(), email, password };
        db.users.push(user);
        let name = options?.data?.username || 'jugador';
        while (db.profiles.some((p) => p.username.toLowerCase() === name.toLowerCase())) name = name.slice(0, 15) + '_' + Math.random().toString(16).slice(2, 6);
        db.profiles.push({ id: user.id, username: name, display_name: options?.data?.display_name || name, created_at: now(), updated_at: now() });
        persist();
        const s = { user: { id: user.id, email }, access_token: 'fake-' + user.id };
        setSession(s, 'SIGNED_IN');
        return { data: { session: s, user: s.user }, error: null };
      },
      async signInWithPassword({ email, password }) {
        await wait();
        const u = db.users.find((x) => x.email === email && x.password === password);
        if (!u) return { data: {}, error: { message: 'Invalid login credentials' } };
        const s = { user: { id: u.id, email }, access_token: 'fake-' + u.id };
        setSession(s, 'SIGNED_IN');
        return { data: { session: s }, error: null };
      },
      async signOut() {
        setSession(null, 'SIGNED_OUT');
        return { error: null };
      },
      async resetPasswordForEmail() {
        await wait();
        return { data: {}, error: null };
      },
      async updateUser({ password }) {
        const u = db.users.find((x) => x.id === uid());
        if (!u) return { error: { message: 'session missing' } };
        if (password === u.password) return { error: { message: 'New password should be different from the old password.' } };
        u.password = password;
        persist();
        return { data: {}, error: null };
      },
    },
    async rpc(fn, args) {
      await wait();
      if (fn === 'username_available') return { data: /^[A-Za-z0-9_]{3,20}$/.test(args.name) && !db.profiles.some((p) => p.username.toLowerCase() === args.name.toLowerCase()), error: null };
      return { data: null, error: { message: 'rpc desconocida' } };
    },
    from: query,
  };
  return client;
}
