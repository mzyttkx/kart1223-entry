// Screenshot poses: ?shot=grid|race|drift|results places the real race
// state into a representative moment (starting grid under the lights, a
// final-lap fight through the item boxes, a charged drift with hazards
// live, and the results table) so the maker's screenshots show the game
// itself, exactly as it renders in play. Nothing is composited.

import { LAPS } from './config.js';
import { nearestAnywhere, pointAt } from './track.js';
import { spawnParticles } from './render.js';

/** Place a kart at arc length s on a given lap, at speed, on a lateral line. */
function placeKart(state, kart, s, lateral, lap, speed) {
  const p = pointAt(state.track, s, lateral);
  kart.x = p.x;
  kart.y = p.y;
  kart.angle = Math.atan2(p.ty, p.tx);
  kart.vx = p.tx * speed;
  kart.vy = p.ty * speed;
  kart.speed = speed;
  kart.s = ((s % state.track.length) + state.track.length) % state.track.length;
  kart.progress = (lap - 1) * state.track.length + kart.s;
  kart.lap = lap;
  kart.lateral = lateral;
  kart.trackIndex = nearestAnywhere(state.track, kart.x, kart.y).index;
  kart.offroad = Math.abs(lateral) > state.track.halfWidth;
}

function refreshStandings(state) {
  state.standings = [...state.karts].sort((a, b) => b.progress - a.progress);
  state.standings.forEach((kart, i) => { kart.position = i + 1; });
}

/** Pose the race for the named screenshot; returns true when recognised. */
export function poseShot(state, name) {
  const track = state.track;
  const len = track.length;
  const player = state.player;
  const byName = (name) => state.karts.find((k) => k.racer.name === name);
  // rivals[0..6] = Pip, Moss, Vega, Bram, Suki, Orin, Tess (RACERS order).
  const rivals = ['Pip', 'Moss', 'Vega', 'Bram', 'Suki', 'Orin', 'Tess'].map(byName);
  state.time = 12.4;
  state.particles = [];

  if (name === 'grid') {
    // On the grid under the start lights, two reds lit.
    state.screen = 'countdown';
    state.countdown = 1.9;
    state.raceTime = 0;
    refreshStandings(state);
    return true;
  }

  if (name === 'race') {
    // Cover: final lap, second place, charging through the item boxes
    // just past the start gantry with the leader in reach.
    state.screen = 'race';
    state.raceTime = 34.42;
    const s = len * 0.115;
    placeKart(state, rivals[2], s + 150, -34, LAPS, 430); // Vega leads
    placeKart(state, player, s, 26, LAPS, 452);
    placeKart(state, rivals[0], s - 130, -52, LAPS, 425);
    placeKart(state, rivals[4], s - 240, 48, LAPS, 410);
    placeKart(state, rivals[1], s - 360, -20, LAPS, 398);
    placeKart(state, rivals[5], s - 500, 40, LAPS, 385);
    placeKart(state, rivals[3], s - 650, -44, LAPS, 372);
    placeKart(state, rivals[6], s - 800, 16, LAPS, 360);
    player.item = 'plane';
    player.bestLap = 11.864;
    player.boostTimer = 0.7;
    state.banner = 'FINAL LAP!';
    state.bannerTimer = 2;
    refreshStandings(state);
    return true;
  }

  if (name === 'drift') {
    // Mid-drift on lap 2 with a full orange charge, a paper plane away
    // and an ink puddle waiting on the racing line.
    state.screen = 'race';
    state.raceTime = 19.17;
    const s = len * 0.53;
    placeKart(state, rivals[0], s + 210, 30, 2, 418);
    placeKart(state, player, s, -18, 2, 436);
    placeKart(state, rivals[2], s - 150, 54, 2, 424);
    placeKart(state, rivals[4], s - 300, -48, 2, 402);
    placeKart(state, rivals[1], s - 470, 22, 2, 390);
    placeKart(state, rivals[6], s - 620, -30, 2, 378);
    placeKart(state, rivals[3], s - 790, 44, 2, 366);
    placeKart(state, rivals[5], s - 940, -12, 2, 352);
    player.drifting = true;
    player.driftDir = 1;
    player.driftCharge = 1.72;
    player.angle += 0.42;
    player.item = 'pepper3';
    player.itemUses = 1;
    player.bestLap = 12.041;
    rivals[2].shieldTimer = 8;
    const planeAt = pointAt(track, s + 120, 6);
    state.hazards.planes.push({
      x: planeAt.x, y: planeAt.y, angle: Math.atan2(planeAt.ty, planeAt.tx),
      speed: 640, target: rivals[0], owner: player, age: 0.4, life: 7,
    });
    const inkAt = pointAt(track, s - 210, -6);
    state.hazards.inks.push({ x: inkAt.x, y: inkAt.y, owner: rivals[4], age: 2, life: 26 });
    for (let i = 0; i < 26; i++) {
      spawnParticles(state, player.x - Math.cos(player.angle) * 20, player.y - Math.sin(player.angle) * 20, 1, {
        color: i % 2 ? '#fb8500' : '#ffd23f', speed: 190, life: 0.55, size: 4.4,
        angle: player.angle + Math.PI + 0.5, spread: 0.9,
      });
    }
    state.banner = '';
    state.bannerTimer = 0;
    refreshStandings(state);
    return true;
  }

  if (name === 'results') {
    // The player wins by a kart length; the full table shows every gap.
    state.screen = 'results';
    state.raceTime = 36.318;
    const s = len * 0.02;
    const times = [36.318, 36.71, 37.42, 38.05, 38.91, 39.62, 40.44, 42.18];
    const order = [player, rivals[2], rivals[0], rivals[4], rivals[1], rivals[5], rivals[6], rivals[3]];
    order.forEach((kart, i) => {
      placeKart(state, kart, s - i * 95, (i % 2 ? 34 : -34), LAPS, 300 - i * 14);
      kart.progress = LAPS * len - i * 95;
      kart.finished = true;
      kart.finishTime = times[i];
      kart.bestLap = 11.712 + i * 0.21;
    });
    player.bestLap = 11.712;
    for (let i = 0; i < 130; i++) {
      spawnParticles(state, player.x + (Math.random() - 0.5) * 900, player.y - 260 + Math.random() * 320, 1, {
        color: ['#ffd23f', '#ef476f', '#48cae4', '#06d6a0', '#f15bb5'][i % 5],
        speed: 60, life: 2.4, size: 5, gravity: 130,
      });
    }
    refreshStandings(state);
    state.standings = order;
    order.forEach((kart, i) => { kart.position = i + 1; });
    return true;
  }

  return false;
}
