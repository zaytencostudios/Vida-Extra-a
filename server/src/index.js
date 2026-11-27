/**
 * Servidor de Vida Extraña (Zaytenco Studios).
 *
 * - Sirve el cliente compilado (si existe client/dist).
 * - /api/health, /api/info y /api/account/delete (clave de servicio).
 * - Multijugador con Socket.IO: mundos en línea con código de invitación,
 *   reloj y clima compartidos, posiciones validadas, chat, construcción
 *   compartida e interacciones entre jugadores (ver multiplayer.js).
 */
import dotenv from 'dotenv';
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { generateCity, MAP_SIZE } from '@vida/shared';
import { accountRoutes } from './account.js';
import { createStore, SupabaseStore } from './store.js';
import { attachMultiplayer } from './multiplayer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
const DIST = path.resolve(__dirname, '../../client/dist');

/**
 * Crea el servidor sin ponerlo a escuchar (las pruebas usan un puerto libre).
 * opts: { store, allowGuests, clientOrigin, serveClient }
 */
export function createGameServer(opts = {}) {
  const store = opts.store || createStore();
  const allowGuests = opts.allowGuests ?? (process.env.ALLOW_GUESTS === '1' || !store.persistent);
  const origins = (opts.clientOrigin || process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));
  // el cliente puede estar en otro dominio (p. ej. GitHub Pages)
  app.use('/api', (req, res, next) => {
    const o = req.get('origin');
    if (o && origins.includes(o)) {
      res.set('Access-Control-Allow-Origin', o);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // el servidor genera el mismo mapa que el cliente (generador determinista compartido)
  const city = generateCity();
  const startedAt = Date.now();
  const accounts = accountRoutes(app);

  app.get('/api/health', (_req, res) => res.json({ ok: true, uptime: Math.round((Date.now() - startedAt) / 1000) }));
  app.get('/api/info', (_req, res) =>
    res.json({
      name: 'Vida Extraña',
      version: '1.0.0',
      studio: 'Zaytenco Studios',
      accounts: accounts.enabled,
      map: { size: MAP_SIZE, objects: city.objects.length, buildings: city.objects.filter((o) => o.cat === 'building').length },
      multiplayer: true,
      persistent: store.persistent,
      guests: allowGuests,
      // a qué proyecto de Supabase está conectado (para comprobar la configuración; no es secreto)
      supabase: store.persistent ? store.host : null,
    })
  );

  if ((opts.serveClient ?? true) && existsSync(DIST)) {
    app.use(express.static(DIST, { maxAge: '1h', index: false }));
    app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
  }

  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: origins },
    pingInterval: 10000,
    pingTimeout: 8000,
    maxHttpBufferSize: 256 * 1024,
  });

  // verificación de la sesión de Supabase (el cliente envía su token de acceso)
  // devuelve el usuario, null (sesión no válida) o 'config' (el servidor no llega a Supabase)
  const verifyToken = async (token) => {
    if (!(store instanceof SupabaseStore)) return null;
    let res;
    try {
      res = await store.db.auth.getUser(token);
    } catch (e) {
      console.error('[cuentas] no se pudo contactar con Supabase:', e.message);
      return 'config';
    }
    const { data, error } = res;
    if (error) {
      // 401/403: token caducado o de otro proyecto; sin estado: fallo de red o URL mal configurada
      if (!error.status || error.status >= 500 || /fetch|network|ENOTFOUND|invalid api key|api key/i.test(error.message)) {
        console.error('[cuentas] error al verificar la sesión:', error.status, error.message);
        return 'config';
      }
      return null;
    }
    if (!data?.user) return null;
    return { id: data.user.id, user: (await store.username(data.user.id)) || data.user.email?.split('@')[0] || 'jugador' };
  };

  const mp = attachMultiplayer({ io, store, city, verifyToken, allowGuests });

  return {
    app,
    httpServer,
    io,
    store,
    mp,
    listen(port = Number(process.env.PORT || 3001)) {
      return new Promise((resolve) => httpServer.listen(port, () => resolve(httpServer.address().port)));
    },
    async close() {
      await mp.close();
      io.close();
      await new Promise((r) => httpServer.close(() => r()));
    },
  };
}

// arranque directo: `node server/src/index.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srv = createGameServer();
  const port = await srv.listen();
  console.log(`[vida-extrana] servidor escuchando en http://localhost:${port}`);
  console.log(`[vida-extrana] multijugador: ${srv.store.persistent ? 'mundos guardados en Supabase' : 'mundos en memoria (sin Supabase; se pierden al reiniciar)'}`);
  if (!existsSync(DIST)) console.log('[vida-extrana] (cliente no compilado: ejecuta "npm run build" para servirlo desde aquí)');
  const stop = async () => {
    await srv.close();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
