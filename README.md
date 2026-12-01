# Emberfall Vale

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/clandestined/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/clandestined/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Game](https://img.shields.io/badge/game-2D%20survival-green)](game/index.html)

**Emberfall Vale** is an original 2D top-down survival game, built for the
[make.fun best survival game bounty](https://make.fun/c/best-survival-game-20261130-2200).

You are Wren, the last ember-warden of a valley that forgot the sun. By day
you gather wood, stone and berries from the pines and rocks. Before dark you
raise a campfire — its light is the only thing the gloomwolves fear. Build a
lean-to shelter and sleep the night away, if you dare close your eyes.
Survive until the dawn of the fourth day.

## How to play

Open `game/index.html` in a desktop browser (or serve the `game/` folder
with any static server). No network, no build step, no install.

| Input | Action |
| --- | --- |
| WASD / arrows | Walk |
| E (hold) | Gather beside a tree, rock or berry bush; sleep beside a shelter at night |
| E (press) | Feed a lit campfire one wood (adds one burn cycle of fuel; the Fire slot shows fuel) |
| Click / Space | Swing the hatchet |
| F | Eat a berry |
| 1 | Build a campfire (5 wood + 3 stone) |
| 2 | Light a torch (2 wood) |
| 3 | Build a lean-to shelter (12 wood + 6 stone) |
| M | Mute |

## The loop

- **Gather → craft → survive.** Wood and stone become fire, light and
  shelter; berries become the food that keeps you walking.
- **Day and night change what is safe.** At night the gloomwolves come out,
  the cold bites, and only firelight holds the dark back. Sleeping in a
  shelter skips the night — but only beside a lit campfire, and the fire
  burns through the night at the same rate as the hours passing: if it runs
  out of wood while you sleep, a wolf's bite wakes you. Feed it with E, and
  keep 1 wood in reserve before dusk — one night burns about that much (3 in the rain, when the fire eats twice as fast).
- **Every resource is a choice.** Wood fed to the campfire cannot become a
  shelter; a torch burns the wood that would have kept the fire alive.
- **Weather.** Rain sweeps across the valley from the second day on: it
  makes the cold bite harder and the campfire eat twice as fast.

## Structure

The game's own source is split into files with one clear job each, under
`game/src/`:

- `config.js` — tuning, recipes and rules
- `random.js` — the seeded random source (one seed grows one valley)
- `world.js` — terrain, resources, the day-night clock and weather
- `player.js` — the warden: movement, gathering, health / hunger / warmth
- `wolves.js` — the gloomwolves: stalking, circling, lunging
- `crafting.js` — campfires, torches, shelters and the fuel that feeds them
- `audio.js` — every sound, synthesized with WebAudio
- `render.js` — the valley, its light, and the HUD
- `input.js` — keyboard and mouse
- `shots.js` — staged screenshot scenes (the real game, played forward)
- `selftest.js` — a headless play-test (`?selftest=1`)
- `game.js` — one state, one step; the loop and the self-test share it
- `main.js` — the browser boot

All art is drawn in code and all sound is synthesized — nothing is borrowed,
and the game loads nothing over the network.

## Entry

`main.ts` hands the game in for make.fun: it copies `game/` and
`screenshots/` to `/output` and writes `/output/dossier.json`.
