/**
 * Generación procedural de edificios en pixel art isométrico.
 * Cada edificio se modela con primitivas 3D (cajas y prismas) en unidades de
 * mundo y se rasteriza con el raycaster. Devuelve el sprite diurno y una capa
 * emisiva (ventanas encendidas, rótulos) que se suma de noche.
 */
import { hash2, valueNoise } from '@vida/shared';
import { hex, mix, scale, toHex } from './color.js';
import { P, renderPrims } from './raycaster.js';
import { textPixel, textWidth, GLYPH_H } from './pixelFont.js';

const U = 32; // unidades por baldosa

const WARM_LIGHTS = [hex('#ffc46e'), hex('#ffd99a'), hex('#ffb85c'), hex('#ffe3b0'), hex('#9fb8ff')];

function n2(u, v, s) {
  return hash2(Math.floor(u), Math.floor(v), s);
}

// ───────────── Texturas de muro ─────────────

function wallTexture(kind, base, u, z, seed) {
  switch (kind) {
    case 'siding': {
      const row = z % 5;
      let c = base;
      if (row < 1) c = scale(base, 0.82);
      else if (row > 4) c = mix(base, [255, 255, 255], 0.12);
      return mix(c, scale(c, 0.92), n2(u / 3, z / 5, seed) * 0.6);
    }
    case 'brick': {
      const row = Math.floor(z / 4);
      const off = row % 2 ? 4.5 : 0;
      const bu = (u + off) % 9;
      if (z % 4 < 0.9 || bu < 0.9) return mix(base, [214, 205, 190], 0.55);
      const t = n2((u + off) / 9, row, seed);
      return mix(base, scale(base, 0.8), t * 0.5);
    }
    case 'panel': {
      const pu = u % 32;
      const pz = z % 30;
      if (pu < 0.9 || pz < 0.9) return scale(base, 0.86);
      return mix(base, scale(base, 0.95), n2(u / 32, z / 30, seed) * 0.8);
    }
    case 'stone': {
      const row = Math.floor(z / 8);
      const off = row % 2 ? 7 : 0;
      const bu = (u + off) % 14;
      if (z % 8 < 0.9 || bu < 0.9) return scale(base, 0.78);
      return mix(base, scale(base, 0.88), n2((u + off) / 14, row, seed));
    }
    default: {
      // estuco
      const nn = valueNoise(u / 7, z / 7, seed);
      return mix(base, scale(base, 0.92), nn * 0.7 + n2(u, z, seed) * 0.15);
    }
  }
}

function glassColor(glass, u, zl, wh) {
  // reflejo diagonal + sombra interior en la parte superior
  let c = glass;
  const ref = (u * 0.7 + zl) % 26;
  if (ref < 3) c = mix(c, [225, 238, 245], 0.55);
  else if (ref < 5) c = mix(c, [200, 220, 235], 0.25);
  if (zl > wh - 4) c = scale(c, 0.78);
  return c;
}

// ───────────── Configuración por tipo ─────────────

function configFor(obj) {
  const st = obj.style || {};
  const floors = obj.floors;
  const base = {
    wall: hex(st.wall || '#d8d2c4'),
    trim: hex(st.trim || '#f2efe6'),
    accent: hex(st.accent || '#355c7d'),
    glass: hex(st.glass || '#6f93ad'),
    awning: st.awning ? hex(st.awning) : null,
    doorCol: hex(st.door || '#6b4f3a'),
    floors,
    seed: obj.seed || 1,
    wallKind: 'plaster',
    windowKind: 'apartment',
    FH: 60,
    groundH: 60,
    storefront: false,
    roof: 'flat',
    doorKind: 'glass',
    litChance: 0.55,
    sign: obj.sign,
    signScale: 1,
    signOnRoof: false,
  };
  const r = (k) => hash2(obj.seed || 1, k, 7);
  switch (obj.type) {
    case 'house':
      Object.assign(base, {
        wallKind: r(1) > 0.45 ? 'siding' : 'plaster',
        windowKind: 'house',
        FH: 64,
        groundH: 64,
        roof: 'gable',
        doorKind: 'wood',
        roofCol: hex(st.roof || '#5b4a4f'),
        roofAxis: st.roofAxis || 'x',
        chimney: st.chimney,
        shutters: st.shutters,
        litChance: 0.5,
        garage: true,
      });
      break;
    case 'apartment':
      Object.assign(base, { wallKind: 'brick', windowKind: 'apartment', FH: 60, groundH: 66, balcony: st.balcony, tank: true, litChance: 0.6 });
      break;
    case 'office':
      Object.assign(base, { wallKind: 'panel', windowKind: 'curtain', FH: 56, groundH: 72, storefront: true, mech: true, antenna: true, litChance: 0.45, signOnRoof: true, signScale: 1 });
      break;
    case 'school':
      Object.assign(base, { wallKind: 'brick', windowKind: 'wide', FH: 64, groundH: 64, litChance: 0.2 });
      break;
    case 'hospital':
      Object.assign(base, { wallKind: 'panel', windowKind: 'band', FH: 60, groundH: 74, storefront: true, helipad: true, signOnRoof: true, signScale: 2, cross: true, litChance: 0.75 });
      break;
    case 'gym':
      Object.assign(base, { wallKind: 'panel', windowKind: 'band', FH: 62, groundH: 84, storefront: true, stripe: true, litChance: 0.8 });
      break;
    case 'supermarket':
      Object.assign(base, { wallKind: 'panel', windowKind: 'none', FH: 100, groundH: 100, storefront: true, signScale: 2, litChance: 1 });
      break;
    case 'mall':
      Object.assign(base, { wallKind: 'stone', windowKind: 'band', FH: 84, groundH: 92, storefront: true, signScale: 2, signOnRoof: true, skylights: true, atrium: true, litChance: 0.9 });
      break;
    case 'cinema':
      Object.assign(base, { wallKind: 'panel', windowKind: 'none', FH: 70, groundH: 80, storefront: true, marquee: true, signScale: 3, litChance: 1 });
      break;
    case 'hotel':
      Object.assign(base, { wallKind: 'plaster', windowKind: 'apartment', FH: 58, groundH: 74, storefront: true, balcony: st.balcony, signOnRoof: true, signScale: 2, tank: true, litChance: 0.65 });
      break;
    case 'bank':
      Object.assign(base, { wallKind: 'stone', windowKind: 'wide', FH: 62, groundH: 80, storefront: true, signScale: 1, litChance: 0.3 });
      break;
    case 'police':
      Object.assign(base, { wallKind: 'panel', windowKind: 'band', FH: 60, groundH: 70, stripe: true, signScale: 1, litChance: 0.85 });
      break;
    case 'library':
      Object.assign(base, { wallKind: 'brick', windowKind: 'wide', FH: 66, groundH: 70, signScale: 1, litChance: 0.4 });
      break;
    case 'market':
      Object.assign(base, { wallKind: 'brick', windowKind: 'none', FH: 92, groundH: 92, storefront: true, signScale: 2, litChance: 1 });
      break;
    case 'cafe':
    case 'restaurant':
    case 'clothing':
    case 'pharmacy':
    case 'bakery':
      Object.assign(base, { wallKind: obj.type === 'restaurant' ? 'brick' : 'plaster', windowKind: 'none', FH: 84, groundH: 84, storefront: true, litChance: 1, vent: obj.type !== 'clothing' });
      break;
    default:
      break;
  }
  base.H = base.floors <= 1 ? base.groundH : base.groundH + (base.floors - 1) * base.FH;
  if (obj.type === 'cinema') base.H = 150;
  return base;
}

// ───────────── Fachada ─────────────

function makeFacadeMaterial(obj, cfg, W, D) {
  const door = obj.door || {};
  const doorSide = door.side === 'PY' ? 'Y' : door.side === 'PX' ? 'X' : null;
  // u del centro de la puerta en la cara correspondiente
  let doorU = -999;
  if (doorSide === 'Y') doorU = (door.x - obj.x + 0.5) * U;
  if (doorSide === 'X') doorU = D - (door.y - obj.y + 0.5) * U;
  const doorHalf = cfg.doorKind === 'wood' ? 8 : 13;
  const doorH = cfg.doorKind === 'wood' ? 52 : 58;
  const H = cfg.H;
  const seed = cfg.seed;
  const litFor = (side, col, floor) => hash2(col * 7 + (side === 'X' ? 101 : 0), floor * 13 + seed, seed) < cfg.litChance;
  const lightFor = (side, col, floor) => WARM_LIGHTS[Math.floor(hash2(col, floor + (side === 'X' ? 50 : 0), seed + 9) * WARM_LIGHTS.length)];

  return (h) => {
    let side;
    let u;
    let len;
    if (h.face === 3) {
      side = 'Y';
      u = h.x;
      len = W;
    } else if (h.face === 1) {
      side = 'X';
      u = D - h.y;
      len = D;
    } else if (h.face === 5) {
      return roofTop(h, cfg, W, D);
    } else return scale(cfg.wall, 0.6);
    const z = h.z;

    // aristas verticales y cornisa
    if (u < 1.6 || u > len - 1.6) return mix(cfg.trim, cfg.wall, 0.35);
    if (z > H - 4) return z > H - 1.2 ? scale(cfg.trim, 0.85) : cfg.trim;
    if (z < 5) return { c: wallTexture('stone', scale(cfg.wall, 0.62), u, z, seed), ao: -0.05 };

    // Puerta
    if (side === doorSide && Math.abs(u - doorU) < doorHalf + 2 && z < doorH + 2) {
      const du = u - doorU;
      if (Math.abs(du) >= doorHalf || z >= doorH) return cfg.trim; // marco
      if (cfg.doorKind === 'wood') {
        if (Math.abs(du - 4.5) < 1 && Math.abs(z - 28) < 1.2) return [212, 175, 55];
        const panel = (Math.abs(du) > 1.2 && Math.abs(du) < 6.5 && ((z > 8 && z < 24) || (z > 30 && z < 46)));
        const base = cfg.doorCol;
        return panel ? scale(base, 0.85) : base;
      }
      // puerta de cristal doble
      if (Math.abs(du) < 1 || z > doorH - 3) return scale(cfg.trim, 0.55);
      if (Math.abs(Math.abs(du) - 3) < 0.7 && Math.abs(z - 30) < 4) return [200, 200, 205];
      return { c: glassColor(cfg.glass, u, z, doorH), e: scale(WARM_LIGHTS[1], 0.95) };
    }

    // Portón de garaje (casas)
    if (cfg.garage && side === doorSide && u > len - 34 && u < len - 5 && z < 50) {
      if (z > 46 || u < len - 32.5 || u > len - 6.5) return cfg.trim;
      if (z % 7 < 1) return scale(mix(cfg.trim, [140, 140, 140], 0.4), 0.85);
      return mix(cfg.trim, [190, 188, 182], 0.5);
    }

    const ground = z < cfg.groundH;
    if (ground && cfg.storefront) return storefront(h, cfg, side, u, z, len);

    // Pisos superiores
    const fz = ground ? z : z - cfg.groundH;
    const floor = ground ? 0 : 1 + Math.floor(fz / cfg.FH);
    const zl = ground ? z : fz % cfg.FH;
    const fh = ground ? cfg.groundH : cfg.FH;

    let wallC = wallTexture(cfg.wallKind, cfg.wall, u, z, seed);
    if (cfg.stripe && zl > fh - 10 && zl < fh - 5) wallC = cfg.accent;
    if (!ground && zl < 2.5 && cfg.windowKind !== 'curtain') wallC = mix(cfg.trim, wallC, 0.3);

    const win = windowAt(cfg, side, u, zl, fh, floor, len, litFor, lightFor);
    if (win) return win;
    return wallC;
  };
}

function storefront(h, cfg, side, u, z, len) {
  const gh = cfg.groundH;
  const wallC = wallTexture(cfg.wallKind, mix(cfg.wall, cfg.accent, 0.12), u, z, cfg.seed);
  if (z > gh - 16) return z > gh - 3 ? cfg.trim : wallC; // dintel
  if (z < 8) return scale(cfg.wall, 0.7);
  const pu = u % 32;
  if (pu < 3 || pu > 29.5) return mix(cfg.trim, wallC, 0.2); // pilares
  if (z < 10 || z > gh - 18) return scale(cfg.trim, 0.6); // marco
  const zl = z - 10;
  const wh = gh - 28;
  let c = glassColor(cfg.glass, u, zl, wh);
  // escaparate con artículos (siluetas coloridas en la parte inferior)
  const col = Math.floor(u / 32);
  if (zl < 16) {
    const r = hash2(Math.floor(u / 4), col, cfg.seed + 3);
    if (r > 0.45) c = mix(c, hex(['#e76f51', '#2a9d8f', '#e9c46a', '#f4a261', '#8d99ae'][Math.floor(r * 5) % 5]), 0.6);
  }
  const lit = WARM_LIGHTS[1];
  return { c, e: zl < 16 ? scale(lit, 0.8) : lit };
}

function windowAt(cfg, side, u, zl, fh, floor, len, litFor, lightFor) {
  const kind = cfg.windowKind;
  if (kind === 'none') return null;
  const col = Math.floor(u / 32);
  const lu = u - col * 32 - 16;
  let wHalf;
  let z0;
  let z1;
  switch (kind) {
    case 'house':
      wHalf = 7;
      z0 = 20;
      z1 = 48;
      break;
    case 'wide':
      wHalf = 12;
      z0 = 18;
      z1 = 46;
      break;
    case 'band':
      wHalf = 16.5;
      z0 = 18;
      z1 = fh - 14;
      break;
    case 'curtain':
      wHalf = 16.5;
      z0 = 3;
      z1 = fh;
      break;
    default:
      wHalf = 8;
      z0 = 16;
      z1 = 44;
  }
  // ventanas que no caben junto a las esquinas
  if (u < 6 || u > len - 6) return null;
  if (kind !== 'band' && kind !== 'curtain' && (col * 32 + 16 - wHalf < 4 || col * 32 + 16 + wHalf > len - 4)) return null;
  const inX = Math.abs(lu) < wHalf;
  // contraventanas
  if (cfg.shutters && kind === 'house' && Math.abs(lu) >= wHalf + 1 && Math.abs(lu) < wHalf + 5 && zl >= z0 && zl < z1) {
    return (Math.floor(zl) % 3 === 0 ? scale(cfg.doorCol, 0.8) : cfg.doorCol);
  }
  if (!inX || zl < z0 - 2 || zl >= z1 + 1.5) return null;
  // marco y alféizar
  if (zl < z0) return Math.abs(lu) < wHalf + 1 ? mix(cfg.trim, [255, 255, 255], 0.2) : null;
  if (zl >= z1) return cfg.trim;
  if (kind === 'band' || kind === 'curtain') {
    if (u % 16 < 1.4) return kind === 'curtain' ? scale(cfg.trim, 0.7) : scale(cfg.trim, 0.8);
  } else if (Math.abs(lu) > wHalf - 1.3) return cfg.trim;
  else if (Math.abs(lu) < 0.7 || Math.abs(zl - (z0 + z1) / 2) < 0.7) return mix(cfg.trim, [90, 90, 90], 0.3);
  const segCol = kind === 'curtain' || kind === 'band' ? Math.floor(u / 64) : col;
  const lit = litFor(side, segCol, floor);
  const gc = glassColor(cfg.glass, u, zl - z0, z1 - z0);
  if (!lit) return { c: gc, e: [14, 18, 32] };
  let L = lightFor(side, segCol, floor);
  // cortinas a los lados
  if (kind !== 'curtain' && kind !== 'band' && Math.abs(lu) > wHalf - 3.5) L = scale(L, 0.55);
  if (zl > z1 - 4) L = scale(L, 0.75);
  return { c: gc, e: L };
}

function roofTop(h, cfg, W, D) {
  const x = h.x;
  const y = h.y;
  if (cfg.helipad) {
    const cx = W * 0.62;
    const cy = D * 0.5;
    const r = Math.hypot(x - cx, (y - cy));
    if (r < 34 && r > 30) return [240, 240, 236];
    if (r < 30) {
      // letra H
      const lx = x - cx;
      const ly = y - cy;
      if ((Math.abs(lx) < 12 && Math.abs(lx) > 7 && Math.abs(ly) < 14) || (Math.abs(lx) < 12 && Math.abs(ly) < 2.5)) return [240, 240, 236];
      return [72, 86, 92];
    }
  }
  const nn = n2(x / 2, y / 2, 4);
  const base = [128, 128, 126];
  if (Math.floor(x / 32) % 2 === 0 && x % 32 < 1) return scale(base, 0.86);
  return mix(base, [148, 146, 140], nn);
}

// ───────────── Primitivas auxiliares ─────────────

/** Caja que sobresale de una cara visible. u0..u1 en coordenadas de la cara. */
function faceBox(side, W, D, u0, u1, z0, z1, out, mat, inset = 0) {
  if (side === 'Y') return P.box([u0, D - inset, z0], [u1, D + out, z1], mat);
  return P.box([W - inset, D - u1, z0], [W + out, D - u0, z1], mat);
}

function signMaterial(text, s, board, letter, glow, uStart) {
  const tw = textWidth(text, s);
  return (h) => {
    let u;
    let z;
    if (h.face === 3) u = h.x - h.prim.min[0];
    else if (h.face === 1) u = h.prim.max[1] - h.y;
    else return scale(board, 0.8);
    z = h.z;
    const top = h.prim.max[2];
    const height = top - h.prim.min[2];
    const pad = (height - GLYPH_H * s) / 2;
    const width = h.face === 3 ? h.prim.max[0] - h.prim.min[0] : h.prim.max[1] - h.prim.min[1];
    const tu = u - (width - tw) / 2;
    const tv = top - pad - z;
    if (u < 1.2 || u > width - 1.2 || z > top - 1.2 || z < h.prim.min[2] + 1.2) return scale(board, 0.7);
    if (textPixel(text, tu, tv, s)) return { c: letter, e: glow };
    return board;
  };
}

function gableRoof(cfg, W, D, prims) {
  const H = cfg.H;
  const axis = cfg.roofAxis;
  const span = axis === 'x' ? D : W; // perpendicular a la cumbrera
  const len = axis === 'x' ? W : D;
  const half = span / 2;
  const hr = Math.min(70, span * 0.42);
  const k = hr / half;
  const e = 8; // alero
  const o = 6; // vuelo en los hastiales
  const t = 4; // grosor
  const roofCol = cfg.roofCol;
  // Coordenadas: a = a lo largo de la cumbrera, c = perpendicular
  const mk = (a, c, z) => (axis === 'x' ? [a, c, z] : [c, a, z]);
  const nk = (na, nc, nz) => (axis === 'x' ? [na, nc, nz] : [nc, na, nz]);
  const cFront = H + hr + k * half; // k*c + z = cFront (vertiente delantera, c creciente)
  const cBack = H + hr - k * half; // z - k*c = cBack
  const roofMat = (front) => (h) => {
    const a = axis === 'x' ? h.x : h.y;
    const c = axis === 'x' ? h.y : h.x;
    const n = h.n;
    const isTop = front ? n[2] > 0.3 && (axis === 'x' ? n[1] : n[0]) > 0 : n[2] > 0.3;
    if (!isTop) return scale(roofCol, 0.55);
    const s = front ? c - half : half - c; // distancia desde la cumbrera
    if (s < 3) return mix(roofCol, [30, 30, 30], 0.35);
    const row = Math.floor(s / 5.5);
    const off = row % 2 ? 4 : 0;
    if (s % 5.5 < 1) return scale(roofCol, 0.72);
    if ((a + off) % 8 < 0.8) return scale(roofCol, 0.85);
    const tt = n2((a + off) / 8, row, 9);
    return mix(roofCol, scale(roofCol, 1.12), tt * 0.6);
  };
  // Hastial (muro triangular) — mismo material que la fachada para los extremos
  const gableMat = (h) => {
    const endFace = axis === 'x' ? h.face === 1 : h.face === 3;
    const c = axis === 'x' ? h.y : h.x;
    const z = h.z;
    if (!endFace) return scale(cfg.wall, 0.7);
    // ventanita del ático
    const top = H + hr - Math.abs(c - half) * k;
    if (Math.abs(c - half) < 6 && z > H + 12 && z < H + 26 && top - z > 6) {
      if (Math.abs(c - half) > 4.6 || z < H + 13.5 || z > H + 24.5) return cfg.trim;
      return { c: glassColor(cfg.glass, c, z - H, 14), e: hash2(cfg.seed, 3, 3) > 0.5 ? scale(WARM_LIGHTS[0], 0.8) : [10, 14, 30] };
    }
    return wallTexture(cfg.wallKind, cfg.wall, c, z, cfg.seed);
  };
  prims.push(
    P.convex(
      [
        { n: nk(0, k, 1), d: cFront },
        { n: nk(0, -k, 1), d: cBack },
        { n: nk(-1, 0, 0), d: 0 },
        { n: nk(1, 0, 0), d: len },
        { n: [0, 0, -1], d: -(H - 1) },
      ].map((p) => ({ n: p.n, d: p.d })),
      mk(0, 0, H - 1).map((v, i) => v),
      axis === 'x' ? [W, D, H + hr] : [W, D, H + hr],
      (h) => {
        // la cara de extremo visible es +X (eje x) o +Y (eje y)
        return gableMat(h);
      }
    )
  );
  // Corregir caras: convex usa índice de plano; mapeamos a "face" de caja equivalente
  const gable = prims[prims.length - 1];
  const origMat = gable.mat;
  gable.mat = (h) => {
    const idx = h.face;
    // plano 3 = extremo final (a = len): equivalente a cara +X (eje x) o +Y (eje y)
    const fake = { ...h, face: idx === 3 ? (axis === 'x' ? 1 : 3) : -1 };
    return origMat(fake);
  };
  // Faldones
  const thick = t * Math.sqrt(1 + k * k);
  prims.push(
    P.convex(
      [
        { n: nk(0, k, 1), d: cFront + thick },
        { n: nk(0, -k, -1), d: -cFront },
        { n: nk(0, 1, 0), d: span + e },
        { n: nk(0, -1, 0), d: -half },
        { n: nk(-1, 0, 0), d: o },
        { n: nk(1, 0, 0), d: len + o },
      ],
      axis === 'x' ? [-o, half, H - k * e - 1] : [half, -o, H - k * e - 1],
      axis === 'x' ? [len + o, span + e, H + hr + t + 1] : [span + e, len + o, H + hr + t + 1],
      roofMat(true)
    )
  );
  prims.push(
    P.convex(
      [
        { n: nk(0, -k, 1), d: cBack + thick },
        { n: nk(0, k, -1), d: -cBack },
        { n: nk(0, -1, 0), d: e },
        { n: nk(0, 1, 0), d: half },
        { n: nk(-1, 0, 0), d: o },
        { n: nk(1, 0, 0), d: len + o },
      ],
      axis === 'x' ? [-o, -e, H - k * e - 1] : [-e, -o, H - k * e - 1],
      axis === 'x' ? [len + o, half, H + hr + t + 1] : [half, len + o, H + hr + t + 1],
      roofMat(false)
    )
  );
  if (cfg.chimney) {
    const a0 = len * 0.68;
    const c0 = half * 0.45;
    const brick = hex('#8a4f3d');
    const mat = (h) => (h.z > H + hr + 12 ? [70, 62, 60] : wallTexture('brick', brick, axis === 'x' ? h.x + h.y : h.y + h.x, h.z, 3));
    prims.push(P.box(mk(a0, c0, H), mk(a0 + 11, c0 + 11, H + hr + 16), mat));
    if (axis !== 'x') {
      const last = prims[prims.length - 1];
      last.min = [c0, a0, H];
      last.max = [c0 + 11, a0 + 11, H + hr + 16];
    }
  }
}

function parapet(cfg, W, D, prims) {
  const H = cfg.H;
  const t = 3;
  const ph = 7;
  const mat = (h) => (h.face === 5 ? mix(cfg.trim, [255, 255, 255], 0.2) : h.z > H + ph - 2 ? cfg.trim : mix(cfg.wall, cfg.trim, 0.25));
  prims.push(P.box([0, 0, H], [W, t, H + ph], mat));
  prims.push(P.box([0, 0, H], [t, D, H + ph], mat));
  prims.push(P.box([0, D - t, H], [W, D, H + ph], mat));
  prims.push(P.box([W - t, 0, H], [W, D, H + ph], mat));
}

function acUnit(x, y, H, prims, s = 1) {
  const w = 14 * s;
  const d = 11 * s;
  const hgt = 10 * s;
  const mat = (h) => {
    if (h.face === 5) {
      const cx = x + w / 2;
      const cy = y + d / 2;
      const r = Math.hypot(h.x - cx, h.y - cy);
      if (r < 4 * s) return Math.floor(r * 2) % 2 ? [70, 72, 76] : [110, 112, 116];
      return [196, 198, 200];
    }
    if (Math.floor(h.z) % 2 === 0 && h.z > H + 2 && h.z < H + hgt - 2) return [150, 152, 156];
    return [186, 188, 190];
  };
  prims.push(P.box([x, y, H], [x + w, y + d, H + hgt], mat));
}

function rooftop(obj, cfg, W, D, prims) {
  const H = cfg.H;
  const r = (k) => hash2(cfg.seed, k, 31);
  parapet(cfg, W, D, prims);
  const nAC = cfg.helipad ? 2 : 1 + Math.floor(r(1) * 3);
  for (let i = 0; i < nAC; i++) {
    const x = 10 + r(10 + i) * (W - 40);
    const y = 8 + r(20 + i) * (D * 0.4);
    acUnit(x, y, H, prims, cfg.storefront && obj.floors === 1 ? 0.9 : 1);
  }
  if (cfg.tank) {
    const cx = W * 0.3;
    const cy = D * 0.3;
    const tankMat = (h) => (h.z > H + 34 ? [90, 96, 102] : Math.floor(h.z) % 6 === 0 ? [120, 124, 128] : [168, 172, 176]);
    prims.push(P.cylinder([cx, cy, H], [cx, cy, H + 36], 9, tankMat));
    // caseta de escalera
    prims.push(P.box([W * 0.55, D * 0.15, H], [W * 0.55 + 26, D * 0.15 + 22, H + 22], (h) => (h.face === 5 ? [140, 140, 138] : mix(cfg.wall, cfg.trim, 0.3))));
  }
  if (cfg.mech) {
    prims.push(P.box([W * 0.25, D * 0.25, H], [W * 0.75, D * 0.7, H + 18], (h) => (h.face === 5 ? [120, 124, 126] : Math.floor(h.z) % 3 === 0 ? [96, 100, 104] : [150, 154, 158])));
  }
  if (cfg.antenna) {
    prims.push(P.cylinder([W * 0.35, D * 0.35, H + 18], [W * 0.35, D * 0.35, H + 70], 1.2, [190, 60, 50]));
    prims.push(P.sphere([W * 0.35, D * 0.35, H + 71], 2, { c: [255, 80, 60], e: [255, 60, 40] }));
  }
  if (cfg.skylights) {
    for (let i = 0; i < 3; i++) {
      const x = W * (0.2 + i * 0.25);
      prims.push(P.box([x, D * 0.3, H], [x + 40, D * 0.65, H + 8], (h) => (h.face === 5 ? glassColor(cfg.glass, h.x, h.y / 2, 20) : [180, 182, 184])));
    }
  }
  if (cfg.vent) {
    prims.push(P.cylinder([W * 0.8, D * 0.3, H], [W * 0.8, D * 0.3, H + 20], 3.2, [160, 164, 170]));
    prims.push(P.cylinder([W * 0.8, D * 0.3, H + 20], [W * 0.8, D * 0.3, H + 23], 5, [120, 124, 130]));
  }
  if (r(9) > 0.6 && !cfg.helipad && obj.type !== 'house') {
    // paneles solares
    for (let i = 0; i < 3; i++) {
      const x = W * 0.55 + i * 16;
      if (x + 14 > W - 6) break;
      prims.push(
        P.convex(
          [
            { n: [0, 0.5, 1], d: H + 10 + 0.5 * (D * 0.75) },
            { n: [0, 0, -1], d: -H },
            { n: [-1, 0, 0], d: -x },
            { n: [1, 0, 0], d: x + 14 },
            { n: [0, -1, 0], d: -(D * 0.55) },
            { n: [0, 1, 0], d: D * 0.75 },
          ],
          [x, D * 0.55, H],
          [x + 14, D * 0.75, H + 30],
          (h) => (h.n[2] > 0.5 ? ((h.x % 7 < 0.8 || h.y % 6 < 0.8) ? [150, 170, 190] : [40, 62, 110]) : [120, 120, 124])
        )
      );
    }
  }
}

function facadeExtras(obj, cfg, W, D, prims) {
  const door = obj.door || {};
  const side = door.side === 'PY' ? 'Y' : door.side === 'PX' ? 'X' : null;
  const lenOf = (s) => (s === 'Y' ? W : D);
  let doorU = -1;
  if (side === 'Y') doorU = (door.x - obj.x + 0.5) * U;
  if (side === 'X') doorU = D - (door.y - obj.y + 0.5) * U;

  if (side && cfg.doorKind === 'wood') {
    // escalón y luz de porche
    prims.push(faceBox(side, W, D, doorU - 12, doorU + 12, 0, 3, 10, [178, 172, 162]));
    prims.push(faceBox(side, W, D, doorU + 12, doorU + 15, 40, 46, 2, { c: [255, 220, 150], e: [255, 200, 120] }));
    // tejadillo sobre la puerta
    prims.push(faceBox(side, W, D, doorU - 14, doorU + 14, 56, 59, 12, (h) => (h.face === 5 ? scale(cfg.roofCol || cfg.trim, 0.9) : cfg.trim)));
  }

  if (cfg.storefront && side) {
    const len = lenOf(side);
    const gh = cfg.groundH;
    if (cfg.awning) {
      const ext = 16;
      const drop = 9;
      const zt = gh - 22;
      const a0 = 6;
      const a1 = len - 6;
      const stripes = cfg.awning;
      const mat = (h) => {
        const uu = side === 'Y' ? h.x : D - h.y;
        if (h.n[2] < 0.2) return Math.floor(uu / 6) % 2 ? stripes : [244, 240, 230];
        return Math.floor(uu / 6) % 2 ? stripes : [244, 240, 230];
      };
      if (side === 'Y') {
        prims.push(
          P.convex(
            [
              { n: [0, drop, ext], d: drop * D + ext * zt },
              { n: [0, -drop, -ext], d: -(drop * D + ext * (zt - 3)) },
              { n: [-1, 0, 0], d: -a0 },
              { n: [1, 0, 0], d: a1 },
              { n: [0, -1, 0], d: -D },
              { n: [0, 1, 0], d: D + ext },
            ],
            [a0, D, zt - drop - 4],
            [a1, D + ext, zt + 1],
            mat
          )
        );
      } else {
        prims.push(
          P.convex(
            [
              { n: [drop, 0, ext], d: drop * W + ext * zt },
              { n: [-drop, 0, -ext], d: -(drop * W + ext * (zt - 3)) },
              { n: [0, -1, 0], d: -(D - a1) },
              { n: [0, 1, 0], d: D - a0 },
              { n: [-1, 0, 0], d: -W },
              { n: [1, 0, 0], d: W + ext },
            ],
            [W, D - a1, zt - drop - 4],
            [W + ext, D - a0, zt + 1],
            mat
          )
        );
      }
    }
    if (cfg.marquee) {
      // marquesina del cine con bombillas
      const m0 = doorU - 60;
      const m1 = doorU + 60;
      const z0 = gh - 6;
      const z1 = gh + 14;
      const mat = (h) => {
        const uu = side === 'Y' ? h.x : D - h.y;
        if (h.face === 5) return [60, 40, 70];
        const isFront = side === 'Y' ? h.face === 3 : h.face === 1;
        if (!isFront) return cfg.trim;
        const zz = h.z - z0;
        if ((zz < 3 || zz > 17) && Math.floor(uu / 4) % 2 === 0) return { c: [255, 236, 170], e: [255, 214, 120] };
        if (zz < 3 || zz > 17) return [90, 60, 40];
        const txt = 'ESTRENOS';
        const tw = textWidth(txt, 1);
        if (textPixel(txt, uu - (m0 + m1) / 2 + tw / 2, 14 - zz, 1)) return { c: [30, 20, 20], e: [20, 10, 10] };
        return { c: [250, 246, 230], e: [255, 246, 220] };
      };
      prims.push(faceBox(side, W, D, m0, m1, z0, z1, 18, mat));
      // carteles de películas
      for (const pu of [doorU - 80, doorU + 64]) {
        const pal = [hex('#e63946'), hex('#457b9d'), hex('#f4a261')];
        const pm = (h) => {
          const zz = h.z;
          const isFront = side === 'Y' ? h.face === 3 : h.face === 1;
          if (!isFront) return [40, 30, 30];
          const uu = (side === 'Y' ? h.x : D - h.y) - pu;
          if (uu < 1.5 || uu > 14.5 || zz < 13.5 || zz > 50.5) return { c: [240, 200, 80], e: [200, 150, 60] };
          const pi = Math.floor(hash2(Math.floor(pu), 1, 1) * 3);
          const c = mix(pal[pi], [20, 20, 30], (zz - 12) / 50);
          return { c, e: scale(c, 0.8) };
        };
        prims.push(faceBox(side, W, D, pu, pu + 16, 12, 52, 1.5, pm));
      }
    }
    if (cfg.atrium) {
      const a0 = doorU - 34;
      const a1 = doorU + 34;
      const mat = (h) => {
        const isFront = side === 'Y' ? h.face === 3 : h.face === 1;
        const uu = side === 'Y' ? h.x : D - h.y;
        if (h.face === 5) return glassColor(cfg.glass, h.x, h.y, 30);
        if (uu % 17 < 1.4 || h.z % 30 < 1.4) return scale(cfg.trim, 0.7);
        return { c: glassColor(cfg.glass, uu, h.z, 120), e: isFront ? scale(WARM_LIGHTS[1], 0.85) : scale(WARM_LIGHTS[1], 0.6) };
      };
      prims.push(faceBox(side, W, D, a0, a1, 0, cfg.H + 14, 14, mat));
    }
  }

  // Balcones
  if (cfg.balcony) {
    for (const s of ['Y', 'X']) {
      const len = lenOf(s);
      const cols = Math.floor(len / 32);
      for (let f = 1; f < cfg.floors; f++) {
        const zb = cfg.groundH + (f - 1) * cfg.FH;
        for (let c = 0; c < cols; c++) {
          if (hash2(c, f, cfg.seed + (s === 'Y' ? 3 : 4)) > 0.55) continue;
          const u0 = c * 32 + 4;
          const u1 = c * 32 + 28;
          if (u0 < 6 || u1 > len - 6) continue;
          prims.push(faceBox(s, W, D, u0, u1, zb + 4, zb + 7, 9, (h) => (h.face === 5 ? [190, 186, 178] : [150, 146, 140])));
          const rail = (h) => {
            const uu = s === 'Y' ? h.x : D - h.y;
            if (h.z > zb + 19) return [70, 72, 78];
            return Math.floor(uu) % 3 === 0 ? [70, 72, 78] : mix(cfg.glass, [230, 235, 240], 0.45);
          };
          if (s === 'Y') prims.push(P.box([u0, D + 7.5, zb + 7], [u1, D + 9, zb + 20], rail));
          else prims.push(P.box([W + 7.5, D - u1, zb + 7], [W + 9, D - u0, zb + 20], rail));
          // macetas
          if (hash2(c, f, 77) > 0.5) prims.push(P.sphere(s === 'Y' ? [u0 + 5, D + 5, zb + 10] : [W + 5, D - u0 - 5, zb + 10], 3.5, [88, 140, 70]));
        }
      }
    }
  }

  // Rótulo
  if (cfg.sign) {
    const s = cfg.signScale;
    const text = cfg.sign;
    const tw = textWidth(text, s);
    const bw = tw + 10 * s;
    const bh = GLYPH_H * s + 6 + s * 2;
    const board = cfg.accent;
    const letter = obj.type === 'hospital' ? [255, 255, 255] : cfg.trim;
    const glow = obj.type === 'cinema' ? [255, 210, 120] : scale(letter, 0.95);
    const sside = side || 'Y';
    const len = lenOf(sside);
    let c = side ? doorU : len / 2;
    c = Math.max(bw / 2 + 4, Math.min(len - bw / 2 - 4, c));
    const z0 = cfg.signOnRoof ? cfg.H + 5 : cfg.marquee ? cfg.groundH + 20 : cfg.awning ? cfg.groundH - 19 : Math.min(cfg.H - bh - 4, cfg.groundH - 4);
    const prim = faceBox(sside, W, D, c - bw / 2, c + bw / 2, z0, z0 + bh, cfg.signOnRoof ? 2 : 3, signMaterial(text, s, board, letter, glow));
    if (cfg.signOnRoof) {
      // retranquear sobre el pretil
      if (sside === 'Y') {
        prim.min[1] = D - 4;
        prim.max[1] = D - 1;
      } else {
        prim.min[0] = W - 4;
        prim.max[0] = W - 1;
      }
    }
    prims.push(prim);
  }

  if (cfg.cross) {
    // cruz roja del hospital en la otra cara
    const s2 = side === 'Y' ? 'X' : 'Y';
    const len = lenOf(s2);
    const cu = len / 2;
    const cz = cfg.H - 34;
    const mat = (h) => {
      const uu = (s2 === 'Y' ? h.x : D - h.y) - cu;
      const zz = h.z - cz;
      const onCross = (Math.abs(uu) < 4 && Math.abs(zz) < 12) || (Math.abs(uu) < 12 && Math.abs(zz) < 4);
      if (onCross) return { c: [205, 40, 40], e: [255, 70, 70] };
      return [245, 245, 245];
    };
    prims.push(faceBox(s2, W, D, cu - 15, cu + 15, cz - 15, cz + 15, 2, mat));
  }
}

/**
 * Construye el sprite de un edificio.
 * @returns {{canvas, glow, originX, originY}} originX/Y = píxel donde cae la esquina (x,y) de la huella.
 */
export function renderBuilding(obj) {
  const cfg = configFor(obj);
  const W = obj.w * U;
  const D = obj.d * U;
  const prims = [];
  prims.push(P.box([0, 0, 0], [W, D, cfg.H], makeFacadeMaterial(obj, cfg, W, D)));
  if (cfg.roof === 'gable') gableRoof(cfg, W, D, prims);
  else rooftop(obj, cfg, W, D, prims);
  facadeExtras(obj, cfg, W, D, prims);
  const res = renderPrims(prims, { emissive: true, outline: 'inner', innerDarken: 0.7, edgeDepth: 6, edgeDarken: 0.8, bands: 5 });
  res.height3d = cfg.H + (cfg.roof === 'gable' ? Math.min(70, (cfg.roofAxis === 'x' ? D : W) * 0.42) : 8);
  return res;
}

export function buildingHeight(obj) {
  const cfg = configFor(obj);
  return cfg.H + (cfg.roof === 'gable' ? Math.min(70, (cfg.roofAxis === 'x' ? obj.d * U : obj.w * U) * 0.42) : 8);
}

export { toHex };
