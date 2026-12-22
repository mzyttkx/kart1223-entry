// Track geometry: a closed Catmull-Rom spline sampled into a ribbon of
// centre-line points with tangents, normals and arc length. Every kart
// tracks its nearest sample, which yields lap progress, off-road tests,
// the racing line for the AI and the minimap outline from one structure.

const SAMPLES_PER_SEGMENT = 48;

/** One Catmull-Rom segment evaluation (uniform, tension 0.5). */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const axis = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [axis(p0[0], p1[0], p2[0], p3[0]), axis(p0[1], p1[1], p2[1], p3[1])];
}

/** Deterministic pseudo-random from an integer seed (stable decorations). */
export function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Build the sampled track: points[], cumulative length, item-box rows,
 * boost pads, start grid slots and scattered decorations.
 */
export function buildTrack(definition) {
  const pts = definition.points;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT);
      samples.push({ x, y, s: 0, tx: 0, ty: 1, nx: 1, ny: 0, curve: 0 });
    }
  }
  const m = samples.length;
  let length = 0;
  for (let i = 0; i < m; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % m];
    a.s = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < m; i++) {
    const prev = samples[(i - 6 + m) % m];
    const next = samples[(i + 6) % m];
    const a = samples[i];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const d = Math.hypot(dx, dy) || 1;
    a.tx = dx / d;
    a.ty = dy / d;
    a.nx = -a.ty;
    a.ny = a.tx;
    // Signed curvature: how hard the road bends here (AI braking cue).
    const far = samples[(i + 26) % m];
    const cross = a.tx * (far.y - a.y) - a.ty * (far.x - a.x);
    a.curve = Math.max(-1, Math.min(1, cross / 900));
  }

  const track = {
    definition,
    samples,
    length,
    halfWidth: definition.halfWidth,
    itemRows: [],
    boostPads: [],
    decorations: [],
    bounds: boundsOf(samples),
  };
  placeItemRows(track);
  placeBoostPads(track);
  scatterDecorations(track);
  return track;
}

function boundsOf(samples) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of samples) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

/** Sample at arc length s (wraps), with lateral offset across the road. */
export function pointAt(track, s, lateral = 0) {
  const m = track.samples.length;
  const wrapped = ((s % track.length) + track.length) % track.length;
  // Binary search the sample whose arc length brackets `wrapped`.
  let lo = 0, hi = m - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track.samples[mid].s <= wrapped) lo = mid; else hi = mid - 1;
  }
  const a = track.samples[lo];
  const b = track.samples[(lo + 1) % m];
  const segLen = (lo === m - 1 ? track.length : b.s) - a.s || 1;
  const t = Math.min(1, (wrapped - a.s) / segLen);
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  return {
    x: x + a.nx * lateral,
    y: y + a.ny * lateral,
    tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny,
    curve: a.curve, index: lo,
  };
}

/**
 * Nearest centre-line sample to (x, y), searching a window around the
 * kart's last index so progress never teleports across the infield.
 * Returns { index, s, lateral, distance }.
 */
export function nearestOnTrack(track, x, y, hintIndex = 0) {
  const m = track.samples.length;
  let best = null;
  const WINDOW = 90;
  for (let k = -WINDOW; k <= WINDOW; k++) {
    const i = (((hintIndex + k) % m) + m) % m;
    const p = track.samples[i];
    const dx = x - p.x;
    const dy = y - p.y;
    const d2 = dx * dx + dy * dy;
    if (!best || d2 < best.d2) best = { index: i, d2, p, dx, dy };
  }
  const lateral = best.dx * best.p.nx + best.dy * best.p.ny;
  const along = best.dx * best.p.tx + best.dy * best.p.ty;
  return {
    index: best.index,
    s: best.p.s + along,
    lateral,
    distance: Math.sqrt(best.d2),
  };
}

/** Full nearest search, used once when a kart is placed on the grid. */
export function nearestAnywhere(track, x, y) {
  let bestIndex = 0;
  let bestD2 = Infinity;
  track.samples.forEach((p, i) => {
    const d2 = (x - p.x) ** 2 + (y - p.y) ** 2;
    if (d2 < bestD2) { bestD2 = d2; bestIndex = i; }
  });
  return nearestOnTrack(track, x, y, bestIndex);
}

/** True when (x, y) is inside the track's dirt shortcut ellipse. */
export function inShortcut(track, x, y) {
  const cut = track.definition.shortcut;
  if (!cut) return false;
  const dx = x - cut.x;
  const dy = y - cut.y;
  const cos = Math.cos(-cut.angle);
  const sin = Math.sin(-cut.angle);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return (lx / cut.rx) ** 2 + (ly / cut.ry) ** 2 <= 1;
}

/** Item boxes: rows of four across the road, five rows per lap. */
function placeItemRows(track) {
  const rowsAt = [0.14, 0.34, 0.52, 0.71, 0.88];
  for (const frac of rowsAt) {
    const s = track.length * frac;
    const boxes = [];
    for (const lateral of [-0.62, -0.21, 0.21, 0.62]) {
      const p = pointAt(track, s, lateral * track.halfWidth);
      boxes.push({ x: p.x, y: p.y, s, taken: 0, phase: Math.random() * Math.PI * 2 });
    }
    track.itemRows.push({ s, boxes });
  }
}

/** Boost pads on the faster straights: chevron strips that fire a turbo. */
function placeBoostPads(track) {
  const padsAt = [0.045, 0.24, 0.44, 0.62, 0.8, 0.96];
  for (const frac of padsAt) {
    const s = track.length * frac;
    const lateral = (frac * 10 % 2 < 1 ? -0.35 : 0.35) * track.halfWidth;
    const p = pointAt(track, s, lateral);
    track.boostPads.push({ x: p.x, y: p.y, s, lateral, angle: Math.atan2(p.ty, p.tx) });
  }
}

/** Trees / cacti / lamps and flowers scattered off the racing surface. */
function scatterDecorations(track) {
  const rand = seededRandom(track.definition.id.length * 7919 + 13);
  const { minX, minY, maxX, maxY } = track.bounds;
  const pad = 420;
  let placed = 0;
  let guard = 0;
  while (placed < 340 && guard++ < 6000) {
    const x = minX - pad + rand() * (maxX - minX + pad * 2);
    const y = minY - pad + rand() * (maxY - minY + pad * 2);
    const near = nearestAnywhere(track, x, y);
    if (near.distance < track.halfWidth + 46) continue;
    if (inShortcut(track, x, y)) continue;
    const roll = rand();
    track.decorations.push({
      x, y,
      kind: roll < 0.52 ? 'tree' : roll < 0.82 ? 'flower' : 'rock',
      scale: 0.7 + rand() * 0.9,
      hue: rand(),
    });
    placed++;
  }
}

/** Starting grid slot: two columns behind the start line, pole on the left. */
export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const s = track.length - 70 - row * 78;
  const lateral = (col === 0 ? -0.38 : 0.38) * track.halfWidth;
  const p = pointAt(track, s, lateral);
  return { x: p.x, y: p.y, angle: Math.atan2(p.ty, p.tx), s: s - track.length };
}
