// Embervale — the staged scenes behind ?shot=day|night|base|end. Each one starts
// from a fresh seeded world and puts it in a state a real play session reaches
// (mid-chop at noon, a lit camp under a wolf hunt, a walled camp at dawn, the win
// screen), then runs the real rules forward a few steps so flames flicker, wolves
// circle and the frame is what the game itself draws. The same seed always gives
// the same frame.
import { DAY_LENGTH, WORLD } from './config.js';
import { dist } from './random.js';

// A stand-in for the player's Input: the staged scenes do not move.
const STILL = {
  moveVector: () => ({ x: 0, y: 0 }),
  wasPressed: () => false,
  wasClicked: () => false,
  endFrame: () => {},
};

/** Run the world forward `seconds` in 1/60s steps, without any player input. */
function settle(world, seconds) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i += 1) world.step(1 / 60, STILL, null);
}

function nearestTree(world, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const n of world.nodes) {
    if (n.kind !== 'tree' || n.hitsLeft <= 0) continue;
    const d = dist(x, y, n.x, n.y);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/**
 * Put `world` into the named scene and return the screen to draw over it
 * ('play', or 'win' for the end scene).
 */
export function stageShot(name, world) {
  world.reset(1);
  const p = world.player;

  if (name === 'night') {
    // Deep in night one: two campfires lit, three wolves circling the light.
    world.time = 78;
    world.nightSpawned = true;
    world.inv = { wood: 12, stone: 6, berry: 4, meat: 2 };
    world.stats.gathered = 18;
    p.x = WORLD.width / 2;
    p.y = WORLD.height / 2 + 120;
    world.fires.push({ x: p.x - 70, y: p.y - 40, flame: 0 });
    world.fires.push({ x: p.x + 80, y: p.y + 30, flame: 0 });
    const spots = [
      [p.x - 260, p.y - 120],
      [p.x + 250, p.y - 160],
      [p.x + 40, p.y - 280],
    ];
    for (const [x, y] of spots) {
      world.wolves.push({ x, y, hp: 60, radius: 18, biteIn: 0, growlIn: 5, flash: 0, kx: 0, ky: 0, facing: 1 });
    }
    settle(world, 1.2);
    return 'play';
  }

  if (name === 'base') {
    // Morning of day two: a walled camp with two fires, one wolf prowling outside.
    world.time = 130;
    world.day = 2;
    world.stats.daysSurvived = 1;
    world.stats.wolvesDown = 2;
    world.stats.gathered = 24;
    world.stats.built = 7;
    world.inv = { wood: 18, stone: 10, berry: 8, meat: 4 };
    const cx = WORLD.width / 2;
    const cy = WORLD.height / 2 + 120;
    p.x = cx;
    p.y = cy;
    world.fires.push({ x: cx - 60, y: cy - 30, flame: 0 });
    world.fires.push({ x: cx + 70, y: cy + 40, flame: 0 });
    // A rough square of walls around the camp, with one gap to walk through.
    const wallSpots = [
      [cx - 150, cy - 120], [cx - 50, cy - 120], [cx + 50, cy - 120],
      [cx - 150, cy + 130], [cx - 50, cy + 130], [cx + 50, cy + 130],
      [cx - 150, cy], [cx + 150, cy - 120], [cx + 150, cy],
    ];
    for (const [x, y] of wallSpots) world.walls.push({ x, y, hp: 3 });
    world.wolves.push({ x: cx + 320, y: cy - 60, hp: 60, radius: 18, biteIn: 0, growlIn: 5, flash: 0, kx: 0, ky: 0, facing: -1 });
    settle(world, 0.8);
    return 'play';
  }

  if (name === 'end') {
    // The dawn of day four: three nights survived, camp standing, sun rising.
    world.time = DAY_LENGTH * 3;
    world.day = 4;
    world.state = 'win';
    world.stats.daysSurvived = 3;
    world.stats.wolvesDown = 7;
    world.stats.gathered = 41;
    world.stats.built = 9;
    world.inv = { wood: 24, stone: 12, berry: 10, meat: 6 };
    const cx = WORLD.width / 2;
    const cy = WORLD.height / 2 + 120;
    p.x = cx;
    p.y = cy;
    world.fires.push({ x: cx - 60, y: cy - 30, flame: 0 });
    world.fires.push({ x: cx + 70, y: cy + 40, flame: 0 });
    for (const [x, y] of [[cx - 150, cy - 120], [cx + 50, cy - 120], [cx - 150, cy + 130], [cx + 50, cy + 130]]) {
      world.walls.push({ x, y, hp: 3 });
    }
    return 'win';
  }

  // Default: 'day' — noon of day one, the survivor mid-chop on a pine.
  world.time = 30;
  world.inv = { wood: 6, stone: 4, berry: 5, meat: 0 };
  world.stats.gathered = 7;
  const tree = nearestTree(world, p.x, p.y);
  if (tree) {
    p.x = tree.x - tree.radius - 30;
    p.y = tree.y + 10;
    p.facing = 1;
    p.swing = 0.22;
    p.swingAt = { x: tree.x, y: tree.y };
    tree.shake = 0.2;
    world.addFloater(tree.x, tree.y - tree.radius - 8, '+2 wood', '#d8a05a');
  }
  settle(world, 0.4);
  return 'play';
}
