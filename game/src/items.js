// Items: position-weighted draws (comeback tools for the back of the pack,
// defence for the leader), pickups from the floating item boxes, and the
// live hazards — homing paper planes and dropped ink puddles.

import { spinKart } from './kart.js';

/**
 * Draw an item for a kart in `position` of `fieldSize`. The leader mostly
 * gets a shield or a single pepper; the tail gets triple peppers, planes
 * and the comet star, so no race is ever decided on lap one.
 */
export function drawItem(position, fieldSize) {
  const backness = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1); // 0 leader → 1 last
  const table = [
    ['bubble', 34 - backness * 22],
    ['ink', 26 - backness * 16],
    ['pepper', 26 - backness * 6],
    ['plane', 8 + backness * 26],
    ['pepper3', backness * 22],
    ['comet', Math.max(0, backness - 0.45) * 26],
  ];
  let total = 0;
  for (const [, w] of table) total += Math.max(0, w);
  let roll = Math.random() * total;
  for (const [item, w] of table) {
    roll -= Math.max(0, w);
    if (roll <= 0) return item;
  }
  return 'pepper';
}

/** Live hazards created by using items. */
export function createHazards() {
  return { planes: [], inks: [] };
}

/**
 * Use the kart's held item. Returns true when an item was spent.
 * `standings` is the field sorted by progress, leader first.
 */
export function useItem(kart, standings, hazards, events) {
  if (!kart.item || kart.itemRoulette > 0 || kart.spinTimer > 0) return false;
  const item = kart.item;
  if (item === 'pepper' || item === 'pepper3') {
    kart.boostTimer = Math.max(kart.boostTimer, 1.15);
    kart.itemUses = item === 'pepper3' ? kart.itemUses + 1 : 3;
    if (kart.itemUses >= 3) kart.item = null;
    events.push({ type: 'boost', kart });
  } else if (item === 'bubble') {
    kart.shieldTimer = 14;
    kart.item = null;
    events.push({ type: 'shield', kart });
  } else if (item === 'comet') {
    kart.cometTimer = 6.5;
    kart.boostTimer = Math.max(kart.boostTimer, 6.5);
    kart.item = null;
    events.push({ type: 'comet', kart });
  } else if (item === 'ink') {
    const behind = 34;
    hazards.inks.push({
      x: kart.x - Math.cos(kart.angle) * behind,
      y: kart.y - Math.sin(kart.angle) * behind,
      owner: kart, age: 0, life: 26,
    });
    kart.item = null;
    events.push({ type: 'inkDrop', kart });
  } else if (item === 'plane') {
    const ahead = standings.find((k) => k !== kart && k.progress > kart.progress && !k.finished)
      ?? standings.find((k) => k !== kart && !k.finished);
    if (ahead) {
      hazards.planes.push({
        x: kart.x, y: kart.y, angle: kart.angle, speed: 520,
        target: ahead, owner: kart, age: 0, life: 7,
      });
      events.push({ type: 'planeLaunch', kart, target: ahead });
    }
    kart.item = null;
  }
  return true;
}

/** Advance planes and ink; resolve hits through spinKart (shield-aware). */
export function stepHazards(hazards, karts, dt, events) {
  for (const plane of hazards.planes) {
    plane.age += dt;
    const t = plane.target;
    if (t && !t.finished) {
      const desired = Math.atan2(t.y - plane.y, t.x - plane.x);
      let diff = desired - plane.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      plane.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, diff));
    }
    plane.speed = Math.min(780, plane.speed + 420 * dt);
    plane.x += Math.cos(plane.angle) * plane.speed * dt;
    plane.y += Math.sin(plane.angle) * plane.speed * dt;
    for (const kart of karts) {
      if (kart === plane.owner || kart.finished) continue;
      if (Math.hypot(kart.x - plane.x, kart.y - plane.y) < 30) {
        spinKart(kart, events, plane.owner);
        plane.life = 0;
        break;
      }
    }
  }
  hazards.planes = hazards.planes.filter((p) => p.age < p.life);

  for (const ink of hazards.inks) {
    ink.age += dt;
    if (ink.age < 0.6) continue; // the dropper gets clear first
    for (const kart of karts) {
      if (kart.finished || kart.spinTimer > 0) continue;
      if (Math.hypot(kart.x - ink.x, kart.y - ink.y) < 30) {
        if (spinKart(kart, events, ink.owner)) ink.life = 0;
        else if (kart.shieldTimer <= 0 && kart.cometTimer <= 0) ink.life = 0;
        break;
      }
    }
  }
  hazards.inks = hazards.inks.filter((i) => i.age < i.life);
}

/**
 * Item-box pickups: driving through a floating box starts the roulette;
 * boxes respawn after a few seconds so the whole pack can arm itself.
 */
export function stepItemBoxes(track, karts, dt, events) {
  for (const row of track.itemRows) {
    for (const box of row.boxes) {
      box.taken = Math.max(0, box.taken - dt);
      if (box.taken > 0) continue;
      for (const kart of karts) {
        if (kart.finished || kart.item || kart.itemRoulette > 0) continue;
        if (Math.hypot(kart.x - box.x, kart.y - box.y) < 40) {
          box.taken = 6;
          kart.itemRoulette = 0.85;
          events.push({ type: 'pickup', kart });
          break;
        }
      }
    }
  }
  for (const kart of karts) {
    if (kart.itemRoulette > 0) {
      kart.itemRoulette -= dt;
      if (kart.itemRoulette <= 0) {
        kart.item = drawItem(kart.position, karts.length);
        kart.itemUses = 0;
        events.push({ type: 'itemReady', kart, item: kart.item });
      }
    }
  }
}

/** AI item use: fire when the moment is right, with personality. */
export function aiUseItem(kart, standings, hazards, dt, events) {
  if (!kart.item || kart.itemRoulette > 0) return;
  kart.aiItemTimer -= dt;
  if (kart.aiItemTimer > 0) return;
  const ahead = standings.find((k) => k !== kart && k.progress > kart.progress);
  const gapAhead = ahead ? ahead.progress - kart.progress : Infinity;
  const behind = [...standings].reverse().find((k) => k !== kart && k.progress < kart.progress);
  const gapBehind = behind ? kart.progress - behind.progress : Infinity;
  let fire = false;
  if (kart.item === 'plane') fire = gapAhead < 1500;
  else if (kart.item === 'ink') fire = gapBehind < 420;
  else if (kart.item === 'bubble') fire = true;
  else if (kart.item === 'comet') fire = true;
  else fire = !kart.offroad && Math.abs(kart.lateral) < 70; // peppers on a straight
  if (fire && useItem(kart, standings, hazards, events)) {
    kart.aiItemTimer = 0.8 + Math.random() * (1.6 - kart.racer.aggression);
  } else {
    kart.aiItemTimer = 0.3;
  }
}
