// Embervale — every pixel is drawn here: the Emberwood (grass, pond, pines, rocks,
// berry bushes), the survivor and the wolves, campfires and walls, the day/night
// light, and the HUD. No images, no fonts from the network: canvas shapes only.
import { WORLD, VIEW, PLAYER, COSTS, NIGHT } from './config.js';
import { clamp, dist } from './random.js';

const TILE = 64;

// Ground hash: a stable pseudo-random value per tile, for grass variation.
function tileHash(tx, ty) {
  let h = (tx * 374761393 + ty * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.light = document.createElement('canvas');
    this.light.width = VIEW.width;
    this.light.height = VIEW.height;
    this.craftRects = []; // {x, y, w, h, action} in screen space.
    this.animT = 0;
  }

  /** Which craft slot, if any, the screen point (x, y) falls on. */
  craftHit(x, y) {
    for (const r of this.craftRects) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r.action;
    }
    return null;
  }

  draw(world, screen) {
    const ctx = this.ctx;
    this.animT += 1 / 60;
    const p = world.player;
    // Camera follows the player, clamped to the world.
    const camX = clamp(p.x - VIEW.width / 2, 0, WORLD.width - VIEW.width);
    const camY = clamp(p.y - VIEW.height / 2, 0, WORLD.height - VIEW.height);
    world.camX = camX;
    world.camY = camY;

    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    this.drawGround(ctx, camX, camY, world);
    this.drawPond(ctx, camX, camY, world);

    // Depth order: everything that stands on the ground, sorted by its feet.
    const drawables = [];
    for (const n of world.nodes) if (n.hitsLeft > 0) drawables.push({ y: n.y, draw: () => this.drawNode(ctx, n, camX, camY) });
    for (const w of world.walls) drawables.push({ y: w.y, draw: () => this.drawWall(ctx, w, camX, camY) });
    for (const f of world.fires) drawables.push({ y: f.y, draw: () => this.drawFire(ctx, f, camX, camY, world) });
    for (const w of world.wolves) drawables.push({ y: w.y, draw: () => this.drawWolf(ctx, w, camX, camY, world) });
    drawables.push({ y: p.y, draw: () => this.drawPlayer(ctx, p, camX, camY, world) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();

    this.drawParticles(ctx, world, camX, camY);
    this.drawFloaters(ctx, world, camX, camY);
    this.drawLighting(ctx, world, camX, camY);

    if (screen === 'play' || screen === 'over' || screen === 'win') {
      this.drawHUD(ctx, world);
      if (world.bannerIn > 0) this.drawBanner(ctx, world);
      if (p.hurtFlash > 0) this.drawHurt(ctx, p);
    }
    if (screen === 'title') this.drawTitle(ctx, world);
    if (screen === 'over') this.drawEnd(ctx, world, false);
    if (screen === 'win') this.drawEnd(ctx, world, true);
  }

  // ---- ground ----

  drawGround(ctx, camX, camY, world) {
    const x0 = Math.max(0, Math.floor(camX / TILE));
    const y0 = Math.max(0, Math.floor(camY / TILE));
    const x1 = Math.min(Math.ceil(WORLD.width / TILE), Math.ceil((camX + VIEW.width) / TILE));
    const y1 = Math.min(Math.ceil(WORLD.height / TILE), Math.ceil((camY + VIEW.height) / TILE));
    for (let ty = y0; ty < y1; ty += 1) {
      for (let tx = x0; tx < x1; tx += 1) {
        const h = tileHash(tx, ty);
        ctx.fillStyle = h < 0.5 ? '#5d8a44' : '#56803f';
        ctx.fillRect(tx * TILE - camX, ty * TILE - camY, TILE + 1, TILE + 1);
        // A few grass tufts per tile, placed by the same hash.
        if (h > 0.62) {
          ctx.strokeStyle = 'rgba(40, 90, 30, 0.55)';
          ctx.lineWidth = 1.5;
          const gx = tx * TILE + 12 + h * 36 - camX;
          const gy = ty * TILE + 14 + ((h * 7919) % 1) * 34 - camY;
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx - 3, gy - 8);
          ctx.moveTo(gx + 3, gy);
          ctx.lineTo(gx + 5, gy - 9);
          ctx.moveTo(gx + 7, gy);
          ctx.lineTo(gx + 9, gy - 7);
          ctx.stroke();
        }
        // Occasional wildflower.
        if (h > 0.9) {
          const fx = tx * TILE + 20 + h * 20 - camX;
          const fy = ty * TILE + 20 + ((h * 104729) % 1) * 20 - camY;
          ctx.fillStyle = h > 0.95 ? '#e8e4f0' : '#e8b7d4';
          ctx.beginPath();
          ctx.arc(fx, fy, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f2c14e';
          ctx.beginPath();
          ctx.arc(fx, fy, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // World edge: a dark treeline frame so the border reads as forest.
    ctx.strokeStyle = 'rgba(20, 50, 20, 0.8)';
    ctx.lineWidth = 10;
    ctx.strokeRect(-camX - 5, -camY - 5, WORLD.width + 10, WORLD.height + 10);
  }

  drawPond(ctx, camX, camY, world) {
    const px = 1980 - camX;
    const py = 420 - camY;
    ctx.fillStyle = '#c9a86a';
    ctx.beginPath();
    ctx.ellipse(px, py, 272, 162, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f7fa8';
    ctx.beginPath();
    ctx.ellipse(px, py, 258, 148, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5a9cc4';
    ctx.beginPath();
    ctx.ellipse(px - 30, py - 20, 180, 96, 0, 0, Math.PI * 2);
    ctx.fill();
    // Shimmer lines that drift with time.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      const sx = px - 140 + i * 110 + Math.sin(this.animT * 0.7 + i * 2) * 12;
      const sy = py - 40 + i * 36;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 46, sy);
      ctx.stroke();
    }
  }

  // ---- nodes, walls, fire ----

  drawNode(ctx, n, camX, camY) {
    const x = n.x - camX;
    const y = n.y - camY;
    const shake = n.shake > 0 ? Math.sin(this.animT * 55) * n.shake * 14 : 0;
    const sway = Math.sin(this.animT * 0.9 + n.sway) * 2;
    ctx.save();
    ctx.translate(x + shake, y);
    if (n.kind === 'tree') {
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(-5, -14, 10, 26);
      ctx.fillStyle = '#2f6b2a';
      this.pine(ctx, 0, -14, 34 + n.variant * 8, sway);
      ctx.fillStyle = '#3a7d33';
      this.pine(ctx, 0, -30, 26 + n.variant * 6, sway);
      ctx.fillStyle = '#4a9440';
      this.pine(ctx, 0, -44, 17 + n.variant * 5, sway);
      // Cracks show as the tree is chopped down.
      if (n.hitsLeft < 3) {
        ctx.strokeStyle = 'rgba(20, 20, 20, 0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-4, -6);
        ctx.lineTo(3, 2);
        ctx.stroke();
      }
    } else if (n.kind === 'rock') {
      ctx.fillStyle = '#8d979e';
      ctx.beginPath();
      ctx.moveTo(-22, 10);
      ctx.lineTo(-14, -16);
      ctx.lineTo(4, -22);
      ctx.lineTo(20, -8);
      ctx.lineTo(18, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#aab4bb';
      ctx.beginPath();
      ctx.moveTo(-14, -16);
      ctx.lineTo(4, -22);
      ctx.lineTo(10, -4);
      ctx.lineTo(-8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.moveTo(-12, -12);
      ctx.lineTo(2, -18);
      ctx.lineTo(6, -8);
      ctx.lineTo(-8, -4);
      ctx.closePath();
      ctx.fill();
    } else {
      // Berry bush: leafy mound, red berries while it holds fruit.
      ctx.fillStyle = '#2e6b2f';
      ctx.beginPath();
      ctx.arc(-10, -4, 14, 0, Math.PI * 2);
      ctx.arc(10, -4, 14, 0, Math.PI * 2);
      ctx.arc(0, -12, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f8a3c';
      ctx.beginPath();
      ctx.arc(-6, -10, 9, 0, Math.PI * 2);
      ctx.arc(8, -8, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff5a5a';
      const berries = [[-12, -6], [4, -14], [13, -2], [-2, -4]];
      for (const [bx, by] of berries) {
        ctx.beginPath();
        ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    // Soft ground shadow under every node.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.beginPath();
    ctx.ellipse(x, y + 12, n.radius * 0.9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  pine(ctx, x, y, w, sway) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2 + sway, y);
    ctx.lineTo(x + sway * 1.4, y - w * 1.1);
    ctx.lineTo(x + w / 2 + sway, y);
    ctx.closePath();
    ctx.fill();
  }

  drawWall(ctx, w, camX, camY) {
    const x = w.x - camX;
    const y = w.y - camY;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.beginPath();
    ctx.ellipse(x, y + 22, 28, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a6a42';
    ctx.fillRect(x - 24, y - 22, 48, 44);
    ctx.fillStyle = '#a67c4e';
    for (let i = 0; i < 3; i += 1) ctx.fillRect(x - 24, y - 22 + i * 15, 48, 11);
    ctx.strokeStyle = '#6b4a2f';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 24, y - 22, 48, 44);
    ctx.fillStyle = '#5d4026';
    ctx.beginPath();
    ctx.arc(x - 18, y - 14, 2.5, 0, Math.PI * 2);
    ctx.arc(x + 18, y + 12, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawFire(ctx, f, camX, camY, world) {
    const x = f.x - camX;
    const y = f.y - camY;
    const flick = Math.sin(this.animT * 11 + f.x) * 0.5 + Math.sin(this.animT * 23 + f.y) * 0.5;
    // Warm glow on the ground.
    const glow = ctx.createRadialGradient(x, y, 4, x, y, 90 + flick * 8);
    glow.addColorStop(0, 'rgba(255, 170, 60, 0.35)');
    glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 90 + flick * 8, 0, Math.PI * 2);
    ctx.fill();
    // Stone ring.
    ctx.fillStyle = '#7d838a';
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 20, y + Math.sin(a) * 12, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Crossed logs.
    ctx.strokeStyle = '#5d4026';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x - 12, y + 4);
    ctx.lineTo(x + 12, y - 4);
    ctx.moveTo(x + 12, y + 4);
    ctx.lineTo(x - 12, y - 4);
    ctx.stroke();
    // Flame: three layered teardrops, taller when the flicker peaks.
    const h = 30 + flick * 5;
    this.flame(ctx, x, y - 6, h * 0.62, '#ff7b1c');
    this.flame(ctx, x, y - 4, h, '#ffb347');
    this.flame(ctx, x, y - 2, h * 0.5, '#ffe08a');
  }

  flame(ctx, x, y, h, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    ctx.quadraticCurveTo(x + h * 0.42, y - h * 0.4, x + h * 0.28, y);
    ctx.quadraticCurveTo(x, y + h * 0.14, x - h * 0.28, y);
    ctx.quadraticCurveTo(x - h * 0.42, y - h * 0.4, x, y - h);
    ctx.fill();
  }

  // ---- creatures ----

  drawPlayer(ctx, p, camX, camY, world) {
    const x = p.x - camX;
    const y = p.y - camY;
    const bob = p.moving ? Math.sin(this.animT * 12) * 2 : 0;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y + 14, 15, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak.
    ctx.fillStyle = p.hurtFlash > 0 ? '#c94f4f' : '#7a5a3a';
    ctx.beginPath();
    ctx.moveTo(x - 13, y + 12);
    ctx.quadraticCurveTo(x - 15, y - 8 + bob, x, y - 12 + bob);
    ctx.quadraticCurveTo(x + 15, y - 8 + bob, x + 13, y + 12);
    ctx.closePath();
    ctx.fill();
    // Hood.
    ctx.fillStyle = '#5d4026';
    ctx.beginPath();
    ctx.arc(x, y - 12 + bob, 9, 0, Math.PI * 2);
    ctx.fill();
    // Face in shadow, eyes catching the light.
    ctx.fillStyle = '#2a1a10';
    ctx.beginPath();
    ctx.arc(x + p.facing * 2, y - 11 + bob, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath();
    ctx.arc(x + p.facing * 2 - 2, y - 12 + bob, 1.2, 0, Math.PI * 2);
    ctx.arc(x + p.facing * 2 + 2.5, y - 12 + bob, 1.2, 0, Math.PI * 2);
    ctx.fill();
    // Backpack.
    ctx.fillStyle = '#4a5d3a';
    ctx.fillRect(x - p.facing * 13 - 5, y - 8 + bob, 10, 12);
    // Axe: held low while walking, swung in an arc while attacking.
    ctx.save();
    ctx.translate(x + p.facing * 10, y + 2 + bob);
    if (p.swing > 0) ctx.rotate(p.facing * (1 - p.swing / PLAYER.swingCooldown) * -2.2);
    else ctx.rotate(p.facing * 0.5);
    ctx.strokeStyle = '#6b4a2f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -20);
    ctx.stroke();
    ctx.fillStyle = '#b9c2c9';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(p.facing * 11, -16);
    ctx.lineTo(0, -12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawWolf(ctx, w, camX, camY, world) {
    const x = w.x - camX;
    const y = w.y - camY;
    const run = Math.sin(this.animT * 14 + w.x) * 3;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y + 12, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = w.flash > 0 ? '#d8b0b0' : '#6e7680';
    // Body and tail.
    ctx.beginPath();
    ctx.ellipse(x, y, 20, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6e7680';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x - w.facing * 18, y - 2);
    ctx.quadraticCurveTo(x - w.facing * 30, y - 6 + run, x - w.facing * 28, y + 6);
    ctx.stroke();
    // Head, ears, snout.
    const hx = x + w.facing * 20;
    ctx.fillStyle = '#7d838a';
    ctx.beginPath();
    ctx.arc(hx, y - 4, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(hx - 6, y - 10);
    ctx.lineTo(hx - 3, y - 19);
    ctx.lineTo(hx + 1, y - 11);
    ctx.moveTo(hx + 4, y - 11);
    ctx.lineTo(hx + 8, y - 19);
    ctx.lineTo(hx + 9, y - 10);
    ctx.fill();
    ctx.fillStyle = '#5a616a';
    ctx.beginPath();
    ctx.ellipse(hx + w.facing * 8, y - 1, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Legs, mid-stride.
    ctx.strokeStyle = '#5a616a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 10, y + 6);
    ctx.lineTo(x - 10 + run, y + 13);
    ctx.moveTo(x + 10, y + 6);
    ctx.lineTo(x + 10 - run, y + 13);
    ctx.stroke();
    // Eyes: pale at day, glowing ember at night.
    ctx.fillStyle = world.isNight() ? '#ffb347' : '#e8e4d8';
    ctx.beginPath();
    ctx.arc(hx + w.facing * 3 - 2, y - 6, 1.8, 0, Math.PI * 2);
    ctx.arc(hx + w.facing * 3 + 3, y - 6, 1.8, 0, Math.PI * 2);
    ctx.fill();
    if (world.isNight()) {
      ctx.fillStyle = 'rgba(255, 179, 71, 0.25)';
      ctx.beginPath();
      ctx.arc(hx + w.facing * 3, y - 6, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawParticles(ctx, world, camX, camY) {
    for (const pt of world.particles) {
      const x = pt.x - camX;
      const y = pt.y - camY;
      if (x < -10 || x > VIEW.width + 10 || y < -10 || y > VIEW.height + 10) continue;
      const a = clamp(pt.life / pt.max, 0, 1);
      ctx.globalAlpha = pt.kind === 'firefly' ? a * (0.5 + 0.5 * Math.sin(this.animT * 6 + pt.x)) : a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(x, y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawFloaters(ctx, world, camX, camY) {
    ctx.font = 'bold 15px Verdana, sans-serif';
    ctx.textAlign = 'center';
    for (const f of world.floaters) {
      ctx.globalAlpha = clamp(f.life, 0, 1);
      ctx.fillStyle = f.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 3;
      const x = f.x - camX;
      const y = f.y - camY;
      ctx.strokeText(f.text, x, y);
      ctx.fillText(f.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  // ---- night light ----

  drawLighting(ctx, world, camX, camY) {
    const dark = world.darkness();
    if (dark <= 0.01) return;
    const light = this.light.getContext('2d');
    light.clearRect(0, 0, VIEW.width, VIEW.height);
    light.globalCompositeOperation = 'source-over';
    light.fillStyle = `rgba(8, 12, 34, ${dark * NIGHT.darkness})`;
    light.fillRect(0, 0, VIEW.width, VIEW.height);
    light.globalCompositeOperation = 'destination-out';
    const p = world.player;
    const px = p.x - camX;
    const py = p.y - camY;
    this.lightHole(light, px, py, NIGHT.playerLight);
    for (const f of world.fires) {
      const flick = Math.sin(this.animT * 9 + f.x) * 12;
      this.lightHole(light, f.x - camX, f.y - camY, NIGHT.fireLight + flick);
    }
    ctx.drawImage(this.light, 0, 0);
    // Moon glow low in the sky at night, clear of the HUD (bottom-right is empty).
    if (dark > 0.4) {
      const mx = VIEW.width - 90;
      const my = VIEW.height - 130;
      ctx.fillStyle = 'rgba(240, 240, 210, 0.9)';
      ctx.beginPath();
      ctx.arc(mx, my, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(200, 200, 180, 0.7)';
      ctx.beginPath();
      ctx.arc(mx - 8, my - 6, 5, 0, Math.PI * 2);
      ctx.arc(mx + 8, my + 8, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  lightHole(light, x, y, r) {
    const g = light.createRadialGradient(x, y, r * 0.15, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    light.fillStyle = g;
    light.beginPath();
    light.arc(x, y, r, 0, Math.PI * 2);
    light.fill();
  }

  // ---- HUD ----

  bar(ctx, x, y, w, h, frac, fill, label, value) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = '#222';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, Math.max(0, w * clamp(frac, 0, 1)), h);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
    ctx.font = 'bold 13px Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x + 6, y + h - 5);
    ctx.textAlign = 'right';
    ctx.fillText(value, x + w - 6, y + h - 5);
    ctx.textAlign = 'left';
  }

  drawHUD(ctx, world) {
    const p = world.player;
    this.craftRects = [];
    // Top-left: health and hunger.
    this.bar(ctx, 16, 16, 220, 20, p.health / PLAYER.maxHealth, '#c0392b', '♥ Health', `${Math.ceil(p.health)}`);
    this.bar(ctx, 16, 42, 220, 20, p.hunger / PLAYER.maxHunger, '#e67e22', '🍖 Hunger', `${Math.ceil(p.hunger)}`);
    if (p.hunger < 25) {
      ctx.font = 'bold 13px Verdana, sans-serif';
      ctx.fillStyle = Math.sin(this.animT * 6) > 0 ? '#ffb347' : '#fff';
      ctx.fillText('Hungry! Press 3 to eat', 16, 80);
    }

    // Top-centre: day, phase and the clock of the current day.
    const phase = world.phase();
    const phaseName = { dawn: 'Dawn', day: 'Day', dusk: 'Dusk', night: 'Night' }[phase];
    const icon = phase === 'night' ? '☾' : '☀';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(VIEW.width / 2 - 110, 12, 220, 52);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(`${icon} Day ${world.day} — ${phaseName}`, VIEW.width / 2, 34);
    const frac = world.dayFrac();
    ctx.fillStyle = '#333';
    ctx.fillRect(VIEW.width / 2 - 90, 44, 180, 8);
    ctx.fillStyle = phase === 'night' ? '#7d6bd6' : '#f2c14e';
    ctx.fillRect(VIEW.width / 2 - 90, 44, 180 * frac, 8);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.strokeRect(VIEW.width / 2 - 90, 44, 180, 8);
    ctx.font = '13px Verdana, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(`Score ${world.score()}`, VIEW.width / 2, 64);
    ctx.textAlign = 'left';

    // Top-right: inventory chips.
    const chips = [
      ['🪵', 'Wood', world.inv.wood],
      ['🪨', 'Stone', world.inv.stone],
      ['🫐', 'Berries', world.inv.berry],
      ['🍖', 'Meat', world.inv.meat],
    ];
    let cx = VIEW.width - 16;
    ctx.font = 'bold 15px Verdana, sans-serif';
    for (const [icon2, name, count] of chips) {
      const label = `${icon2} ${count}`;
      const w = ctx.measureText(label).width + 18;
      cx -= w;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(cx, 16, w, 28);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, cx + 9, 35);
      cx -= 8;
    }
    ctx.font = '13px Verdana, sans-serif';
    ctx.fillStyle = '#ffe9b0';
    ctx.textAlign = 'right';
    ctx.fillText(`🐺 Wolves down: ${world.stats.wolvesDown}`, VIEW.width - 16, 62);
    ctx.textAlign = 'left';

    // Bottom-centre: craft bar. Clicking a slot builds or eats.
    const slots = [
      { key: '1', action: 'wall', label: '🧱 Wall', cost: `${COSTS.wall.wood} wood`, ok: world.canAfford(COSTS.wall) },
      { key: '2', action: 'fire', label: '🔥 Campfire', cost: `${COSTS.campfire.wood} wood + ${COSTS.campfire.stone} stone`, ok: world.canAfford(COSTS.campfire) },
      { key: '3', action: 'eat', label: '🫐 Eat', cost: 'berry / meat', ok: world.inv.berry > 0 || world.inv.meat > 0 },
    ];
    const bw = 190;
    const bh = 46;
    const gap = 10;
    const total = slots.length * bw + (slots.length - 1) * gap;
    let bx = (VIEW.width - total) / 2;
    const by = VIEW.height - bh - 14;
    for (const s of slots) {
      ctx.fillStyle = s.ok ? 'rgba(20, 40, 24, 0.82)' : 'rgba(20, 20, 20, 0.7)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = s.ok ? '#7fae5a' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px Verdana, sans-serif';
      ctx.fillText(`[${s.key}] ${s.label}`, bx + 10, by + 20);
      ctx.font = '12px Verdana, sans-serif';
      ctx.fillStyle = s.ok ? '#cfe8b8' : '#999';
      ctx.fillText(s.cost, bx + 10, by + 38);
      this.craftRects.push({ x: bx, y: by, w: bw, h: bh, action: s.action });
      bx += bw + gap;
    }

    // Bottom-left: controls, above the craft bar so the two never overlap.
    ctx.font = '13px Verdana, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillText('WASD move · Click chop / fight · 1 wall · 2 fire · 3 eat', 16, VIEW.height - 72);
  }

  drawBanner(ctx, world) {
    const a = clamp(world.bannerIn, 0, 1);
    ctx.globalAlpha = a;
    ctx.font = 'bold 26px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    const w = ctx.measureText(world.banner).width + 48;
    ctx.fillRect(VIEW.width / 2 - w / 2, 96, w, 44);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(world.banner, VIEW.width / 2, 126);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }

  drawHurt(ctx, p) {
    ctx.fillStyle = `rgba(180, 20, 20, ${p.hurtFlash * 0.35})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  // ---- screens ----

  drawTitle(ctx, world) {
    ctx.fillStyle = 'rgba(8, 16, 10, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 72px Georgia, serif';
    ctx.fillText('EMBERVALE', VIEW.width / 2, 190);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'italic 24px Georgia, serif';
    ctx.fillText('Survive three nights in the Emberwood', VIEW.width / 2, 232);
    ctx.fillStyle = '#fff';
    ctx.font = '17px Verdana, sans-serif';
    const lines = [
      'Gather wood, stone and berries by day. Build walls and a campfire before dark.',
      'Wolves hunt at night — firelight keeps them back, your axe finishes the rest.',
      'Eat to stay fed. Reach the dawn of Day 4 to win.',
      '',
      'WASD / arrows — move      Click — chop, mine, pick, fight',
      '1 — build a wall (4 wood)      2 — build a campfire (5 wood + 2 stone)      3 — eat',
      '',
      'Click anywhere to begin',
    ];
    lines.forEach((line, i) => {
      ctx.fillText(line, VIEW.width / 2, 290 + i * 28);
    });
    ctx.fillStyle = Math.sin(this.animT * 4) > 0 ? '#ffb347' : '#fff';
    ctx.font = 'bold 20px Verdana, sans-serif';
    ctx.fillText('— Click to begin —', VIEW.width / 2, 540);
    ctx.textAlign = 'left';
  }

  drawEnd(ctx, world, won) {
    ctx.fillStyle = won ? 'rgba(10, 30, 14, 0.72)' : 'rgba(30, 8, 8, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = won ? '#ffe08a' : '#ff8a7a';
    ctx.font = 'bold 56px Georgia, serif';
    ctx.fillText(won ? 'YOU SURVIVED!' : 'THE WOOD CLAIMS YOU', VIEW.width / 2, 220);
    ctx.fillStyle = '#fff';
    ctx.font = '20px Georgia, serif';
    ctx.fillText(
      won
        ? 'Three nights behind you — the Emberwood is yours.'
        : `You fell on Day ${world.day}, ${world.phase()}. The wolves eat well tonight.`,
      VIEW.width / 2,
      262,
    );
    ctx.font = '18px Verdana, sans-serif';
    const rows = [
      `Days survived: ${world.stats.daysSurvived}`,
      `Wolves driven off: ${world.stats.wolvesDown}`,
      `Resources gathered: ${world.stats.gathered}`,
      `Built: ${world.stats.built} structures`,
      `Final score: ${world.score()}`,
    ];
    rows.forEach((row, i) => {
      ctx.fillText(row, VIEW.width / 2, 320 + i * 30);
    });
    ctx.fillStyle = Math.sin(this.animT * 4) > 0 ? '#ffb347' : '#fff';
    ctx.font = 'bold 18px Verdana, sans-serif';
    ctx.fillText('Press R to play again', VIEW.width / 2, 520);
    ctx.textAlign = 'left';
  }
}
