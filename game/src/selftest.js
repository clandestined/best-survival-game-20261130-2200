// Emberfall Vale — headless play-test. Drives the real game step (game.js)
// through a scripted session and reports PASS/FAIL into the page, so a
// headless browser run proves the game is genuinely playable end to end.
// Open game/index.html?selftest=1 and read #selftest / the document title.

import { createGame, stepGame } from './game.js';
import { FIRE } from './config.js';
import { tryCraft, tryFeed, trySleep } from './crafting.js';
import { spawnNightWolves } from './wolves.js';

const STEP = 1 / 60;

function blankInput(over = {}) {
  return {
    up: false, down: false, left: false, right: false,
    gather: false, feed: false, eat: false, swing: false,
    craft1: false, craft2: false, craft3: false,
    mute: false, restart: false, start: false,
    mouseX: 480, mouseY: 300,
    ...over,
  };
}

/** Step the game for `seconds` with input from `inputFn(state)`. */
function runFor(state, seconds, inputFn) {
  const events = [];
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const input = inputFn ? inputFn(state, i) : blankInput();
    events.push(...stepGame(state, input, STEP));
  }
  return events;
}

/** Stand the warden beside a living node of `kind`. */
function standByNode(state, kind) {
  const pool = kind === 'tree' ? state.world.trees : kind === 'rock' ? state.world.rocks : state.world.bushes;
  const node = pool.find((n) => n.hits > 0);
  if (!node) return null;
  state.player.x = node.x - 40;
  state.player.y = node.y + 10;
  return node;
}

/** Run every check and report into the page. */
export function runSelfTest() {
  const results = [];
  const check = (name, pass, detail) => {
    results.push({ name, pass: !!pass, detail: String(detail ?? '') });
  };

  // 1 — a fresh valley has resources to gather.
  {
    const s = createGame(7);
    check(
      'fresh valley has resources',
      s.world.trees.length > 50 && s.world.rocks.length > 20 && s.world.bushes.length > 10,
      `trees=${s.world.trees.length} rocks=${s.world.rocks.length} bushes=${s.world.bushes.length}`,
    );
  }

  // 2 — gathering: wood from a pine, stone from a rock, berries from a bush.
  {
    const s = createGame(7);
    s.screen = 'play';
    standByNode(s, 'tree');
    runFor(s, 2.5, () => blankInput({ gather: true }));
    const wood = s.player.inv.wood;
    standByNode(s, 'rock');
    runFor(s, 2.5, () => blankInput({ gather: true }));
    const stone = s.player.inv.stone;
    standByNode(s, 'bush');
    runFor(s, 2, () => blankInput({ gather: true }));
    const berries = s.player.inv.berries;
    check('gathering yields wood, stone, berries', wood >= 2 && stone >= 2 && berries >= 2,
      `wood=${wood} stone=${stone} berries=${berries}`);
  }

  // 3 — crafting: a campfire, a torch and a shelter from the pack.
  {
    const s = createGame(7);
    s.screen = 'play';
    s.player.inv = { wood: 20, stone: 12, berries: 4 };
    const events = [];
    tryCraft(s, 'campfire', events);
    tryCraft(s, 'torch', events);
    tryCraft(s, 'shelter', events);
    const fire = s.world.structures.find((st) => st.kind === 'campfire');
    const shelter = s.world.structures.find((st) => st.kind === 'shelter');
    check('crafting builds fire, torch and shelter',
      !!fire && fire.lit && s.player.torchLit && !!shelter,
      `fire=${!!fire} lit=${fire?.lit} torch=${s.player.torchLit} shelter=${!!shelter}`);
  }

  // 4 — night wolves close in on the warden.
  {
    const s = createGame(7);
    s.screen = 'play';
    s.world.cycle = 0.75;
    spawnNightWolves(s, s.rng);
    const d0 = Math.hypot(s.wolves[0].x - s.player.x, s.wolves[0].y - s.player.y);
    runFor(s, 6, () => blankInput());
    const d1 = Math.hypot(s.wolves[0].x - s.player.x, s.wolves[0].y - s.player.y);
    check('wolves stalk closer at night', s.wolves.length > 0 && d1 < d0 - 50,
      `wolves=${s.wolves.length} dist ${Math.round(d0)} -> ${Math.round(d1)}`);
  }

  // 5 — a wolf's lunge hurts the warden.
  {
    const s = createGame(7);
    s.screen = 'play';
    s.world.cycle = 0.8;
    s.world.structures = [];
    s.player.x = 400;
    s.player.y = 400;
    const wolf = spawnNightWolves(s, s.rng)[0];
    wolf.x = s.player.x + 30;
    wolf.y = s.player.y;
    wolf.state = 'lunge';
    wolf.stateT = 0;
    wolf.lungeX = -1;
    wolf.lungeY = 0;
    wolf.attackCooldown = 0;
    const hp0 = s.player.health;
    runFor(s, 2, () => blankInput());
    check('wolf lunge damages the player', s.player.health < hp0,
      `health ${hp0} -> ${s.player.health}`);
  }

  // 6 — the hatchet drives a wolf off.
  {
    const s = createGame(7);
    s.screen = 'play';
    s.world.cycle = 0.8;
    const wolf = spawnNightWolves(s, s.rng)[0];
    wolf.x = s.player.x + 40;
    wolf.y = s.player.y;
    wolf.state = 'circle';
    s.player.aimX = 1;
    s.player.aimY = 0;
    const hp0 = wolf.health;
    runFor(s, 1.5, (st, i) => blankInput({ swing: i === 0 }));
    check('hatchet swing wounds the wolf', wolf.health < hp0 || s.wolves.length === 0,
      `wolf hp ${hp0} -> ${wolf.health}, wolves left=${s.wolves.length}`);
  }

  // 7 — eating a berry restores hunger.
  {
    const s = createGame(7);
    s.screen = 'play';
    s.player.hunger = 50;
    s.player.inv.berries = 2;
    // One press eats one berry; the test presses once, like a real keypress.
    runFor(s, 0.2, (st, i) => blankInput({ eat: i === 0 }));
    check('eating a berry restores hunger',
      s.player.hunger > 50 && s.player.inv.berries === 1,
      `hunger=${s.player.hunger.toFixed(1)} berries=${s.player.inv.berries}`);
  }

  // 8 — sleeping in a shelter skips the night to dawn (beside a lit fire).
  {
    const s = createGame(7);
    s.screen = 'play';
    s.player.inv = { wood: 25, stone: 15, berries: 0 };
    tryCraft(s, 'campfire', []);
    tryCraft(s, 'shelter', []);
    const shelter = s.world.structures.find((st) => st.kind === 'shelter');
    s.player.x = shelter.x;
    s.player.y = shelter.y + 40;
    s.world.cycle = 0.8;
    s.world.day = 1;
    const events = [];
    const slept = trySleep(s, events);
    runFor(s, 6, () => blankInput());
    check('sleeping skips the night to dawn',
      slept && !s.player.sleeping && s.world.day === 2,
      `slept=${slept} sleeping=${s.player.sleeping} day=${s.world.day}`);
  }

  // 12 — sleeping without a lit campfire nearby is refused.
  {
    const s = createGame(7);
    s.screen = 'play';
    s.player.inv = { wood: 20, stone: 12, berries: 0 };
    tryCraft(s, 'shelter', []);
    const shelter = s.world.structures.find((st) => st.kind === 'shelter');
    s.player.x = shelter.x;
    s.player.y = shelter.y + 40;
    s.world.cycle = 0.8;
    const events = [];
    const slept = trySleep(s, events);
    check('sleep needs a lit campfire nearby',
      !slept && !s.player.sleeping && events.includes('cantSleepNoFire'),
      `slept=${slept} events=${events.join(',')}`);
  }

  // 9 — surviving to the dawn of day 4 wins.
  {
    const s = createGame(7);
    s.screen = 'play';
    s.world.day = 3;
    s.world.cycle = 0.985;
    runFor(s, 6, () => blankInput());
    check('dawn of day 4 wins the game', s.won && s.screen === 'win',
      `won=${s.won} screen=${s.screen} day=${s.world.day}`);
  }

  // 10 — a campfire burns wood from the pack to stay lit.
  {
    const s = createGame(7);
    s.screen = 'play';
    // Six wood: five pay for the campfire, one is left for it to burn.
    s.player.inv = { wood: 6, stone: 3, berries: 0 };
    tryCraft(s, 'campfire', []);
    runFor(s, 35, () => blankInput());
    check('campfire burns one wood per burn cycle', s.player.inv.wood === 0,
      `wood left=${s.player.inv.wood}`);
  }

  // 11 — starving hurts.
  {
    const s = createGame(7);
    s.screen = 'play';
    s.player.hunger = 0.5;
    const hp0 = s.player.health;
    runFor(s, 4, () => blankInput());
    check('starving drains health', s.player.health < hp0,
      `health ${hp0} -> ${s.player.health.toFixed(1)}`);
  }

  // 13 — feeding a lit fire spends one wood and ADDS one burn cycle of
  // fuel: the fire must end with more than one cycle left, which a mere
  // clock reset could never do. The feed is one E press: holding E must
  // never drain the pack. Nodes nearby no longer block the feed — E
  // prioritises a lit fire in range — so this test keeps the valley as
  // it is instead of clearing it.
  {
    const s = createGame(7);
    s.screen = 'play';
    s.player.inv = { wood: 8, stone: 3, berries: 0 };
    tryCraft(s, 'campfire', []);
    const fire = s.world.structures.find((st) => st.kind === 'campfire');
    fire.burnIn = 25;
    s.player.x = fire.x;
    s.player.y = fire.y + 30;
    const wood0 = s.player.inv.wood;
    const all = runFor(s, 0.2, (st, i) => blankInput({ feed: i === 0 }));
    const remaining = FIRE.burnSeconds - fire.burnIn;
    check('feeding a lit fire spends wood and adds a burn cycle',
      s.player.inv.wood === wood0 - 1 && remaining > FIRE.burnSeconds && all.includes('feedFire'),
      `wood ${wood0} -> ${s.player.inv.wood}, burnIn=${fire.burnIn.toFixed(2)}, remaining=${remaining.toFixed(1)}s of ${FIRE.burnSeconds}s`);
  }

  // 14 — sleeping burns the fire at the same rate as the night passing, and
  // a wolf's bite wakes the warden when the fire dies mid-sleep. Before
  // the fix the fire and wolves ticked at 1x while the clock ran at 10x,
  // so sleep was a free skip: the fire never died and no bite could come.
  {
    const s = createGame(7);
    s.screen = 'play';
    // Exactly enough wood for fire + shelter: none left for the fire to burn.
    s.player.inv = { wood: 17, stone: 9, berries: 0 };
    tryCraft(s, 'campfire', []);
    tryCraft(s, 'shelter', []);
    const shelter = s.world.structures.find((st) => st.kind === 'shelter');
    s.player.x = shelter.x;
    s.player.y = shelter.y + 40;
    s.world.cycle = 0.7;
    s.world.day = 1;
    spawnNightWolves(s, s.rng);
    const wolf = s.wolves[0];
    // Stage it at the stalk-to-circle handoff distance, as real play does:
    // inside the ring the old orbit code spiralled wolves onto the warden.
    wolf.x = s.player.x + 190;
    wolf.y = s.player.y;
    wolf.state = 'circle';
    wolf.stateT = 0;
    const events = [];
    const slept = trySleep(s, events);
    // Start hurt so the bite-then-wake leaves a readable mark: a bite
    // wake does NOT heal (only a dawn wake does), so a hurt warden stays
    // hurt — one bite leaves 80 - 9 = 71, and a second wolf biting the
    // same frame leaves less. The old wake healed +20, which would have
    // capped a full-health warden back to 100 and hidden the bite.
    s.player.health = 80;
    const all = runFor(s, 6, () => blankInput());
    check('a dying fire mid-sleep lets a wolf wake the warden',
      slept && !s.player.sleeping && all.includes('wokenByWolf') && s.player.health < 100,
      `slept=${slept} sleeping=${s.player.sleeping} woken=${all.includes('wokenByWolf')} health=${s.player.health.toFixed(1)}`);
  }

  const passed = results.filter((r) => r.pass).length;
  const el = document.getElementById('selftest');
  if (el) {
    el.textContent = JSON.stringify({ passed, total: results.length, results }, null, 2);
    el.style.display = 'block';
  }
  document.title = `selftest-done:${passed}/${results.length}`;
  return results;
}
