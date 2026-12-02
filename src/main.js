import { Input } from "./input.js";
import { Player, WORLD_W, WORLD_H } from "./player.js";
import { Renderer } from "./renderer.js";

export const engine = {
  timeScale: 1,
  hitstopTimer: 0,
  focus: 1.5,
  wallFlashTimer: 0,
  camera: {
    trauma: 0,
    shakeX: 0,
    shakeY: 0,
    addTrauma(amount) {
      if (!Number.isFinite(amount) || amount <= 0) return;
      this.trauma = Math.min(1, this.trauma + amount);
    }
  }
};

const canvas = document.getElementById("game-canvas");
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Missing required canvas element: "#game-canvas".');
}

const renderer = new Renderer(canvas);
const player = new Player(engine);
const input = new Input(canvas, renderer, (direction, power) => {
  player.launch(direction, power);
});

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.resize(rect.width, rect.height, dpr);
}

window.addEventListener("resize", resizeCanvas, { passive: true });
window.addEventListener("orientationchange", resizeCanvas, { passive: true });

const preventBrowserGesture = (event) => event.preventDefault();
document.addEventListener("contextmenu", preventBrowserGesture);
document.addEventListener("touchmove", preventBrowserGesture, { passive: false });

let lastTime = performance.now();
let fps = 60;

function updateFocusAndTimeScale(rawDt) {
  if (input.isAiming) {
    if (engine.focus > 0) {
      engine.timeScale += (0.15 - engine.timeScale) * (1 - Math.exp(-12 * rawDt));
      engine.focus = Math.max(0, engine.focus - rawDt);

      if (engine.focus <= 0) {
        engine.timeScale = 1;
      }
    } else {
      engine.timeScale = 1;
    }
  } else {
    engine.timeScale = 1;
    engine.focus = Math.min(1.5, engine.focus + 0.55 * rawDt);
  }
}

function updateCamera(rawDt, now) {
  engine.camera.trauma = Math.max(0, engine.camera.trauma - rawDt * 3);
  const strength = engine.camera.trauma * engine.camera.trauma;

  engine.camera.shakeX = Math.sin(now * 0.043) * strength * 5;
  engine.camera.shakeY = Math.cos(now * 0.057) * strength * 4;
  engine.wallFlashTimer = Math.max(0, engine.wallFlashTimer - rawDt * 1.0);
}

function frame(now) {
  const rawDt = Math.min(Math.max(0, (now - lastTime) / 1000), 0.05);
  lastTime = now;

  if (rawDt > 0) {
    const instantFps = 1 / rawDt;
    fps += (instantFps - fps) * 0.12;
  }

  updateFocusAndTimeScale(rawDt);

  engine.hitstopTimer = Math.max(0, engine.hitstopTimer - rawDt);
  const simDt = engine.hitstopTimer > 0
    ? 0
    : rawDt * engine.timeScale;

  updateCamera(rawDt, now);
  player.update(simDt);

  renderer.render(engine, input, player, fps);
  requestAnimationFrame(frame);
}

resizeCanvas();
requestAnimationFrame(frame);

// Keep these imports used as explicit layout invariants during development.
void WORLD_W;
void WORLD_H;
