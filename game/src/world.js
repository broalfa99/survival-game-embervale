// Embervale — the world and its rules: terrain and resource nodes, the day/night
// clock, the player's health and hunger, gathering, building, and the wolves that
// hunt after dark. Render code lives in render.js; this file only simulates.
import { WORLD, DAY_LENGTH, PHASES, WIN_DAY, PLAYER, COSTS, FOOD, NODES, WOLF, SCORE } from './config.js';
import { mulberry32, int, range, clamp, dist } from './random.js';

export const EVENT_NONE = 0;
export const EVENT_OVER = 1;
export const EVENT_WIN = 2;

const NODE_COUNTS = { tree: 46, rock: 26, bush: 22 };
const POND = { x: 1980, y: 420, rx: 260, ry: 150 };

function makeNode(kind, x, y, rng) {
  const def = NODES[kind];
  return {
    kind,
    x,
    y,
    radius: def.radius,
    hitsLeft: def.hits,
    // A little wobble so chopping feels alive.
    shake: 0,
    // Bushes come back after being picked; trees and rocks do not.
    regrowIn: 0,
    // Cosmetic variety, fixed by the seed.
    variant: rng(),
    sway: rng() * Math.PI * 2,
  };
}

/** A wolf: position, health, and the timers that pace its bites. */
function makeWolf(x, y) {
  return {
    x,
    y,
    hp: WOLF.hp,
    radius: WOLF.radius,
    biteIn: 0,
    growlIn: range(Math.random, 0, 2),
    flash: 0,
    // Knockback from the axe, decays each step.
    kx: 0,
    ky: 0,
    // Which way it faces, for the drawing.
    facing: 1,
  };
}

export class World {
  constructor() {
    this.seed = 1;
    this.rng = mulberry32(1);
    this.reset();
  }

  reset(seed) {
    this.seed = seed || 1;
    this.rng = mulberry32(this.seed);
    this.time = 0; // Seconds since the first dawn. Day = floor(time / DAY_LENGTH) + 1.
    this.day = 1;
    this.nightSpawned = false;
    this.state = 'play'; // 'play' | 'over' | 'win'
    this.player = {
      x: WORLD.width / 2,
      y: WORLD.height / 2 + 120,
      vx: 0,
      vy: 0,
      facing: 1,
      health: PLAYER.maxHealth,
      hunger: PLAYER.maxHunger,
      swing: 0, // Seconds left of the axe swing animation.
      swingAt: null, // Where the last swing was aimed.
      hurtFlash: 0,
      moving: false,
    };
    this.inv = { wood: 0, stone: 0, berry: 2, meat: 0 };
    this.wolves = [];
    this.walls = [];
    this.fires = [];
    this.floaters = []; // Floating "+2 wood" texts.
    this.particles = []; // Leaves by day, embers and fireflies by night.
    this.stats = { gathered: 0, wolvesDown: 0, built: 0, daysSurvived: 0 };
    this.banner = ''; // Big centre message ("Night falls — light a fire!").
    this.bannerIn = 0;
    this.nightWarned = false;
    this.nodes = [];
    this.spawnNodes();
    this.leafIn = 0;
    // Camera position before the first frame is drawn (render.js updates it).
    this.camX = clamp(this.player.x - 640, 0, WORLD.width - 1280);
    this.camY = clamp(this.player.y - 360, 0, WORLD.height - 720);
    this.craftBarHit = null; // Set by main.js: (screenX, screenY) => 'wall'|'fire'|'eat'|null.
  }

  /** Scatter trees, rocks and berry bushes, clear of the pond and the spawn. */
  spawnNodes() {
    const rng = this.rng;
    const cx = WORLD.width / 2;
    const cy = WORLD.height / 2 + 120;
    const clearOf = (x, y) => {
      if (dist(x, y, cx, cy) < 190) return false;
      const px = (x - POND.x) / POND.rx;
      const py = (y - POND.y) / POND.ry;
      if (px * px + py * py < 1.25) return false;
      return true;
    };
    for (const kind of Object.keys(NODE_COUNTS)) {
      let placed = 0;
      let tries = 0;
      while (placed < NODE_COUNTS[kind] && tries < 400) {
        tries += 1;
        const x = range(rng, 90, WORLD.width - 90);
        const y = range(rng, 90, WORLD.height - 90);
        if (!clearOf(x, y)) continue;
        if (this.nodes.some((n) => dist(n.x, n.y, x, y) < 110)) continue;
        this.nodes.push(makeNode(kind, x, y, rng));
        placed += 1;
      }
    }
  }

  /** 0..1 through the current day, and which named phase the clock is in. */
  dayFrac() {
    return (this.time % DAY_LENGTH) / DAY_LENGTH;
  }

  phase() {
    const t = this.time % DAY_LENGTH;
    if (t < PHASES.dawn) return 'dawn';
    if (t < PHASES.day) return 'day';
    if (t < PHASES.dusk) return 'dusk';
    return 'night';
  }

  isNight() {
    return this.phase() === 'night';
  }

  /** 0 in full daylight, 1 in the deep of night; dawn and dusk blend between. */
  darkness() {
    const t = this.time % DAY_LENGTH;
    if (t < PHASES.dawn) return 0.25 * (1 - t / PHASES.dawn);
    if (t < PHASES.day) return 0;
    if (t < PHASES.dusk) return ((t - PHASES.day) / (PHASES.dusk - PHASES.day)) * 0.9;
    return 0.9;
  }

  score() {
    return (
      this.stats.daysSurvived * SCORE.perDay +
      this.stats.wolvesDown * SCORE.perWolf +
      this.stats.gathered * SCORE.perGather
    );
  }

  addFloater(x, y, text, color) {
    this.floaters.push({ x, y, text, color: color || '#fff', life: 1.1 });
  }

  showBanner(text, seconds) {
    this.banner = text;
    this.bannerIn = seconds || 3;
  }

  // ---- gathering & building ----

  /** The nearest living node within reach of the player, or null. */
  nearestNode() {
    const p = this.player;
    let best = null;
    let bestD = PLAYER.interactRange;
    for (const n of this.nodes) {
      if (n.hitsLeft <= 0) continue;
      const d = dist(p.x, p.y, n.x, n.y) - n.radius;
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  /** The nearest wolf within axe range of the player, or null. */
  nearestWolf() {
    const p = this.player;
    let best = null;
    let bestD = PLAYER.attackRange;
    for (const w of this.wolves) {
      const d = dist(p.x, p.y, w.x, w.y);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  }

  /** Swing the axe: hit a wolf if one is close, else work the nearest node. */
  swingAt(wx, wy, sound) {
    const p = this.player;
    if (p.swing > 0) return;
    p.swing = PLAYER.swingCooldown;
    p.swingAt = { x: wx, y: wy };
    p.facing = wx >= p.x ? 1 : -1;
    const wolf = this.nearestWolf();
    if (wolf && dist(p.x, p.y, wolf.x, wolf.y) < PLAYER.attackRange) {
      wolf.hp -= PLAYER.axeDamage;
      wolf.flash = 0.15;
      const d = Math.max(1, dist(p.x, p.y, wolf.x, wolf.y));
      wolf.kx = ((wolf.x - p.x) / d) * 260;
      wolf.ky = ((wolf.y - p.y) / d) * 260;
      if (sound) sound.noise(0.12, 700, 0.2);
      if (wolf.hp <= 0) {
        this.wolves = this.wolves.filter((w) => w !== wolf);
        this.inv.meat += 2;
        this.stats.wolvesDown += 1;
        this.addFloater(wolf.x, wolf.y - 20, '+2 meat', '#ffb347');
        if (sound) sound.wolfDie();
      }
      return;
    }
    const node = this.nearestNode();
    if (!node) return;
    node.shake = 0.22;
    node.hitsLeft -= 1;
    const def = NODES[node.kind];
    for (const [key, amount] of Object.entries(def.yield)) {
      this.inv[key] = (this.inv[key] || 0) + amount;
      this.addFloater(node.x, node.y - node.radius - 6, `+${amount} ${key}`, key === 'wood' ? '#d8a05a' : key === 'stone' ? '#cfd6dd' : '#ff7b7b');
    }
    this.stats.gathered += 1;
    if (sound) {
      if (node.kind === 'rock') sound.mine();
      else if (node.kind === 'bush') sound.pickup();
      else sound.chop();
    }
    if (node.hitsLeft <= 0) {
      for (const [key, amount] of Object.entries(def.breakBonus)) {
        this.inv[key] = (this.inv[key] || 0) + amount;
        this.addFloater(node.x, node.y - node.radius - 26, `+${amount} ${key}`, '#ffe08a');
      }
      if (node.kind === 'bush') node.regrowIn = NODES.bush.regrow;
      this.spawnBurst(node.x, node.y, node.kind);
    }
  }

  spawnBurst(x, y, kind) {
    const color = kind === 'tree' ? '#7fae5a' : kind === 'rock' ? '#9aa5ad' : '#ff7b7b';
    for (let i = 0; i < 10; i += 1) {
      this.particles.push({
        kind: 'burst',
        x,
        y,
        vx: range(this.rng, -70, 70),
        vy: range(this.rng, -90, -10),
        life: range(this.rng, 0.4, 0.8),
        max: 0.8,
        color,
        size: range(this.rng, 2, 4),
      });
    }
  }

  canAfford(cost) {
    return Object.entries(cost).every(([key, amount]) => (this.inv[key] || 0) >= amount);
  }

  pay(cost) {
    for (const [key, amount] of Object.entries(cost)) this.inv[key] -= amount;
  }

  /** Place a wooden wall just ahead of the player. Returns false if blocked. */
  buildWall(sound) {
    if (!this.canAfford(COSTS.wall)) {
      this.showBanner('Need 4 wood for a wall', 1.6);
      return false;
    }
    const p = this.player;
    const x = p.x + p.facing * 44;
    const y = p.y;
    if (x < 40 || x > WORLD.width - 40 || y < 40 || y > WORLD.height - 40) return false;
    if (this.walls.some((w) => dist(w.x, w.y, x, y) < 60)) return false;
    if (this.nodes.some((n) => n.hitsLeft > 0 && dist(n.x, n.y, x, y) < n.radius + 30)) return false;
    this.pay(COSTS.wall);
    this.walls.push({ x, y, hp: 3 });
    this.stats.built += 1;
    this.addFloater(x, y - 30, 'Wall built', '#d8a05a');
    if (sound) sound.craft();
    return true;
  }

  /** Raise a campfire just ahead of the player; its light keeps wolves away. */
  buildFire(sound) {
    if (!this.canAfford(COSTS.campfire)) {
      this.showBanner('Campfire needs 5 wood + 2 stone', 1.6);
      return false;
    }
    const p = this.player;
    const x = p.x + p.facing * 52;
    const y = p.y + 8;
    if (x < 60 || x > WORLD.width - 60 || y < 60 || y > WORLD.height - 60) return false;
    if (this.fires.some((f) => dist(f.x, f.y, x, y) < 120)) return false;
    this.pay(COSTS.campfire);
    this.fires.push({ x, y, flame: 0 });
    this.stats.built += 1;
    this.addFloater(x, y - 34, 'Campfire lit', '#ffb347');
    if (sound) sound.craft();
    return true;
  }

  eat(sound) {
    const p = this.player;
    if (this.inv.meat > 0 && p.hunger < PLAYER.maxHunger - 5) {
      this.inv.meat -= 1;
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.meat);
      this.addFloater(p.x, p.y - 30, `+${FOOD.meat} hunger`, '#ffb347');
      if (sound) sound.eat();
      return true;
    }
    if (this.inv.berry > 0) {
      this.inv.berry -= 1;
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.berry);
      this.addFloater(p.x, p.y - 30, `+${FOOD.berry} hunger`, '#ff7b7b');
      if (sound) sound.eat();
      return true;
    }
    this.showBanner('Nothing to eat — pick berries', 1.6);
    return false;
  }

  // ---- wolves ----

  spawnNightWolves() {
    const count = Math.min(6, WOLF.baseCount + this.day);
    const p = this.player;
    for (let i = 0; i < count; i += 1) {
      // Pick a world edge at least 500px from the player.
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 12; tries += 1) {
        const edge = int(this.rng, 0, 3);
        if (edge === 0) {
          x = range(this.rng, 60, WORLD.width - 60);
          y = 60;
        } else if (edge === 1) {
          x = range(this.rng, 60, WORLD.width - 60);
          y = WORLD.height - 60;
        } else if (edge === 2) {
          x = 60;
          y = range(this.rng, 60, WORLD.height - 60);
        } else {
          x = WORLD.width - 60;
          y = range(this.rng, 60, WORLD.height - 60);
        }
        if (dist(x, y, p.x, p.y) > 500) break;
      }
      this.wolves.push(makeWolf(x, y));
    }
    this.showBanner(`Night ${this.day} — ${count} wolves are hunting`, 3.5);
  }

  /** A point is blocked for a wolf if a wall stands there. */
  blockedByWall(x, y, radius) {
    for (const w of this.walls) {
      if (Math.abs(x - w.x) < 26 + radius && Math.abs(y - w.y) < 26 + radius) return true;
    }
    return false;
  }

  updateWolves(dt, sound) {
    const p = this.player;
    for (const w of this.wolves) {
      w.flash = Math.max(0, w.flash - dt);
      w.biteIn = Math.max(0, w.biteIn - dt);
      w.growlIn -= dt;
      if (w.growlIn <= 0) {
        w.growlIn = range(this.rng, 4, 9);
        if (sound && dist(w.x, w.y, p.x, p.y) < 700) sound.growl();
      }
      // Knockback decays; while knocked back the wolf does not chase.
      w.x += w.kx * dt;
      w.y += w.ky * dt;
      w.kx *= Math.max(0, 1 - dt * 6);
      w.ky *= Math.max(0, 1 - dt * 6);
      const d = dist(w.x, w.y, p.x, p.y);
      if (d < 1) continue;
      // Campfire light is a wall the wolves will not cross.
      const nearFire = this.fires.some((f) => dist(w.x, w.y, f.x, f.y) < WOLF.fireRepelRange);
      let dirX = (p.x - w.x) / d;
      let dirY = (p.y - w.y) / d;
      if (nearFire) {
        // Circle the fire at its edge instead of charging through it.
        const f = this.fires.find((fire) => dist(w.x, w.y, fire.x, fire.y) < WOLF.fireRepelRange);
        const fd = Math.max(1, dist(w.x, w.y, f.x, f.y));
        dirX = (w.x - f.x) / fd;
        dirY = (w.y - f.y) / fd;
      }
      const step = WOLF.speed * dt;
      const nx = w.x + dirX * step;
      const ny = w.y + dirY * step;
      // Slide along walls instead of walking through them.
      if (!this.blockedByWall(nx, w.y, w.radius)) w.x = nx;
      if (!this.blockedByWall(w.x, ny, w.radius)) w.y = ny;
      w.x = clamp(w.x, 30, WORLD.width - 30);
      w.y = clamp(w.y, 30, WORLD.height - 30);
      w.facing = dirX >= 0 ? 1 : -1;
      // Bite when close enough and the cooldown has run out.
      if (d < WOLF.biteRange + p.radius && w.biteIn <= 0) {
        w.biteIn = WOLF.biteCooldown;
        p.health -= WOLF.biteDamage;
        p.hurtFlash = 0.35;
        if (sound) sound.hurt();
        this.addFloater(p.x, p.y - 30, `-${WOLF.biteDamage}`, '#ff5a5a');
      }
    }
  }

  // ---- main step ----

  /**
   * Advance the world by `dt` seconds. `input` is the player's Input (or a
   * scripted stand-in); `sound` may be null. Returns EVENT_OVER, EVENT_WIN or 0.
   */
  step(dt, input, sound) {
    if (this.state !== 'play') return this.state === 'over' ? EVENT_OVER : EVENT_WIN;
    const p = this.player;
    const prevPhase = this.phase();
    this.time += dt;
    const phase = this.phase();

    // A new day begins at dawn: count it, clear the night flag.
    const newDay = Math.floor(this.time / DAY_LENGTH) + 1;
    if (newDay !== this.day) {
      this.day = newDay;
      this.stats.daysSurvived = Math.max(this.stats.daysSurvived, this.day - 1);
      this.nightSpawned = false;
      this.nightWarned = false;
      if (this.day >= WIN_DAY) {
        this.state = 'win';
        if (sound) sound.win();
        return EVENT_WIN;
      }
      this.showBanner(`Day ${this.day} — the wood is quiet again`, 2.5);
    }

    // Night falls: warn once at dusk, spawn the wolves when dark arrives.
    if (phase === 'dusk' && !this.nightWarned) {
      this.nightWarned = true;
      this.showBanner('Night is coming — build a fire!', 3);
    }
    if (phase === 'night' && !this.nightSpawned) {
      this.nightSpawned = true;
      this.spawnNightWolves();
    }
    if (phase !== 'night' && this.wolves.length > 0 && prevPhase === 'night') {
      // Dawn breaks: surviving wolves slink away.
      this.wolves = [];
      this.showBanner('Dawn — the wolves are gone', 2.5);
    }

    // Movement, with wall and world-edge collision.
    const mv = input.moveVector();
    p.moving = mv.x !== 0 || mv.y !== 0;
    if (p.moving) p.facing = mv.x !== 0 ? Math.sign(mv.x) : p.facing;
    const nx = p.x + mv.x * PLAYER.speed * dt;
    const ny = p.y + mv.y * PLAYER.speed * dt;
    if (!this.blockedByWall(nx, p.y, PLAYER.radius)) p.x = clamp(nx, 30, WORLD.width - 30);
    if (!this.blockedByWall(p.x, ny, PLAYER.radius)) p.y = clamp(ny, 30, WORLD.height - 30);
    // Trees, rocks and bushes are solid too.
    for (const n of this.nodes) {
      if (n.hitsLeft <= 0) continue;
      const d = dist(p.x, p.y, n.x, n.y);
      const min = n.radius * 0.8 + PLAYER.radius;
      if (d < min && d > 0.01) {
        p.x = n.x + ((p.x - n.x) / d) * min;
        p.y = n.y + ((p.y - n.y) / d) * min;
      }
    }

    // Actions: click to swing, 1/2 to build, 3 or E to eat, M to mute.
    if (input.wasClicked()) {
      const action = this.craftBarHit ? this.craftBarHit(input.mouse.x, input.mouse.y) : null;
      if (action === 'wall') this.buildWall(sound);
      else if (action === 'fire') this.buildFire(sound);
      else if (action === 'eat') this.eat(sound);
      else this.swingAt(this.camX + input.mouse.x, this.camY + input.mouse.y, sound);
    }
    if (input.wasPressed('1')) this.buildWall(sound);
    if (input.wasPressed('2')) this.buildFire(sound);
    if (input.wasPressed('3') || input.wasPressed('e')) this.eat(sound);
    if (input.wasPressed('m') && sound) sound.toggleMute();

    // Hunger drains; an empty belly eats health instead.
    p.hunger = Math.max(0, p.hunger - PLAYER.hungerDrain * dt);
    if (p.hunger <= 0) p.health -= PLAYER.starveDamage * dt;
    // A campfire's warmth slowly mends the player.
    if (this.fires.some((f) => dist(p.x, p.y, f.x, f.y) < PLAYER.fireHealRange)) {
      p.health = Math.min(PLAYER.maxHealth, p.health + PLAYER.fireHeal * dt);
    }
    p.swing = Math.max(0, p.swing - dt);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    if (this.bannerIn > 0) this.bannerIn -= dt;

    // Node shake and bush regrowth.
    for (const n of this.nodes) {
      n.shake = Math.max(0, n.shake - dt);
      if (n.hitsLeft <= 0 && n.kind === 'bush') {
        n.regrowIn -= dt;
        if (n.regrowIn <= 0) n.hitsLeft = NODES.bush.hits;
      }
    }

    // Floating texts rise and fade; burst particles fall.
    for (const f of this.floaters) {
      f.y -= 26 * dt;
      f.life -= dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 60 * dt;
      pt.life -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);

    // Ambient drift: leaves by day, fireflies after dark.
    this.leafIn -= dt;
    if (this.leafIn <= 0) {
      this.leafIn = this.isNight() ? 0.5 : 0.25;
      const cx = clamp(p.x + range(this.rng, -500, 500), 20, WORLD.width - 20);
      const cy = clamp(p.y + range(this.rng, -350, 350), 20, WORLD.height - 20);
      this.particles.push({
        kind: this.isNight() ? 'firefly' : 'leaf',
        x: cx,
        y: cy,
        vx: range(this.rng, -14, 14),
        vy: this.isNight() ? range(this.rng, -8, 8) : range(this.rng, 12, 30),
        life: range(this.rng, 2, 4),
        max: 4,
        color: this.isNight() ? '#d8ff9a' : '#c9b458',
        size: this.isNight() ? 2.5 : 3.5,
      });
    }

    this.updateWolves(dt, sound);

    if (p.health <= 0) {
      p.health = 0;
      this.state = 'over';
      if (sound) sound.lose();
      return EVENT_OVER;
    }
    return EVENT_NONE;
  }
}
