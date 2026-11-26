import { generateCity } from '@vida/shared';
import { renderBuilding } from '../src/art/buildingArt.js';
const out = document.getElementById('out');
const map = generateCity();
const zoom = Number(new URLSearchParams(location.search).get('z') || 1);
const seen = new Set();
for (const o of map.objects) {
  if (o.cat !== 'building') continue;
  const key = o.type + (o.type==='house'? o.id%3:'');
  if (seen.has(key)) continue; seen.add(key);
  const t = performance.now();
  const r = renderBuilding(o);
  console.log(o.type, (performance.now()-t).toFixed(0)+'ms', r.width, r.height);
  r.canvas.style.width = r.width*zoom+'px';
  out.appendChild(r.canvas);
}
window.__done = true;
