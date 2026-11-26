// Constantes compartidas entre cliente y servidor.
// Cualquier valor que afecte a la simulación o a la validación del servidor vive aquí.

export const TILE_W = 64; // ancho en píxeles de una baldosa isométrica
export const TILE_H = 32; // alto en píxeles de una baldosa isométrica
export const HALF_W = TILE_W / 2;
export const HALF_H = TILE_H / 2;

/** Unidades de mundo por baldosa (eje X/Y del espacio 3D usado por el raycaster). */
export const WORLD_UNITS_PER_TILE = 32;

export const SECTOR_SIZE = 16; // baldosas por lado de cada sector

/** Ciudad de 8×8 manzanas (250×250 baldosas). */
export const MAP_SIZE = 250;
/** Se incrementa cuando cambia el trazado de la ciudad (invalida posiciones guardadas). */
export const MAP_VERSION = 2;
export const ROAD_STARTS = [4, 34, 64, 94, 124, 154, 184, 214, 244];
export const ROAD_WIDTH = 4;
export const SIDEWALK_WIDTH = 2;
export const BLOCK_SIZE = 22;
/** Vehículos en circulación y vecinos simulados. */
export const TRAFFIC_CARS = 56;
export const NPC_COUNT = 800;
/** Aspectos distintos de vecinos (se reparten entre todos; cada vecino tiene su propio nombre). */
export const NPC_LOOKS = 96;

export const BLOCK_ORIGINS = [10, 40, 70, 100, 130, 160, 190, 220];

export const PLAYER_RADIUS = 0.22; // en baldosas
export const WALK_SPEED = 2.6; // baldosas por segundo
export const RUN_SPEED = 4.9;

/** Tipos de suelo. El valor numérico se guarda en Uint8Array. */
export const GROUND = Object.freeze({
  GRASS: 0,
  SIDEWALK: 1,
  ROAD: 2,
  PLAZA: 3,
  GRAVEL: 4,
  WATER: 5,
  SAND: 6,
  PARKING: 7,
  FLOWERBED: 8,
  COURT: 9,
  DECK: 10,
  FIELD: 11,
  DRIVEWAY: 12,
});

export const GROUND_NAMES = Object.freeze(
  Object.fromEntries(Object.entries(GROUND).map(([k, v]) => [v, k.toLowerCase()]))
);

// Bits de la variante de carretera
export const ROAD_BITS = Object.freeze({
  POS_MASK: 0b11, // posición dentro de la banda 0..3
  AXIS_Y: 1 << 2, // la banda corre a lo largo del eje Y
  CROSSWALK: 1 << 3,
  INTERSECTION: 1 << 4,
  STOPLINE: 1 << 5,
});

// Bits de bordillo para aceras (lado en el que hay calzada)
export const CURB = Object.freeze({ NX: 1, PX: 2, NY: 4, PY: 8 });

/** Duración de un día del mundo en segundos reales (configurable en ajustes). */
export const DEFAULT_DAY_SECONDS = 24 * 60; // 24 min reales = 1 día
