[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/mzyttkx/kart1223-entry/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/mzyttkx/kart1223-entry/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

# Comet Cove Kart GP

Original kart racer for make.fun `best-kart-racer-game-20261222-1600`
($100, deadline 2026-12-24 00:00 CST). Eight karts, three laps, three
hand-laid circuits — Comet Cove (seaside sweepers and a dirt cut through
the pines), Dune Serpent (a slalom where the sand is slow) and Neon
Harbor GP (night docks and glowing boost pads). You start fourth on the
grid under the start lights; the finish is yours to cross first.

Drifting is the skill: hold Space through a corner and the kart slides
with intent, sparks turning blue then orange as the charge builds —
release for a mini-turbo, hold longer for the super. Items are drawn by
race position, so the leader mostly gets a bubble shield while the back
of the pack draws triple turbo peppers, homing paper planes and the
comet star; a hit spins you exactly once, and the shield pops instead.
Boost pads fire on the straights, two tracks hide a dirt shortcut across
a hairpin, and the AI rivals take racing lines, brake for curvature,
drift the long corners, dive for the shortcut and use their items.
HUD: position, lap counter, race clock with best lap, item slot,
standings, speed and drift meters, and a live minimap. Synthesised
WebAudio engine, countdown, pickups, boosts and fanfare — no assets,
no network.

## Play

- Drive: `WASD` / arrow keys (or hold the mouse to steer and go).
- Drift: `Space` / `Shift` while steering; release to fire the turbo.
- Item: `E`, `Enter` or click. Pause `P`, mute `M`, restart `R`.
- Title screen: `1`–`3` or click a track card, `Enter` to race.
  Results: `Enter` next track, `R` rematch, `T` track select.

## Build / hand-in

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to `$MAKEFUN_OUTPUT_DIR` and builds `dossier.json` via
the kit's unchanged `vendor/makefun-game.ts`. The game is plain static
files split by job — `game/src/config.js` (tracks, racers, items),
`track.js` (spline geometry, progress, shortcuts), `kart.js` (physics,
drift, AI), `items.js` (position-weighted draws, hazards), `render.js`
(world, HUD, minimap, screens), `audio.js`, `input.js`, `shots.js`,
`main.js` — and plays offline with no network request.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
node serve.ts   # http://localhost:8080
```

## Screenshots

`shots.json` poses real game states for the maker's browser screenshots:
`?shot=race` (cover: final lap, second place, item boxes ahead),
`?shot=grid`, `?shot=drift`, `?shot=results`, saved as
`screenshots/1-race.jpg`, `2-grid.jpg`, `3-drift.jpg`, `4-results.jpg`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)</sub>
