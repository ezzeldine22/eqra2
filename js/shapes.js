// Hold-to-snap shape recognition: turns a hand-drawn stroke into a clean line, box or ellipse.
//
// How it decides:
// - open stroke that stays close to the straight line between its ends -> line
// - closed stroke: measure how much of its tightest (possibly rotated) bounding box
//   the shape fills. A box fills almost all of it (~0.9-1.0), an ellipse about
//   pi/4 (~0.79), a triangle about half. That ratio is far more reliable for
//   wobbly hand drawing than comparing point-by-point distances.

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function convexHull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function area(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

/** smallest rectangle (any rotation) around the hull: rotating calipers over hull edges */
function minAreaRect(hull) {
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const [x1, y1] = hull[i], [x2, y2] = hull[(i + 1) % hull.length];
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const c = Math.cos(-ang), s = Math.sin(-ang);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of hull) {
      const rx = x * c - y * s, ry = x * s + y * c;
      minX = Math.min(minX, rx); maxX = Math.max(maxX, rx);
      minY = Math.min(minY, ry); maxY = Math.max(maxY, ry);
    }
    const a = (maxX - minX) * (maxY - minY);
    if (!best || a < best.area) {
      const cxr = (minX + maxX) / 2, cyr = (minY + maxY) / 2;
      // rotate the center back into page coordinates
      const cx = cxr * Math.cos(ang) - cyr * Math.sin(ang);
      const cy = cxr * Math.sin(ang) + cyr * Math.cos(ang);
      best = { area: a, ang, w: maxX - minX, h: maxY - minY, cx, cy };
    }
  }
  return best;
}

/** keep the angle in (-45°, 45°] by swapping width and height */
function normalize(r) {
  let deg = (r.ang * 180) / Math.PI;
  let { w, h } = r;
  deg = ((deg % 180) + 180) % 180;          // 0..180
  if (deg > 135) deg -= 180;                // -45..135
  if (deg > 45) { deg -= 90; [w, h] = [h, w]; }
  return { ...r, deg, w, h };
}

export function recognizeShape(stroke) {
  const pts = stroke.map(p => [p[0], p[1]]);
  if (pts.length < 5) return null;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, len = 0;
  pts.forEach((p, i) => {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    if (i) len += dist(p, pts[i - 1]);
  });
  const diag = Math.hypot(maxX - minX, maxY - minY);
  if (diag < 14) return null;
  const start = pts[0], end = pts[pts.length - 1];
  const gap = dist(start, end);

  // ----- open stroke: a line? -----
  // closed if the end comes back near the start, or crosses back over the start (overshoot)
  let nearStart = Infinity;
  const early = Math.max(3, Math.floor(pts.length * 0.3));
  for (let i = 0; i < early; i++) nearStart = Math.min(nearStart, dist(end, pts[i]));
  const closed = gap < diag * 0.3 || gap < len * 0.1 || (nearStart < diag * 0.18 && len > diag * 1.8);
  if (!closed) {
    const L = gap || 1;
    let dev = 0;
    for (const [x, y] of pts) {
      dev = Math.max(dev, Math.abs((end[1] - start[1]) * x - (end[0] - start[0]) * y + end[0] * start[1] - end[1] * start[0]) / L);
    }
    // straight enough, and not a curve that doubles back
    if (dev / L < 0.11 && len < L * 1.25) return { k: 'line', x1: start[0], y1: start[1], x2: end[0], y2: end[1] };
    return null;
  }

  // ----- closed stroke: box or ellipse? -----
  const hull = convexHull(pts);
  if (hull.length < 3) return null;
  const r = normalize(minAreaRect(hull));
  if (r.w < 6 || r.h < 6) return null;
  const fill = area(hull) / (r.w * r.h);
  let k;
  if (fill >= 0.87) k = 'rect';
  else if (fill >= 0.66) k = 'ellipse';
  else return null;                          // triangles and other shapes stay hand-drawn

  // near-level shapes snap to perfectly level
  // (ellipses get a wider margin: their tightest box turns easily on a wobbly stroke)
  let rot = Math.abs(r.deg) < (k === 'ellipse' ? 13 : 9) ? 0 : r.deg;
  // an ellipse that is almost a circle has no meaningful angle
  if (k === 'ellipse' && Math.min(r.w, r.h) / Math.max(r.w, r.h) > 0.88) rot = 0;
  if (rot === 0) {
    // use the plain bounding box when level (more faithful than the rotated fit)
    return { k, x1: minX, y1: minY, x2: maxX, y2: maxY };
  }
  return { k, x1: r.cx - r.w / 2, y1: r.cy - r.h / 2, x2: r.cx + r.w / 2, y2: r.cy + r.h / 2, rot: Math.round(rot * 10) / 10 };
}
