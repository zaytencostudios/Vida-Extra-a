/** Lógica de generación compartida por el worker y el modo de respaldo en el hilo principal. */
import { renderBuilding } from './buildingArt.js';
import { renderTree, renderProp, renderVehicle } from './propArt.js';
import { renderCharacterSheet } from './characterArt.js';

export function produce(kind, args, mk) {
  let res;
    switch (kind) {
      case 'building':
        res = renderBuilding(args.obj);
        break;
      case 'tree':
        res = renderTree(args.type, args.scale, args.seed);
        break;
      case 'prop':
        res = renderProp(args.obj);
        break;
      case 'vehicle': {
        // Las 8 direcciones en una sola tira
        const frames = [];
        for (let d = 0; d < 8; d++) frames.push(renderVehicle(args.model, args.color, d));
        const fw = Math.max(...frames.map((f) => f.width));
        const fh = Math.max(...frames.map((f) => f.height));
        const ox = Math.max(...frames.map((f) => f.originX));
        const oy = Math.max(...frames.map((f) => f.originY));
        const fwFull = Math.max(fw, ox + Math.max(...frames.map((f) => f.width - f.originX)));
        const fhFull = Math.max(fh, oy + Math.max(...frames.map((f) => f.height - f.originY)));
        const canvas = mk(fwFull * 8, fhFull);
        const glow = mk(fwFull * 8, fhFull);
        frames.forEach((f, d) => {
          canvas.getContext('2d').drawImage(f.canvas, d * fwFull + ox - f.originX, oy - f.originY);
          if (f.glow) glow.getContext('2d').drawImage(f.glow, d * fwFull + ox - f.originX, oy - f.originY);
        });
        res = { canvas, glow, originX: ox, originY: oy, frameW: fwFull, frameH: fhFull };
        break;
      }
      case 'character': {
        const sheet = renderCharacterSheet(args.appearance, args.anims, mk);
        res = { canvas: sheet.canvas, layout: sheet.layout, frameW: sheet.frameW, frameH: sheet.frameH };
        break;
      }
      default:
        throw new Error('Tipo de arte desconocido: ' + kind);
    }
    return res;
}
