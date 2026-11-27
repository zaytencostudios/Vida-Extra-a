import { io } from 'socket.io-client';
import { cloud, apiBase } from './Cloud.js';
import { loadCharacter } from './SaveSystem.js';
import { load, save } from './storage.js';

/**
 * Conexión con el servidor multijugador (Socket.IO).
 *
 * El servidor puede estar en el mismo dominio (Render sirve el juego) o en
 * otro (GitHub Pages → VITE_API_URL). Con cuenta se identifica con el token
 * de Supabase; sin cuenta, como invitado si el servidor lo permite.
 * El servidor gratuito de Render se duerme: la primera conexión puede tardar ~1 min.
 */
class NetService {
  constructor() {
    this.socket = null;
    this.status = 'offline'; // offline | connecting | online
    this.info = null;
    this.listeners = new Set();
  }

  get url() {
    return apiBase() || location.origin;
  }

  get connected() {
    return !!this.socket?.connected;
  }

  onStatus(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setStatus(s) {
    this.status = s;
    this.listeners.forEach((fn) => fn(s));
  }

  guestId() {
    let id = load('ve.guestId', null);
    if (!id) {
      id = (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^a-zA-Z0-9-]/g, '');
      save('ve.guestId', id);
    }
    return id;
  }

  playerName() {
    const ap = loadCharacter();
    return `${ap.firstName || ''} ${ap.lastName || ''}`.trim() || cloud.displayName();
  }

  /**
   * Conecta (o reutiliza la conexión). onWait(msg) informa mientras el servidor despierta.
   * Devuelve el socket o lanza un Error con un mensaje para el jugador.
   */
  async connect({ onWait, timeout = 75000 } = {}) {
    const token = await cloud.accessToken();
    const key = (token ? 'u' : 'g') + ':' + cloud.user?.id;
    if (this.socket?.connected && this.key === key) return this.socket;
    this.disconnect();
    this.key = key;
    this.setStatus('connecting');
    const socket = io(this.url, {
      auth: token ? { token, guestId: this.guestId(), name: this.playerName() } : { guestId: this.guestId(), name: this.playerName() },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
      timeout: 20000,
    });
    this.socket = socket;
    socket.on('server:info', (i) => (this.info = i));
    socket.on('connect', () => this.setStatus('online'));
    socket.on('disconnect', () => this.setStatus(this.socket === socket ? 'connecting' : 'offline'));
    // el token de Supabase caduca: renovarlo antes de cada reconexión
    socket.io.on('reconnect_attempt', async () => {
      const t = await cloud.accessToken();
      if (t) socket.auth = { token: t, guestId: this.guestId(), name: this.playerName() };
    });
    await new Promise((resolve, reject) => {
      const slow = setTimeout(() => onWait?.('Despertando el servidor… (la primera conexión puede tardar un minuto)'), 4000);
      const fail = setTimeout(() => finish(new Error('El servidor no responde. Inténtalo de nuevo en un momento.')), timeout);
      const finish = (err) => {
        clearTimeout(slow);
        clearTimeout(fail);
        socket.off('connect', onOk);
        socket.off('connect_error', onErr);
        if (err) {
          this.disconnect();
          reject(err);
        } else resolve();
      };
      const onOk = () => finish();
      const onErr = (e) => {
        const msg = {
          cuenta_requerida: 'Inicia sesión con tu cuenta para jugar en línea.',
          sesion_invalida: 'El servidor no reconoce tu sesión. Cierra sesión y vuelve a entrar. Si sigue igual, el servidor de Render está conectado a otro proyecto de Supabase: revisa SUPABASE_URL en Render (abre /api/info del servidor para verlo).',
          servidor_sin_cuentas: 'El servidor no puede comprobar tu cuenta: revisa SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en Render (Environment).',
        }[e?.message];
        if (msg) finish(new Error(msg));
        // otros errores (servidor dormido o sin red): socket.io reintenta solo
      };
      socket.on('connect', onOk);
      socket.on('connect_error', onErr);
    });
    return socket;
  }

  /** Emite un evento y espera la respuesta del servidor. */
  call(ev, data, ms = 15000) {
    return new Promise((resolve) => {
      if (!this.socket?.connected) return resolve({ ok: false, error: 'Sin conexión con el servidor.' });
      const t = setTimeout(() => resolve({ ok: false, error: 'El servidor tardó demasiado en responder.' }), ms);
      const done = (r) => {
        clearTimeout(t);
        resolve(r || { ok: false, error: 'Respuesta vacía' });
      };
      if (data === undefined) this.socket.emit(ev, done);
      else this.socket.emit(ev, data, done);
    });
  }

  emit(ev, data) {
    if (this.socket?.connected) this.socket.emit(ev, data);
  }

  on(ev, fn) {
    this.socket?.on(ev, fn);
    return () => this.socket?.off(ev, fn);
  }

  disconnect() {
    if (this.socket) {
      const s = this.socket;
      this.socket = null;
      s.removeAllListeners();
      s.io.removeAllListeners?.();
      s.disconnect();
    }
    this.setStatus('offline');
  }

  /** Enlace de invitación a un mundo (abre el juego y rellena el código). */
  inviteLink(code) {
    return `${location.origin}${location.pathname}?unirse=${encodeURIComponent(code)}`;
  }
}

export const net = new NetService();
