import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { normalizeSupabaseUrl } from '@vida/shared';

/**
 * Almacenamiento de los mundos en línea.
 *
 * - SupabaseStore: tablas worlds / world_members / world_players con la clave
 *   de servicio (sólo en el servidor). Los mundos en línea llevan settings.online.
 * - MemoryStore: sin Supabase (desarrollo o pruebas). Se pierde al reiniciar.
 *
 * Mundo: { id, owner, name, settings: { online, code, maxPlayers, build, hasPassword }, state }
 * La contraseña (hash) se guarda aparte (world_secrets), fuera del alcance de los clientes.
 */

export class MemoryStore {
  constructor() {
    this.worlds = new Map();
    this.members = new Map(); // worldId → Map(userId → role)
    this.players = new Map(); // `${worldId}:${userId}` → state
    this.secrets = new Map();
    this.persistent = false;
  }

  async getPwHash(id) {
    return this.secrets.get(id) || null;
  }

  async setPwHash(id, hash) {
    if (hash) this.secrets.set(id, hash);
    else this.secrets.delete(id);
  }

  async createWorld({ owner, name, settings, state }) {
    const id = randomUUID();
    this.worlds.set(id, { id, owner, name, settings, state });
    this.members.set(id, new Map([[owner, 'owner']]));
    return { id, owner, name, settings, state };
  }

  async getWorld(id) {
    const w = this.worlds.get(id);
    return w ? structuredClone(w) : null;
  }

  async findByCode(code) {
    for (const w of this.worlds.values()) if (w.settings.code === code) return structuredClone(w);
    return null;
  }

  async saveWorldState(id, state) {
    const w = this.worlds.get(id);
    if (w) w.state = structuredClone(state);
  }

  async updateSettings(id, settings) {
    const w = this.worlds.get(id);
    if (w) w.settings = { ...w.settings, ...settings };
  }

  async role(worldId, userId) {
    return this.members.get(worldId)?.get(userId) || null;
  }

  async addMember(worldId, userId, role = 'member') {
    if (!this.members.has(worldId)) this.members.set(worldId, new Map());
    const m = this.members.get(worldId);
    if (!m.has(userId)) m.set(userId, role);
  }

  async setRole(worldId, userId, role) {
    this.members.get(worldId)?.set(userId, role);
  }

  async worldsOf(userId) {
    const out = [];
    for (const [wid, m] of this.members) {
      if (!m.has(userId)) continue;
      const w = this.worlds.get(wid);
      if (w) out.push({ id: w.id, name: w.name, code: w.settings.code, role: m.get(userId), owner: w.owner });
    }
    return out;
  }

  async deleteWorld(id) {
    this.worlds.delete(id);
    this.members.delete(id);
  }

  async getPlayer(worldId, userId) {
    const s = this.players.get(`${worldId}:${userId}`);
    return s ? structuredClone(s) : null;
  }

  async savePlayer(worldId, userId, state) {
    this.players.set(`${worldId}:${userId}`, structuredClone(state));
  }
}

export class SupabaseStore {
  constructor(url, serviceKey) {
    this.host = url.replace(/^https?:\/\//, '');
    this.db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    this.persistent = true;
  }

  async createWorld({ owner, name, settings, state }) {
    const { data, error } = await this.db.from('worlds').insert({ owner, name, settings, state }).select().single();
    if (error) throw new Error(error.message);
    // el disparador add_world_owner ya inserta al dueño en world_members
    return data;
  }

  async getPwHash(id) {
    const { data } = await this.db.from('world_secrets').select('password_hash').eq('world_id', id).maybeSingle();
    return data?.password_hash || null;
  }

  async setPwHash(id, hash) {
    await this.db.from('world_secrets').upsert({ world_id: id, password_hash: hash || null }, { onConflict: 'world_id' });
  }

  async getWorld(id) {
    const { data } = await this.db.from('worlds').select('*').eq('id', id).maybeSingle();
    return data && data.settings?.online ? data : null;
  }

  async findByCode(code) {
    const { data } = await this.db.from('worlds').select('*').eq('settings->>code', code).maybeSingle();
    return data && data.settings?.online ? data : null;
  }

  async saveWorldState(id, state) {
    const { error } = await this.db.from('worlds').update({ state, last_played: new Date().toISOString() }).eq('id', id);
    if (error) throw new Error(error.message);
  }

  async updateSettings(id, settings) {
    const w = await this.getWorld(id);
    if (!w) return;
    await this.db.from('worlds').update({ settings: { ...w.settings, ...settings } }).eq('id', id);
  }

  async role(worldId, userId) {
    const { data } = await this.db.from('world_members').select('role').eq('world_id', worldId).eq('user_id', userId).maybeSingle();
    return data?.role || null;
  }

  async addMember(worldId, userId, role = 'member') {
    await this.db.from('world_members').upsert({ world_id: worldId, user_id: userId, role }, { onConflict: 'world_id,user_id', ignoreDuplicates: true });
  }

  async setRole(worldId, userId, role) {
    await this.db.from('world_members').update({ role }).eq('world_id', worldId).eq('user_id', userId);
  }

  async worldsOf(userId) {
    const { data } = await this.db.from('world_members').select('role, worlds(id, name, owner, settings)').eq('user_id', userId);
    return (data || [])
      .filter((r) => r.worlds?.settings?.online)
      .map((r) => ({ id: r.worlds.id, name: r.worlds.name, code: r.worlds.settings.code, role: r.role, owner: r.worlds.owner }));
  }

  async deleteWorld(id) {
    await this.db.from('worlds').delete().eq('id', id);
  }

  async getPlayer(worldId, userId) {
    const { data } = await this.db.from('world_players').select('state').eq('world_id', worldId).eq('user_id', userId).maybeSingle();
    return data?.state || null;
  }

  async savePlayer(worldId, userId, state) {
    await this.db.from('world_players').upsert({ world_id: worldId, user_id: userId, state }, { onConflict: 'world_id,user_id' });
  }

  /** Nombre de usuario (perfil) para mostrar sobre el personaje. */
  async username(userId) {
    const { data } = await this.db.from('profiles').select('username').eq('id', userId).maybeSingle();
    return data?.username || null;
  }
}

export function createStore() {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return url && key ? new SupabaseStore(url, key) : new MemoryStore();
}
