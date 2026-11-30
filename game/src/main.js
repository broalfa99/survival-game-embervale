// Embervale — the game loop and the screens. Title first, then play, then the
// win or game-over screen; R starts again. In screenshot mode (?shot=day|night|
// base|end) the named scene is staged instead and window.__shotReady is set once
// the first frame is drawn, so a headless browser knows when to take the shot.
import { World, EVENT_OVER, EVENT_WIN } from './world.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { stageShot } from './shots.js';
import { VIEW } from './config.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const world = new World();
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new Sound();

// Clicks on the craft bar build or eat instead of swinging the axe.
world.craftBarHit = (x, y) => renderer.craftHit(x, y);

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
let screen = 'title';
if (shotName) {
  screen = stageShot(shotName, world);
}

let last = performance.now();
let shotReadySent = false;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (screen === 'title') {
    // Any click or key wakes the game; the first gesture also unlocks sound.
    if (input.wasClicked() || input.pressed.size > 0) {
      sound.unlock();
      screen = 'play';
    }
  } else if (screen === 'play') {
    sound.unlock();
    const event = world.step(dt, input, sound);
    if (world.fires.length > 0) sound.startCrackle();
    else sound.stopCrackle();
    if (event === EVENT_OVER) {
      screen = 'over';
      sound.stopCrackle();
    } else if (event === EVENT_WIN) {
      screen = 'win';
      sound.stopCrackle();
    }
  } else if (input.wasPressed('r')) {
    // R on the end screens starts a fresh run.
    world.reset(1);
    screen = 'play';
  }

  renderer.draw(world, screen);
  input.endFrame();

  if (shotName && !shotReadySent) {
    shotReadySent = true;
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
