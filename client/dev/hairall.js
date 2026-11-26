import { renderCharacterFrame, defaultAppearance, HAIR_COLORS } from '../src/art/characterArt.js';
import { hairsFor } from '../src/art/hairStyles.js';
const out = document.getElementById('out');
const g = new URLSearchParams(location.search).get('g') || 'mujer';
const list = hairsFor(g);
const t = document.createElement('div'); t.textContent = g + ' ' + list.length; t.style.font='16px sans-serif'; out.appendChild(t);
list.forEach((e, i) => {
  const ap = defaultAppearance(); ap.gender = g; ap.hair = { style: e.id, color: HAIR_COLORS[(i*3) % HAIR_COLORS.length] };
  if (g === 'hombre') { ap.top.style = 'shirt'; ap.bottom.style = 'jeans'; }
  for (const d of [1, 7, 5]) { const c = renderCharacterFrame(ap, d, 'idle', 0); c.style.width = 32*3+'px'; out.appendChild(c); }
  const s = document.createElement('span'); s.textContent = ' '; s.style.display='inline-block'; s.style.width='14px'; out.appendChild(s);
});
