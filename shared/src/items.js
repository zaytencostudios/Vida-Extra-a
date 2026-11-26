/**
 * Objetos del inventario y tiendas de la ciudad (Fases 5 y 6).
 * effects: cambios en las necesidades al usar el objeto.
 * gift: puntos de amistad/romance al regalarlo a un vecino.
 */

export const ITEMS = Object.freeze({
  agua: { name: 'Botella de agua', cat: 'bebida', price: 12, effects: { thirst: 45, bladder: -8 } },
  refresco: { name: 'Refresco', cat: 'bebida', price: 18, effects: { thirst: 35, fun: 4, bladder: -8 } },
  jugo: { name: 'Jugo de naranja', cat: 'bebida', price: 25, effects: { thirst: 40, health: 2, bladder: -8 } },
  cafe: { name: 'Café', cat: 'bebida', price: 30, effects: { thirst: 20, energy: 18, bladder: -6 } },
  licuado: { name: 'Licuado de fresa', cat: 'bebida', price: 40, effects: { thirst: 35, hunger: 12, fun: 4 } },
  energetica: { name: 'Bebida energética', cat: 'bebida', price: 35, effects: { energy: 30, thirst: 15, health: -3 } },
  manzana: { name: 'Manzana', cat: 'comida', price: 8, effects: { hunger: 12, thirst: 5, health: 1 } },
  platano: { name: 'Plátano', cat: 'comida', price: 6, effects: { hunger: 14 } },
  pan_dulce: { name: 'Pan dulce', cat: 'comida', price: 15, effects: { hunger: 18, fun: 4 } },
  croissant: { name: 'Cuernito', cat: 'comida', price: 22, effects: { hunger: 22, fun: 3 } },
  sandwich: { name: 'Sándwich', cat: 'comida', price: 45, effects: { hunger: 38 } },
  papas: { name: 'Papas fritas', cat: 'comida', price: 20, effects: { hunger: 14, fun: 5, thirst: -5 } },
  chocolate: { name: 'Chocolate', cat: 'comida', price: 22, effects: { hunger: 10, fun: 12 } },
  ensalada: { name: 'Ensalada', cat: 'comida', price: 70, effects: { hunger: 42, health: 4 } },
  tacos: { name: 'Orden de tacos', cat: 'comida', price: 60, effects: { hunger: 55, fun: 6 } },
  hamburguesa: { name: 'Hamburguesa', cat: 'comida', price: 95, effects: { hunger: 62, fun: 6 } },
  pizza: { name: 'Pizza', cat: 'comida', price: 120, effects: { hunger: 70, fun: 10 } },
  sopa: { name: 'Sopa caliente', cat: 'comida', price: 55, effects: { hunger: 40, thirst: 15, health: 3 } },
  comida_corrida: { name: 'Comida corrida', cat: 'comida', price: 110, effects: { hunger: 80, thirst: 10 } },
  medicina: { name: 'Medicina', cat: 'salud', price: 150, effects: { health: 40 } },
  vitaminas: { name: 'Vitaminas', cat: 'salud', price: 80, effects: { health: 12, energy: 8 } },
  jabon: { name: 'Toallitas húmedas', cat: 'salud', price: 30, effects: { hygiene: 30 } },
  libro: { name: 'Novela de bolsillo', cat: 'ocio', price: 150, effects: { fun: 30 }, minutes: 40, reusable: true },
  revista: { name: 'Revista', cat: 'ocio', price: 40, effects: { fun: 15 } },
  flores: { name: 'Ramo de flores', cat: 'regalo', price: 120, gift: 6, romantic: true },
  chocolates: { name: 'Caja de bombones', cat: 'regalo', price: 90, gift: 5, romantic: true },
  peluche: { name: 'Peluche', cat: 'regalo', price: 180, gift: 7 },
  perfume: { name: 'Perfume', cat: 'regalo', price: 450, gift: 10, romantic: true },
  balon: { name: 'Balón de fútbol', cat: 'regalo', price: 160, gift: 6 },
  anillo: { name: 'Anillo de compromiso', cat: 'regalo', price: 5000, ring: true },
});

export const ITEM_IDS = Object.keys(ITEMS);
export const MAX_STACK = 10;
export const MAX_SLOTS = 16;

/**
 * Tiendas por tipo de edificio (puerta) u objeto urbano (kiosco, puesto, máquina).
 * eat: se puede consumir en el local (sin pasar por el inventario).
 */
export const SHOPS = Object.freeze({
  cafe: { title: 'Cafetería', items: ['cafe', 'licuado', 'jugo', 'croissant', 'pan_dulce', 'sandwich', 'chocolate'], eat: true },
  bakery: { title: 'Panadería', items: ['pan_dulce', 'croissant', 'sandwich', 'cafe', 'licuado'], eat: true },
  restaurant: { title: 'Restaurante', items: ['comida_corrida', 'sopa', 'ensalada', 'hamburguesa', 'pizza', 'tacos', 'refresco', 'jugo'], eat: true },
  supermarket: { title: 'Supermercado', items: ['agua', 'refresco', 'jugo', 'energetica', 'manzana', 'platano', 'pan_dulce', 'sandwich', 'papas', 'chocolate', 'ensalada', 'pizza', 'jabon', 'revista', 'chocolates', 'flores'] },
  market: { title: 'Mercado', items: ['manzana', 'platano', 'jugo', 'tacos', 'sopa', 'flores', 'agua'], eat: true },
  pharmacy: { title: 'Farmacia', items: ['medicina', 'vitaminas', 'jabon', 'agua', 'energetica', 'chocolates'] },
  mall: { title: 'Centro comercial', items: ['flores', 'chocolates', 'peluche', 'perfume', 'balon', 'anillo', 'libro', 'hamburguesa', 'pizza', 'refresco', 'licuado'], eat: true },
  library: { title: 'Biblioteca (tienda)', items: ['libro', 'revista'] },
  kiosk: { title: 'Kiosco', items: ['refresco', 'agua', 'papas', 'chocolate', 'revista', 'flores'] },
  stall: { title: 'Puesto callejero', items: ['tacos', 'jugo', 'manzana', 'platano', 'licuado'], eat: true },
  vending: { title: 'Máquina expendedora', items: ['agua', 'refresco', 'energetica', 'papas', 'chocolate'] },
  umbrella_table: null,
});

export function emptyInventory() {
  return [];
}

export function normalizeInventory(inv) {
  if (!Array.isArray(inv)) return [];
  return inv.filter((s) => s && ITEMS[s.id] && s.qty > 0).map((s) => ({ id: s.id, qty: Math.min(MAX_STACK, Math.floor(s.qty)) })).slice(0, MAX_SLOTS);
}

export function countItem(inv, id) {
  return inv.filter((s) => s.id === id).reduce((a, s) => a + s.qty, 0);
}

/** Añade `qty` unidades. Devuelve { inv, added } (puede no caber todo). */
export function addItem(inv, id, qty = 1) {
  const out = inv.map((s) => ({ ...s }));
  let left = qty;
  for (const s of out) {
    if (s.id !== id || left <= 0) continue;
    const take = Math.min(MAX_STACK - s.qty, left);
    s.qty += take;
    left -= take;
  }
  while (left > 0 && out.length < MAX_SLOTS) {
    const take = Math.min(MAX_STACK, left);
    out.push({ id, qty: take });
    left -= take;
  }
  return { inv: out, added: qty - left };
}

/** Quita una unidad. Devuelve el inventario nuevo o null si no había. */
export function removeItem(inv, id, qty = 1) {
  if (countItem(inv, id) < qty) return null;
  const out = inv.map((s) => ({ ...s }));
  let left = qty;
  for (let i = out.length - 1; i >= 0 && left > 0; i--) {
    if (out[i].id !== id) continue;
    const take = Math.min(out[i].qty, left);
    out[i].qty -= take;
    left -= take;
  }
  return out.filter((s) => s.qty > 0);
}
