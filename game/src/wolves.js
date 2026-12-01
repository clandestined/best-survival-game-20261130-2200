// Emberfall Vale — the threat: gloomwolves. They come out at night, stalk
// from the dark, circle the warden, and lunge. Firelight keeps them back;
// dawn sends them running.

import { DAY_PORTION, FIRE, PLAYER, TORCH, WOLF, WORLD } from './config.js';
import { isNight, litFireNear } from './world.js';

let wolfId = 0;

/** One wolf, spawned at the edge of the dark. */
export function spawnWolf(x, y) {
  wolfId += 1;
  return {
    id: wolfId,
    x,
    y,
    health: WOLF.health,
    state: 'stalk',
    stateT: 0,
    lungeX: 0,
    lungeY: 0,
    attackCooldown: 0,
    growlT: 0,
    fleeX: 0,
    fleeY: 0,
    flash: 0,
  };
}

/** Spawn the night's wolves around the player, just out of sight. */
export function spawnNightWolves(state, rng) {
  const count = WOLF.countForDay(state.world.day);
  const spawned = [];
  for (let i = 0; i < count; i += 1) {
    const a = rng.range(0, Math.PI * 2);
    const x = state.player.x + Math.cos(a) * WOLF.spawnDistance;
    const y = state.player.y + Math.sin(a) * WOLF.spawnDistance;
    const wolf = spawnWolf(
      Math.max(40, Math.min(WORLD.width - 40, x)),
      Math.max(40, Math.min(WORLD.height - 40, y)),
    );
    state.wolves.push(wolf);
    spawned.push(wolf);
  }
  return spawned;
}

/** Distance from a wolf to the warden. */
function distToPlayer(wolf, player) {
  const dx = player.x - wolf.x;
  const dy = player.y - wolf.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Is this wolf kept back by firelight or torchlight right now? */
function keptBack(state, wolf) {
  const { world, player } = state;
  if (litFireNear(world, wolf.x, wolf.y, FIRE.safeRadius)) return true;
  if (player.torchLit) {
    const dx = player.x - wolf.x;
    const dy = player.y - wolf.y;
    if (dx * dx + dy * dy < TORCH.keepAway * TORCH.keepAway) return true;
  }
  return false;
}

/** One step for every wolf. Returns events for sound and messages. */
export function updateWolves(state, dt, events) {
  const { player, world } = state;
  const night = isNight(world);
  // Dawn: every wolf turns and runs. The flee is tied to true daylight —
  // before the dusk band starts (cycle < DAY_PORTION * 0.92) — not to
  // "not night": dusk and nightfall are not day, so a wolf staged at dusk
  // keeps stalking instead of turning tail. Live play is unchanged,
  // because no wolf exists before the night spawns them, and at dawn the
  // cycle wraps to 0, which is daylight, so the pack still flees then.
  if (world.cycle < DAY_PORTION * 0.92 && state.wolves.length > 0) {
    for (const wolf of state.wolves) {
      if (wolf.state !== 'flee') {
        wolf.state = 'flee';
        wolf.stateT = 0;
        const dx = wolf.x - player.x;
        const dy = wolf.y - player.y;
        const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        wolf.fleeX = dx / d;
        wolf.fleeY = dy / d;
      }
    }
  }
  for (let i = state.wolves.length - 1; i >= 0; i -= 1) {
    const wolf = state.wolves[i];
    wolf.attackCooldown = Math.max(0, wolf.attackCooldown - dt);
    wolf.growlT -= dt;
    if (wolf.flash > 0) wolf.flash -= dt * 3;
    const d = distToPlayer(wolf, player);
    wolf.faceX = d > 0.01 ? (player.x - wolf.x) / d : 1;
    wolf.faceY = d > 0.01 ? (player.y - wolf.y) / d : 0;

    if (wolf.state === 'flee') {
      wolf.x += wolf.fleeX * WOLF.speed * 1.15 * dt;
      wolf.y += wolf.fleeY * WOLF.speed * 1.15 * dt;
      wolf.stateT += dt;
      if (wolf.stateT > 2.5 || wolf.x < 0 || wolf.y < 0 || wolf.x > WORLD.width || wolf.y > WORLD.height) {
        state.wolves.splice(i, 1);
      }
      continue;
    }
    if (player.dead) {
      // No prey left: drift away.
      wolf.state = 'flee';
      wolf.stateT = 0;
      wolf.fleeX = wolf.x > player.x ? 1 : -1;
      wolf.fleeY = -0.4;
      continue;
    }
    if (wolf.growlT <= 0 && d < 420 && night) {
      wolf.growlT = 4 + Math.random() * 3;
      events.push('growl');
    }

    if (wolf.state === 'stalk') {
      const dx = player.x - wolf.x;
      const dy = player.y - wolf.y;
      const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const speed = keptBack(state, wolf) ? WOLF.stalkSpeed * 0.4 : WOLF.stalkSpeed;
      wolf.x += (dx / len) * speed * dt;
      wolf.y += (dy / len) * speed * dt;
      if (d < WOLF.circleRadius + 40) {
        wolf.state = 'circle';
        wolf.stateT = 0;
      }
    } else if (wolf.state === 'circle') {
      // Circle the warden, closing slowly — unless firelight holds them off.
      wolf.stateT += dt;
      const dx = player.x - wolf.x;
      const dy = player.y - wolf.y;
      const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const tangentX = -dy / len;
      const tangentY = dx / len;
      // Hold the orbit: inside the ring the wolf drifts out, outside it it
      // drifts in, so the ring is a stable orbit, not a spiral. The old
      // sign was inverted — (circleRadius - d) — which pulled the wolf in
      // below the ring and flung it out above it; at 10x sleep steps a
      // wolf that slipped out accelerated away to thousands of pixels.
      const closing = keptBack(state, wolf) ? 0 : 26;
      const approach = (d - WOLF.circleRadius) * 0.6 + closing;
      wolf.x += (tangentX * WOLF.stalkSpeed * 0.8 + (dx / len) * approach) * dt;
      wolf.y += (tangentY * WOLF.stalkSpeed * 0.8 + (dy / len) * approach) * dt;
      // A lunge into the firelight is not a lunge the game promises: a
      // warden standing in a lit fire's glow is safe, and the wolves know
      // it — they circle and menace, but they do not cross the glow.
      // Without this gate a wolf orbiting a sleeping warden slips outside
      // the fire's radius on the far side and bites a player who did
      // everything right, which breaks the "lit fire = safe sleep" promise
      // the whole night turns on. The bite that wakes the warden must come
      // from the fire dying, not from the orbit's geometry.
      const playerSafe = litFireNear(world, player.x, player.y, FIRE.safeRadius) !== null;
      if (!playerSafe && !keptBack(state, wolf) && d < WOLF.lungeRange && wolf.attackCooldown <= 0) {
        wolf.state = 'lunge';
        wolf.stateT = 0;
        wolf.lungeX = dx / len;
        wolf.lungeY = dy / len;
        events.push('lunge');
      }
      if (wolf.stateT > 9 && !playerSafe && !keptBack(state, wolf)) {
        // Impatient: lunge anyway from further out.
        wolf.state = 'lunge';
        wolf.stateT = 0;
        wolf.lungeX = dx / len;
        wolf.lungeY = dy / len;
      }
    } else if (wolf.state === 'lunge') {
      wolf.stateT += dt;
      // Measure the bite before moving as well as after: at 10x sleep
      // steps a lunge covers 55px a frame, so a post-move check alone can
      // jump clean past the warden (13px away, then 42px past) without the
      // bite ever registering. The closest approach on the step is what
      // counts — a sleeping warden must be woken by the bite the game
      // promises.
      const bdBefore = Math.hypot(player.x - wolf.x, player.y - wolf.y);
      wolf.x += wolf.lungeX * WOLF.lungeSpeed * dt;
      wolf.y += wolf.lungeY * WOLF.lungeSpeed * dt;
      // Measure the bite after moving: a lunge that visibly touches must land.
      const bdx = player.x - wolf.x;
      const bdy = player.y - wolf.y;
      const bd = Math.min(bdBefore, Math.sqrt(bdx * bdx + bdy * bdy));
      if (bd < 34 && wolf.attackCooldown <= 0) {
        wolf.attackCooldown = WOLF.attackCooldown;
        events.push({ type: 'wolfBite', wolf, damage: WOLF.attackDamage });
        wolf.state = 'circle';
        wolf.stateT = 0;
      } else if (wolf.stateT > 0.55) {
        wolf.state = 'circle';
        wolf.stateT = 0;
      }
    }
  }
}

/** The hatchet's swing: wolves caught in the arc take damage and are thrown back. */
export function swingHitsWolves(state, events) {
  const { player } = state;
  const reach = PLAYER.swingReach + PLAYER.radius;
  const arc = PLAYER.swingArc;
  const aim = Math.atan2(player.aimY, player.aimX);
  for (let i = state.wolves.length - 1; i >= 0; i -= 1) {
    const wolf = state.wolves[i];
    const dx = wolf.x - player.x;
    const dy = wolf.y - player.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > reach) continue;
    let diff = Math.atan2(dy, dx) - aim;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > arc / 2) continue;
    wolf.health -= PLAYER.swingDamage;
    wolf.flash = 1;
    wolf.x += (dx / Math.max(1, d)) * 70;
    wolf.y += (dy / Math.max(1, d)) * 70;
    events.push('hitWolf');
    state.world.particles.push({
      x: wolf.x, y: wolf.y - 8, vx: (Math.random() - 0.5) * 60, vy: -40, life: 0.4, kind: 'hit',
    });
    if (wolf.health <= 0) {
      events.push('wolfFled');
      state.world.floats.push({ x: wolf.x, y: wolf.y - 30, text: 'Driven off!', life: 1.2 });
      state.wolves.splice(i, 1);
    } else {
      // A hurt wolf backs off and circles wider.
      wolf.state = 'circle';
      wolf.stateT = 0;
    }
  }
}
