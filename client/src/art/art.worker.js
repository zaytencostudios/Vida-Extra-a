/**
 * Worker de generación de arte. Recibe peticiones y devuelve ImageBitmaps
 * transferibles para no bloquear el hilo principal.
 */
import { produce } from './produce.js';

const mk = (w, h) => new OffscreenCanvas(w, h);

self.onmessage = async (ev) => {
  const { id, kind, args } = ev.data;
  try {
    const res = produce(kind, args, mk);
    const bitmap = res.canvas.transferToImageBitmap ? res.canvas.transferToImageBitmap() : await createImageBitmap(res.canvas);
    let glowBitmap = null;
    if (res.glow && hasContent(res.glow)) glowBitmap = res.glow.transferToImageBitmap();
    const meta = { ...res };
    delete meta.canvas;
    delete meta.glow;
    const transfer = [bitmap];
    if (glowBitmap) transfer.push(glowBitmap);
    self.postMessage({ id, ok: true, bitmap, glowBitmap, meta }, transfer);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.stack ? err.stack : err) });
  }
};

function hasContent(canvas) {
  const ctx = canvas.getContext('2d');
  const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < d.length; i += 16) if (d[i] > 0) return true;
  return false;
}
