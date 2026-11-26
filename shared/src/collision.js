/**
 * Colisión círculo-cuadrícula. Mueve un círculo de radio r por el mapa
 * deslizando contra baldosas bloqueadas. Se usa en cliente (predicción) y
 * servirá en el servidor para validar movimientos (fase 2).
 */
export function moveWithCollision(pos, dx, dy, radius, isBlocked, extraHit = null) {
  // Separar ejes permite deslizar a lo largo de las paredes.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.2));
  const sx = dx / steps;
  const sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (!circleHits(pos.x + sx, pos.y, radius, isBlocked) && !(extraHit && extraHit(pos.x + sx, pos.y, radius))) pos.x += sx;
    if (!circleHits(pos.x, pos.y + sy, radius, isBlocked) && !(extraHit && extraHit(pos.x, pos.y + sy, radius))) pos.y += sy;
  }
  return pos;
}

export function circleHits(cx, cy, r, isBlocked) {
  const x0 = Math.floor(cx - r);
  const x1 = Math.floor(cx + r);
  const y0 = Math.floor(cy - r);
  const y1 = Math.floor(cy + r);
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) {
      if (!isBlocked(tx, ty)) continue;
      const nx = Math.max(tx, Math.min(cx, tx + 1));
      const ny = Math.max(ty, Math.min(cy, ty + 1));
      const ddx = cx - nx;
      const ddy = cy - ny;
      if (ddx * ddx + ddy * ddy < r * r) return true;
    }
  return false;
}
