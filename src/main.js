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
import { combat } from "./combat.js";
import { particles } from "./particles.js";

const canvas = document.querySelector("#game-canvas");

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Missing required canvas element: "#game-canvas".');
}

export const engine = {
  hitstopTimer: 0,
  impactFlashFrames: 0,
  simDt: 0,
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
  () => {
    requestAnimationFrame(resizeCanvas);
  },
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

  // Input buffers tick in real time; world simulation can freeze during hitstop.
  const inputState = updateInput();

  // Finisher input is offered first, before the player's ordinary parry action.
  // Freeze the rest of this frame after the snap so normal movement cannot offset it.
  const finisherTriggered = combat.tryFinisher(player, engine);
  if (finisherTriggered) simDt = 0;
  engine.simDt = simDt;

  player.update(simDt, inputState, PILLARS);
  combat.update(simDt, player, engine);
  particles.update(simDt, rawDt);
  advanceInputBuffers(rawDt);

  // Camera shake and callouts continue independently from frozen world motion.
  engine.camera.trauma = Math.max(0, engine.camera.trauma - rawDt * 2.8);
  const shakeAmplitude = engine.camera.trauma * engine.camera.trauma * 12;
  const time = now * 0.001;

  engine.camera.shakeX =
    (Math.sin(time * 29) * 0.65 + Math.sin(time * 47) * 0.35) * shakeAmplitude;
  engine.camera.shakeY =
    (Math.cos(time * 31) * 0.65 + Math.sin(time * 43) * 0.35) * shakeAmplitude;

  // All world entities and floor FX join their respective render passes.
  player.queueRender(queueEntity);
  combat.queueRender();
  particles.queueRender();

  renderFrame(engine.impactFlashFrames);
  if (engine.impactFlashFrames > 0) {
    engine.impactFlashFrames = Math.max(0, Math.floor(engine.impactFlashFrames) - 1);
  }

  // Debug remains top-left; health pips render below it in the HUD.
  drawDebugReadout(fps, player.state);
  drawHud(inputState, player, combat.totem, now);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
