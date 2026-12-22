// Synthesised WebAudio: engine hum that tracks speed, countdown beeps,
// pickup chimes, boost whooshes, spin-outs and a finish fanfare.
// No audio files, no network — oscillators and filtered noise only.

let ctx = null;
let master = null;
let engineOsc = null;
let engineGain = null;
let muted = false;

/** Create the context on first user gesture (browser autoplay rules). */
export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 60;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 520;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(filter).connect(engineGain).connect(master);
  engineOsc.start();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

/** Engine pitch and volume follow the player's speed and boost state. */
export function setEngine(speedRatio, boosting, racing) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  const freq = 55 + speedRatio * 165 + (boosting ? 55 : 0);
  engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
  engineGain.gain.setTargetAtTime(racing ? 0.045 + speedRatio * 0.05 : 0, t, 0.1);
}

function tone(freq, dur, type = 'sine', vol = 0.22, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol = 0.18, fromHz = 400, toHz = 2400) {
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(fromHz, t0);
  filter.frequency.exponentialRampToValueAtTime(toHz, t0 + dur);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  source.connect(filter).connect(gain).connect(master);
  source.start(t0);
}

/** One-shot sound effects, named for the race events that trigger them. */
export const sfx = {
  countdown(final) {
    tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.16);
  },
  pickup() {
    tone(660, 0.09, 'sine', 0.18);
    tone(990, 0.12, 'sine', 0.18, null, 0.07);
  },
  itemReady() {
    tone(880, 0.08, 'triangle', 0.2);
    tone(1320, 0.14, 'triangle', 0.2, null, 0.06);
  },
  boost() {
    noiseBurst(0.45, 0.2, 300, 3200);
    tone(220, 0.4, 'sawtooth', 0.08, 660);
  },
  driftBoost(tier) {
    noiseBurst(0.35, 0.16, 500, tier > 1 ? 4200 : 3000);
  },
  pad() {
    tone(520, 0.25, 'square', 0.1, 1040);
  },
  spin() {
    tone(700, 0.55, 'sine', 0.2, 140);
  },
  shieldPop() {
    tone(1200, 0.2, 'sine', 0.2, 300);
    noiseBurst(0.15, 0.12, 1800, 600);
  },
  plane() {
    noiseBurst(0.5, 0.12, 900, 2600);
  },
  lap(finalLap) {
    tone(784, 0.14, 'triangle', 0.2);
    tone(finalLap ? 1175 : 988, 0.22, 'triangle', 0.2, null, 0.12);
  },
  finish() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.34, 'triangle', 0.22, null, i * 0.14));
  },
  click() {
    tone(700, 0.06, 'sine', 0.12);
  },
};
