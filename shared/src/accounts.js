/**
 * Validaciones de cuentas compartidas por cliente y servidor.
 * Deben coincidir con las restricciones de la base de datos (supabase/migrations).
 */
export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;

export function validateUsername(name) {
  const n = String(name || '').trim();
  if (n.length < 3) return 'El nombre de usuario debe tener al menos 3 caracteres.';
  if (n.length > 20) return 'El nombre de usuario puede tener como máximo 20 caracteres.';
  if (!USERNAME_RE.test(n)) return 'Usa sólo letras sin acentos, números y guiones bajos (_).';
  return null;
}

export function validatePassword(pw) {
  const p = String(pw || '');
  if (p.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (p.length > 72) return 'La contraseña puede tener como máximo 72 caracteres.';
  if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(p) || !/[0-9]/.test(p)) return 'La contraseña debe combinar letras y números.';
  return null;
}

export function validateEmail(email) {
  const e = String(email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'Escribe un correo electrónico válido.';
  return null;
}

export function validateWorldName(name) {
  const n = String(name || '').trim();
  if (n.length < 1) return 'El mundo necesita un nombre.';
  if (n.length > 40) return 'El nombre del mundo puede tener como máximo 40 caracteres.';
  return null;
}

/** Traduce los errores de Supabase Auth a mensajes claros en español. */
export function authErrorMessage(err) {
  const m = String(err?.message || err || '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.';
  if (m.includes('email not confirmed')) return 'Confirma tu correo antes de iniciar sesión: revisa tu bandeja de entrada.';
  if (m.includes('user already registered') || m.includes('already been registered')) return 'Ya existe una cuenta con ese correo. Inicia sesión o recupera tu contraseña.';
  if (m.includes('password should be at least') || m.includes('weak password')) return 'La contraseña es demasiado débil.';
  if (m.includes('rate limit') || m.includes('too many requests') || m.includes('for security purposes')) return 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.';
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('fetch')) return 'No hay conexión con el servidor de cuentas. Comprueba tu Internet.';
  if (m.includes('same password') || m.includes('different from the old')) return 'La nueva contraseña debe ser distinta de la actual.';
  if (m.includes('jwt') || m.includes('session')) return 'Tu sesión ha caducado. Vuelve a iniciar sesión.';
  return 'Algo salió mal. Inténtalo de nuevo en unos segundos.';
}

/**
 * Corrige errores típicos al copiar la URL del proyecto de Supabase:
 * la dirección del panel (supabase.com/dashboard/project/REF), sin https://,
 * con espacios, comillas o rutas de la API al final. Devuelve '' si no se puede.
 */
export function normalizeSupabaseUrl(raw) {
  let u = String(raw || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  if (!u) return '';
  const dash = u.match(/supabase\.com\/dashboard\/project\/([a-z0-9]{10,40})/i);
  if (dash) return `https://${dash[1].toLowerCase()}.supabase.co`;
  if (/^[a-z0-9]{15,40}$/i.test(u)) return `https://${u.toLowerCase()}.supabase.co`; // sólo el identificador
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try {
    const url = new URL(u);
    return `${url.protocol}//${url.host}`; // sin /rest/v1, /auth/v1 ni barras finales
  } catch {
    return '';
  }
}
