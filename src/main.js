import {
  initRenderer,
  resizeRenderer,
  queueEntity,
  renderFrame,
  drawHud,
  drawDebugReadout,
  PILLARS
} from "./renderer.js";
import { initInput, updateInput, advanceInputBuffers } from "./input.js";
import { Player } from "./player.js";
import { Boss } from "./boss.js";
import { combat } from "./combat.js";
import { projectiles } from "./projectile.js";
import { particles } from "./particles.js";

const canvas = document.querySelector("#game-canvas");

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Missing required canvas element: "#game-canvas".');
}

export const engine = {
  hitstopTimer: 0,
  impactFlashFrames: 0,
  simDt: 0,
  lightsOut: false,
  camera: {
    x: 0,
    y: 0,
    shakeX: 0,
    shakeY: 0,
    trauma: 0,

    addTrauma(amount) {
      if (!Number.isFinite(amount)) return;
      this.trauma = Math.min(1, Math.max(0, this.trauma + amount));
    }
  }
};

export const player = new Player();
export const boss = new Boss();

function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  const logicalWidth = Math.max(1, bounds.width || window.innerWidth);
  const logicalHeight = Math.max(1, bounds.height || window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.round(logicalWidth * dpr);
  canvas.height = Math.round(logicalHeight * dpr);
  resizeRenderer(logicalWidth, logicalHeight, dpr);
}

document.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

document.addEventListener(
  "touchmove",
  (event) => {
    event.preventDefault();
  },
  { passive: false }
);

window.addEventListener("resize", resizeCanvas, { passive: true });
window.addEventListener(
  "orientationchange",
  () => requestAnimationFrame(resizeCanvas),
  { passive: true }
);

resizeCanvas();
initRenderer(canvas, engine.camera);
initInput(canvas);

let lastTime = 0;
let fps = 0;

function frame(now) {
  const rawDt = lastTime === 0 ? 0 : Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (rawDt > 0) {
    const instantaneousFps = 1 / rawDt;
    fps = fps === 0 ? instantaneousFps : fps * 0.9 + instantaneousFps * 0.1;
  }

  let simDt = rawDt;
  if (engine.hitstopTimer > 0) {
    engine.hitstopTimer = Math.max(0, engine.hitstopTimer - rawDt);
    simDt = 0;
  }
  engine.simDt = simDt;

  const inputState = updateInput();

  // A staggered boss accepts the buffered finisher before normal parry input.
  const finisherTriggered = combat.tryFinisher(player, boss, engine, projectiles);
  if (finisherTriggered) simDt = 0;
  engine.simDt = simDt;

  player.update(simDt, inputState, PILLARS);
  // Resolve the existing attack windows before the boss schedules its next state,
  // keeping boss state timers and telegraph timers aligned to the same frame.
  combat.update(simDt, player, boss, engine);
  boss.update(simDt, player, combat, projectiles, engine, PILLARS);
  projectiles.update(simDt, player, boss, engine, combat, inputState);
  particles.update(simDt, rawDt);
  advanceInputBuffers(rawDt);

  // Camera juice runs on real time and remains visible during hitstop.
  engine.camera.trauma = Math.max(0, engine.camera.trauma - rawDt * 2.8);
  const shakeAmplitude = engine.camera.trauma * engine.camera.trauma * 12;
  const time = now * 0.001;
  engine.camera.shakeX =
    (Math.sin(time * 29) * 0.65 + Math.sin(time * 47) * 0.35) * shakeAmplitude;
  engine.camera.shakeY =
    (Math.cos(time * 31) * 0.65 + Math.sin(time * 43) * 0.35) * shakeAmplitude;

  // All entities share the same world-space depth queue.
  player.queueRender(queueEntity);
  boss.queueRender();
  projectiles.queueRender();
  combat.queueRender();
  particles.queueRender();

  renderFrame(engine.impactFlashFrames, engine.lightsOut);
  if (engine.impactFlashFrames > 0) {
    engine.impactFlashFrames = Math.max(0, Math.floor(engine.impactFlashFrames) - 1);
  }

  drawDebugReadout(fps, player.state + " | PARRY: " + player.parryState);
  drawHud(inputState, player, boss, now);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
