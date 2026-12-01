// Emberfall Vale — crafting and building: campfires, torches and shelters,
// and the fuel that keeps the fire alive. This is where one resource is
// spent to save another.

import { FIRE, RECIPES, SHELTER, TORCH } from './config.js';
import { isNight, litFireNear, nearestNode, shelterNear } from './world.js';

/** Can the pack afford this recipe right now? */
export function canCraft(player, key) {
  const recipe = RECIPES[key];
  if (!recipe) return false;
  return Object.entries(recipe.cost).every(([item, n]) => (player.inv[item] ?? 0) >= n);
}

/** What a recipe costs, as a short string for the HUD. */
export function costText(key) {
  const recipe = RECIPES[key];
  return Object.entries(recipe.cost)
    .map(([item, n]) => `${n} ${item}`)
    .join(' + ');
}

/** Pay for a recipe out of the pack. */
function pay(player, key) {
  for (const [item, n] of Object.entries(RECIPES[key].cost)) {
    player.inv[item] -= n;
  }
}

/**
 * Try to craft `key` ('campfire' | 'torch' | 'shelter'). Returns an event
 * name, or null when it cannot be built here.
 */
export function tryCraft(state, key, events) {
  const { player, world } = state;
  if (!canCraft(player, key)) {
    events.push('cantCraft');
    return null;
  }
  if (key === 'torch') {
    if (player.torchLit) {
      events.push('cantCraft');
      return null;
    }
    pay(player, key);
    player.torchLit = true;
    player.torchFuelIn = 0;
    events.push('craftTorch');
    world.floats.push({ x: player.x, y: player.y - 34, text: 'Torch lit', life: 1.2 });
    return 'craftTorch';
  }
  // Structures need clear ground: not on top of another structure, not in
  // the pond. The shelter goes behind the warden, the fire ahead of them,
  // so a camp feels laid out rather than piled on one spot.
  const px = key === 'shelter' ? player.x - player.facing * 70 : player.x + player.facing * 44;
  const py = key === 'shelter' ? player.y + 46 : player.y + 26;
  for (const s of world.structures) {
    const dx = s.x - px;
    const dy = s.y - py;
    if (dx * dx + dy * dy < 90 * 90) {
      events.push('cantCraft');
      return null;
    }
  }
  const pond = world.pond;
  const pdx = (px - pond.x) / pond.rx;
  const pdy = (py - pond.y) / pond.ry;
  if (pdx * pdx + pdy * pdy < 1.1) {
    events.push('cantCraft');
    return null;
  }
  pay(player, key);
  if (key === 'campfire') {
    world.structures.push({
      kind: 'campfire',
      x: px,
      y: py,
      lit: true,
      burnIn: 0,
      flame: 0,
    });
    events.push('craftFire');
    world.floats.push({ x: px, y: py - 30, text: 'Campfire built!', life: 1.4 });
    return 'craftFire';
  }
  if (key === 'shelter') {
    world.structures.push({ kind: 'shelter', x: px, y: py, built: state.world.day });
    events.push('craftShelter');
    world.floats.push({ x: px, y: py - 40, text: 'Shelter built!', life: 1.4 });
    return 'craftShelter';
  }
  return null;
}

/** Burn fuel, flicker flames. Rain makes a fire eat twice as fast. Returns events (a fire going out). */
export function updateStructures(state, dt, events) {
  const { player, world } = state;
  for (let i = world.structures.length - 1; i >= 0; i -= 1) {
    const s = world.structures[i];
    if (s.kind === 'campfire' && s.lit) {
      s.flame += dt * 9;
      s.burnIn += dt;
      const burnSeconds = world.raining ? FIRE.burnSeconds / 2 : FIRE.burnSeconds;
      if (s.burnIn >= burnSeconds) {
        s.burnIn = 0;
        if (player.inv.wood > 0) {
          player.inv.wood -= 1;
        } else {
          s.lit = false;
          events.push('fireOut');
          world.floats.push({ x: s.x, y: s.y - 30, text: 'The fire died…', life: 1.6 });
        }
      }
      // Embers rise from a lit fire.
      if (Math.random() < 0.25) {
        world.particles.push({
          x: s.x + (Math.random() - 0.5) * 18,
          y: s.y - 6,
          vx: (Math.random() - 0.5) * 12,
          vy: -34 - Math.random() * 20,
          life: 0.7,
          kind: 'ember',
        });
      }
    }
  }
}

/**
 * Feed a lit campfire by hand: one E press beside it spends one wood from
 * the pack and restarts its burn clock. A fire the player cannot feed is
 * not a mechanic — it is a timer the player watches die — so the feed is
 * a deliberate action, not an automatic drain: the player chooses between
 * burning wood now or risking the dark later. Returns true when it fed.
 *
 * E is also the gather key, so gathering wins when a living node is in
 * reach: the warden chops the tree she is standing at instead of feeding
 * a fire that happens to be nearby.
 */
export function tryFeed(state, events) {
  const { player, world } = state;
  const fire = litFireNear(world, player.x, player.y, FIRE.feedRadius);
  if (!fire) return false;
  const near = nearestNode(world, player.x, player.y);
  if (near && near.dist < near.reach + 26) return false;
  if (player.inv.wood <= 0) {
    events.push('cantFeed');
    return false;
  }
  player.inv.wood -= 1;
  fire.burnIn = 0;
  events.push('feedFire');
  world.floats.push({ x: fire.x, y: fire.y - 30, text: 'Fed the fire', life: 1.2 });
  return true;
}

/**
 * Sleep in a nearby shelter: skip to dawn, rested but hungry. Sleeping is
 * only safe beside a lit campfire — without its light the wolves will find
 * the shelter, so the fire is what the whole night turns on.
 */
export function trySleep(state, events) {
  const { player, world } = state;
  const shelter = shelterNear(world, player.x, player.y, SHELTER.radius);
  if (!shelter) return false;
  if (!isNight(world)) {
    events.push('cantSleep');
    return false;
  }
  if (!litFireNear(world, player.x, player.y, FIRE.safeRadius)) {
    events.push('cantSleepNoFire');
    return false;
  }
  player.sleeping = true;
  events.push('sleep');
  return true;
}

/** Wake at dawn after sleeping: restore some health, spend hunger. */
export function wakeUp(state) {
  const { player, world } = state;
  player.sleeping = false;
  player.health = Math.min(100, player.health + 20);
  player.hunger = Math.max(5, player.hunger - 35);
  player.warmth = 100;
  world.floats.push({ x: player.x, y: player.y - 34, text: 'Rested. Dawn breaks.', life: 1.6 });
}
