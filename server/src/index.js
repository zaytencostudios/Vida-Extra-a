/**
 * Servidor de Vida Extraña.
 *
 * Sirve el cliente compilado, expone /api/health, /api/info y las rutas de
 * cuenta que requieren la clave de servicio (/api/account/delete), y acepta
 * conexiones Socket.IO de diagnóstico (handshake + ping).
 * La lógica de mundos privados, salas y sincronización autoritativa se
 * implementa en la Fase 2 (ver README → Hoja de ruta).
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

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') });
const PORT = Number(process.env.PORT || 3001);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '../../client/dist');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// El servidor genera el mismo mapa que el cliente (generador determinista compartido)
const city = generateCity();
const startedAt = Date.now();

const accounts = accountRoutes(app);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: Math.round((Date.now() - startedAt) / 1000) });
});

app.get('/api/info', (_req, res) => {
  res.json({
    name: 'Vida Extraña',
    version: '1.0.0',
    studio: 'Zaytenco Studios',
    accounts: accounts.enabled,
    map: { size: MAP_SIZE, objects: city.objects.length, buildings: city.objects.filter((o) => o.cat === 'building').length },
    multiplayer: false,
  });
});

if (existsSync(DIST)) {
  app.use(express.static(DIST, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: CLIENT_ORIGIN.split(',').map((s) => s.trim()) },
  pingInterval: 10000,
  pingTimeout: 8000,
});

io.on('connection', (socket) => {
  socket.emit('server:info', { version: '1.0.0' });
  socket.on('net:ping', (t, ack) => {
    if (typeof ack === 'function') ack({ t, server: Date.now() });
  });
});

httpServer.listen(PORT, () => {
  console.log(`[vida-extrana] servidor escuchando en http://localhost:${PORT}`);
  if (!existsSync(DIST)) console.log('[vida-extrana] (cliente no compilado: ejecuta "npm run build" para servirlo desde aquí)');
});
