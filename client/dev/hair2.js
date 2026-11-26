import { renderCharacterFrame, defaultAppearance, HAIR_COLORS } from '../src/art/characterArt.js';
const out = document.getElementById('out');
for (const glasses of [false, true]) {
  const row = document.createElement('div');
  for (const col of HAIR_COLORS) { const ap = defaultAppearance(); ap.hair = { style: 'short', color: col }; ap.accessories.glasses = glasses; ap.skin = glasses ? '#b07650' : ap.skin;
    for (const d of [1, 5]) { const c = renderCharacterFrame(ap, d, 'idle', 0); c.style.width = 32*5+'px'; row.appendChild(c); } }
  out.appendChild(row);
}
