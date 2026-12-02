import { Input } from "./input.js";
import { Player } from "./player.js";
import { Renderer } from "./renderer.js";
import { EnemyManager } from "./enemy.js";
import { ParticleManager } from "./particles.js";

export const engine = {
  timeScale: 1,
  hitstopTimer: 0,
  focus: 1.5,
  wallFlashTimer: 0,
  damageFlashFrames: 0,
  impactInvertFrames: 0,
  flickCombo: 0,
  kills: 0,
  currentWave: 1,
  isDefeated: false,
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

const defeatOverlay = document.getElementById("defeat-overlay");
const retryButton = document.getElementById("retry-button");
const waveReachedLabel = document.getElementById("wave-reached");
const killsLabel = document.getElementById("kills-count");

const renderer = new Renderer(canvas);
const player = new Player(engine);
const input = new Input(canvas, renderer, (direction, power) => {
  player.launch(direction, power);
});
const particles = new ParticleManager();

export function onEnemyKilled(enemy, killedPlayer, details = {}) {
  engine.kills += 1;
  engine.flickCombo += 1;
  engine.focus = Math.min(1.5, engine.focus + 0.45 + (details.flank ? 0.30 : 0));
  engine.hitstopTimer = Math.max(engine.hitstopTimer, 0.045);
  engine.camera.addTrauma(0.32);

  particles.shatter(enemy.x, enemy.y, 8 + Math.floor(Math.random() * 3));
  if (details.flank) particles.sparkBurst(enemy.x, enemy.y, "gold", 12);
  particles.pulseRing(enemy.x, enemy.y, details.flank ? "gold" : "cyan", details.flank ? 54 : 43);

  if (details.flank) {
    particles.callout(enemy.x, enemy.y - 22, "FLANK!", "gold");
  } else if (engine.flickCombo >= 2) {
    particles.callout(enemy.x, enemy.y - 22, "x" + engine.flickCombo, "white");
  }

  if (engine.flickCombo >= 3) {
    engine.impactInvertFrames = 2;
  }
}

export function onWaveClear(wave) {
  particles.pulseRing(225, 400, "cyan", 110);
  particles.callout(225, 365, "WAVE " + wave + " CLEAR", "white");
}

function onPlayerDamaged(playerDamaged) {
  particles.pulseRing(playerDamaged.x, playerDamaged.y, "crimson", 48);
}

const enemyManager = new EnemyManager(engine, particles, {
  onEnemyKilled,
  onPlayerDamaged,
  onWaveClear
});

player.onDashSegment = (ax, ay, bx, by) => (
  enemyManager.handleDashSegment(player, ax, ay, bx, by)
);

player.onWallBounce = (x, y, normalX, normalY) => {
  particles.sparkBurst(x, y, "gold", 8);
  particles.pulseRing(x, y, "gold", 32);
  particles.callout(x + normalX * 8, y + normalY * 8, "RICOCHET!", "gold");
};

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
      if (engine.focus <= 0) engine.timeScale = 1;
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
  engine.wallFlashTimer = Math.max(0, engine.wallFlashTimer - rawDt);
}

function showDefeat() {
  if (engine.isDefeated) return;
  engine.isDefeated = true;
  input.clearAim();
  waveReachedLabel.textContent = String(enemyManager.wave).padStart(2, "0");
  killsLabel.textContent = String(engine.kills);
  defeatOverlay.classList.add("is-visible");
  defeatOverlay.setAttribute("aria-hidden", "false");
}

export function resetRun() {
  engine.timeScale = 1;
  engine.hitstopTimer = 0;
  engine.focus = 1.5;
  engine.wallFlashTimer = 0;
  engine.damageFlashFrames = 0;
  engine.impactInvertFrames = 0;
  engine.flickCombo = 0;
  engine.kills = 0;
  engine.currentWave = 1;
  engine.isDefeated = false;

  engine.camera.trauma = 0;
  engine.camera.shakeX = 0;
  engine.camera.shakeY = 0;

  player.reset();
  input.clearAim();
  particles.clear();
  enemyManager.reset(player);

  defeatOverlay.classList.remove("is-visible");
  defeatOverlay.setAttribute("aria-hidden", "true");
  lastTime = performance.now();
}

retryButton.addEventListener("click", resetRun);
enemyManager.startWave(1, player);

function frame(now) {
  const rawDt = Math.min(Math.max(0, (now - lastTime) / 1000), 0.05);
  lastTime = now;

  if (rawDt > 0) {
    const instantFps = 1 / rawDt;
    fps += (instantFps - fps) * 0.12;
  }

  let simDt = 0;
  if (!engine.isDefeated) {
    updateFocusAndTimeScale(rawDt);
    engine.hitstopTimer = Math.max(0, engine.hitstopTimer - rawDt);
    simDt = engine.hitstopTimer > 0 ? 0 : rawDt * engine.timeScale;

    updateCamera(rawDt, now);
    enemyManager.update(simDt, player);
    player.update(simDt);
    enemyManager.resolvePlayerContacts(player);
    particles.update(simDt);

    if (!player.isDashing && Math.hypot(player.vx, player.vy) < 12) {
      engine.flickCombo = 0;
    }

    if (player.hp <= 0) showDefeat();
  }

  renderer.render(engine, input, player, fps, enemyManager, particles);

  if (engine.damageFlashFrames > 0) engine.damageFlashFrames -= 1;
  if (engine.impactInvertFrames > 0) engine.impactInvertFrames -= 1;

  requestAnimationFrame(frame);
}

resizeCanvas();
requestAnimationFrame(frame);
