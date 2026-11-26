import { h, modal, icon } from './dom.js';
import {
  renderCharacterFrame,
  randomAppearance,
  SKIN_TONES,
  HAIR_COLORS,
  EYE_COLORS,
  PATTERNS,
  ACCESSORIES,
  CLOTH_COLORS,
  normalizeAppearance,
  ANIMS,
  FRAME_W,
  FRAME_H,
  ORIGIN_Y,
} from '../art/characterArt.js';
import { loadCharacter, saveCharacter, ownsClothing } from '../systems/SaveSystem.js';
import { hairsFor, hairName } from '../art/hairStyles.js';
import { clothingFor } from '../art/wardrobe.js';
import { toast } from './Toast.js';

const LABELS = {
  mujer: 'Mujer',
  hombre: 'Hombre',
  short: 'Corto',
  bob: 'Melena corta',
  buzz: 'Rapado',
  long: 'Largo',
  ponytail: 'Coleta',
  twintails: 'Dos coletas',
  bun: 'Moño',
  curly: 'Rizado',
  spiky: 'De punta',
  bald: 'Calvo',
  tshirt: 'Camiseta',
  longsleeve: 'Manga larga',
  tank: 'Tirantes',
  polo: 'Polo',
  shirt: 'Camisa',
  sweater: 'Suéter',
  hoodie: 'Sudadera',
  jacket: 'Chaqueta',
  coat: 'Abrigo',
  dress: 'Vestido',
  solid: 'Liso',
  stripes: 'Rayas',
  dots: 'Lunares',
  plaid: 'Cuadros',
  jeans: 'Vaqueros',
  pants: 'Pantalón',
  shorts: 'Bermudas',
  skirt: 'Falda',
  leggings: 'Mallas',
  overalls: 'Peto',
  sneakers: 'Tenis',
  boots: 'Botas',
  formal: 'Formales',
  sandals: 'Sandalias',
  glasses: 'Gafas',
  hat: 'Gorra',
  beanie: 'Gorro de lana',
  bow: 'Lazo',
  headphones: 'Audífonos',
  backpack: 'Mochila',
  scarf: 'Bufanda',
};

/**
 * Editor de personaje con vista previa animada en las 8 direcciones.
 * Guarda localmente; en la fase 3 se sincronizará con la cuenta del jugador.
 */
export function openCharacterEditor(onSaved) {
  let ap = normalizeAppearance(structuredClone(loadCharacter()));
  let dir = 2;
  let anim = 'walk';
  let frames = [];
  let fi = 0;
  let timer = null;
  const m = modal('Personalizar personaje', {
    wide: true,
    onClose: () => clearInterval(timer),
  });

  const canvas = h('canvas', { width: FRAME_W * 6, height: FRAME_H * 6, class: 'preview-canvas' });
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const rebuild = () => {
    const n = ANIMS[anim].frames;
    frames = Array.from({ length: n }, (_, f) => renderCharacterFrame(ap, dir, anim, f / n));
    fi = 0;
    clearInterval(timer);
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(10,14,30,0.25)';
      ctx.beginPath();
      ctx.ellipse(canvas.width / 2, ORIGIN_Y * 6, 40, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(frames[fi % frames.length], 0, 0, canvas.width, canvas.height);
      fi++;
    };
    draw();
    timer = setInterval(draw, 1000 / ANIMS[anim].fps);
  };

  const nameFirst = h('input', { class: 'input', maxlength: 18, value: ap.firstName || '' });
  const nameLast = h('input', { class: 'input', maxlength: 18, value: ap.lastName || '' });
  nameFirst.addEventListener('input', () => (ap.firstName = nameFirst.value.trim()));
  nameLast.addEventListener('input', () => (ap.lastName = nameLast.value.trim()));

  const controls = h('div', { class: 'editor-controls' });

  const swatches = (list, get, set) => {
    const row = h('div', { class: 'swatches' });
    for (const c of list) {
      const b = h('button', { class: 'swatch' + (get() === c ? ' active' : ''), style: { background: c }, title: c });
      b.addEventListener('click', () => {
        set(c);
        row.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
        b.classList.add('active');
        rebuild();
      });
      row.append(b);
    }
    return row;
  };
  const choices = (list, get, set) => {
    const row = h('div', { class: 'chips' });
    for (const v of list) {
      const b = h('button', { class: 'chip' + (get() === v ? ' active' : '') }, LABELS[v] || v);
      b.addEventListener('click', () => {
        set(v);
        row.querySelectorAll('.chip').forEach((s) => s.classList.remove('active'));
        b.classList.add('active');
        rebuild();
      });
      row.append(b);
    }
    return row;
  };
  const slider = (label, min, max, get, set) => {
    const inp = h('input', { type: 'range', min, max, step: 0.01, value: get() });
    inp.addEventListener('input', () => {
      set(Number(inp.value));
      rebuild();
    });
    return h('div', { class: 'slider-row' }, h('span', {}, label), inp);
  };
  const toggle = (label, get, set) => {
    const inp = h('input', { type: 'checkbox' });
    inp.checked = !!get();
    inp.addEventListener('change', () => {
      set(inp.checked);
      rebuild();
    });
    return h('label', { class: 'check' }, inp, label);
  };
  /** Prendas: las que no posees aparecen bloqueadas con su precio. */
  const clothing = (slot, get, set) => {
    const row = h('div', { class: 'chips' });
    for (const item of clothingFor(slot)) {
      const owned = ownsClothing(item.id);
      const b = h(
        'button',
        { class: 'chip' + (get() === item.style ? ' active' : '') + (owned ? '' : ' locked'), title: owned ? item.name : `${item.name} · § ${item.price} en Moda Urbana` },
        owned ? null : icon('lock', 12),
        item.name,
        owned ? null : h('span', { class: 'price' }, `§${item.price}`)
      );
      b.addEventListener('click', () => {
        if (!owned) {
          toast(`«${item.name}» se compra en las tiendas de ropa de la ciudad por § ${item.price}. Cómprala allí y cámbiate en el probador.`, 'info', 3600);
          return;
        }
        set(item.style);
        row.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
        b.classList.add('active');
        rebuild();
      });
      row.append(b);
    }
    return row;
  };

  /** Cuadrícula de peinados con miniaturas, filtrada por género. */
  const hairGrid = () => {
    const grid = h('div', { class: 'hair-grid' });
    const list = hairsFor(ap.gender);
    for (const e of list) {
      const thumb = h('canvas', { width: 22, height: 22 });
      const look = { ...ap, hair: { ...ap.hair, style: e.id }, accessories: { ...ap.accessories, hat: false, beanie: false } };
      const fr = renderCharacterFrame(look, 1, 'idle', 0);
      thumb.getContext('2d').drawImage(fr, 5, 3, 22, 22, 0, 0, 22, 22);
      const b = h('button', { class: 'hair-opt' + (ap.hair.style === e.id ? ' active' : ''), title: e.name, 'aria-label': e.name }, thumb);
      b.addEventListener('click', () => {
        ap.hair.style = e.id;
        grid.querySelectorAll('.hair-opt').forEach((c) => c.classList.remove('active'));
        b.classList.add('active');
        hairLabel.textContent = e.name;
        rebuild();
      });
      grid.append(b);
    }
    return grid;
  };
  const hairLabel = h('div', { class: 'sub-label' }, '');

  const section = (title, ...els) => h('section', { class: 'ed-section' }, h('h4', {}, title), ...els);

  const buildControls = () => {
    controls.innerHTML = '';
    nameFirst.value = ap.firstName || '';
    nameLast.value = ap.lastName || '';
    controls.append(
      section('Identidad', h('div', { class: 'two' }, h('label', { class: 'field' }, 'Nombre', nameFirst), h('label', { class: 'field' }, 'Apellido', nameLast))),
      section(
        'Cuerpo',
        slider('Altura', 0.9, 1.08, () => ap.body.height, (v) => (ap.body.height = v)),
        slider('Complexión', 0.85, 1.2, () => ap.body.build, (v) => (ap.body.build = v)),
        slider('Silueta', 0, 1, () => ap.body.shape, (v) => (ap.body.shape = v))
      ),
      section(
        'Género',
        choices(['mujer', 'hombre'], () => ap.gender, (v) => {
          ap.gender = v;
          const list = hairsFor(v);
          if (!list.some((e) => e.id === ap.hair.style)) ap.hair.style = list[0].id;
          ap.body.shape = v === 'mujer' ? Math.max(ap.body.shape, 0.65) : Math.min(ap.body.shape, 0.35);
          buildControls();
        })
      ),
      section('Tono de piel', swatches(SKIN_TONES, () => ap.skin, (v) => (ap.skin = v))),
      section(`Peinado (${hairsFor(ap.gender).length} estilos)`, (hairLabel.textContent = hairName(ap.hair.style), hairLabel), hairGrid(), h('div', { class: 'sub-label' }, 'Color de pelo'), swatches(HAIR_COLORS, () => ap.hair.color, (v) => ((ap.hair.color = v), buildControls()))),
      section('Ojos', swatches(EYE_COLORS, () => ap.eyes, (v) => (ap.eyes = v))),
      section(
        'Ropa superior',
        clothing('top', () => ap.top.style, (v) => (ap.top.style = v)),
        swatches(CLOTH_COLORS, () => ap.top.color, (v) => (ap.top.color = v)),
        h('div', { class: 'sub-label' }, 'Estampado'),
        choices(PATTERNS, () => ap.top.pattern, (v) => (ap.top.pattern = v)),
        h('div', { class: 'sub-label' }, 'Color secundario (estampado, interior de chaquetas)'),
        swatches(CLOTH_COLORS, () => ap.top.second, (v) => ((ap.top.second = v), (ap.top.inner = v)))
      ),
      section('Ropa inferior', clothing('bottom', () => ap.bottom.style, (v) => (ap.bottom.style = v)), swatches(['#4f6fa0', '#2b2d42', '#6b705c', '#d6ccc2', '#264653', '#7f5539', '#a9dbe0', '#e8504f', '#e58fb0', '#f7f1e3'], () => ap.bottom.color, (v) => (ap.bottom.color = v))),
      section('Calzado', clothing('shoes', () => ap.shoes.style, (v) => (ap.shoes.style = v)), swatches(['#f7f1e3', '#2b2b33', '#7f5539', '#e8504f', '#4f86c6', '#f2c94c', '#e58fb0'], () => ap.shoes.color, (v) => (ap.shoes.color = v))),
      section(
        'Accesorios',
        h('div', { class: 'chips' }, ...ACCESSORIES.map((k) => toggle(LABELS[k], () => ap.accessories[k], (v) => {
          ap.accessories[k] = v;
          if (v && k === 'hat') ap.accessories.beanie = false;
          if (v && k === 'beanie') ap.accessories.hat = false;
          if (k === 'hat' || k === 'beanie') buildControls();
        }))),
        h('div', { class: 'sub-label' }, 'Color de accesorios'),
        swatches(CLOTH_COLORS, () => ap.accessories.color, (v) => (ap.accessories.color = v))
      )
    );
  };

  const animSel = h('div', { class: 'chips center' });
  for (const [a, label] of [
    ['idle', 'Reposo'],
    ['walk', 'Caminar'],
    ['run', 'Correr'],
    ['wave', 'Saludar'],
    ['dance', 'Bailar'],
    ['sit', 'Sentado'],
  ]) {
    const b = h('button', { class: 'chip' + (a === anim ? ' active' : '') }, label);
    b.addEventListener('click', () => {
      anim = a;
      animSel.querySelectorAll('.chip').forEach((s) => s.classList.remove('active'));
      b.classList.add('active');
      rebuild();
    });
    animSel.append(b);
  }

  const preview = h(
    'div',
    { class: 'editor-preview' },
    canvas,
    h(
      'div',
      { class: 'row-center' },
      h('button', { class: 'icon-btn', title: 'Girar', onclick: () => ((dir = (dir + 7) % 8), rebuild()) }, icon('back')),
      h('span', { class: 'muted' }, 'Girar'),
      h('button', { class: 'icon-btn flip', title: 'Girar', onclick: () => ((dir = (dir + 1) % 8), rebuild()) }, icon('back'))
    ),
    animSel,
    h(
      'div',
      { class: 'row-center' },
      h(
        'button',
        {
          class: 'btn ghost',
          onclick: () => {
            const r = randomAppearance(Math.floor(Math.random() * 1e6));
            ap = normalizeAppearance({ ...r, firstName: ap.firstName || r.firstName, lastName: ap.lastName || r.lastName });
            // el aleatorio sólo usa prendas que ya posees
            if (!ownsClothing('top:' + ap.top.style)) ap.top.style = 'tshirt';
            if (!ownsClothing('bottom:' + ap.bottom.style)) ap.bottom.style = ap.gender === 'mujer' ? 'skirt' : 'jeans';
            if (!ownsClothing('shoes:' + ap.shoes.style)) ap.shoes.style = 'sneakers';
            buildControls();
            rebuild();
          },
        },
        icon('dice'),
        'Aleatorio'
      ),
      h(
        'button',
        {
          class: 'btn primary',
          onclick: () => {
            ap.firstName = ap.firstName || 'Sin nombre';
            saveCharacter(ap);
            m.close();
            onSaved?.(ap);
          },
        },
        'Guardar'
      )
    )
  );

  m.body.append(h('div', { class: 'editor' }, preview, controls));
  buildControls();
  rebuild();
  return m;
}
