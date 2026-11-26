import { renderCharacterFrame, defaultAppearance, HAIR_STYLES, HAIR_COLORS } from '../src/art/characterArt.js';
const out = document.getElementById('out');
const z = 5;
HAIR_STYLES.forEach((st, i) => {
  const row = document.createElement('div');
  const lab = document.createElement('span'); lab.textContent = st; lab.style.cssText='display:inline-block;width:90px;font:14px sans-serif';
  row.appendChild(lab);
  const ap = defaultAppearance(); ap.hair = { style: st, color: HAIR_COLORS[i % HAIR_COLORS.length] };
  for (const d of [1,0,7,6,5]) { const c = renderCharacterFrame(ap, d, 'idle', 0); c.style.width = 32*z+'px'; row.appendChild(c); }
  out.appendChild(row);
});
