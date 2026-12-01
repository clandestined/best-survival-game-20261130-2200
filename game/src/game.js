// Emberfall Vale — the game itself: one state, one step. The browser loop in
// main.js and the headless self-test in selftest.js both drive this, so a
// play-test exercises exactly what the player plays.

import { SHELTER, WIN_DAY, WOLF } from './config.js';
import { tryCraft, trySleep, updateStructures, wakeUp } from './crafting.js';
import { createPlayer, hurtPlayer, updatePlayer } from './player.js';
import { makeRng } from './random.js';
import { createWorld, isNight, shelterNear, updateWorld } from './world.js';
import { spawnNightWolves, swingHitsWolves, updateWolves } from './wolves.js';

/** A fresh game: a new valley, the warden at its heart, day one. */
export function createGame(seed) {
  const rng = makeRng(seed);
  const world = createWorld(seed);
  const player = createPlayer(1200, 900);
  return {
    seed,
    rng,
    world,
    player,
    wolves: [],
    frame: 0,
    screen: 'title',
    won: false,
    objective: '',
    nightSpawned: false,
    spawnIn: 0,
    stats: { gathered: 0, drivenOff: 0 },
  };
}

/**
 * One fixed step of the game. `input` is the frame's read keys (see
 * input.js). Returns the frame's events: sounds, toasts and state changes.
 */
export function stepGame(state, input, dt) {
  const events = [];
  const { world, player } = state;
  if (state.screen !== 'play') return events;
  state.frame += 1;

  // Crafting keys are edge triggers: one press, one attempt.
  if (input.craft1) tryCraft(state, 'campfire', events);
  if (input.craft2) tryCraft(state, 'torch', events);
  if (input.craft3) tryCraft(state, 'shelter', events);

  // Sleeping fast-forwards the night, ten times as fast. The wolves keep
  // hunting in real time: if the fire dies mid-sleep they close in, and a
  // bite wakes the warden.
  if (player.sleeping) {
    const wEvents = updateWorld(world, dt * 10, state.rng);
    updateStructures(state, dt, events);
    updateWolves(state, dt, events);
    for (const e of events) {
      if (e && typeof e === 'object' && e.type === 'wolfBite') {
        hurtPlayer(player, e.damage, e.wolf.x, e.wolf.y);
        wakeUp(state);
        events.push('hurt');
        events.push('wokenByWolf');
        world.shake = 1;
      }
    }
    for (const e of wEvents) {
      if (e === 'dawn') {
        // Only wake once: a wolf may already have woken the warden.
        if (player.sleeping) wakeUp(state);
        events.push('dawn');
        if (world.day >= WIN_DAY) {
          state.won = true;
          state.screen = 'win';
          events.push('win');
        }
      }
    }
    if (player.dead && state.screen === 'play') {
      state.screen = 'over';
      events.push('lose');
    }
    return events;
  }

  const wEvents = updateWorld(world, dt, state.rng);
  for (const e of wEvents) {
    events.push(e);
    if (e === 'dawn') {
      state.nightSpawned = false;
      if (world.day >= WIN_DAY) {
        state.won = true;
        state.screen = 'win';
        events.push('win');
      }
    }
    if (e === 'night' && !state.nightSpawned) {
      state.nightSpawned = true;
      spawnNightWolves(state, state.rng);
      events.push('wolves');
    }
  }

  // If the night's pack was driven off, more wolves trickle in.
  if (isNight(world)) {
    state.spawnIn -= dt;
    if (state.wolves.length < WOLF.countForDay(world.day) && state.spawnIn <= 0) {
      state.spawnIn = 14;
      spawnNightWolves(state, state.rng);
      events.push('wolves');
    }
  }

  // Bedding down beats gathering: pressing E beside a shelter at night
  // sleeps, even when a tree or bush stands in reach. A failed attempt is
  // never silent — trySleep reports why.
  if (input.gather && isNight(world) && shelterNear(world, player.x, player.y, SHELTER.radius)) {
    trySleep(state, events);
  }

  updatePlayer(player, world, input, dt, events);
  // A swing that lands mid-animation hits wolves caught in its arc.
  if (events.includes('swingHit')) swingHitsWolves(state, events);
  updateWolves(state, dt, events);
  // A wolf's bite lands through an event, so the game owns the damage.
  for (const e of events) {
    if (e && typeof e === 'object' && e.type === 'wolfBite') {
      hurtPlayer(player, e.damage, e.wolf.x, e.wolf.y);
      events.push('hurt');
      world.shake = 1;
    }
  }
  updateStructures(state, dt, events);

  if (player.dead && state.screen === 'play') {
    state.screen = 'over';
    events.push('lose');
  }
  return events;
}
