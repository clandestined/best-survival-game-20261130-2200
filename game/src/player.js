// Emberfall Vale — the warden: movement, gathering, eating, swinging the
// hatchet, and the health / hunger / warmth that make it survival.

import { FIRE, FOOD, GATHER, PLAYER, SHELTER, TORCH, WORLD } from './config.js';
import { isNight, litFireNear, nearestNode, shelterNear } from './world.js';

/** A fresh warden, standing by the standing stones at the vale's heart. */
export function createPlayer(x, y) {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    facing: 1,
    // -1 left, 1 right; also the hatchet's swing side.
    aimX: 1,
    aimY: 0,
    health: PLAYER.maxHealth,
    hunger: PLAYER.maxHunger,
    warmth: PLAYER.maxWarmth,
    inv: { wood: 0, stone: 0, berries: 0 },
    torchLit: false,
    torchFuelIn: 0,
    // Gathering state: the node being worked and progress 0..1 per hit.
    gatherTarget: null,
    gatherProgress: 0,
    // Hatchet swing state.
    swingT: 0,
    swingCooldown: 0,
    swingHitDone: false,
    moving: false,
    walkPhase: 0,
    // Sleep state: sleeping skips the night.
    sleeping: false,
    // Last damage flash, for the renderer's red vignette.
    hurtFlash: 0,
    dead: false,
  };
}

/** Push the player out of solid nodes (trees, rocks, pond, bounds). */
function collide(player, world) {
  const solids = [];
  for (const t of world.trees) if (t.hits > 0) solids.push({ x: t.x, y: t.y, r: 20 * t.size });
  for (const r of world.rocks) if (r.hits > 0) solids.push({ x: r.x, y: r.y, r: 22 * r.size });
  for (const s of world.stones) solids.push({ x: s.x, y: s.y, r: 20 });
  for (const s of solids) {
    const dx = player.x - s.x;
    const dy = player.y - s.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const min = s.r + PLAYER.radius - 6;
    if (d > 0.01 && d < min) {
      player.x = s.x + (dx / d) * min;
      player.y = s.y + (dy / d) * min;
    }
  }
  // The pond is water, not a path: push the warden back to its shore.
  const pond = world.pond;
  const pdx = (player.x - pond.x) / pond.rx;
  const pdy = (player.y - pond.y) / pond.ry;
  const pd = pdx * pdx + pdy * pdy;
  if (pd < 1) {
    const d = Math.max(0.01, Math.sqrt(pd));
    player.x = pond.x + (pdx / d) * pond.rx;
    player.y = pond.y + (pdy / d) * pond.ry;
  }
  player.x = Math.max(24, Math.min(WORLD.width - 24, player.x));
  player.y = Math.max(24, Math.min(WORLD.height - 24, player.y));
}

/** One step of the warden. Returns events for sound and messages. */
export function updatePlayer(player, world, input, dt, events) {
  if (player.dead || player.sleeping) return;
  const night = isNight(world);
  const fire = litFireNear(world, player.x, player.y, FIRE.safeRadius);
  const shelter = shelterNear(world, player.x, player.y, SHELTER.radius);

  // Movement: WASD / arrows, normalised so diagonals are not faster.
  let mx = 0;
  let my = 0;
  if (input.left) mx -= 1;
  if (input.right) mx += 1;
  if (input.up) my -= 1;
  if (input.down) my += 1;
  if (mx !== 0 || my !== 0) {
    const len = Math.sqrt(mx * mx + my * my);
    mx /= len;
    my /= len;
    player.moving = true;
    player.walkPhase += dt * 9;
    player.facing = mx < 0 ? -1 : mx > 0 ? 1 : player.facing;
    player.aimX = mx;
    player.aimY = my;
  } else {
    player.moving = false;
  }
  player.x += mx * PLAYER.speed * dt;
  player.y += my * PLAYER.speed * dt;
  collide(player, world);

  // Gathering: hold E beside a living node; each hold fills one hit.
  const near = nearestNode(world, player.x, player.y);
  if (input.gather && near && near.dist < near.reach + 26) {
    if (player.gatherTarget !== near.node) {
      player.gatherTarget = near.node;
      player.gatherProgress = 0;
    }
    player.gatherProgress += dt / GATHER.holdSeconds;
    if (player.gatherProgress >= 1) {
      player.gatherProgress = 0;
      takeOneHit(player, world, near.node, events);
    }
  } else {
    player.gatherTarget = null;
    player.gatherProgress = 0;
  }

  // Hatchet swing: click or Space. The hit lands mid-swing.
  player.swingCooldown = Math.max(0, player.swingCooldown - dt);
  if (input.swing && player.swingCooldown <= 0 && player.swingT <= 0) {
    player.swingT = 0.28;
    player.swingCooldown = PLAYER.swingCooldown;
    player.swingHitDone = false;
    events.push('swing');
  }
  if (player.swingT > 0) {
    player.swingT -= dt;
    if (!player.swingHitDone && player.swingT < 0.16) {
      player.swingHitDone = true;
      events.push('swingHit');
    }
  }

  // Eating: F eats one berry.
  if (input.eat && player.inv.berries > 0 && player.hunger < PLAYER.maxHunger) {
    player.inv.berries -= 1;
    player.hunger = Math.min(PLAYER.maxHunger, player.hunger + FOOD.berryHunger);
    player.health = Math.min(PLAYER.maxHealth, player.health + FOOD.berryHealth);
    events.push('eat');
    world.floats.push({ x: player.x, y: player.y - 30, text: '+berry', life: 1.1 });
  }

  // Torch: burns wood from the pack while lit.
  if (player.torchLit) {
    player.torchFuelIn += dt;
    if (player.torchFuelIn >= TORCH.burnSeconds) {
      player.torchFuelIn = 0;
      if (player.inv.wood > 0) {
        player.inv.wood -= 1;
      } else {
        player.torchLit = false;
        events.push('torchOut');
      }
    }
  }

  // Hunger always falls; starving hurts.
  player.hunger = Math.max(0, player.hunger - (PLAYER.maxHunger / PLAYER.hungerSeconds) * dt);
  if (player.hunger <= 0) {
    player.health -= PLAYER.starveDamage * dt;
    events.push('starving');
  }

  // Warmth: cold at night away from fire, warm beside one. A shelter
  // counts as warm too, and a lit torch keeps some of the cold off — but
  // rain bites harder, so a wet night far from fire is dangerous. Freezing
  // hurts; being warm and fed heals.
  if (night && !fire && !shelter) {
    let rate = PLAYER.coldRate;
    if (world.raining) rate *= 1.5;
    if (player.torchLit) rate *= 0.5;
    player.warmth = Math.max(0, player.warmth - rate * dt);
  } else if (fire || shelter) {
    player.warmth = Math.min(PLAYER.maxWarmth, player.warmth + PLAYER.warmRate * dt);
  } else if (!night) {
    player.warmth = Math.min(PLAYER.maxWarmth, player.warmth + 6 * dt);
  }
  if (player.warmth <= 0) {
    player.health -= PLAYER.freezeDamage * dt;
    events.push('freezing');
  } else if (fire && player.hunger > 25 && player.health < PLAYER.maxHealth) {
    player.health = Math.min(PLAYER.maxHealth, player.health + PLAYER.recoverRate * dt);
  }

  if (player.hurtFlash > 0) player.hurtFlash -= dt * 2.4;
  if (player.health <= 0) {
    player.health = 0;
    player.dead = true;
    events.push('died');
  }
}

/** One gathered hit: the node loses a hit, the pack gains a unit. */
function takeOneHit(player, world, node, events) {
  node.hits -= 1;
  let gain = null;
  let label = '';
  if (node.kind === 'tree') {
    player.inv.wood += 1;
    gain = 'wood';
    label = '+1 Wood';
    events.push('chop');
  } else if (node.kind === 'rock') {
    player.inv.stone += 1;
    gain = 'stone';
    label = '+1 Stone';
    events.push('mine');
  } else {
    player.inv.berries += 2;
    gain = 'berries';
    label = '+2 Berries';
    events.push('pick');
  }
  if (node.kind === 'bush' && node.hits <= 0) node.regrowIn = GATHER.bushRegrowSeconds;
  world.floats.push({ x: node.x, y: node.y - 34, text: label, life: 1.1 });
  world.particles.push({
    x: node.x,
    y: node.y - 10,
    vx: (Math.random() - 0.5) * 40,
    vy: -30,
    life: 0.5,
    kind: gain,
  });
}

/** Damage the warden from a wolf's lunge. */
export function hurtPlayer(player, amount, fromX, fromY) {
  if (player.dead) return;
  player.health -= amount;
  player.hurtFlash = 1;
  const dx = player.x - fromX;
  const dy = player.y - fromY;
  const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  player.x += (dx / d) * 26;
  player.y += (dy / d) * 26;
  if (player.health <= 0) {
    player.health = 0;
    player.dead = true;
  }
}
