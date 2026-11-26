import { renderCharacterFrame, defaultAppearance, randomAppearance } from '../src/art/characterArt.js';
const out = document.getElementById('out');
const z = 6;
const ref = new Image(); ref.src = '/dev/ref.png'; ref.style.width = 25*z+'px'; ref.style.imageRendering='pixelated'; out.appendChild(ref);
const aps = [defaultAppearance(), ...[1,2,3,4].map(randomAppearance)];
for (const ap of aps) {
  const row = document.createElement('div');
  for (let d = 0; d < 8; d++) { const c = renderCharacterFrame(ap, d, 'idle', 0); c.style.width = 32*z+'px'; row.appendChild(c); }
  out.appendChild(row);
}
const row = document.createElement('div');
const ap = defaultAppearance();
for (const [a,f,d] of [['walk',1,1],['walk',3,1],['walk',1,7],['walk',3,7],['run',1,0],['sit',0,1],['sit',0,7],['wave',0,1],['dance',0,1],['dance',2,6],['talk',1,1],['idle',2,1]]) { const c = renderCharacterFrame(ap, d, a, f/ (a==='sit'?1:a==='walk'||a==='run'||a==='dance'?8:4)); c.style.width = 32*z+'px'; row.appendChild(c); }
out.appendChild(row);
