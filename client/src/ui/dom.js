/** Utilidades DOM mínimas para la interfaz (sin frameworks). */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const uiRoot = () => document.getElementById('ui');

const P = {
  play: '<path d="M8 5l11 7-11 7z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3.2 3 13.8 0 17M12 3.5c-3 3.2-3 13.8 0 17"/>',
  join: '<path d="M14 4h5v16h-5M10 8l4 4-4 4M14 12H4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1.2-4 4-6 7.5-6s6.3 2 7.5 6"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3L5.5 5.5"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6.5a3 3 0 016 0V8"/>',
  hammer: '<path d="M14 4l6 6-2 2-6-6zM12 6l-8.5 8.5a1.8 1.8 0 002.5 2.5L14.5 8.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0112 7.6 4.2 4.2 0 0119.5 10c0 5.4-7.5 10-7.5 10z"/>',
  phone: '<rect x="7" y="2.8" width="10" height="18.4" rx="2"/><path d="M11 17.5h2"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  map: '<path d="M3.5 6l5.5-2 6 2 5.5-2v14l-5.5 2-6-2-5.5 2z"/><path d="M9 4v14M15 6v14"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 019.5 5a7.5 7.5 0 109.5 9.5z"/>',
  cloud: '<path d="M7 18h10a4 4 0 00.5-8 5.5 5.5 0 00-10.7 1.5A3.3 3.3 0 007 18z"/>',
  rain: '<path d="M7 15h10a4 4 0 00.5-8 5.5 5.5 0 00-10.7 1.5A3.3 3.3 0 007 15z"/><path d="M9 18l-1 2.5M13 18l-1 2.5M17 18l-1 2.5"/>',
  storm: '<path d="M7 14h10a4 4 0 00.5-8 5.5 5.5 0 00-10.7 1.5A3.3 3.3 0 007 14z"/><path d="M12.5 14l-2 4h3l-2 4"/>',
  fog: '<path d="M4 9h16M6 13h14M4 17h12"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>',
  rotate: '<path d="M19 12a7 7 0 11-2.1-5"/><path d="M19 4v4h-4"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  door: '<path d="M6 3.5h12v17H6z"/><path d="M14.5 12h.01"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10"/>',
  briefcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5.5h6v2M3.5 12.5h17"/>',
  siren: '<path d="M7 18v-6a5 5 0 0110 0v6M5 18h14v2.5H5zM12 3v2M4.2 6.2l1.4 1.4M19.8 6.2l-1.4 1.4"/>',
  target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  mute: '<path d="M9 18V5l11-2v8"/><circle cx="6.5" cy="18" r="2.5"/><path d="M15 15l6 6M21 15l-6 6"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>',
};

export function icon(name, size = 20) {
  const span = document.createElement('span');
  span.className = 'icon';
  span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
  return span;
}

/** Crea un panel modal centrado. Devuelve { el, body, close }. */
export function modal(title, { wide = false, medium = false, xwide = false, onClose } = {}) {
  const backdrop = h('div', { class: 'modal-backdrop' });
  const body = h('div', { class: 'modal-body' });
  const close = () => {
    backdrop.classList.add('closing');
    setTimeout(() => {
      backdrop.remove();
      window.dispatchEvent(new Event('ve:modal-closed'));
    }, 160);
    onClose?.();
  };
  const panel = h(
    'div',
    { class: 'panel modal' + (xwide ? ' wide xwide' : wide ? ' wide' : medium ? ' medium' : ''), role: 'dialog', 'aria-label': title },
    h('header', { class: 'modal-head' }, h('h2', {}, title), h('button', { class: 'icon-btn', title: 'Cerrar', onclick: close }, icon('close'))),
    body
  );
  backdrop.append(panel);
  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) close();
  });
  uiRoot().append(backdrop);
  return { el: backdrop, body, close };
}
