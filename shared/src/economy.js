/**
 * Economía (Fase 6): cuenta bancaria, facturas semanales, negocios propios y
 * transporte público. Lógica pura: el cliente sólo la aplica y la muestra.
 */
import { propertyValue, FURNITURE_BY_ID } from './building.js';

export const BILL_DAYS = 7; // las facturas llegan cada lunes
export const BILL_GRACE_DAYS = 3; // días para pagar antes de recargos
export const LATE_FEE = 0.1; // 10 % de recargo por día de retraso
export const CUTOFF_DAYS = 5; // días de retraso para que corten la luz
export const BANK_INTEREST = 0.002; // 0,2 % diario sobre el saldo
export const BANK_INTEREST_CAP = 2000; // interés máximo por día

export function emptyEconomy() {
  return { bank: 0, bills: [], businesses: {}, lastDay: 0, nextBillId: 1, history: [] };
}

export function normalizeEconomy(e) {
  const out = { ...emptyEconomy(), ...(e || {}) };
  out.bills = Array.isArray(out.bills) ? out.bills.filter((b) => b && b.amount > 0) : [];
  out.businesses = { ...(out.businesses || {}) };
  out.history = Array.isArray(out.history) ? out.history.slice(-40) : [];
  out.bank = Math.max(0, Math.round(out.bank || 0));
  return out;
}

/**
 * Conceptos de la factura semanal de una propiedad.
 * Luz según aparatos y lámparas, agua según baño y cocina, predial según el valor.
 */
export function propertyBills(prop) {
  let lights = 0;
  let water = 0;
  let net = false;
  for (const o of prop.objects || []) {
    const it = FURNITURE_BY_ID[o.t];
    if (!it) continue;
    if (it.light) lights++;
    if (['fridge', 'stove'].includes(it.id)) lights += 2;
    if (['shower', 'bathtub', 'toilet', 'washbasin', 'kitchen_sink'].includes(it.id)) water++;
    if (it.id === 'desk' || it.id === 'tv') net = true;
  }
  const out = [];
  out.push({ concept: 'Luz', amount: 60 + lights * 25 });
  if (water) out.push({ concept: 'Agua', amount: 40 + water * 18 });
  if (net) out.push({ concept: 'Internet y TV', amount: 150 });
  const value = propertyValue(prop);
  out.push({ concept: 'Predial', amount: Math.round(50 + value * 0.004) });
  return out;
}

/** Facturas de la semana para todas las propiedades (sin las compartidas por otros). */
export function weeklyBills(props, owner, day, startId = 1) {
  const bills = [];
  let id = startId;
  for (const [lotId, p] of Object.entries(props || {})) {
    if (owner && p.owner && p.owner !== owner) continue;
    const total = propertyBills(p).reduce((s, c) => s + c.amount, 0);
    bills.push({ id: id++, lot: lotId, concepts: propertyBills(p), amount: total, issued: day, due: day + BILL_GRACE_DAYS, paid: false });
  }
  return bills;
}

/** Importe a pagar hoy (con recargos si está vencida). */
export function billDue(bill, day) {
  const late = Math.max(0, day - bill.due);
  return Math.round(bill.amount * (1 + LATE_FEE * late));
}

/** ¿Hay luz cortada por facturas muy atrasadas? */
export function powerCut(bills, day) {
  return bills.some((b) => !b.paid && day - b.due >= CUTOFF_DAYS);
}

// ───────────── Negocios ─────────────

/** Tipos de edificio que se pueden comprar como negocio. */
export const BUSINESS_TYPES = Object.freeze({
  cafe: { label: 'Cafetería', base: 45000 },
  bakery: { label: 'Panadería', base: 38000 },
  restaurant: { label: 'Restaurante', base: 70000 },
  clothing: { label: 'Tienda de ropa', base: 60000 },
  pharmacy: { label: 'Farmacia', base: 65000 },
  market: { label: 'Mercado', base: 80000 },
  gym: { label: 'Gimnasio', base: 90000 },
  supermarket: { label: 'Supermercado', base: 140000 },
  cinema: { label: 'Cine', base: 160000 },
  hotel: { label: 'Hotel', base: 320000 },
});

export const BUSINESS_MAX_LEVEL = 3;

/** Lista de negocios en venta a partir de los edificios del mapa. */
export function businessesFromMap(map) {
  return map.objects
    .filter((o) => o.cat === 'building' && BUSINESS_TYPES[o.type] && o.door)
    .map((o) => {
      const T = BUSINESS_TYPES[o.type];
      const size = Math.max(1, (o.w * o.d) / 30);
      const price = Math.round((T.base * (0.8 + 0.2 * Math.min(3, size))) / 500) * 500;
      return { id: String(o.id), name: o.name, type: o.type, label: T.label, price, door: o.door };
    });
}

/** Ganancia diaria de un negocio (3 % del precio, +30 % por nivel de mejora). */
export function businessIncome(biz, level = 1, rnd = 0.5) {
  return Math.round(biz.price * 0.03 * (1 + 0.3 * (level - 1)) * (0.85 + 0.3 * rnd));
}

export function upgradeCost(biz, level) {
  return level >= BUSINESS_MAX_LEVEL ? null : Math.round(biz.price * 0.5 * level);
}

// ───────────── Transporte ─────────────

export const BUS_FARE = 12;

/** Minutos de juego que tarda el autobús (espera + trayecto). */
export function busMinutes(a, b) {
  const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  return Math.round(6 + d / 9);
}

export function taxiFare(a, b) {
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  return Math.round(35 + d * 1.4);
}

export function taxiMinutes(a, b) {
  return Math.round(4 + Math.hypot(a.x - b.x, a.y - b.y) / 14);
}

// ───────────── Día nuevo ─────────────

/**
 * Procesa los días que pasaron desde `econ.lastDay` hasta `day`:
 * intereses, ganancias de negocios y facturas de cada lunes.
 * Devuelve { econ, report } (report = lista de textos para mostrar).
 */
export function processDays(econ, day, { props, owner, bizList, rnd = () => 0.5 }) {
  const e = normalizeEconomy(econ);
  const report = [];
  if (!e.lastDay) {
    e.lastDay = day;
    return { econ: e, report };
  }
  for (let d = e.lastDay + 1; d <= day; d++) {
    // intereses
    const interest = Math.min(BANK_INTEREST_CAP, Math.floor(e.bank * BANK_INTEREST));
    if (interest > 0) {
      e.bank += interest;
      e.history.push({ day: d, text: 'Intereses', amount: interest });
    }
    // negocios
    let biz = 0;
    for (const [id, st] of Object.entries(e.businesses)) {
      const b = bizList.find((x) => x.id === id);
      if (!b) continue;
      const inc = businessIncome(b, st.level || 1, rnd());
      st.earned = (st.earned || 0) + inc;
      biz += inc;
    }
    if (biz > 0) {
      e.bank += biz;
      e.history.push({ day: d, text: 'Ganancias de tus negocios', amount: biz });
      report.push(`Tus negocios ganaron § ${biz.toLocaleString('es')} (depositado en el banco)`);
    }
    // facturas los lunes (día 1, 8, 15…)
    if ((d - 1) % BILL_DAYS === 0 && d > 1) {
      const nb = weeklyBills(props, owner, d, e.nextBillId);
      if (nb.length) {
        e.nextBillId += nb.length;
        e.bills.push(...nb);
        const tot = nb.reduce((s, b) => s + b.amount, 0);
        report.push(`Llegaron tus facturas de la semana: § ${tot.toLocaleString('es')}. Págalas desde el teléfono.`);
      }
    }
  }
  e.bills = e.bills.filter((b) => !b.paid || day - b.issued < 14);
  e.history = e.history.slice(-40);
  e.lastDay = day;
  return { econ: e, report };
}
