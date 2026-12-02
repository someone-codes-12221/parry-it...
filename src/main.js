import {
  initRenderer,
  resizeRenderer,
  queueEntity,
  renderFrame,
  drawHud,
  drawDebugReadout,
  queueFloorLight,
  PILLARS
} from "./renderer.js";
import { initInput, updateInput, advanceInputBuffers, resetInput } from "./input.js";
import { Player } from "./player.js";
import { Boss } from "./boss.js";
import { combat } from "./combat.js";
import { projectiles } from "./projectile.js";
import { particles } from "./particles.js";
import { audio } from "./audio.js";

const canvas = document.querySelector("#game-canvas");
const overlay = document.querySelector("#ui-overlay");
const sfxToggle = document.querySelector("#sfx-toggle");
const screens = [...document.querySelectorAll("[data-screen]")];

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Missing required canvas element: "#game-canvas".');
}
if (!(overlay instanceof HTMLElement) || !(sfxToggle instanceof HTMLButtonElement)) {
  throw new Error("Missing required game UI overlay or SFX toggle.");
}

export let gameState = "TITLE";

const freshStats = () => ({
  elapsedTime: 0,
  perfectParries: 0,
  maxVolley: 0,
  damageTaken: 0
});

export const engine = {
  hitstopTimer: 0,
  impactFlashFrames: 0,
  simDt: 0,
  lightsOut: false,
  stats: freshStats(),
  parryStreak: 0,
  lastParryAt: -Infinity,
  speedLinesTimer: 0,
  damageFlashFrames: 0,
  camera: {
    x: 0,
    y: 0,
    shakeX: 0,
    shakeY: 0,
    trauma: 0,
    zoom: 1,
    targetZoom: 1,

    addTrauma(amount) {
      if (!Number.isFinite(amount)) return;
      this.trauma = Math.min(1, Math.max(0, this.trauma + amount));
    }
  }
};

export const player = new Player();
export const boss = new Boss();
boss.engine = engine;

let pendingEndState = null;
let pendingEndTimer = 0;

function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  const logicalWidth = Math.max(1, bounds.width || window.innerWidth);
  const logicalHeight = Math.max(1, bounds.height || window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.round(logicalWidth * dpr);
  canvas.height = Math.round(logicalHeight * dpr);
  resizeRenderer(logicalWidth, logicalHeight, dpr);
}

function formatTime(seconds) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remaining = safeSeconds % 60;
  return String(minutes).padStart(2, "0") + ":" + String(remaining).padStart(2, "0");
}

function updateSfxButton() {
  const muted = audio.muted;
  sfxToggle.textContent = muted ? "SFX: OFF" : "SFX: ON";
  sfxToggle.setAttribute("aria-pressed", muted ? "true" : "false");
}

function updateResultStats() {
  const time = document.querySelector("#stat-time");
  const parries = document.querySelector("#stat-parries");
  const volley = document.querySelector("#stat-volley");
  const hits = document.querySelector("#stat-hits");
  if (time) time.textContent = formatTime(engine.stats.elapsedTime);
  if (parries) parries.textContent = String(engine.stats.perfectParries);
  if (volley) volley.textContent = String(engine.stats.maxVolley);
  if (hits) hits.textContent = String(engine.stats.damageTaken);

  const remainingHp = document.querySelector("#boss-remaining-hp");
  const remainingPhase = document.querySelector("#boss-remaining-phase");
  if (remainingHp) remainingHp.textContent = boss.hp + " / " + boss.maxHp;
  if (remainingPhase) remainingPhase.textContent = boss.phase >= 2 ? "II" : "I";
}

function setGameState(nextState) {
  gameState = nextState;

  if (nextState === "PLAYING") {
    overlay.classList.remove("is-visible");
    overlay.style.display = "none";
    overlay.style.pointerEvents = "none";
    return;
  }

  for (const screen of screens) {
    screen.hidden = screen.dataset.screen !== nextState;
  }

  overlay.style.display = "flex";
  overlay.style.pointerEvents = "auto";
  overlay.classList.add("is-visible");
  resetInput();
}

export function resetRun() {
  player.reset();
  boss.reset();
  combat.clearAll();
  projectiles.clearAll();
  particles.clear();
  resetInput();

  engine.hitstopTimer = 0;
  engine.impactFlashFrames = 0;
  engine.damageFlashFrames = 0;
  engine.speedLinesTimer = 0;
  engine.camera.zoom = 1;
  engine.camera.targetZoom = 1;
  engine.simDt = 0;
  engine.lightsOut = false;
  engine.stats = freshStats();
  engine.parryStreak = 0;
  engine.lastParryAt = -Infinity;
  engine.camera.x = 0;
  engine.camera.y = 0;
  engine.camera.shakeX = 0;
  engine.camera.shakeY = 0;
  engine.camera.trauma = 0;

  pendingEndState = null;
  pendingEndTimer = 0;
}

function startRun() {
  audio.unlock();
  resetRun();
  setGameState("PLAYING");
}

function showEndState(state) {
  updateResultStats();
  pendingEndState = null;
  pendingEndTimer = 0;
  setGameState(state);
}

function beginEndDelay(state) {
  if (pendingEndState) return;
  pendingEndState = state;
  pendingEndTimer = state === "VICTORY" ? 0.75 : 0.55;
}

function handleEndDelay(rawDt) {
  if (!pendingEndState) return;
  pendingEndTimer = Math.max(0, pendingEndTimer - rawDt);
  if (pendingEndTimer <= 0) showEndState(pendingEndState);
}

// Unlock on the first user gesture anywhere, not on page load.
let audioUnlockAttempted = false;
function unlockAudioFromGesture() {
  if (audioUnlockAttempted) return;
  audioUnlockAttempted = true;
  audio.unlock();
  document.removeEventListener("pointerdown", unlockAudioFromGesture, true);
  document.removeEventListener("keydown", unlockAudioFromGesture, true);
}
document.addEventListener("pointerdown", unlockAudioFromGesture, true);
document.addEventListener("keydown", unlockAudioFromGesture, true);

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

document.querySelector("#start-button")?.addEventListener("click", startRun);
document.querySelector("#victory-rematch")?.addEventListener("click", startRun);
document.querySelector("#defeat-rematch")?.addEventListener("click", startRun);

sfxToggle.addEventListener("click", () => {
  audio.unlock();
  audio.toggleMuted();
  updateSfxButton();
});

resizeCanvas();
initRenderer(canvas, engine.camera);
initInput(canvas);
updateSfxButton();
setGameState("TITLE");

let lastTime = 0;
let fps = 0;

function frame(now) {
  const rawDt = lastTime === 0 ? 0 : Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (rawDt > 0) {
    const instantaneousFps = 1 / rawDt;
    fps = fps === 0 ? instantaneousFps : fps * 0.9 + instantaneousFps * 0.1;
  }

  const isPlaying = gameState === "PLAYING";
  if (isPlaying) engine.stats.elapsedTime += rawDt;

  let simDt = isPlaying && !pendingEndState ? rawDt : 0;
  if (engine.hitstopTimer > 0) {
    engine.hitstopTimer = Math.max(0, engine.hitstopTimer - rawDt);
    simDt = 0;
  }
  engine.simDt = simDt;

  const inputState = updateInput();

  if (isPlaying && !pendingEndState) {
    const hpBeforeFrame = player.hp;
    // Finisher input is checked first so it can trigger even during a dash.
    const finisherTriggered = combat.tryFinisher(player, boss, engine, projectiles);
    if (finisherTriggered) simDt = 0;
    engine.simDt = simDt;

    player.update(simDt, inputState, PILLARS, boss);
    combat.update(simDt, player, boss, engine, projectiles);
    boss.update(simDt, player, combat, projectiles, engine, PILLARS);
    projectiles.update(simDt, player, boss, engine, combat, inputState);
    if (player.hp < hpBeforeFrame) engine.damageFlashFrames = 2;

    if (boss.state === "DEFEATED") {
      beginEndDelay("VICTORY");
    } else if (player.hp <= 0) {
      beginEndDelay("DEFEAT");
    }
  } else if (isPlaying && pendingEndState) {
    handleEndDelay(rawDt);
  }

  // In result/title states all remaining visual effects decay on real time,
  // while boss, combat, player and projectile simulation remain frozen.
  if (gameState === "PLAYING" && !pendingEndState) {
    particles.update(simDt, rawDt, engine.lightsOut);
  } else {
    particles.update(rawDt, rawDt, engine.lightsOut);
  }
  advanceInputBuffers(rawDt);

  engine.camera.trauma = Math.max(0, engine.camera.trauma - rawDt * 2.8);
  engine.camera.zoom += (engine.camera.targetZoom - engine.camera.zoom) * Math.min(1, rawDt * 8);
  engine.speedLinesTimer = Math.max(0, engine.speedLinesTimer - rawDt);
  const shakeAmplitude = engine.camera.trauma * engine.camera.trauma * 12;
  const time = now * 0.001;
  engine.camera.shakeX =
    (Math.sin(time * 29) * 0.65 + Math.sin(time * 47) * 0.35) * shakeAmplitude;
  engine.camera.shakeY =
    (Math.cos(time * 31) * 0.65 + Math.sin(time * 43) * 0.35) * shakeAmplitude;

  // Keep the 2.5D arena alive behind the matte title and result panels.
  player.queueRender(queueEntity);
  boss.queueRender();
  projectiles.queueRender();
  combat.queueRender();
  particles.queueRender();

  // Cheap additive floor illumination stays below all upright entities.
  for (const orb of projectiles.items) {
    if (orb.active) {
      queueFloorLight({
        x: orb.x,
        y: orb.y,
        radius: 68,
        color: "#fff0bd",
        alpha: 0.22
      });
    }
  }
  if (player.isParrying) {
    queueFloorLight({
      x: player.x,
      y: player.y,
      radius: 58,
      color: engine.lightsOut ? "#ff2a4b" : "#fff0bd",
      alpha: 0.24
    });
  }
  if (boss.state === "WINDUP" || boss.state === "ATTACK_ACTIVE") {
    queueFloorLight({
      x: boss.x + Math.cos(boss.facingAngle) * 34,
      y: boss.y + Math.sin(boss.facingAngle) * 34,
      radius: 88,
      color: engine.lightsOut ? "#ff2a4b" : "#fff0bd",
      alpha: boss.state === "WINDUP" ? 0.25 : 0.18
    });
  }

  renderFrame(engine.impactFlashFrames, engine.lightsOut, {
    playerHp: player.hp,
    damageFlashFrames: engine.damageFlashFrames,
    speedLinesTimer: engine.speedLinesTimer,
    time: now
  });
  if (engine.impactFlashFrames > 0) {
    engine.impactFlashFrames = Math.max(0, Math.floor(engine.impactFlashFrames) - 1);
  }
  if (engine.damageFlashFrames > 0) {
    engine.damageFlashFrames = Math.max(0, engine.damageFlashFrames - 1);
  }

  if (gameState === "PLAYING") {
    drawDebugReadout(fps, player.state + " | PARRY: " + player.parryState + " | COMBO: " + player.comboStep);
    drawHud(inputState, player, boss, now);
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
