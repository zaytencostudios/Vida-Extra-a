import { createClient } from '@supabase/supabase-js';
import { normalizeSupabaseUrl } from '@vida/shared';

/**
 * Rutas de cuenta que necesitan la clave de servicio de Supabase (nunca se
 * envía al navegador). Por ahora: eliminar la cuenta propia.
 */
export function accountRoutes(app) {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const admin = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

  // Límite sencillo: 5 peticiones por minuto por IP
  const hits = new Map();
  const limited = (ip) => {
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
    list.push(now);
    hits.set(ip, list);
    return list.length > 5;
  };

  app.post('/api/account/delete', async (req, res) => {
    if (!admin) return res.status(503).json({ error: 'Las cuentas no están configuradas en este servidor.' });
    if (limited(req.ip)) return res.status(429).json({ error: 'Demasiados intentos. Espera un minuto.' });
    const auth = req.get('authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'Falta la sesión.' });
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ error: 'Sesión no válida o caducada.' });
    const { error: delErr } = await admin.auth.admin.deleteUser(data.user.id);
    if (delErr) return res.status(500).json({ error: 'No se pudo eliminar la cuenta.' });
    // las tablas públicas se borran en cascada (on delete cascade)
    return res.json({ ok: true });
  });

  return { enabled: !!admin };
}
