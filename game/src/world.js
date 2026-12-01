// Emberfall Vale — the valley itself: terrain, resources, the day-night
// clock and the weather. Everything here is decided by the seed, so the
// same seed always grows the same valley.

import { CYCLE, DAY_PORTION, GATHER, WEATHER, WORLD } from './config.js';
import { makeRng } from './random.js';

const MARGIN = 90;

/** Scatter `count` points inside the valley, keeping them apart. */
function scatter(rng, count, minGap, placed) {
  const points = [];
  let guard = 0;
  while (points.length < count && guard < count * 40) {
    guard += 1;
    const x = rng.range(MARGIN, WORLD.width - MARGIN);
    const y = rng.range(MARGIN, WORLD.height - MARGIN);
    let clear = true;
    for (const other of placed) {
      const dx = other.x - x;
      const dy = other.y - y;
      if (dx * dx + dy * dy < minGap * minGap) {
        clear = false;
        break;
      }
    }
    if (clear) {
      const point = { x, y };
      points.push(point);
      placed.push(point);
    }
  }
  return points;
}

/** Build a fresh valley from `seed`. Nothing here reads the clock. */
export function createWorld(seed) {
  const rng = makeRng(seed);
  const placed = [];
  const pond = {
    x: rng.range(700, 1700),
    y: rng.range(600, 1300),
    rx: rng.range(150, 210),
    ry: rng.range(100, 140),
  };
  // Keep resources out of the pond.
  const inPond = (x, y) => {
    const dx = (x - pond.x) / pond.rx;
    const dy = (y - pond.y) / pond.ry;
    return dx * dx + dy * dy < 1.25;
  };

  const trees = scatter(rng, 96, 62, placed)
    .filter((p) => !inPond(p.x, p.y))
    .map((p) => ({
      kind: 'tree',
      x: p.x,
      y: p.y,
      hits: GATHER.treeHits,
      maxHits: GATHER.treeHits,
      size: rng.range(0.85, 1.25),
      hue: rng.range(-8, 10),
    }));
  const rocks = scatter(rng, 42, 80, placed)
    .filter((p) => !inPond(p.x, p.y))
    .map((p) => ({
      kind: 'rock',
      x: p.x,
      y: p.y,
      hits: GATHER.rockHits,
      maxHits: GATHER.rockHits,
      size: rng.range(0.8, 1.3),
    }));
  const bushes = scatter(rng, 34, 80, placed)
    .filter((p) => !inPond(p.x, p.y))
    .map((p) => ({
      kind: 'bush',
      x: p.x,
      y: p.y,
      hits: GATHER.bushHits,
      maxHits: GATHER.bushHits,
      regrowIn: 0,
      size: rng.range(0.85, 1.2),
    }));
  const tufts = scatter(rng, 220, 26, [])
    .filter((p) => !inPond(p.x, p.y))
    .map((p) => ({ x: p.x, y: p.y, kind: rng.pick(['grass', 'flower', 'mushroom']) }));
  // A ring of standing stones marks the old heart of the vale.
  const stones = [];
  const cx = WORLD.width / 2;
  const cy = WORLD.height / 2;
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    stones.push({ x: cx + Math.cos(a) * 190, y: cy + Math.sin(a) * 150, size: 1 });
  }

  return {
    seed,
    pond,
    trees,
    rocks,
    bushes,
    tufts,
    stones,
    // Structures the player builds: campfires and shelters.
    structures: [],
    // Clock: `cycle` runs 0..1 across one day+night; `day` counts dawns.
    cycle: 0.1,
    day: 1,
    // Palette blend, 0 in full day to 1 in full night: it eases toward the
    // night over ~2 game-seconds so nightfall blends instead of cutting in
    // one frame. The day palette must not follow the light level — dusk
    // shots are framed in daylight, and a light-driven blend would wash
    // them toward night before the sun sets.
    nightBlend: 0,
    // Rain is scheduled per day from the seed: day 2 and later can rain.
    raining: false,
    // Particles the world owns: embers, leaves, fireflies, rain.
    particles: [],
    floats: [],
    shake: 0,
  };
}

/** Fraction of the cycle that is daylight, 0 at midnight to 1 at noon. */
export function lightLevel(world) {
  const c = world.cycle;
  if (c < DAY_PORTION * 0.92) return 1;
  if (c < DAY_PORTION) return 1 - (c - DAY_PORTION * 0.92) / (DAY_PORTION * 0.08);
  if (c < DAY_PORTION + 0.06) return 0;
  if (c < 0.985) return 0;
  return (c - 0.985) / 0.015;
}

/** True while the sun is up. */
export function isDay(world) {
  return world.cycle < DAY_PORTION;
}

/** True while it is night (after dusk, before the next dawn). */
export function isNight(world) {
  return world.cycle >= DAY_PORTION + 0.06;
}

/** A short label for the time of day, for the HUD clock. */
export function timeLabel(world) {
  if (world.cycle < DAY_PORTION * 0.92) return 'Day';
  if (world.cycle < DAY_PORTION) return 'Dusk';
  if (world.cycle < DAY_PORTION + 0.06) return 'Nightfall';
  return 'Night';
}

/** Advance the clock, the weather and regrowing bushes. Returns events. */
export function updateWorld(world, dt, rng) {
  const events = [];
  const before = world.cycle;
  const cycleSeconds = CYCLE.daySeconds + CYCLE.nightSeconds;
  world.cycle += dt / cycleSeconds;
  if (world.cycle >= 1) {
    world.cycle -= 1;
    world.day += 1;
    events.push('dawn');
  }
  // The night blend eases toward the night (or back to day at dawn) over
  // ~2 game-seconds, so the palette crossfades instead of snapping.
  const blendTarget = isNight(world) ? 1 : 0;
  const blendStep = dt / 2;
  world.nightBlend += Math.max(-blendStep, Math.min(blendStep, blendTarget - world.nightBlend));
  // Dusk and nightfall announcements, once each.
  if (before < DAY_PORTION * 0.92 && world.cycle >= DAY_PORTION * 0.92) events.push('dusk');
  if (before < DAY_PORTION + 0.06 && world.cycle >= DAY_PORTION + 0.06) events.push('night');
  // Rain: on day 2+, inside the scheduled windows of the cycle.
  const rainyDay = world.day >= 2;
  const inWindow = rainyDay && WEATHER.rainWindows.some(([a, b]) => world.cycle >= a && world.cycle < b);
  if (inWindow && !world.raining) {
    world.raining = true;
    events.push('rainStart');
  } else if (!inWindow && world.raining) {
    world.raining = false;
    events.push('rainEnd');
  }
  // Berry bushes regrow after being picked clean.
  for (const bush of world.bushes) {
    if (bush.hits <= 0) {
      bush.regrowIn -= dt;
      if (bush.regrowIn <= 0) {
        bush.hits = bush.maxHits;
      }
    }
  }
  // Floating pickup texts rise and fade.
  for (let i = world.floats.length - 1; i >= 0; i -= 1) {
    const f = world.floats[i];
    f.y -= 26 * dt;
    f.life -= dt;
    if (f.life <= 0) world.floats.splice(i, 1);
  }
  // Ambient particles drift: embers near fires, leaves by day, fireflies by night.
  if (world.particles.length < 90 && rng.chance(0.35)) {
    world.particles.push({
      x: rng.range(0, WORLD.width),
      y: rng.range(0, WORLD.height),
      vx: rng.range(-8, 8),
      vy: rng.range(4, 14),
      life: rng.range(2, 5),
      kind: isNight(world) ? 'firefly' : 'leaf',
    });
  }
  for (let i = world.particles.length - 1; i >= 0; i -= 1) {
    const p = world.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) world.particles.splice(i, 1);
  }
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 3);
  return events;
}

/** The nearest living resource node of any kind to (x, y). */
export function nearestNode(world, x, y) {
  let best = null;
  let bestD = Infinity;
  const consider = (node, reach) => {
    if (node.hits <= 0) return;
    const dx = node.x - x;
    const dy = node.y - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD) {
      bestD = d;
      best = { node, dist: d, reach };
    }
  };
  for (const t of world.trees) consider(t, 58);
  for (const r of world.rocks) consider(r, 54);
  for (const b of world.bushes) consider(b, 50);
  return best;
}

/** A lit campfire, if any, near (x, y) within `radius`. */
export function litFireNear(world, x, y, radius) {
  for (const s of world.structures) {
    if (s.kind !== 'campfire' || !s.lit) continue;
    const dx = s.x - x;
    const dy = s.y - y;
    if (dx * dx + dy * dy < radius * radius) return s;
  }
  return null;
}

/** A shelter, if any, near (x, y) within `radius`. */
export function shelterNear(world, x, y, radius) {
  for (const s of world.structures) {
    if (s.kind !== 'shelter') continue;
    const dx = s.x - x;
    const dy = s.y - y;
    if (dx * dx + dy * dy < radius * radius) return s;
  }
  return null;
}
