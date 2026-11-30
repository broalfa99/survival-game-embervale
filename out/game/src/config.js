// Embervale — tuning constants. One place for every number that shapes the game,
// so balancing the day length, hunger drain or wolf threat means editing here only.
export const WORLD = { width: 2560, height: 1920 };
export const VIEW = { width: 1280, height: 720 };

// A full day lasts 100 seconds: dawn 10, day 45, dusk 10, night 35.
// Survive until the dawn of day 4 (three nights) to win.
export const DAY_LENGTH = 100;
export const PHASES = { dawn: 10, day: 55, dusk: 65, night: 100 };
export const WIN_DAY = 4;

export const PLAYER = {
  speed: 205,
  radius: 16,
  maxHealth: 100,
  maxHunger: 100,
  // Hunger empties in about 170 seconds; a berry is worth 28.
  hungerDrain: 100 / 170,
  starveDamage: 2,
  interactRange: 100,
  attackRange: 118,
  axeDamage: 30,
  swingCooldown: 0.35,
  // Standing close to a campfire warms and slowly heals.
  fireHealRange: 140,
  fireHeal: 1.5,
};

export const COSTS = {
  wall: { wood: 4 },
  campfire: { wood: 5, stone: 2 },
};
export const FOOD = { berry: 28, meat: 45 };

// Nodes: hits to break, what each hit yields, and the bonus on the breaking hit.
export const NODES = {
  tree: { hits: 3, yield: { wood: 2 }, breakBonus: { wood: 2 }, radius: 26 },
  rock: { hits: 3, yield: { stone: 1 }, breakBonus: { stone: 2 }, radius: 24 },
  bush: { hits: 1, yield: { berry: 3 }, breakBonus: {}, radius: 20, regrow: 25 },
};

export const WOLF = {
  hp: 60,
  speed: 168,
  radius: 18,
  biteRange: 34,
  biteDamage: 10,
  biteCooldown: 1.0,
  // Wolves will not step inside a campfire's glow.
  fireRepelRange: 170,
  // Extra wolves each night: night 1 brings 3, night 2 brings 4, night 3 brings 5.
  baseCount: 2,
};

// How much of the screen the dark of night covers away from light.
export const NIGHT = { darkness: 0.82, playerLight: 150, fireLight: 230 };

// Points: a day survived is worth most, then wolves driven off, then gathering.
export const SCORE = { perDay: 100, perWolf: 25, perGather: 1 };
