import { h, icon, modal, uiRoot } from './dom.js';
import { toast } from './Toast.js';
import { isTouch } from '../systems/Touch.js';
import { NEEDS, ITEMS, MAX_SLOTS, moodLabel, MOODS } from '@vida/shared';

const money = (v) => '§ ' + Math.round(v).toLocaleString('es');

/**
 * Menú de opciones contextual (al pulsar E junto a algo con varias acciones).
 * Teclas 1–9 para elegir, Esc para cerrar.
 */
export class ChoiceMenu {
  constructor() {
    this.el = null;
  }

  get isOpen() {
    return !!this.el;
  }

  open(title, options) {
    this.close();
    const list = h('div', { class: 'choice-list' });
    options.forEach((o, i) =>
      list.append(
        h(
          'button',
          {
            class: 'choice' + (o.disabled ? ' disabled' : '') + (o.danger ? ' danger' : ''),
            title: o.hint || '',
            onclick: () => this.pick(i),
          },
          h('span', { class: 'keycap small' }, String(i + 1)),
          h('span', { class: 'choice-label' }, o.label),
          o.right ? h('span', { class: 'choice-right' }, o.right) : null
        )
      )
    );
    this.options = options;
    this.el = h('div', { class: 'choice-menu panel' }, h('div', { class: 'choice-title' }, title, h('button', { class: 'icon-btn small', title: 'Cerrar (Esc)', onclick: () => this.close() }, icon('close', 16))), list);
    uiRoot().append(this.el);
    this.onKey = (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      } else if (/^Digit[1-9]$/.test(e.code)) {
        e.preventDefault();
        this.pick(Number(e.code.slice(5)) - 1);
      }
    };
    setTimeout(() => window.addEventListener('keydown', this.onKey, true), 0);
  }

  pick(i) {
    const o = this.options?.[i];
    if (!o) return;
    if (o.disabled) {
      if (o.hint) toast(o.hint, 'info', 2600);
      return;
    }
    this.close();
    o.run();
  }

  close() {
    if (!this.el) return;
    window.removeEventListener('keydown', this.onKey, true);
    this.el.remove();
    this.el = null;
  }
}

/** Panel mientras dura una actividad (dormir, ducharse, ver la tele…). */
export class ActivityOverlay {
  constructor({ title, sub, onStop, stopLabel = 'Parar' }) {
    this.bar = h('i');
    this.info = h('div', { class: 'muted' });
    this.el = h(
      'div',
      { class: 'work-overlay activity panel' },
      h('div', { class: 'wo-head' }, icon('star', 20), h('div', {}, h('div', { class: 'wo-title' }, title), sub ? h('div', { class: 'muted' }, sub) : null)),
      h('div', { class: 'bar' }, this.bar),
      h('div', { class: 'wo-row' }, this.info),
      onStop ? h('button', { class: 'btn ghost', onclick: onStop }, stopLabel) : null
    );
    uiRoot().append(this.el);
  }

  update(frac, text) {
    this.bar.style.width = Math.min(100, frac * 100) + '%';
    if (this.info.textContent !== text) this.info.textContent = text;
  }

  close() {
    this.el.remove();
  }
}

/** Barras de necesidades y estado de ánimo (esquina inferior izquierda). */
export class NeedsWidget {
  constructor(onOpen) {
    this.rows = {};
    const list = h('div', { class: 'needs-list' });
    for (const n of NEEDS) {
      const fill = h('i', { style: { background: n.color } });
      const row = h('div', { class: 'need', title: n.label }, h('span', { class: 'need-label' }, n.label), h('div', { class: 'need-bar' }, fill));
      this.rows[n.id] = { row, fill };
      list.append(row);
    }
    this.moodEl = h('div', { class: 'mood' });
    this.toggle = h('button', { class: 'needs-toggle', title: 'Mostrar u ocultar necesidades' }, icon('heart', 14));
    this.el = h('div', { class: 'needs panel compact' }, h('div', { class: 'needs-head' }, this.moodEl, this.toggle), list);
    // en celulares en horizontal empieza plegado (sólo el ánimo) para no tapar el joystick
    let collapsed = isTouch() && window.innerHeight < 500;
    try {
      const saved = localStorage.getItem('ve.needs.collapsed');
      if (saved !== null) collapsed = saved === '1';
    } catch {}
    this.el.classList.toggle('collapsed', collapsed);
    this.toggle.addEventListener('click', () => {
      collapsed = !collapsed;
      this.el.classList.toggle('collapsed', collapsed);
      try {
        localStorage.setItem('ve.needs.collapsed', collapsed ? '1' : '0');
      } catch {}
    });
    this.moodEl.addEventListener('click', () => onOpen?.());
  }

  update(needs, mood, gender) {
    for (const n of NEEDS) {
      const v = needs[n.id];
      const r = this.rows[n.id];
      r.fill.style.width = v + '%';
      r.row.classList.toggle('low', v < 25);
    }
    const M = MOODS[mood];
    const txt = moodLabel(mood, gender);
    if (this.moodEl.textContent !== txt) {
      this.moodEl.textContent = txt;
      this.moodEl.dataset.tone = M?.tone || 'ok';
    }
  }
}

/** Inventario: usar comida, bebida, medicina y libros; tirar objetos. */
export function openInventory(life, { onUse, onDrop } = {}) {
  const m = modal('Inventario', { medium: true });
  const render = () => {
    m.body.innerHTML = '';
    const inv = life.inventory;
    m.body.append(h('p', { class: 'muted small' }, `${inv.length}/${MAX_SLOTS} huecos · compra en tiendas, kioscos, máquinas o desde el teléfono (Tienda en línea). Los regalos se dan hablando con un vecino.`));
    if (!inv.length) {
      m.body.append(h('div', { class: 'empty' }, h('p', {}, 'Tu inventario está vacío.')));
      return;
    }
    const grid = h('div', { class: 'inv-grid' });
    inv.forEach((slot) => {
      const it = ITEMS[slot.id];
      const eff = Object.entries(it.effects || {})
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `+${v} ${NEEDS.find((n) => n.id === k)?.label.toLowerCase()}`)
        .join(' · ');
      grid.append(
        h(
          'div',
          { class: 'inv-item cat-' + it.cat },
          h('div', { class: 'inv-qty' }, '×' + slot.qty),
          h('div', { class: 'inv-name' }, it.name),
          h('div', { class: 'muted small' }, it.gift ? 'Regalo' + (it.romantic ? ' romántico' : '') : it.ring ? 'Para pedir matrimonio' : eff),
          h(
            'div',
            { class: 'row-end' },
            h('button', { class: 'btn small ghost', title: 'Tirar uno', onclick: () => (onDrop?.(slot.id), render()) }, icon('trash', 14)),
            it.effects ? h('button', { class: 'btn small primary', onclick: () => (onUse?.(slot.id), m.close()) }, it.cat === 'bebida' ? 'Beber' : it.cat === 'comida' ? 'Comer' : it.cat === 'ocio' ? 'Leer' : 'Usar') : null
          )
        )
      );
    });
    m.body.append(grid);
  };
  render();
  return m;
}

/** Ventana de tienda genérica: lista de objetos con precio, «Comprar» y «Comer aquí». */
export function openShop({ title, items, cash, onBuy, onEat, extra }) {
  const m = modal(title, { medium: true });
  const render = () => {
    m.body.innerHTML = '';
    m.body.append(h('div', { class: 'shop-cash' }, 'Tu dinero: ', h('b', {}, money(cash()))));
    const list = h('div', { class: 'shop-list' });
    for (const id of items) {
      const it = ITEMS[id];
      const eff = Object.entries(it.effects || {})
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `+${v} ${NEEDS.find((n) => n.id === k)?.label.toLowerCase()}`)
        .join(' · ');
      const poor = cash() < it.price;
      list.append(
        h(
          'div',
          { class: 'shop-row' },
          h('div', { class: 'shop-info' }, h('b', {}, it.name), h('span', { class: 'muted small' }, it.gift ? `Regalo (+${it.gift} amistad)` : it.ring ? 'Para pedir matrimonio' : eff)),
          h('span', { class: 'shop-price' }, money(it.price)),
          onEat && (it.cat === 'comida' || it.cat === 'bebida')
            ? h('button', { class: 'btn small', disabled: poor, onclick: () => (onEat(id), m.close()) }, it.cat === 'bebida' ? 'Tomar aquí' : 'Comer aquí')
            : null,
          h('button', { class: 'btn small primary', disabled: poor, onclick: () => (onBuy(id), render()) }, 'Comprar')
        )
      );
    }
    m.body.append(list);
    if (extra) m.body.append(extra(m));
  };
  render();
  return m;
}
