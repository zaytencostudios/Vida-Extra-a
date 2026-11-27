import { validateEmail, validatePassword, validateUsername, authErrorMessage as baseAuthError, normalizeSupabaseUrl } from '@vida/shared';
import { store, setScope, clearScope, onSavesChanged } from './SaveSystem.js';
import { Sync } from './Sync.js';

/**
 * Cuentas y guardado en la nube con Supabase (Auth + PostgreSQL).
 *
 * Sólo usa la URL del proyecto y la clave pública "anon" (VITE_SUPABASE_URL,
 * VITE_SUPABASE_ANON_KEY); la seguridad la imponen las políticas RLS de la base
 * de datos. Si no están configuradas, el juego funciona en modo invitado.
 */

const URL = normalizeSupabaseUrl(import.meta.env?.VITE_SUPABASE_URL);
const ANON = String(import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim().replace(/^["']|["']$/g, '');
/** Servidor de cuentas en uso (se muestra al fallar la conexión para poder comprobarlo). */
export const ACCOUNTS_HOST = URL ? URL.replace(/^https?:\/\//, '') : '';

/** Mensaje de error para el jugador; si no hay conexión, indica a qué servidor se intentó llegar. */
function authErrorMessage(e) {
  const msg = baseAuthError(e);
  if (!msg.startsWith('No hay conexión')) return msg;
  const ok = /\.supabase\.co$/i.test(ACCOUNTS_HOST);
  const build = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';
  return `${msg} Servidor: ${ACCOUNTS_HOST || '(vacío)'} · versión ${build}.${ok ? ' Si tu Internet funciona, comprueba que el proyecto de Supabase esté activo.' : ' Esa dirección no parece de Supabase: revisa VITE_SUPABASE_URL (debe ser https://tu-proyecto.supabase.co).'}`;
}

export const STATUS_LABEL = {
  disabled: 'Cuentas no configuradas',
  guest: 'Invitado',
  syncing: 'Sincronizando…',
  synced: 'Guardado en la nube',
  pending: 'Cambios por subir',
  offline: 'Sin conexión: se subirá luego',
  error: 'Error al sincronizar',
};

/** Implementación del backend de sincronización sobre supabase-js. */
export class SupabaseBackend {
  constructor(client, uid) {
    this.db = client;
    this.uid = uid;
  }
  async fetchWorlds() {
    const { data, error } = await this.db.from('worlds').select('id, owner, name, settings, state, created_at, updated_at, last_played').order('last_played', { ascending: false });
    if (error) throw error;
    return data;
  }
  async upsertWorld(row) {
    const { data, error } = await this.db
      .from('worlds')
      .upsert({ ...row, owner: this.uid }, { onConflict: 'id' })
      .select('id, owner, name, settings, state, created_at, updated_at, last_played')
      .single();
    if (error) throw error;
    return data;
  }
  async deleteWorld(id) {
    const { error } = await this.db.from('worlds').delete().eq('id', id);
    if (error) throw error;
  }
  async fetchCharacter() {
    const { data, error } = await this.db.from('characters').select('appearance, updated_at').eq('owner', this.uid).eq('slot', 0).maybeSingle();
    if (error) throw error;
    return data;
  }
  async upsertCharacter(appearance) {
    const { data, error } = await this.db
      .from('characters')
      .upsert({ owner: this.uid, slot: 0, appearance }, { onConflict: 'owner,slot' })
      .select('appearance, updated_at')
      .single();
    if (error) throw error;
    return data;
  }
  async fetchWardrobe() {
    const { data, error } = await this.db.from('wardrobe').select('item_id');
    if (error) throw error;
    return data.map((r) => r.item_id);
  }
}

class CloudService {
  constructor() {
    this.client = null;
    this.user = null;
    this.profile = null;
    this.status = 'disabled';
    this.listeners = new Set();
    this.syncTimer = null;
    this.retryDelay = 5000;
    this.lastSync = null;
    this.recovery = false;
  }

  get configured() {
    return !!this.client;
  }

  get signedIn() {
    return !!this.user;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of [...this.listeners]) fn(this);
  }

  setStatus(s) {
    this.status = s;
    this.emit();
  }

  /**
   * Inicializa el cliente y restaura la sesión guardada.
   * @param {object} [clientOverride] cliente compatible con supabase-js (pruebas)
   */
  async init(clientOverride) {
    let client = clientOverride || null;
    if (!client && URL && ANON) {
      // la librería sólo se descarga si las cuentas están configuradas
      const { createClient } = await import('@supabase/supabase-js');
      client = createClient(URL, ANON, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    }
    if (!client) {
      this.status = 'disabled';
      setScope('guest');
      return this;
    }
    this.client = client;
    this.status = 'guest';
    onSavesChanged((kind) => {
      if (kind === 'dirty') this.scheduleSync();
    });
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        this.recovery = true;
        this.emit();
      }
      // diferir para no bloquear el callback de supabase-js
      setTimeout(() => this.applySession(session), 0);
    });
    try {
      const { data } = await client.auth.getSession();
      await this.applySession(data?.session || null, { waitSync: true });
    } catch (e) {
      console.warn('[Cloud] no se pudo restaurar la sesión', e);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.scheduleSync(500));
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.scheduleSync(1000));
    }
    return this;
  }

  async applySession(session, { waitSync = false } = {}) {
    const uid = session?.user?.id || null;
    if (uid === (this.user?.id || null)) return;
    this.user = session?.user || null;
    this.profile = null;
    if (!uid) {
      setScope('guest');
      this.syncEngine = null;
      this.setStatus('guest');
      return;
    }
    setScope(uid);
    this.syncEngine = new Sync(store, new SupabaseBackend(this.client, uid));
    await this.loadProfile();
    this.setStatus('pending');
    // al arrancar se espera a la nube (para cargar el personaje correcto);
    // al iniciar sesión desde el menú, la sincronización sigue en segundo plano
    const job = this.syncNow();
    if (waitSync) await job;
  }

  async loadProfile() {
    if (!this.user) return null;
    const { data, error } = await this.client.from('profiles').select('id, username, display_name, created_at').eq('id', this.user.id).maybeSingle();
    if (!error) this.profile = data;
    this.emit();
    return this.profile;
  }

  // ───────── Cuentas ─────────

  async signUp({ email, password, username }) {
    const err = validateEmail(email) || validateUsername(username) || validatePassword(password);
    if (err) return { error: err };
    try {
      const { data: free, error: rpcErr } = await this.client.rpc('username_available', { name: username.trim() });
      if (!rpcErr && free === false) return { error: 'Ese nombre de usuario ya está en uso. Prueba con otro.' };
      const { data, error } = await this.client.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { username: username.trim(), display_name: username.trim() }, emailRedirectTo: redirectUrl() },
      });
      if (error) return { error: authErrorMessage(error) };
      return { needsConfirmation: !data.session };
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }

  async signIn({ email, password }) {
    if (validateEmail(email)) return { error: validateEmail(email) };
    if (!password) return { error: 'Escribe tu contraseña.' };
    try {
      const { data, error } = await this.client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) return { error: authErrorMessage(error) };
      await this.applySession(data.session);
      return {};
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }

  async signOut() {
    // subir lo pendiente antes de salir
    try {
      if (this.syncEngine) await this.syncNow();
    } catch {
      /* se intentará en la próxima sesión */
    }
    await this.client.auth.signOut();
    await this.applySession(null);
  }

  async sendPasswordReset(email) {
    if (validateEmail(email)) return { error: validateEmail(email) };
    try {
      const { error } = await this.client.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectUrl() });
      if (error) return { error: authErrorMessage(error) };
      return {};
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }

  async updatePassword(password) {
    const err = validatePassword(password);
    if (err) return { error: err };
    try {
      const { error } = await this.client.auth.updateUser({ password });
      if (error) return { error: authErrorMessage(error) };
      this.recovery = false;
      this.emit();
      return {};
    } catch (e) {
      return { error: authErrorMessage(e) };
    }
  }

  async updateDisplayName(name) {
    const n = String(name || '').trim().slice(0, 40);
    if (!n) return { error: 'El nombre visible no puede estar vacío.' };
    const { error } = await this.client.from('profiles').update({ display_name: n }).eq('id', this.user.id);
    if (error) return { error: authErrorMessage(error) };
    await this.loadProfile();
    return {};
  }

  /** Elimina la cuenta mediante el servidor (requiere la clave de servicio allí). */
  async deleteAccount() {
    const { data } = await this.client.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return { error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' };
    try {
      const res = await fetch(apiBase() + '/api/account/delete', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return { error: body.error || 'No se pudo eliminar la cuenta.' };
      const uid = this.user.id;
      await this.client.auth.signOut().catch(() => {});
      clearScope(uid);
      await this.applySession(null);
      return {};
    } catch {
      return { error: 'No se pudo contactar con el servidor del juego para eliminar la cuenta.' };
    }
  }

  // ───────── Sincronización ─────────

  scheduleSync(delay = 4000) {
    if (!this.syncEngine) return;
    if (this.status !== 'syncing') this.setStatus('pending');
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => this.syncNow(), delay);
  }

  async syncNow() {
    if (!this.syncEngine) return null;
    clearTimeout(this.syncTimer);
    this.setStatus('syncing');
    try {
      const stats = await this.syncEngine.run(this.user.id);
      this.lastSync = Date.now();
      this.retryDelay = 5000;
      this.setStatus('synced');
      return stats;
    } catch (e) {
      console.warn('[Cloud] error de sincronización', e);
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      this.setStatus(offline || /fetch|network/i.test(String(e?.message)) ? 'offline' : 'error');
      // reintento con espera creciente
      clearTimeout(this.syncTimer);
      this.syncTimer = setTimeout(() => this.syncNow(), this.retryDelay);
      this.retryDelay = Math.min(120000, this.retryDelay * 2);
      return null;
    }
  }

  /** Token de acceso de la sesión (para identificarse ante el servidor multijugador). */
  async accessToken() {
    if (!this.client || !this.user) return null;
    const { data } = await this.client.auth.getSession();
    return data?.session?.access_token || null;
  }

  displayName() {
    return this.profile?.display_name || this.profile?.username || this.user?.email || 'Invitado';
  }
}

function redirectUrl() {
  if (typeof location === 'undefined') return undefined;
  return location.origin + location.pathname;
}

export function apiBase() {
  return (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');
}

export const cloud = new CloudService();
