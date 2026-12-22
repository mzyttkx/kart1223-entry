// Kart physics and AI driving. A kart is a heading plus a velocity vector;
// grip pulls velocity toward the heading, and drifting loosens that grip so
// the kart slides with intent, charging a mini-turbo that fires on release.
// The AI steers for a point on its racing line, brakes for curvature, takes
// the shortcut when it dares, and rubber-bands gently so races stay close.

import { TUNING } from './config.js';
import { gridSlot, inShortcut, nearestAnywhere, nearestOnTrack, pointAt } from './track.js';

/** Create one kart on its grid slot with fresh race state. */
export function createKart(track, racer, slot, isPlayer) {
  const grid = gridSlot(track, slot);
  const near = nearestAnywhere(track, grid.x, grid.y);
  return {
    racer, slot, isPlayer,
    x: grid.x, y: grid.y, angle: grid.angle,
    vx: 0, vy: 0, speed: 0,
    trackIndex: near.index, s: near.s, lateral: near.lateral,
    progress: grid.s, lap: 1, lapStart: 0, bestLap: null, lastLap: null,
    position: slot + 1, finished: false, finishTime: null,
    item: null, itemRoulette: 0, itemUses: 0,
    boostTimer: 0, spinTimer: 0, shieldTimer: 0, cometTimer: 0, invulnTimer: 0,
    drifting: false, driftDir: 0, driftCharge: 0,
    offroad: false, onPad: false, wheelSpin: 0, steerVis: 0,
    aiOffset: (slot % 3 - 1) * 0.34, aiThink: Math.random() * 0.4,
    aiItemTimer: 0, wrongWay: 0,
  };
}

/** Forward speed along the kart's nose (negative when reversing). */
export function forwardSpeed(kart) {
  return kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
}

/**
 * Advance one kart by dt under `input` { throttle, brake, steer, drift }.
 * `events` collects one-shot happenings (pad, lap, drift boost) for audio.
 */
export function stepKart(track, kart, input, dt, raceTime, events) {
  const T = TUNING;
  kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
  kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  kart.cometTimer = Math.max(0, kart.cometTimer - dt);
  kart.boostTimer = Math.max(0, kart.boostTimer - dt);

  const near = nearestOnTrack(track, kart.x, kart.y, kart.trackIndex);
  kart.trackIndex = near.index;
  kart.lateral = near.lateral;
  const prevS = kart.s;
  kart.s = near.s;
  // Unwrap arc length across the start line into continuous progress.
  let delta = kart.s - prevS;
  if (delta < -track.length / 2) delta += track.length;
  if (delta > track.length / 2) delta -= track.length;
  kart.progress += delta;
  kart.offroad = near.distance > track.halfWidth && !inShortcut(track, kart.x, kart.y);
  kart.wrongWay = delta < -0.5 && forwardSpeed(kart) > 60 ? kart.wrongWay + dt : 0;

  const boosting = kart.boostTimer > 0 || kart.cometTimer > 0;
  let topSpeed = T.topSpeed * (kart.isPlayer ? 1 : kart.racer.skill);
  if (kart.offroad && !boosting) topSpeed *= T.offroadFactor;
  if (boosting) topSpeed = T.boostSpeed;

  if (kart.spinTimer > 0) {
    // A hit spins the kart exactly once: one full turn, no control, then go.
    kart.spinTimer -= dt;
    kart.angle += dt * Math.PI * 2 / 0.85;
    kart.vx *= Math.exp(-2.4 * dt);
    kart.vy *= Math.exp(-2.4 * dt);
    kart.drifting = false;
    kart.driftCharge = 0;
  } else {
    const fwd = forwardSpeed(kart);
    const speedRatio = Math.min(1, Math.abs(fwd) / T.topSpeed);
    // Steering: full lock at speed, gentler at a crawl, flipped in reverse.
    const steerAuthority = 0.35 + 0.65 * speedRatio;
    const wantDrift = input.drift && input.steer !== 0 && fwd > 190;
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(input.steer);
      kart.driftCharge = 0;
    }
    if (kart.drifting) {
      if (!input.drift || fwd < 120) {
        releaseDrift(kart, events);
      } else {
        kart.driftCharge += dt;
        const lean = kart.driftDir * 0.55 + input.steer * 0.45;
        kart.angle += lean * T.driftSteerRate * dt * steerAuthority;
      }
    } else {
      kart.angle += input.steer * T.steerRate * dt * steerAuthority * (fwd < -5 ? -1 : 1);
    }
    kart.steerVis = input.steer;

    const noseX = Math.cos(kart.angle);
    const noseY = Math.sin(kart.angle);
    if (input.throttle > 0 && fwd < topSpeed) {
      const power = boosting ? T.boostAccel : T.accel;
      kart.vx += noseX * power * input.throttle * dt;
      kart.vy += noseY * power * input.throttle * dt;
    }
    if (input.brake > 0) {
      if (fwd > 24) {
        kart.vx -= noseX * T.brake * dt;
        kart.vy -= noseY * T.brake * dt;
      } else if (fwd > -T.reverseSpeed) {
        kart.vx -= noseX * T.accel * 0.55 * dt;
        kart.vy -= noseY * T.accel * 0.55 * dt;
      }
    }
    if (boosting) {
      kart.vx += noseX * T.boostAccel * 0.7 * dt;
      kart.vy += noseY * T.boostAccel * 0.7 * dt;
    }
    // Grip: bleed the sideways component of velocity; drifting keeps it.
    const grip = kart.drifting ? T.driftGrip : T.grip;
    const sideX = -noseY;
    const sideY = noseX;
    const sideSpeed = kart.vx * sideX + kart.vy * sideY;
    const bleed = sideSpeed * (1 - Math.exp(-grip * dt));
    kart.vx -= sideX * bleed;
    kart.vy -= sideY * bleed;
    // Drag and the soft top-speed ceiling.
    const drag = Math.exp(-(input.throttle > 0 ? 0.12 : T.drag) * dt);
    kart.vx *= drag;
    kart.vy *= drag;
    const speed = Math.hypot(kart.vx, kart.vy);
    const cap = boosting ? T.boostSpeed + 40 : Math.max(topSpeed, T.topSpeed * 0.5);
    if (speed > cap && forwardSpeed(kart) > 0) {
      const excess = Math.exp(-2.2 * dt);
      const scale = (cap + (speed - cap) * excess) / speed;
      kart.vx *= scale;
      kart.vy *= scale;
    }
  }

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = Math.hypot(kart.vx, kart.vy);
  kart.wheelSpin += forwardSpeed(kart) * dt * 0.09;

  // Boost pads fire once per crossing.
  const onPad = track.boostPads.some(
    (pad) => Math.hypot(kart.x - pad.x, kart.y - pad.y) < 52,
  );
  if (onPad && !kart.onPad && kart.spinTimer <= 0) {
    kart.boostTimer = Math.max(kart.boostTimer, 0.85);
    events.push({ type: 'pad', kart });
  }
  kart.onPad = onPad;
}

/** Releasing a charged drift fires the mini-turbo (blue, then orange). */
function releaseDrift(kart, events) {
  kart.drifting = false;
  if (kart.driftCharge >= TUNING.driftChargeOrange) {
    kart.boostTimer = Math.max(kart.boostTimer, 1.25);
    events.push({ type: 'driftBoost', kart, tier: 2 });
  } else if (kart.driftCharge >= TUNING.driftChargeBlue) {
    kart.boostTimer = Math.max(kart.boostTimer, 0.7);
    events.push({ type: 'driftBoost', kart, tier: 1 });
  }
  kart.driftCharge = 0;
}

/** Spin a kart once, unless shielded, comet-charged or freshly spun. */
export function spinKart(kart, events, source) {
  if (kart.spinTimer > 0 || kart.invulnTimer > 0 || kart.cometTimer > 0) return false;
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    kart.invulnTimer = 1.2;
    events.push({ type: 'shieldPop', kart, source });
    return false;
  }
  kart.spinTimer = 0.85;
  kart.invulnTimer = 1.6;
  kart.boostTimer = 0;
  events.push({ type: 'spin', kart, source });
  return true;
}

/** Kart-to-kart contact: gentle shoving, and comet karts spin whoever they touch. */
export function collideKarts(karts, events) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = TUNING.kartRadius * 2;
      if (dist === 0 || dist >= minDist) continue;
      const push = (minDist - dist) / 2;
      const ux = dx / dist;
      const uy = dy / dist;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        a.vx += ux * rel * 0.55; a.vy += uy * rel * 0.55;
        b.vx -= ux * rel * 0.55; b.vy -= uy * rel * 0.55;
      }
      if (a.cometTimer > 0) spinKart(b, events, a);
      if (b.cometTimer > 0) spinKart(a, events, b);
    }
  }
}

/**
 * AI input for one rival: aim at a look-ahead point on its racing line
 * (offset toward the inside of the coming bend), brake when the bend is
 * sharper than its speed allows, drift the long corners, and take the
 * dirt shortcut when close behind the player. Mild rubber-banding keeps
 * the pack honest without teleporting anyone.
 */
export function aiInput(track, kart, player, dt) {
  kart.aiThink -= dt;
  if (kart.aiThink <= 0) {
    kart.aiThink = 0.25 + Math.random() * 0.35;
    kart.aiOffset = Math.max(-0.62, Math.min(0.62, kart.aiOffset + (Math.random() - 0.5) * 0.5));
  }
  const speed = Math.max(0, forwardSpeed(kart));
  const lookAhead = 150 + speed * 0.55;
  const ahead = pointAt(track, kart.s + lookAhead, 0);
  // Racing line: sit on the inside of the bend the road is about to make.
  const inside = -Math.sign(ahead.curve) * Math.min(0.55, Math.abs(ahead.curve) * 0.8);
  let lateral = (inside * 0.7 + kart.aiOffset * 0.3) * track.halfWidth;
  let target = pointAt(track, kart.s + lookAhead, lateral);

  // The shortcut: dive for the dirt when the ellipse is just ahead.
  const cut = track.definition.shortcut;
  if (cut && kart.racer.aggression > 0.55) {
    const toCut = Math.hypot(cut.x - kart.x, cut.y - kart.y);
    const cutNear = nearestAnywhere(track, cut.x, cut.y);
    let gap = cutNear.s - kart.s;
    if (gap < -track.length / 2) gap += track.length;
    if (gap > 60 && gap < 620 && toCut < 900) {
      target = { x: cut.x, y: cut.y, curve: 0 };
    }
  }

  const desired = Math.atan2(target.y - kart.y, target.x - kart.x);
  let diff = desired - kart.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Corner speed from curvature ahead; brake only when truly too fast.
  const bend = Math.max(Math.abs(ahead.curve), Math.abs(pointAt(track, kart.s + lookAhead * 1.7, 0).curve));
  let cornerSpeed = TUNING.topSpeed * (1.02 - bend * 0.52) * kart.racer.skill;
  // Rubber band: trailing rivals find a little pace, leaders ease off a touch.
  const gapToPlayer = player.progress - kart.progress;
  cornerSpeed *= 1 + Math.max(-0.045, Math.min(0.075, gapToPlayer / 26000));
  const brake = speed > cornerSpeed + 46 && Math.abs(diff) > 0.22 ? 1 : 0;
  const drift = bend > 0.42 && speed > 300 && Math.abs(steer) > 0.55 && kart.racer.skill > 0.96;
  return { throttle: brake ? 0.25 : 1, brake, steer, drift };
}
