// Rendering: the world (ground, road ribbon, kerbs, decorations, item
// boxes, boost pads, hazards, karts), the HUD (position, lap counter,
// race clock, item slot, speed and drift meters, standings, minimap),
// and the title / countdown / results screens. Pure canvas, no assets.

import { GAME_TITLE, ITEMS, LAPS, TRACKS } from './config.js';
import { pointAt } from './track.js';

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** mm:ss.mmm race-clock formatting. */
export function formatTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] ?? `${n}th`;
}

// ---------------------------------------------------------------- particles

/** Spawn a burst of particles (drift sparks, boost flames, confetti). */
export function spawnParticles(state, x, y, count, options = {}) {
  const { color = '#ffd23f', speed = 160, life = 0.5, size = 4, angle = null, spread = Math.PI * 2, gravity = 0 } = options;
  for (let i = 0; i < count; i++) {
    const a = angle == null ? Math.random() * spread : angle + (Math.random() - 0.5) * spread;
    const v = speed * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.6 + Math.random() * 0.7), age: 0,
      size: size * (0.6 + Math.random() * 0.8), color, gravity,
    });
  }
  if (state.particles.length > 900) state.particles.splice(0, state.particles.length - 900);
}

export function stepParticles(state, dt) {
  for (const p of state.particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.vx *= Math.exp(-1.6 * dt);
    p.vy *= Math.exp(-1.6 * dt);
  }
  state.particles = state.particles.filter((p) => p.age < p.life);
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    const fade = 1 - p.age / p.life;
    ctx.globalAlpha = fade;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * fade + 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------- world

/** Camera: follows the player with look-ahead, eases out as speed rises. */
export function cameraFor(state, w, h) {
  const p = state.player;
  const zoom = Math.min(w, h) / 780 * (1.12 - Math.min(0.22, p.speed / 3200));
  return {
    x: p.x + p.vx * 0.32,
    y: p.y + p.vy * 0.32,
    zoom,
  };
}

function drawGround(ctx, state, cam, w, h) {
  const theme = state.track.definition.theme;
  // Checker mowing stripes in world space, culled to the viewport.
  const cell = 190;
  const left = cam.x - w / 2 / cam.zoom - cell;
  const right = cam.x + w / 2 / cam.zoom + cell;
  const top = cam.y - h / 2 / cam.zoom - cell;
  const bottom = cam.y + h / 2 / cam.zoom + cell;
  ctx.fillStyle = theme.ground;
  ctx.fillRect(left, top, right - left, bottom - top);
  ctx.fillStyle = theme.groundAlt;
  for (let gx = Math.floor(left / cell); gx * cell < right; gx++) {
    for (let gy = Math.floor(top / cell); gy * cell < bottom; gy++) {
      if ((gx + gy) % 2 === 0) continue;
      ctx.fillRect(gx * cell, gy * cell, cell, cell);
    }
  }
  // The dirt shortcut, worn pale where brave karts cut the hairpin.
  const cut = state.track.definition.shortcut;
  if (cut) {
    ctx.save();
    ctx.translate(cut.x, cut.y);
    ctx.rotate(cut.angle);
    ctx.fillStyle = 'rgba(222,184,135,0.85)';
    ctx.beginPath();
    ctx.ellipse(0, 0, cut.rx, cut.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,116,72,0.7)';
    ctx.lineWidth = 7;
    ctx.setLineDash([26, 20]);
    ctx.stroke();
    ctx.restore();
  }
}

function roadPath(ctx, track, lateral) {
  const samples = track.samples;
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i++) {
    const p = samples[i % samples.length];
    const x = p.x + p.nx * lateral;
    const y = p.y + p.ny * lateral;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawRoad(ctx, state) {
  const track = state.track;
  const theme = track.definition.theme;
  const hw = track.halfWidth;
  // Kerbs: alternating blocks just outside each edge.
  const samples = track.samples;
  for (let i = 0; i < samples.length; i += 4) {
    const p = samples[i];
    const q = samples[(i + 4) % samples.length];
    ctx.fillStyle = (i / 4) % 2 === 0 ? theme.kerbA : theme.kerbB;
    for (const side of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(p.x + p.nx * hw * side, p.y + p.ny * hw * side);
      ctx.lineTo(q.x + q.nx * hw * side, q.y + q.ny * hw * side);
      ctx.lineTo(q.x + q.nx * (hw + 17) * side, q.y + q.ny * (hw + 17) * side);
      ctx.lineTo(p.x + p.nx * (hw + 17) * side, p.y + p.ny * (hw + 17) * side);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Tarmac ribbon between the two edge lines.
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i++) {
    const p = samples[i % samples.length];
    const x = p.x + p.nx * hw;
    const y = p.y + p.ny * hw;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = samples.length; i >= 0; i--) {
    const p = samples[i % samples.length];
    ctx.lineTo(p.x - p.nx * hw, p.y - p.ny * hw);
  }
  ctx.closePath();
  ctx.fillStyle = theme.road;
  ctx.fill();
  // Edge lines and a dashed centre line.
  for (const side of [1, -1]) {
    roadPath(ctx, track, hw * side * 0.985);
    ctx.strokeStyle = theme.roadEdge;
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  roadPath(ctx, track, 0);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 4;
  ctx.setLineDash([34, 40]);
  ctx.stroke();
  ctx.setLineDash([]);
  drawStartLine(ctx, state);
  drawBoostPads(ctx, state);
}

function drawStartLine(ctx, state) {
  const track = state.track;
  const hw = track.halfWidth;
  const cols = 10;
  const rows = 3;
  const cellW = (hw * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = pointAt(track, r * cellW * 0.8, -hw + cellW * (c + 0.5));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f8f9fa';
      ctx.fillRect(-cellW * 0.4, -cellW / 2, cellW * 0.8, cellW);
      ctx.restore();
    }
  }
  // Gantry posts and banner over the line.
  const a = pointAt(track, 0, -hw - 26);
  const b = pointAt(track, 0, hw + 26);
  ctx.strokeStyle = '#22223b';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  const mid = pointAt(track, 0, 0);
  ctx.save();
  ctx.translate(mid.x, mid.y);
  ctx.rotate(Math.atan2(mid.ty, mid.tx) + Math.PI / 2);
  ctx.fillStyle = '#ffd23f';
  roundRect(ctx, -118, -21, 236, 42, 10);
  ctx.fill();
  ctx.fillStyle = '#22223b';
  ctx.font = `900 25px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ COMET COVE ★', 0, 1);
  ctx.restore();
}

function drawBoostPads(ctx, state) {
  const pulse = 0.65 + Math.sin(state.time * 6) * 0.3;
  for (const pad of state.track.boostPads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    ctx.globalAlpha = pulse;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === 1 ? '#ffd23f' : '#fb8500';
      ctx.beginPath();
      const x = -26 + i * 24;
      ctx.moveTo(x, -30);
      ctx.lineTo(x + 20, 0);
      ctx.lineTo(x, 30);
      ctx.lineTo(x + 9, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawDecorations(ctx, state, cam, w, h) {
  const theme = state.track.definition.theme;
  const viewR = Math.hypot(w, h) / 2 / cam.zoom + 90;
  for (const d of state.track.decorations) {
    if (Math.hypot(d.x - cam.x, d.y - cam.y) > viewR) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.scale(d.scale, d.scale);
    if (d.kind === 'tree') {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(7, 9, 30, 13, 0, 0, Math.PI * 2); ctx.fill();
      if (theme.deco === 'cactus') {
        ctx.fillStyle = '#2a9d8f';
        roundRect(ctx, -8, -34, 16, 56, 8); ctx.fill();
        roundRect(ctx, -24, -20, 10, 26, 5); ctx.fill();
        roundRect(ctx, 14, -28, 10, 30, 5); ctx.fill();
      } else if (theme.deco === 'lamp') {
        ctx.fillStyle = '#22223b';
        ctx.fillRect(-3, -30, 6, 46);
        const glow = ctx.createRadialGradient(0, -36, 2, 0, -36, 44);
        glow.addColorStop(0, 'rgba(255,210,63,0.85)');
        glow.addColorStop(1, 'rgba(255,210,63,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(0, -36, 44, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath(); ctx.arc(0, -36, 8, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = '#6f4e37';
        ctx.fillRect(-4, 6, 8, 16);
        ctx.fillStyle = d.hue > 0.5 ? '#2d6a4f' : '#40916c';
        for (const [ox, oy, r] of [[0, -26, 26], [-18, -6, 20], [18, -6, 20], [0, 2, 22]]) {
          ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath(); ctx.arc(-8, -30, 13, 0, Math.PI * 2); ctx.fill();
      }
    } else if (d.kind === 'flower') {
      const colors = ['#ef476f', '#ffd23f', '#f15bb5', '#ffffff', '#fb8500'];
      ctx.fillStyle = colors[Math.floor(d.hue * colors.length) % colors.length];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 6, Math.sin(a) * 6, 4.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffe66d';
      ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = theme.deco === 'lamp' ? '#3a506b' : '#9c6644';
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 12, d.hue * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.ellipse(-5, -4, 8, 5, d.hue * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawItemBoxes(ctx, state) {
  for (const row of state.track.itemRows) {
    for (const box of row.boxes) {
      if (box.taken > 0) continue;
      const bob = Math.sin(state.time * 3.4 + box.phase) * 5;
      ctx.save();
      ctx.translate(box.x, box.y + bob);
      ctx.rotate(Math.sin(state.time * 2 + box.phase) * 0.16);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(0, 24 - bob, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
      const grad = ctx.createLinearGradient(-19, -19, 19, 19);
      grad.addColorStop(0, '#90e0ef');
      grad.addColorStop(0.5, '#48cae4');
      grad.addColorStop(1, '#f15bb5');
      ctx.fillStyle = grad;
      roundRect(ctx, -19, -19, 38, 38, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 27px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 1);
      ctx.restore();
    }
  }
}

function drawHazards(ctx, state) {
  for (const ink of state.hazards.inks) {
    ctx.save();
    ctx.translate(ink.x, ink.y);
    ctx.fillStyle = 'rgba(20,20,40,0.88)';
    ctx.beginPath();
    for (let i = 0; i <= 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = 24 + Math.sin(a * 3 + ink.x) * 6;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r * 0.78;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-7, -6, 8, 4, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const plane of state.hazards.planes) {
    ctx.save();
    ctx.translate(plane.x, plane.y);
    ctx.rotate(plane.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(3, 12, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(22, 0); ctx.lineTo(-16, -14); ctx.lineTo(-7, 0); ctx.lineTo(-16, 14);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#118ab2';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(22, 0); ctx.lineTo(-7, 0);
    ctx.stroke();
    ctx.restore();
  }
}

/** One kart, drawn nose-up in local space then rotated to its heading. */
export function drawKart(ctx, kart, state) {
  const r = kart.racer;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Shadow stays on the ground while the kart hops over bumps.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(3, 7, 26, 17, kart.angle, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(kart.angle);
  const hop = kart.offroad && kart.speed > 160 ? Math.abs(Math.sin(state.time * 22 + kart.slot)) * 2.4 : 0;
  ctx.translate(0, -hop);

  // Boost flames from the exhausts.
  if (kart.boostTimer > 0 || kart.cometTimer > 0) {
    const flicker = 0.75 + Math.random() * 0.5;
    for (const side of [-9, 9]) {
      const grad = ctx.createLinearGradient(-22, side, -22 - 44 * flicker, side);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, '#ffd23f');
      grad.addColorStop(1, 'rgba(228,87,46,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-22, side - 6);
      ctx.lineTo(-22 - 46 * flicker, side);
      ctx.lineTo(-22, side + 6);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Wheels, front pair visibly steering.
  ctx.fillStyle = '#17171f';
  for (const [wx, wy, front] of [[15, -17, 1], [15, 17, 1], [-15, -18, 0], [-15, 18, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(kart.steerVis * 0.42);
    roundRect(ctx, -8, -5.5, 16, 11, 4);
    ctx.fill();
    ctx.fillStyle = '#e9ecef';
    ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#17171f';
    ctx.restore();
  }

  // Body: tapered nose, side pods, rear wing.
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.moveTo(27, 0);
  ctx.quadraticCurveTo(24, -13, 8, -14);
  ctx.lineTo(-16, -15);
  ctx.quadraticCurveTo(-24, -14, -24, -6);
  ctx.lineTo(-24, 6);
  ctx.quadraticCurveTo(-24, 14, -16, 15);
  ctx.lineTo(8, 14);
  ctx.quadraticCurveTo(24, 13, 27, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = r.trim;
  ctx.beginPath();
  ctx.moveTo(27, 0);
  ctx.quadraticCurveTo(20, -8, 10, -8);
  ctx.lineTo(10, 8);
  ctx.quadraticCurveTo(20, 8, 27, 0);
  ctx.closePath();
  ctx.fill();
  roundRect(ctx, -27, -19, 8, 38, 3); // rear wing
  ctx.fill();
  // Seat and driver helmet with visor.
  ctx.fillStyle = '#22223b';
  ctx.beginPath(); ctx.ellipse(-4, 0, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = r.helmet;
  ctx.beginPath(); ctx.arc(-3, 0, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = r.trim;
  ctx.beginPath(); ctx.arc(-3, 0, 9.5, -0.7, 0.7); ctx.lineTo(-3, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(20,30,50,0.9)';
  ctx.beginPath(); ctx.ellipse(3.5, 0, 4.6, 6.4, 0, 0, Math.PI * 2); ctx.fill();
  // Racing number on the nose.
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.slot + 1), 17, 0);

  // Bubble shield and comet aura.
  if (kart.shieldTimer > 0) {
    ctx.strokeStyle = 'rgba(72,202,228,0.9)';
    ctx.fillStyle = 'rgba(144,224,239,0.18)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 34 + Math.sin(state.time * 6) * 2, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  if (kart.cometTimer > 0) {
    ctx.strokeStyle = 'rgba(255,210,63,0.95)';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -state.time * 90;
    ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // Spin stars circling a spun kart.
  if (kart.spinTimer > 0) {
    ctx.fillStyle = '#ffd23f';
    ctx.font = `16px ${FONT}`;
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const a = state.time * 9 + (i / 3) * Math.PI * 2;
      ctx.fillText('★', kart.x + Math.cos(a) * 24, kart.y - 26 + Math.sin(a) * 7);
    }
  }
  // Name label: the player always, rivals when close enough to matter.
  const showName = kart.isPlayer || Math.hypot(kart.x - state.player.x, kart.y - state.player.y) < 560;
  if (showName && state.screen !== 'title') {
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,10,25,0.75)';
    const label = kart.isPlayer ? '▼ YOU' : kart.racer.name;
    ctx.strokeText(label, kart.x, kart.y - 38);
    ctx.fillStyle = kart.isPlayer ? '#ffd23f' : '#ffffff';
    ctx.fillText(label, kart.x, kart.y - 38);
  }
}

// --------------------------------------------------------------------- HUD

function panel(ctx, x, y, w, h, alpha = 0.55) {
  ctx.fillStyle = `rgba(13,17,35,${alpha})`;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawMinimap(ctx, state, x, y, size) {
  const { bounds } = state.track;
  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const scale = (size - 22) / Math.max(spanX, spanY);
  const ox = x + size / 2 - ((bounds.minX + bounds.maxX) / 2) * scale;
  const oy = y + size / 2 - ((bounds.minY + bounds.maxY) / 2) * scale;
  panel(ctx, x, y, size, size, 0.5);
  ctx.beginPath();
  state.track.samples.forEach((p, i) => {
    const px = ox + p.x * scale;
    const py = oy + p.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(70,80,120,0.9)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Start line tick.
  const start = state.track.samples[0];
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(ox + start.x * scale - 3, oy + start.y * scale - 3, 6, 6);
  for (const kart of [...state.karts].sort((a, b) => a.isPlayer - b.isPlayer)) {
    ctx.fillStyle = kart.racer.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = kart.isPlayer ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.arc(ox + kart.x * scale, oy + kart.y * scale, kart.isPlayer ? 6 : 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function drawHUD(ctx, state, w, h) {
  const player = state.player;
  ctx.textBaseline = 'alphabetic';
  // Position + lap, top-left — the lap counter the brief asks to see.
  panel(ctx, 16, 16, 196, 96);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 52px ${FONT}`;
  ctx.fillText(ordinal(player.position), 30, 72);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `800 19px ${FONT}`;
  ctx.fillText(`/ ${state.karts.length}`, 136, 72);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 25px ${FONT}`;
  ctx.fillText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 30, 104);

  // Race clock + best lap, top-centre.
  panel(ctx, w / 2 - 118, 16, 236, 62);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 30px ${FONT}`;
  ctx.fillText(formatTime(state.raceTime), w / 2, 50);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `700 15px ${FONT}`;
  ctx.fillText(player.bestLap ? `BEST ${formatTime(player.bestLap)}` : state.track.definition.name.toUpperCase(), w / 2, 71);

  // Item slot, top-right.
  panel(ctx, w - 150, 16, 134, 96);
  ctx.textAlign = 'center';
  if (player.itemRoulette > 0) {
    const glyphs = Object.values(ITEMS).map((i) => i.glyph);
    const glyph = glyphs[Math.floor(state.time * 14) % glyphs.length];
    ctx.font = `44px ${FONT}`;
    ctx.fillText(glyph, w - 83, 74);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `800 14px ${FONT}`;
    ctx.fillText('ROLLING…', w - 83, 100);
  } else if (player.item) {
    const item = ITEMS[player.item];
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath(); ctx.arc(w - 83, 56, 27, 0, Math.PI * 2); ctx.fill();
    ctx.font = `40px ${FONT}`;
    ctx.fillText(item.glyph, w - 83, 70);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 14.5px ${FONT}`;
    const uses = player.item === 'pepper3' ? ` ×${3 - player.itemUses}` : '';
    ctx.fillText(item.label.toUpperCase() + uses, w - 83, 100);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 6]);
    roundRect(ctx, w - 118, 34, 70, 52, 10);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = `800 13px ${FONT}`;
    ctx.fillText('NO ITEM', w - 83, 104);
  }

  // Standings ticker under the item slot.
  const rows = state.standings;
  panel(ctx, w - 150, 122, 134, 24 + rows.length * 21, 0.42);
  ctx.textAlign = 'left';
  rows.forEach((kart, i) => {
    const y = 146 + i * 21;
    ctx.fillStyle = kart.racer.color;
    ctx.beginPath(); ctx.arc(w - 134, y - 4.5, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#ffd23f' : 'rgba(255,255,255,0.88)';
    ctx.font = `${kart.isPlayer ? 900 : 700} 14.5px ${FONT}`;
    ctx.fillText(`${i + 1}. ${kart.racer.name}`, w - 122, y);
    if (kart.finished) {
      ctx.textAlign = 'right';
      ctx.fillText('🏁', w - 24, y);
      ctx.textAlign = 'left';
    }
  });

  // Speed + drift-charge meters, bottom-left.
  panel(ctx, 16, h - 86, 232, 70);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `800 13px ${FONT}`;
  ctx.fillText('SPEED', 30, h - 58);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, 30, h - 52, 204, 13, 6); ctx.fill();
  const speedRatio = Math.min(1, player.speed / 680);
  ctx.fillStyle = player.boostTimer > 0 ? '#fb8500' : '#48cae4';
  roundRect(ctx, 30, h - 52, 204 * speedRatio, 13, 6); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(player.drifting ? 'DRIFT — RELEASE!' : 'DRIFT (SPACE)', 30, h - 24);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, 150, h - 36, 84, 11, 5); ctx.fill();
  if (player.driftCharge > 0) {
    const charge = Math.min(1, player.driftCharge / 1.6);
    ctx.fillStyle = player.driftCharge >= 1.6 ? '#fb8500' : player.driftCharge >= 0.75 ? '#48cae4' : '#adb5bd';
    roundRect(ctx, 150, h - 36, 84 * charge, 11, 5); ctx.fill();
  }

  drawMinimap(ctx, state, w - 196, h - 196, 180);

  // Centre banner (final lap, lap times, item hits).
  if (state.bannerTimer > 0 && state.banner) {
    const alpha = Math.min(1, state.bannerTimer / 0.4);
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.font = `900 46px ${FONT}`;
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(13,17,35,0.85)';
    ctx.strokeText(state.banner, w / 2, h * 0.24);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(state.banner, w / 2, h * 0.24);
    ctx.globalAlpha = 1;
  }
  if (player.wrongWay > 0.7 && !player.finished) {
    ctx.textAlign = 'center';
    ctx.font = `900 40px ${FONT}`;
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(13,17,35,0.85)';
    ctx.strokeText('⚠ WRONG WAY!', w / 2, h * 0.36);
    ctx.fillStyle = '#ef476f';
    ctx.fillText('⚠ WRONG WAY!', w / 2, h * 0.36);
  }
  if (state.muted) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = `800 15px ${FONT}`;
    ctx.fillText('🔇 M', w - 24, h - 210);
  }
}

// ------------------------------------------------------------------ screens

/** Track-select card rectangles on the title screen (click targets). */
export function titleCardRects(w, h) {
  const cardW = Math.min(330, (w - 80) / 3);
  const gap = 18;
  const total = cardW * 3 + gap * 2;
  const x0 = (w - total) / 2;
  const y = h - 238;
  return TRACKS.map((_, i) => ({ x: x0 + i * (cardW + gap), y, w: cardW, h: 150 }));
}

function drawTrackOutline(ctx, track, cx, cy, size, stroke) {
  const { bounds } = track;
  const scale = size / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
  const ox = cx - ((bounds.minX + bounds.maxX) / 2) * scale;
  const oy = cy - ((bounds.minY + bounds.maxY) / 2) * scale;
  ctx.beginPath();
  track.samples.forEach((p, i) => {
    const px = ox + p.x * scale;
    const py = oy + p.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(5, size * 0.045);
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawTitle(ctx, state, w, h) {
  const theme = state.track.definition.theme;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, theme.sky);
  grad.addColorStop(0.62, theme.ground);
  grad.addColorStop(1, theme.groundAlt);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Sun / moon and drifting clouds.
  ctx.fillStyle = theme.deco === 'lamp' ? '#e0f7ff' : '#ffd23f';
  ctx.beginPath(); ctx.arc(w * 0.86, h * 0.15, 44, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 340 + state.time * 14) % (w + 260)) - 130;
    const cy = 56 + (i % 3) * 46;
    for (const [ox, oy, r] of [[0, 0, 34], [34, 6, 26], [-34, 8, 24]]) {
      ctx.beginPath(); ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawTrackOutline(ctx, state.track, w / 2, h * 0.47, Math.min(w, h) * 0.52, 'rgba(13,17,35,0.35)');
  drawTrackOutline(ctx, state.track, w / 2, h * 0.47, Math.min(w, h) * 0.52, 'rgba(255,255,255,0.9)');

  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.min(76, w * 0.068)}px ${FONT}`;
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(13,17,35,0.9)';
  ctx.strokeText(GAME_TITLE.toUpperCase(), w / 2, h * 0.16);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(GAME_TITLE.toUpperCase(), w / 2, h * 0.16);
  ctx.font = `800 ${Math.min(22, w * 0.02)}px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 6;
  const sub = '8 karts · 3 laps · drift for turbo · items for comebacks';
  ctx.strokeText(sub, w / 2, h * 0.16 + 40);
  ctx.fillText(sub, w / 2, h * 0.16 + 40);

  const rects = titleCardRects(w, h);
  TRACKS.forEach((def, i) => {
    const rect = rects[i];
    const selected = i === state.trackIndex;
    ctx.fillStyle = selected ? 'rgba(255,210,63,0.95)' : 'rgba(13,17,35,0.72)';
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 16);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffffff' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = selected ? 4 : 2;
    ctx.stroke();
    drawTrackOutline(ctx, state.trackPreviews[i], rect.x + 58, rect.y + 62, 92,
      selected ? '#22223b' : '#90e0ef');
    ctx.textAlign = 'left';
    ctx.fillStyle = selected ? '#22223b' : '#ffffff';
    ctx.font = `900 21px ${FONT}`;
    ctx.fillText(`${i + 1}. ${def.name}`, rect.x + 116, rect.y + 44);
    ctx.font = `600 14.5px ${FONT}`;
    wrapText(ctx, def.blurb, rect.x + 116, rect.y + 70, rect.w - 128, 19);
    if (def.shortcut) {
      ctx.font = `800 13px ${FONT}`;
      ctx.fillText('★ hidden shortcut', rect.x + 116, rect.y + rect.h - 16);
    }
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 24px ${FONT}`;
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(13,17,35,0.85)';
  const prompt = 'Press ENTER or click a track to race';
  ctx.strokeText(prompt, w / 2, h - 52);
  ctx.fillText(prompt, w / 2, h - 52);
  ctx.font = `700 16.5px ${FONT}`;
  const controls = 'Drive WASD / arrows · Drift SPACE · Item E or click · Pause P · Mute M';
  ctx.strokeText(controls, w / 2, h - 22);
  ctx.fillText(controls, w / 2, h - 22);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}

function drawCountdown(ctx, state, w, h) {
  const t = state.countdown; // 3.6 → 0, GO flash after
  ctx.textAlign = 'center';
  const lights = t > 2.6 ? 1 : t > 1.6 ? 2 : t > 0.6 ? 3 : 0;
  const go = t <= 0.6;
  // Start-light gantry.
  panel(ctx, w / 2 - 118, h * 0.16, 236, 74, 0.72);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = go ? '#06d6a0' : i < lights ? '#ef476f' : 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(w / 2 - 64 + i * 64, h * 0.16 + 37, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.font = `900 92px ${FONT}`;
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(13,17,35,0.9)';
  const label = go ? 'GO!' : String(Math.max(1, Math.ceil(t - 0.6)));
  ctx.strokeText(label, w / 2, h * 0.42);
  ctx.fillStyle = go ? '#06d6a0' : '#ffd23f';
  ctx.fillText(label, w / 2, h * 0.42);
  ctx.font = `800 21px ${FONT}`;
  ctx.lineWidth = 6;
  const hint = `${state.track.definition.name} · ${LAPS} laps · hold ↑ to launch, SPACE + ←/→ to drift`;
  ctx.strokeText(hint, w / 2, h * 0.42 + 44);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(hint, w / 2, h * 0.42 + 44);
}

function drawResults(ctx, state, w, h) {
  ctx.fillStyle = 'rgba(10,13,30,0.62)';
  ctx.fillRect(0, 0, w, h);
  const player = state.player;
  const panelW = Math.min(560, w - 48);
  const panelH = 128 + state.standings.length * 40;
  const x = (w - panelW) / 2;
  const y = (h - panelH) / 2;
  panel(ctx, x, y, panelW, panelH, 0.88);
  ctx.textAlign = 'center';
  ctx.font = `900 38px ${FONT}`;
  ctx.fillStyle = player.position === 1 ? '#ffd23f' : '#ffffff';
  const headline = player.position === 1
    ? '🏆 YOU WIN THE COVE CUP!'
    : `${ordinal(player.position)} — ${state.standings[0].racer.name} takes it`;
  ctx.fillText(headline, w / 2, y + 58);
  ctx.font = `700 17px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText(
    `${state.track.definition.name} · your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`,
    w / 2, y + 88,
  );
  const winnerTime = state.standings[0].finishTime;
  state.standings.forEach((kart, i) => {
    const rowY = y + 128 + i * 40;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.2)';
      roundRect(ctx, x + 14, rowY - 27, panelW - 28, 36, 9);
      ctx.fill();
    }
    ctx.fillStyle = kart.racer.color;
    ctx.beginPath(); ctx.arc(x + 48, rowY - 8, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = kart.isPlayer ? '#ffd23f' : '#ffffff';
    ctx.font = `${kart.isPlayer ? 900 : 700} 21px ${FONT}`;
    ctx.fillText(`${i + 1}. ${kart.racer.name}`, x + 72, rowY);
    ctx.textAlign = 'right';
    ctx.font = `700 19px ${FONT}`;
    const gap = kart.finishTime != null && winnerTime != null
      ? (i === 0 ? formatTime(kart.finishTime) : `+${(kart.finishTime - winnerTime).toFixed(2)}s`)
      : 'DNF';
    ctx.fillText(gap, x + panelW - 34, rowY);
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 19px ${FONT}`;
  ctx.fillText('ENTER — next track · R — rematch · T — track select', w / 2, y + panelH - 18);
}

function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(10,13,30,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.font = `900 56px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('⏸ PAUSED', w / 2, h / 2 - 16);
  ctx.font = `700 20px ${FONT}`;
  ctx.fillText('P resume · R restart race · T track select · M mute', w / 2, h / 2 + 30);
}

// ------------------------------------------------------------------- helpers

export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Draw the whole frame for the current screen. */
export function drawScene(ctx, state, w, h) {
  if (state.screen === 'title') {
    drawTitle(ctx, state, w, h);
    return;
  }
  const cam = cameraFor(state, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawGround(ctx, state, cam, w, h);
  drawRoad(ctx, state);
  drawDecorations(ctx, state, cam, w, h);
  drawHazards(ctx, state);
  drawItemBoxes(ctx, state);
  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, state);
  drawParticles(ctx, state);
  ctx.restore();
  drawHUD(ctx, state, w, h);
  if (state.screen === 'countdown') drawCountdown(ctx, state, w, h);
  if (state.screen === 'results') drawResults(ctx, state, w, h);
  if (state.screen === 'paused') drawPause(ctx, w, h);
}
