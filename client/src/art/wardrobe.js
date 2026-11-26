/**
 * Catálogo de ropa. Las prendas iniciales (starter) están disponibles desde el
 * principio; el resto se compra en la tienda «Moda Urbana» cuando exista la
 * economía (fase 6). La propiedad se guarda en SaveSystem (ownsClothing/grantClothing).
 */
export const CLOTHING = [
  // ── Iniciales (10)
  { id: 'top:tshirt', slot: 'top', style: 'tshirt', name: 'Camiseta', price: 0, starter: true },
  { id: 'top:longsleeve', slot: 'top', style: 'longsleeve', name: 'Manga larga', price: 0, starter: true },
  { id: 'top:hoodie', slot: 'top', style: 'hoodie', name: 'Sudadera', price: 0, starter: true },
  { id: 'top:sweater', slot: 'top', style: 'sweater', name: 'Suéter', price: 0, starter: true },
  { id: 'top:shirt', slot: 'top', style: 'shirt', name: 'Camisa', price: 0, starter: true },
  { id: 'bottom:jeans', slot: 'bottom', style: 'jeans', name: 'Vaqueros', price: 0, starter: true },
  { id: 'bottom:shorts', slot: 'bottom', style: 'shorts', name: 'Bermudas', price: 0, starter: true },
  { id: 'bottom:skirt', slot: 'bottom', style: 'skirt', name: 'Falda', price: 0, starter: true },
  { id: 'shoes:sneakers', slot: 'shoes', style: 'sneakers', name: 'Tenis', price: 0, starter: true },
  { id: 'shoes:sandals', slot: 'shoes', style: 'sandals', name: 'Sandalias', price: 0, starter: true },
  // ── De tienda
  { id: 'top:tank', slot: 'top', style: 'tank', name: 'Camiseta de tirantes', price: 120 },
  { id: 'top:polo', slot: 'top', style: 'polo', name: 'Polo', price: 180 },
  { id: 'top:croptop', slot: 'top', style: 'croptop', name: 'Top corto', price: 160 },
  { id: 'top:vest', slot: 'top', style: 'vest', name: 'Chaleco', price: 260 },
  { id: 'top:jacket', slot: 'top', style: 'jacket', name: 'Chaqueta', price: 420 },
  { id: 'top:coat', slot: 'top', style: 'coat', name: 'Abrigo', price: 560 },
  { id: 'top:dress', slot: 'top', style: 'dress', name: 'Vestido', price: 380 },
  { id: 'bottom:pants', slot: 'bottom', style: 'pants', name: 'Pantalón de vestir', price: 240 },
  { id: 'bottom:cargo', slot: 'bottom', style: 'cargo', name: 'Pantalón cargo', price: 280 },
  { id: 'bottom:leggings', slot: 'bottom', style: 'leggings', name: 'Mallas', price: 150 },
  { id: 'bottom:longskirt', slot: 'bottom', style: 'longskirt', name: 'Falda larga', price: 300 },
  { id: 'bottom:overalls', slot: 'bottom', style: 'overalls', name: 'Peto', price: 340 },
  { id: 'shoes:boots', slot: 'shoes', style: 'boots', name: 'Botas', price: 320 },
  { id: 'shoes:formal', slot: 'shoes', style: 'formal', name: 'Zapatos formales', price: 360 },
  { id: 'shoes:heels', slot: 'shoes', style: 'heels', name: 'Tacones', price: 400 },
];

export const STARTER_IDS = CLOTHING.filter((c) => c.starter).map((c) => c.id);

export function clothingFor(slot) {
  return CLOTHING.filter((c) => c.slot === slot);
}

export function clothingId(slot, style) {
  return `${slot}:${style}`;
}
