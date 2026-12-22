// Comet Cove Kart GP — race orchestration: screens (title, countdown,
// race, pause, results), the fixed-step update, lap and finish detection,
// standings, and turning race events into sound, particles and banners.

import { FIELD_SIZE, LAPS, RACERS, TRACKS } from './config.js';
import { buildTrack } from './track.js';
import { aiInput, collideKarts, createKart, stepKart } from './kart.js';
import { aiUseItem, createHazards, stepHazards, stepItemBoxes, useItem } from './items.js';
import { clearPresses, consumeItemPress, consumePress, driveInput, initInput } from './input.js';
import { drawScene, formatTime, ordinal, spawnParticles, stepParticles, titleCardRects } from './render.js';
import { initAudio, isMuted, setEngine, sfx, toggleMute } from './audio.js';
import { poseShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let viewW = 1280;
let viewH = 720;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const trackPreviews = TRACKS.map((def) => buildTrack(def));

const state = {
  screen: 'title',
  trackIndex: 0,
  track: trackPreviews[0],
  trackPreviews,
  karts: [],
  player: null,
  standings: [],
  hazards: createHazards(),
  particles: [],
  raceTime: 0,
  countdown: 0,
  banner: '',
  bannerTimer: 0,
  time: 0,
  muted: false,
  shotMode: false,
  finishDelay: 0,
};

/** Fresh field on the grid for the chosen track. Player starts 4th. */
function setupRace(trackIndex) {
  state.trackIndex = trackIndex;
  state.track = buildTrack(TRACKS[trackIndex]);
  const gridOrder = [3, 1, 2, 0, 4, 5, 6, 7]; // racer index per grid slot
  state.karts = gridOrder.map((racerIdx, slot) =>
    createKart(state.track, RACERS[racerIdx], slot, racerIdx === 0));
  state.player = state.karts.find((k) => k.isPlayer);
  state.hazards = createHazards();
  state.particles = [];
  state.raceTime = 0;
  state.banner = '';
  state.bannerTimer = 0;
  state.finishDelay = 0;
  updateStandings();
}

function startCountdown() {
  setupRace(state.trackIndex);
  state.screen = 'countdown';
  state.countdown = 3.6;
  state.lastBeep = 4;
  clearPresses();
  announce(`${TRACKS[state.trackIndex].name}. ${LAPS} laps against ${FIELD_SIZE - 1} rivals. On the grid.`);
}

function updateStandings() {
  state.standings = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  state.standings.forEach((kart, i) => { kart.position = i + 1; });
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function showBanner(text, seconds = 2.2) {
  state.banner = text;
  state.bannerTimer = seconds;
}

/** Lap crossing, best-lap bookkeeping and the finish, per kart. */
function checkLaps(kart) {
  const len = state.track.length;
  const lapNow = Math.floor(kart.progress / len) + 1;
  if (lapNow > kart.lap && !kart.finished) {
    if (kart.lap >= 1 && state.raceTime > 0) {
      const lapTime = state.raceTime - kart.lapStart;
      kart.lastLap = lapTime;
      if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
    }
    kart.lapStart = state.raceTime;
    kart.lap = lapNow;
    if (kart.isPlayer && lapNow <= LAPS) {
      const final = lapNow === LAPS;
      showBanner(final ? 'FINAL LAP!' : `LAP ${lapNow} — ${formatTime(kart.lastLap)}`);
      sfx.lap(final);
      announce(final ? 'Final lap.' : `Lap ${lapNow} of ${LAPS}, ${ordinal(kart.position)}.`);
    }
  }
  if (!kart.finished && kart.progress >= LAPS * len) {
    kart.finished = true;
    kart.finishTime = state.raceTime;
    if (kart.isPlayer) {
      showBanner(kart.position === 1 ? '🏁 YOU WIN!' : `🏁 FINISH — ${ordinal(kart.position)}`, 3);
      sfx.finish();
      state.finishDelay = 1.6;
      for (let i = 0; i < 90; i++) {
        spawnParticles(state, kart.x + (Math.random() - 0.5) * 520, kart.y - 180, 1, {
          color: ['#ffd23f', '#ef476f', '#48cae4', '#06d6a0'][i % 4],
          speed: 90, life: 1.8, size: 5, gravity: 240,
        });
      }
      announce(`Finished ${ordinal(kart.position)} in ${formatTime(kart.finishTime)}.`);
    }
  }
}

/** Turn one-shot race events into sound, particles and banners. */
function handleEvents(events) {
  for (const event of events) {
    const kart = event.kart;
    const nearPlayer = Math.hypot(kart.x - state.player.x, kart.y - state.player.y) < 620;
    switch (event.type) {
      case 'pad':
        if (kart.isPlayer) sfx.pad();
        break;
      case 'driftBoost':
        if (kart.isPlayer) sfx.driftBoost(event.tier);
        spawnParticles(state, kart.x, kart.y, 14, {
          color: event.tier > 1 ? '#fb8500' : '#48cae4', speed: 220, life: 0.4, size: 4,
          angle: kart.angle + Math.PI, spread: 0.8,
        });
        break;
      case 'boost':
        if (nearPlayer) sfx.boost();
        break;
      case 'pickup':
        if (kart.isPlayer) sfx.pickup();
        spawnParticles(state, kart.x, kart.y - 14, 10, { color: '#90e0ef', speed: 130, life: 0.45, size: 3.6 });
        break;
      case 'itemReady':
        if (kart.isPlayer) {
          sfx.itemReady();
          announce('Item ready. Press E to use it.');
        }
        break;
      case 'planeLaunch':
        if (nearPlayer) sfx.plane();
        if (event.target?.isPlayer) showBanner('✈ INCOMING PLANE!', 1.4);
        break;
      case 'spin':
        if (nearPlayer) sfx.spin();
        spawnParticles(state, kart.x, kart.y, 16, { color: '#ffd23f', speed: 170, life: 0.6, size: 4 });
        if (kart.isPlayer) showBanner('SPUN OUT!', 1.3);
        else if (event.source?.isPlayer) showBanner(`💥 ${kart.racer.name} spun!`, 1.3);
        break;
      case 'shieldPop':
        if (nearPlayer) sfx.shieldPop();
        if (kart.isPlayer) showBanner('🫧 SHIELD SAVED YOU!', 1.4);
        break;
      case 'comet':
        if (nearPlayer) sfx.boost();
        if (kart.isPlayer) showBanner('★ COMET STAR!', 1.6);
        break;
      default:
        break;
    }
  }
}

/** Continuous particle trails: drift sparks, boost flames, comet glitter. */
function emitTrails(dt) {
  for (const kart of state.karts) {
    if (kart.drifting && kart.speed > 200) {
      const color = kart.driftCharge >= 1.6 ? '#fb8500'
        : kart.driftCharge >= 0.75 ? '#48cae4' : '#e9ecef';
      spawnParticles(state,
        kart.x - Math.cos(kart.angle) * 18, kart.y - Math.sin(kart.angle) * 18,
        2, { color, speed: 150, life: 0.38, size: 3.6, angle: kart.angle + Math.PI + kart.driftDir * 0.6, spread: 0.7 });
    }
    if ((kart.boostTimer > 0 || kart.cometTimer > 0) && kart.speed > 240) {
      spawnParticles(state,
        kart.x - Math.cos(kart.angle) * 26, kart.y - Math.sin(kart.angle) * 26,
        2, { color: kart.cometTimer > 0 ? '#ffd23f' : '#fb8500', speed: 90, life: 0.34, size: 4.6, angle: kart.angle + Math.PI, spread: 0.45 });
    }
    if (kart.offroad && kart.speed > 220 && Math.random() < dt * 22) {
      spawnParticles(state, kart.x, kart.y, 1, {
        color: 'rgba(190,160,110,0.9)', speed: 110, life: 0.5, size: 5,
        angle: kart.angle + Math.PI, spread: 1.1,
      });
    }
  }
}

function stepRace(dt) {
  state.raceTime += dt;
  const events = [];
  const playerInput = state.player.finished
    ? aiInput(state.track, state.player, state.player, dt)
    : driveInput(viewW);
  if (!state.player.finished && consumeItemPress()) {
    useItem(state.player, state.standings, state.hazards, events);
  }
  for (const kart of state.karts) {
    const input = kart.isPlayer
      ? playerInput
      : aiInput(state.track, kart, state.player, dt);
    stepKart(state.track, kart, input, dt, state.raceTime, events);
    if (!kart.isPlayer && !kart.finished) {
      aiUseItem(kart, state.standings, state.hazards, dt, events);
    }
    checkLaps(kart);
  }
  collideKarts(state.karts, events);
  stepHazards(state.hazards, state.karts, dt, events);
  stepItemBoxes(state.track, state.karts, dt, events);
  updateStandings();
  handleEvents(events);
  emitTrails(dt);

  if (state.player.finished && state.finishDelay > 0) {
    state.finishDelay -= dt;
    if (state.finishDelay <= 0) {
      // Project unfinished rivals' times so the table shows every gap.
      for (const kart of state.karts) {
        if (!kart.finished) {
          const remaining = LAPS * state.track.length - kart.progress;
          kart.finishTime = state.raceTime + remaining / Math.max(180, kart.speed);
          kart.finished = true;
        }
      }
      updateStandings();
      state.screen = 'results';
      clearPresses();
    }
  }
}

function stepCountdown(dt) {
  const before = state.countdown;
  state.countdown -= dt;
  for (const mark of [2.6, 1.6, 0.6]) {
    if (before > mark && state.countdown <= mark) sfx.countdown(mark === 0.6);
  }
  if (state.countdown <= 0) {
    state.screen = 'race';
    state.raceTime = 0;
    for (const kart of state.karts) kart.lapStart = 0;
    clearPresses();
    announce('Go!');
  }
}

function handleKeys() {
  if (consumePress('KeyM')) {
    state.muted = toggleMute();
  }
  if (state.screen === 'title') {
    for (let i = 0; i < TRACKS.length; i++) {
      if (consumePress(`Digit${i + 1}`)) {
        state.trackIndex = i;
        state.track = trackPreviews[i];
        sfx.click();
      }
    }
    if (consumePress('Enter')) startCountdown();
  } else if (state.screen === 'race') {
    if (consumePress('KeyP') || consumePress('Escape')) state.screen = 'paused';
    if (consumePress('KeyR')) startCountdown();
  } else if (state.screen === 'paused') {
    if (consumePress('KeyP') || consumePress('Escape')) state.screen = 'race';
    if (consumePress('KeyR')) startCountdown();
    if (consumePress('KeyT')) toTitle();
  } else if (state.screen === 'results') {
    if (consumePress('Enter')) {
      state.trackIndex = (state.trackIndex + 1) % TRACKS.length;
      startCountdown();
    }
    if (consumePress('KeyR')) startCountdown();
    if (consumePress('KeyT')) toTitle();
  } else if (state.screen === 'countdown') {
    if (consumePress('KeyT')) toTitle();
  }
}

function toTitle() {
  state.screen = 'title';
  state.track = trackPreviews[state.trackIndex];
  clearPresses();
}

canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  if (state.screen === 'title') {
    const rects = titleCardRects(viewW, viewH);
    const hit = rects.findIndex((r) =>
      e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h);
    if (hit >= 0) {
      state.trackIndex = hit;
      startCountdown();
    }
  }
});

initInput(canvas, initAudio);
setupRace(0);

// Screenshot poses (?shot=grid|race|drift|results) freeze a real moment.
const shotName = new URLSearchParams(window.location.search).get('shot');
if (shotName && poseShot(state, shotName)) {
  state.shotMode = true;
} else {
  state.screen = 'title';
  state.track = trackPreviews[0];
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.shotMode) {
    drawScene(ctx, state, viewW, viewH);
    return;
  }
  state.time += dt;
  state.bannerTimer = Math.max(0, state.bannerTimer - dt);
  handleKeys();
  if (state.screen === 'countdown') stepCountdown(dt);
  else if (state.screen === 'race') {
    // Two physics substeps keep kart contact stable at low frame rates.
    stepRace(dt / 2);
    if (state.screen === 'race') stepRace(dt / 2);
  }
  if (state.screen !== 'paused') stepParticles(state, dt);
  const racing = state.screen === 'race' || state.screen === 'countdown';
  setEngine(
    Math.min(1, state.player.speed / 640),
    state.player.boostTimer > 0,
    racing,
  );
  state.muted = isMuted();
  drawScene(ctx, state, viewW, viewH);
}
requestAnimationFrame(frame);
