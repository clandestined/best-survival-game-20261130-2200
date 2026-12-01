// Emberfall Vale — tuning and rules in one place. Every number the game
// balances on lives here so a review can change the feel without hunting
// through the systems that use it.

export const VIEW = { width: 960, height: 600 };

// The valley the game plays on, in world pixels. The camera shows a
// 960x600 window of it and follows the warden.
export const WORLD = { width: 2400, height: 1800 };

// One full day-night cycle, in seconds of play. Day is long enough to
// gather and build; night is short enough to survive but long enough to
// dread. `dayPortion` is the share of the cycle that is daylight.
export const CYCLE = { daySeconds: 100, nightSeconds: 70 };
export const DAY_PORTION = CYCLE.daySeconds / (CYCLE.daySeconds + CYCLE.nightSeconds);

// The player.
export const PLAYER = {
  radius: 16,
  speed: 175,
  maxHealth: 100,
  maxHunger: 100,
  maxWarmth: 100,
  // Hunger falls from full to empty over this many seconds of play.
  hungerSeconds: 260,
  // Health lost per second while starving.
  starveDamage: 2.5,
  // Health lost per second while freezing at night away from fire.
  freezeDamage: 1.6,
  // Health regained per second while warm, fed and safe.
  recoverRate: 1.2,
  // Warmth lost per second at night away from any fire.
  coldRate: 9,
  // Warmth regained per second beside a lit campfire.
  warmRate: 22,
  // Hatchet swing: reach, arc, damage and cooldown.
  swingReach: 58,
  swingArc: 1.9,
  swingDamage: 26,
  swingCooldown: 0.38,
};

// Gathering: hold E beside a resource. Each hit takes this long and yields
// one unit; a node has a few hits before it is spent.
export const GATHER = {
  holdSeconds: 0.55,
  treeHits: 3,
  rockHits: 3,
  bushHits: 2,
  bushRegrowSeconds: 55,
};

// Eating: one berry restores this much hunger.
export const FOOD = { berryHunger: 18, berryHealth: 2 };

// Crafting recipes. Costs are the game's central trade-off: wood spent on a
// campfire cannot become a shelter, and a torch burns the wood that would
// have fed the fire.
export const RECIPES = {
  campfire: {
    name: 'Campfire',
    key: '1',
    cost: { wood: 5, stone: 3 },
    hint: 'Light + warmth. Wolves will not cross its glow. Press E beside it to feed it wood.',
  },
  torch: {
    name: 'Torch',
    key: '2',
    cost: { wood: 2 },
    hint: 'A moving light. Wolves keep their distance while it burns.',
  },
  shelter: {
    name: 'Lean-to shelter',
    key: '3',
    cost: { wood: 12, stone: 6 },
    hint: 'Sleep here at night to skip to dawn, rested — but only while the fire burns. Feed it first.',
  },
};

// A campfire eats one wood from the pack every so often to stay lit. When
// the pack is empty the fire dies and the dark comes back. Standing beside
// a lit fire and pressing E feeds it one wood by hand and adds one full
// burn cycle of fuel — the fuel the HUD's Fire slot shows.
export const FIRE = { burnSeconds: 30, lightRadius: 270, safeRadius: 250, feedRadius: 70 };

// A shelter counts as warm and safe within this radius of its centre.
export const SHELTER = { radius: 90 };

// A torch burns one wood from the pack every so often while it is lit.
export const TORCH = { burnSeconds: 30, lightRadius: 170, keepAway: 150 };

// The threat: gloomwolves. They arrive at nightfall, stalk from the dark,
// circle, then lunge. They fear firelight and flee at dawn.
export const WOLF = {
  radius: 15,
  speed: 148,
  stalkSpeed: 96,
  circleRadius: 150,
  lungeSpeed: 330,
  lungeRange: 120,
  attackDamage: 9,
  attackCooldown: 1.25,
  health: 52,
  // How many wolves the night can hold, by day number.
  countForDay: (day) => Math.min(1 + Math.floor(day / 1), 4),
  spawnDistance: 520,
};

// Weather: rain windows inside the cycle, as fractions of the cycle.
export const WEATHER = {
  // Rain falls during these cycle fractions on rainy days (day 2+).
  rainWindows: [[0.28, 0.42], [0.74, 0.86]],
};

// Survive until the dawn of this day to win.
export const WIN_DAY = 4;

// Messages the game shows when the world changes.
export const MESSAGES = {
  dawn: 'Dawn breaks over Emberfall Vale. You survived the night.',
  dusk: 'Dusk falls. The gloomwolves will come out soon — get to your fire.',
  night: 'Night. Stay in the light. Listen for growls.',
  rainStart: 'Rain sweeps in across the valley.',
  rainEnd: 'The rain passes.',
  fireOut: 'Your campfire has gone out — gather wood and rebuild it (1).',
  torchOut: 'Your torch guttered out.',
  wolfNear: 'Eyes in the dark…',
};
