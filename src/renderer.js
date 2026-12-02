import { getHudLayout } from "./input.js";

export const ARENA_RADIUS = 320;
export const ISO_SCALE_Y = 0.72;

const VOID_COLOR = "#0b0b0e";
const FLOOR_COLOR = "#131318";
const RIM_COLOR = "#2a2a35";
const GRID_COLOR = "rgba(120, 120, 145, 0.075)";

let canvas = null;
let ctx = null;
let logicalWidth = 1;
let logicalHeight = 1;
let dpr = 1;
let viewScale = 1;
let centerX = 0;
let centerY = 0;
let camera = { x: 0, y: 0, shakeX: 0, shakeY: 0 };
let lightsOutBlend = 0;
let ambientAsh = [];
let ambientAshBlend = 0;
const floorLightQueue = [];

function mixHex(from, to, amount) {
  const t = Math.max(0, Math.min(1, amount));
  const a = from.slice(1);
  const b = to.slice(1);
  const hex = (value) => Math.round(value).toString(16).padStart(2, "0");
  const ar = parseInt(a.slice(0, 2), 16);
  const ag = parseInt(a.slice(2, 4), 16);
  const ab = parseInt(a.slice(4, 6), 16);
  const br = parseInt(b.slice(0, 2), 16);
  const bg = parseInt(b.slice(2, 4), 16);
  const bb = parseInt(b.slice(4, 6), 16);
  return "#" + hex(ar + (br - ar) * t) + hex(ag + (bg - ag) * t) + hex(ab + (bb - ab) * t);
}

const renderQueue = [];
const floorEffectQueue = [];
let queueOrder = 0;

export const PILLARS = [
  {
    x: -110,
    y: -60,
    radius: 22,
    width: 48,
    height: 78,
    shadowRadiusX: 30,
    shadowRadiusY: 12
  },
  {
    x: 110,
    y: 70,
    radius: 22,
    width: 48,
    height: 78,
    shadowRadiusX: 30,
    shadowRadiusY: 12
  }
];

export function initRenderer(targetCanvas, engineCamera) {
  canvas = targetCanvas;
  ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });

  if (!ctx) {
    throw new Error("Unable to create the game canvas 2D context.");
  }

  camera = engineCamera;

  const bounds = canvas.getBoundingClientRect();
  resizeRenderer(
    bounds.width || window.innerWidth,
    bounds.height || window.innerHeight,
    window.devicePixelRatio || 1
  );
}

export function resizeRenderer(width, height, pixelRatio) {
  if (!canvas || !ctx) return;

  logicalWidth = Math.max(1, width || canvas.clientWidth || window.innerWidth);
  logicalHeight = Math.max(1, height || canvas.clientHeight || window.innerHeight);
  dpr = Math.min(pixelRatio || window.devicePixelRatio || 1, 2);

  centerX = logicalWidth * 0.5;
  centerY = logicalHeight * 0.5;
  updateViewScale();
}

function updateViewScale() {
  const fitX = logicalWidth / (ARENA_RADIUS * 2.3);
  const fitY = logicalHeight / (ARENA_RADIUS * 2 * ISO_SCALE_Y * 1.55);
  viewScale = Math.min(fitX, fitY);
}

export function worldToScreen(wx, wy, wz = 0) {
  const zoom = camera.zoom ?? 1;
  const scale = viewScale * zoom;
  return {
    x: centerX + (wx + camera.x) * scale + camera.shakeX,
    y: centerY + ((wy + camera.y) * ISO_SCALE_Y - wz) * scale + camera.shakeY
  };
}

export function screenToWorld(sx, sy) {
  const scale = viewScale * (camera.zoom ?? 1);
  return {
    x: (sx - centerX - camera.shakeX) / scale - camera.x,
    y: ((sy - centerY - camera.shakeY) / scale) / ISO_SCALE_Y - camera.y
  };
}

export function queueEntity(entity) {
  if (
    !entity ||
    !Number.isFinite(entity.x) ||
    !Number.isFinite(entity.y) ||
    typeof entity.draw !== "function"
  ) {
    return;
  }

  renderQueue.push({ ...entity, _queueOrder: queueOrder++ });
}

export function queueFloorLight(light) {
  if (!light || !Number.isFinite(light.x) || !Number.isFinite(light.y)) return;
  if (floorLightQueue.length >= 12) return;
  floorLightQueue.push(light);
}

export function setAmbientAsh(motes, blend = 0) {
  ambientAsh = Array.isArray(motes) ? motes : [];
  ambientAshBlend = Math.max(0, Math.min(1, blend));
}

export function queueFloorEffect(effect) {
  if (
    !effect ||
    !Number.isFinite(effect.x) ||
    !Number.isFinite(effect.y) ||
    typeof effect.draw !== "function"
  ) {
    return;
  }

  floorEffectQueue.push(effect);
}

function drawArenaSlab(arenaCenter, radiusX, radiusY) {
  const depth = 26 * viewScale * (camera.zoom ?? 1);
  const cx = arenaCenter.x;
  const cy = arenaCenter.y;
  const gradient = ctx.createLinearGradient(cx, cy, cx, cy + depth);
  gradient.addColorStop(0, "#14141b");
  gradient.addColorStop(0.38, "#101017");
  gradient.addColorStop(1, "#09090d");

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx + radiusX, cy);
  ctx.ellipse(cx, cy, radiusX, radiusY, 0, 0, Math.PI);
  ctx.lineTo(cx - radiusX, cy + depth);
  ctx.ellipse(cx, cy + depth, radiusX, radiusY, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "rgba(115, 116, 137, 0.11)";
  ctx.lineWidth = Math.max(0.7, viewScale * (camera.zoom ?? 1));
  for (let index = -4; index <= 4; index += 1) {
    const x = cx + radiusX * index * 0.19;
    const normalizedX = (x - cx) / radiusX;
    const topY = cy + radiusY * Math.sqrt(Math.max(0, 1 - normalizedX * normalizedX));
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x, topY + depth * 0.92);
    ctx.stroke();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(cx, cy + depth, radiusX, radiusY, 0, 0, Math.PI);
  ctx.strokeStyle = "rgba(2, 2, 5, 0.9)";
  ctx.lineWidth = Math.max(1.5, 2 * viewScale);
  ctx.stroke();
  ctx.restore();
}

function drawArenaFloor() {
  ctx.fillStyle = VOID_COLOR;
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  const arenaCenter = worldToScreen(0, 0);
  const scale = viewScale * (camera.zoom ?? 1);
  const radiusX = ARENA_RADIUS * scale;
  const radiusY = ARENA_RADIUS * ISO_SCALE_Y * scale;

  // The front half of this extruded slab sits visibly beneath the arena ellipse.
  drawArenaSlab(arenaCenter, radiusX, radiusY);

  ctx.beginPath();
  ctx.ellipse(arenaCenter.x, arenaCenter.y, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.fillStyle = mixHex(FLOOR_COLOR, "#060608", lightsOutBlend);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(arenaCenter.x, arenaCenter.y, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.clip();

  ctx.beginPath();
  for (let x = -300; x <= 300; x += 40) {
    const start = worldToScreen(x, -ARENA_RADIUS);
    const end = worldToScreen(x, ARENA_RADIUS);
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
  }

  for (let y = -300; y <= 300; y += 40) {
    const start = worldToScreen(-ARENA_RADIUS, y);
    const end = worldToScreen(ARENA_RADIUS, y);
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
  }

  ctx.strokeStyle = GRID_COLOR;
  ctx.globalAlpha = 1 - lightsOutBlend * 0.68;
  ctx.lineWidth = Math.max(0.6, 1 * scale);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(arenaCenter.x, arenaCenter.y, radiusX * 0.85, radiusY * 0.85, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(150, 75, 85, 0.18)";
  ctx.lineWidth = Math.max(1, 1.25 * scale);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(arenaCenter.x, arenaCenter.y, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.strokeStyle = RIM_COLOR;
  ctx.lineWidth = Math.max(1.5, 2 * scale);
  ctx.stroke();
}

function drawGroundShadow(entity) {
  if (entity.shadow === false) return;

  const screenPos = worldToScreen(entity.x, entity.y);
  const baseSize = entity.width || 36;
  const scale = viewScale * (camera.zoom ?? 1);
  const radiusX = (entity.shadowRadiusX ?? baseSize * 0.62) * scale;
  const radiusY = (entity.shadowRadiusY ?? baseSize * 0.24) * ISO_SCALE_Y * scale;
  const offsetY = (entity.shadowOffsetY ?? 4) * ISO_SCALE_Y * scale;

  ctx.beginPath();
  ctx.ellipse(
    screenPos.x,
    screenPos.y + offsetY,
    Math.max(1, radiusX),
    Math.max(1, radiusY),
    0,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fill();
}

function drawMonolith(ctx2d, screenPos, scale, entity) {
  const width = entity.width * scale;
  const height = entity.height * scale;
  const depth = Math.max(2, width * 0.13);
  const bevel = Math.max(2, width * 0.12);
  const left = screenPos.x - width * 0.5;
  const right = screenPos.x + width * 0.5;
  const top = screenPos.y - height;
  const base = screenPos.y;

  // Main upright face.
  ctx2d.beginPath();
  ctx2d.moveTo(left, top + bevel);
  ctx2d.lineTo(left + depth, top);
  ctx2d.lineTo(right + depth, top);
  ctx2d.lineTo(right, top + bevel);
  ctx2d.lineTo(right, base);
  ctx2d.lineTo(left, base);
  ctx2d.closePath();
  ctx2d.fillStyle = mixHex("#1c1c24", "#060608", lightsOutBlend);
  ctx2d.fill();

  // Narrow side plane gives the pillar a readable 2.5D edge.
  ctx2d.beginPath();
  ctx2d.moveTo(right, top + bevel);
  ctx2d.lineTo(right + depth, top);
  ctx2d.lineTo(right + depth, base - bevel * 0.25);
  ctx2d.lineTo(right, base);
  ctx2d.closePath();
  ctx2d.fillStyle = mixHex("#15151c", "#050507", lightsOutBlend);
  ctx2d.fill();

  // Top bevel catches the arena light.
  ctx2d.beginPath();
  ctx2d.moveTo(left, top + bevel);
  ctx2d.lineTo(left + depth, top);
  ctx2d.lineTo(right + depth, top);
  ctx2d.lineTo(right, top + bevel);
  ctx2d.closePath();
  ctx2d.fillStyle = mixHex("#3a3a48", "#09090c", lightsOutBlend);
  ctx2d.fill();

  ctx2d.beginPath();
  ctx2d.moveTo(left, top + bevel);
  ctx2d.lineTo(right, top + bevel);
  ctx2d.lineTo(right, base);
  ctx2d.lineTo(left, base);
  ctx2d.closePath();
  ctx2d.strokeStyle = "rgba(85, 85, 105, 0.24)";
  ctx2d.lineWidth = Math.max(0.7, scale);
  ctx2d.stroke();
}

function drawFloorLights() {
  if (floorLightQueue.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const zoomScale = viewScale * (camera.zoom ?? 1);

  for (const light of floorLightQueue) {
    const position = worldToScreen(light.x, light.y);
    const radius = Math.max(1, (light.radius ?? 54) * zoomScale);
    const color = light.color ?? "#fff0b8";
    const alpha = Math.max(0, Math.min(1, light.alpha ?? 0.24));

    ctx.save();
    ctx.translate(position.x, position.y);
    ctx.scale(1, ISO_SCALE_Y);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    gradient.addColorStop(0, color === "#ff2a4b"
      ? "rgba(255, 42, 75, " + alpha + ")"
      : "rgba(255, 246, 205, " + alpha + ")");
    gradient.addColorStop(0.42, color === "#ff2a4b"
      ? "rgba(255, 42, 75, " + (alpha * 0.34) + ")"
      : "rgba(255, 228, 160, " + (alpha * 0.34) + ")");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  floorLightQueue.length = 0;
}

function drawAmbientAsh() {
  if (!ambientAsh.length) return;

  const arenaCenter = worldToScreen(0, 0);
  const scale = viewScale * (camera.zoom ?? 1);
  const radiusX = ARENA_RADIUS * scale;
  const radiusY = ARENA_RADIUS * ISO_SCALE_Y * scale;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(arenaCenter.x, arenaCenter.y, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.clip();

  for (const mote of ambientAsh) {
    const position = worldToScreen(mote.x, mote.y, 3 + Math.sin(mote.phase) * 2);
    const alpha = 0.25 + ambientAshBlend * 0.30;
    const red = Math.round(200 + 55 * ambientAshBlend);
    const green = Math.round(200 - 158 * ambientAshBlend);
    const blue = Math.round(215 - 140 * ambientAshBlend);

    ctx.fillStyle = "rgba(" + red + "," + green + "," + blue + "," + alpha + ")";
    ctx.beginPath();
    ctx.ellipse(
      position.x,
      position.y,
      mote.size * scale * (1 + ambientAshBlend * 0.45),
      Math.max(0.6, mote.size * scale * 0.34),
      mote.phase,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.restore();
}

function drawGroundPass(entities) {
  for (const entity of entities) {
    drawGroundShadow(entity);
  }

  const effects = floorEffectQueue.splice(0);
  for (const effect of effects) {
    effect.draw(ctx, worldToScreen(effect.x, effect.y), viewScale * (camera.zoom ?? 1));
  }

  drawFloorLights();
  drawAmbientAsh();
}

function drawEntityPass(entities) {
  entities.sort((a, b) => {
    const depthOrder = a.y - b.y;
    if (depthOrder !== 0) return depthOrder;

    const horizontalOrder = a.x - b.x;
    if (horizontalOrder !== 0) return horizontalOrder;

    return a._queueOrder - b._queueOrder;
  });

  for (const entity of entities) {
    const screenPos = worldToScreen(entity.x, entity.y, entity.wz ?? 0);
    entity.draw(ctx, screenPos, viewScale * (camera.zoom ?? 1));
  }
}

function drawMangaSpeedLines(timer) {
  if (timer <= 0) return;

  const center = worldToScreen(0, 0);
  const alpha = Math.min(1, timer / 0.28) * 0.62;
  ctx.save();
  ctx.lineCap = "square";

  for (let index = 0; index < 24; index += 1) {
    const angle = (Math.PI * 2 * index) / 24 + 0.035;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const reach = Math.max(logicalWidth, logicalHeight) * 0.74;
    const inner = 44 + (index % 3) * 13;
    const outerX = center.x + dx * reach;
    const outerY = center.y + dy * reach;
    const innerX = center.x + dx * inner;
    const innerY = center.y + dy * inner;

    ctx.beginPath();
    ctx.moveTo(outerX, outerY);
    ctx.lineTo(innerX, innerY);
    ctx.strokeStyle = index % 2 === 0
      ? "rgba(245, 245, 250, " + (alpha * 0.82) + ")"
      : "rgba(0, 0, 0, " + (alpha * 0.9) + ")";
    ctx.lineWidth = index % 4 === 0 ? 2.2 : 1.15;
    ctx.stroke();
  }
  ctx.restore();
}

function drawVignetteAndDamage(effects = {}) {
  const centerX = logicalWidth * 0.5;
  const centerY = logicalHeight * 0.5;
  const radius = Math.hypot(centerX, centerY);
  const vignette = ctx.createRadialGradient(centerX, centerY, radius * 0.25, centerX, centerY, radius);
  vignette.addColorStop(0, "rgba(4, 4, 7, 0)");
  vignette.addColorStop(0.62, "rgba(4, 4, 7, 0.04)");
  vignette.addColorStop(1, "rgba(4, 4, 7, 0.58)");

  ctx.save();
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  if (effects.playerHp === 1) {
    const pulse = 0.5 + Math.sin((effects.time ?? 0) * 0.006) * 0.5;
    ctx.strokeStyle = "rgba(180, 15, 35, " + (0.12 + pulse * 0.10) + ")";
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, logicalWidth - 18, logicalHeight - 18);
  }

  if ((effects.damageFlashFrames ?? 0) > 0) {
    const flashAlpha = effects.damageFlashFrames >= 2 ? 0.72 : 0.42;
    ctx.strokeStyle = "rgba(255, 255, 255, " + flashAlpha + ")";
    ctx.lineWidth = 7;
    ctx.strokeRect(3.5, 3.5, logicalWidth - 7, logicalHeight - 7);
    ctx.strokeStyle = "rgba(255, 42, 75, " + (flashAlpha * 0.8) + ")";
    ctx.lineWidth = 15;
    ctx.strokeRect(7, 7, logicalWidth - 14, logicalHeight - 14);
  }
  ctx.restore();
}

export function renderFrame(impactFlashFrames = 0, lightsOut = false, effects = {}) {
  if (!ctx) return;

  const targetBlend = lightsOut ? 1 : 0;
  lightsOutBlend += (targetBlend - lightsOutBlend) * 0.075;
  if (Math.abs(targetBlend - lightsOutBlend) < 0.002) lightsOutBlend = targetBlend;

  updateViewScale();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  for (const pillar of PILLARS) {
    queueEntity({
      ...pillar,
      draw: (context, position, scale) => drawMonolith(context, position, scale, pillar)
    });
  }

  const entities = renderQueue.splice(0);
  queueOrder = 0;

  // Pass 1: void, extruded platform, arena floor, grid and rim.
  drawArenaFloor();

  // Pass 2: ground shadows, scars, telegraphs, additive light pools and ash.
  drawGroundPass(entities);

  // Pass 3: all upright entities remain Y/X sorted.
  drawEntityPass(entities);

  // Pass 4 world-space punch effects sit behind the screen-space HUD.
  drawMangaSpeedLines(effects.speedLinesTimer ?? 0);
  drawVignetteAndDamage(effects);

  if (impactFlashFrames > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "difference";
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);
    ctx.restore();
  }

  floorLightQueue.length = 0;
}

export function drawImpactFlash() {
  if (!ctx) return;

  ctx.save();
  ctx.globalCompositeOperation = "difference";
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);
  ctx.restore();
}

function drawHudButton(button, label, pressed, primary) {
  ctx.save();
  ctx.translate(button.x, button.y);

  const scale = pressed ? 1.07 : 1;
  ctx.scale(scale, scale);

  const radius = button.radius;
  const accent = primary ? "#f0d99c" : "#a9e9f4";
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = pressed
    ? "rgba(230, 235, 245, 0.20)"
    : "rgba(22, 23, 31, 0.80)";
  ctx.fill();

  ctx.lineWidth = pressed ? 2.2 : 1.5;
  ctx.strokeStyle = pressed ? "#ffffff" : accent;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius - 6, 0, Math.PI * 2);
  ctx.strokeStyle = primary
    ? "rgba(240, 217, 156, 0.24)"
    : "rgba(169, 233, 244, 0.20)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = pressed ? "#ffffff" : "#d8d9e2";
  ctx.font = primary
    ? '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    : '700 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 1);

  ctx.restore();
}

export function drawHud(inputState = {}, player = null, boss = null, now = 0) {
  if (!ctx) return;

  const layout = getHudLayout(logicalWidth, logicalHeight);
  const joystick = inputState.joystick;

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;

  if (joystick?.active) {
    ctx.beginPath();
    ctx.arc(joystick.originX, joystick.originY, 60, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(220, 225, 238, 0.055)";
    ctx.fill();
    ctx.strokeStyle = "rgba(220, 225, 238, 0.30)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(joystick.originX, joystick.originY, 7, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(235, 238, 248, 0.20)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(joystick.knobX, joystick.knobY, 18, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(230, 234, 246, 0.22)";
    ctx.fill();
    ctx.strokeStyle = "rgba(245, 247, 255, 0.62)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  drawHudButton(layout.attack, "ATTACK", Boolean(inputState.attackPressed), true);
  drawHudButton(layout.parry, "PARRY", Boolean(inputState.parryPressed), false);
  drawHudButton(layout.dodge, "DODGE", Boolean(inputState.dodgePressed), false);

  // Player HP: three diamond pips beneath the debug line.
  if (player) {
    for (let index = 0; index < player.maxHp; index += 1) {
      const x = 19 + index * 18;
      const y = 48;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI * 0.25);
      ctx.beginPath();
      ctx.rect(-4.5, -4.5, 9, 9);
      ctx.fillStyle = index < player.hp ? "#f1f1f5" : "#333340";
      ctx.fill();
      ctx.strokeStyle = index < player.hp ? "#ffffff" : "#555563";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Boss name, segmented HP, and posture meter.
  if (boss) {
    const center = logicalWidth * 0.5;
    const barWidth = Math.min(280, logicalWidth * 0.62);
    const barHeight = 7;
    const barX = center - barWidth * 0.5;
    const hpY = 41;
    const postureY = 69;
    const postureRatio = Math.max(0, Math.min(1, boss.posture / boss.maxPosture));
    const broken = boss.state === "STAGGERED";
    const pulse = 0.5 + Math.sin(now * 0.012) * 0.5;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = "#e6e6ef";
    ctx.fillText("T H E   E X E C U T I O N E R", center, 30);

    const hpRatio = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
    const displayRatio = Math.max(
      hpRatio,
      Math.min(1, (boss.displayHp ?? boss.hp) / Math.max(1, boss.maxHp))
    );

    // A white trailing layer holds the old value briefly, then follows the red HP.
    ctx.fillStyle = "#1d151b";
    ctx.fillRect(barX, hpY, barWidth, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(barX, hpY, barWidth * displayRatio, 8);
    ctx.fillStyle = "#e62242";
    ctx.fillRect(barX, hpY, barWidth * hpRatio, 8);
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(barX, hpY, barWidth * hpRatio, 1.1);
    ctx.strokeStyle = "rgba(255,255,255,0.24)";
    ctx.lineWidth = 0.7;
    ctx.strokeRect(barX, hpY, barWidth, 8);

    ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = broken ? "#fff5cc" : "#8a8997";
    ctx.fillText(
      broken ? "STAGGERED — PARRY TO EXECUTE" : "POSTURE",
      center,
      59
    );

    ctx.fillStyle = "#1c1c24";
    ctx.fillRect(barX, postureY, barWidth, barHeight);
    ctx.save();
    ctx.beginPath();
    ctx.rect(barX, postureY, barWidth, barHeight);
    ctx.clip();
    ctx.fillStyle = broken && pulse > 0.35 ? "#ffffff" : "#ffd700";
    ctx.fillRect(barX, postureY, barWidth * postureRatio, barHeight);
    ctx.fillStyle = "rgba(255, 255, 235, 0.35)";
    ctx.fillRect(barX, postureY, barWidth * postureRatio, 1.2);
    ctx.restore();
  }

  ctx.restore();
}

export function drawDebugReadout(fps, playerState = "IDLE") {
  if (!ctx) return;

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#5a5a68";
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textBaseline = "top";
  ctx.fillText(
    "FPS: " + Math.round(fps) +
      "  DPR: " + dpr.toFixed(2) +
      "  STATE: " + playerState,
    12,
    12
  );
  ctx.restore();
}
