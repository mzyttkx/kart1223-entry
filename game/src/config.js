// Comet Cove Kart GP — static configuration: tracks, racers, items, tuning.
// Everything the race needs that is data rather than behaviour lives here,
// so the physics, AI and renderer read one shared vocabulary.

export const GAME_TITLE = 'Comet Cove Kart GP';
export const LAPS = 3;
export const FIELD_SIZE = 8; // the player plus seven AI rivals

/** The eight racers: distinct kart colours, names and driving temperaments. */
export const RACERS = [
  { name: 'You', color: '#ffd23f', trim: '#e4572e', helmet: '#fff3d6', skill: 1.0, aggression: 0.5 },
  { name: 'Pip', color: '#ef476f', trim: '#8e2447', helmet: '#ffe5ec', skill: 0.985, aggression: 0.8 },
  { name: 'Moss', color: '#06d6a0', trim: '#047857', helmet: '#d1fae5', skill: 0.975, aggression: 0.4 },
  { name: 'Vega', color: '#118ab2', trim: '#073b4c', helmet: '#caf0f8', skill: 0.995, aggression: 0.65 },
  { name: 'Bram', color: '#9b5de5', trim: '#5a189a', helmet: '#e0aaff', skill: 0.965, aggression: 0.9 },
  { name: 'Suki', color: '#f15bb5', trim: '#a4133c', helmet: '#ffe5f1', skill: 0.98, aggression: 0.55 },
  { name: 'Orin', color: '#fb8500', trim: '#9a3412', helmet: '#ffe8cc', skill: 0.955, aggression: 0.35 },
  { name: 'Tess', color: '#00bbf9', trim: '#0353a4', helmet: '#e0f7ff', skill: 0.97, aggression: 0.7 },
];

/**
 * Items, weighted by race position in items.js so trailing karts draw the
 * comeback tools and the leader mostly draws defence.
 *  pepper  — turbo pepper: a burst of boost (triple when far behind)
 *  plane   — paper plane: homes to the kart ahead and spins it once
 *  ink     — ink puddle: dropped behind; whoever crosses it spins once
 *  bubble  — bubble shield: blocks one hit, then pops
 *  comet   — comet star: brief invincibility, speed and contact spins
 */
export const ITEMS = {
  pepper: { label: 'Turbo Pepper', glyph: '🌶', color: '#e4572e' },
  pepper3: { label: 'Triple Pepper', glyph: '🌶🌶🌶', color: '#e4572e' },
  plane: { label: 'Paper Plane', glyph: '✈', color: '#118ab2' },
  ink: { label: 'Ink Puddle', glyph: '●', color: '#22223b' },
  bubble: { label: 'Bubble Shield', glyph: '◯', color: '#48cae4' },
  comet: { label: 'Comet Star', glyph: '★', color: '#ffd23f' },
};

/** Kart tuning shared by the player and the AI (AI scales top speed by skill). */
export const TUNING = {
  topSpeed: 430, // px/s on tarmac
  reverseSpeed: 130,
  accel: 340,
  brake: 520,
  drag: 0.55, // exponential velocity decay per second when coasting
  steerRate: 2.65, // rad/s at full lock
  driftSteerRate: 3.6,
  grip: 7.5, // how fast velocity aligns to heading (lower while drifting)
  driftGrip: 2.1,
  offroadFactor: 0.42, // top-speed multiplier on grass / sand
  boostSpeed: 640,
  boostAccel: 900,
  kartRadius: 17,
  driftChargeBlue: 0.75, // seconds of drift for a mini-turbo
  driftChargeOrange: 1.6, // seconds for a super mini-turbo
};

/**
 * Three hand-laid circuits. `points` are closed Catmull-Rom control points
 * in world pixels; `shortcut` (optional) is a dirt cut across a hairpin
 * where the off-road penalty does not apply — find it by trying.
 * `theme` paints grass, road, kerbs and decorations.
 */
export const TRACKS = [
  {
    id: 'cove',
    name: 'Comet Cove',
    blurb: 'Seaside sweepers, a lighthouse hairpin and a dirt cut through the pines.',
    points: [
      [0, -980], [620, -900], [980, -520], [900, -60], [1180, 340], [900, 760],
      [380, 700], [120, 980], [-420, 900], [-760, 520], [-560, 60], [-980, -240],
      [-900, -700], [-420, -900],
    ],
    halfWidth: 96,
    shortcut: { x: -690, y: 300, rx: 300, ry: 210, angle: -0.5 },
    theme: {
      ground: '#57a773', groundAlt: '#4c9566', road: '#4a4e69', roadEdge: '#f2e9e4',
      kerbA: '#e4572e', kerbB: '#f7f7f2', deco: 'pine', water: '#48cae4', sky: '#caf0f8',
    },
  },
  {
    id: 'dunes',
    name: 'Dune Serpent',
    blurb: 'A slalom through sun-baked dunes; sand is slow, the racing line is gold.',
    points: [
      [0, -1050], [540, -820], [300, -420], [760, -140], [1080, 260], [720, 620],
      [900, 980], [260, 1080], [-260, 820], [-180, 380], [-720, 520], [-1040, 80],
      [-700, -380], [-900, -820], [-380, -1020],
    ],
    halfWidth: 92,
    shortcut: null,
    theme: {
      ground: '#e9c46a', groundAlt: '#ddb45c', road: '#6d6875', roadEdge: '#fff3d6',
      kerbA: '#2a9d8f', kerbB: '#f7f7f2', deco: 'cactus', water: '#90e0ef', sky: '#ffe8cc',
    },
  },
  {
    id: 'neon',
    name: 'Neon Harbor GP',
    blurb: 'Night docks, tight chicanes and boost pads glowing on the straights.',
    points: [
      [0, -900], [700, -980], [1100, -560], [760, -180], [1040, 220], [620, 520],
      [820, 940], [180, 820], [-240, 1060], [-820, 760], [-560, 300], [-1060, -60],
      [-820, -560], [-360, -760],
    ],
    halfWidth: 90,
    shortcut: { x: 830, y: -380, rx: 260, ry: 190, angle: 0.7 },
    theme: {
      ground: '#1d3557', groundAlt: '#1a2f4d', road: '#343a40', roadEdge: '#90e0ef',
      kerbA: '#f15bb5', kerbB: '#e0f7ff', deco: 'lamp', water: '#118ab2', sky: '#0b132b',
    },
  },
];
