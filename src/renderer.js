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
  return {
    x: centerX + (wx + camera.x) * viewScale + camera.shakeX,
    y: centerY + ((wy + camera.y) * ISO_SCALE_Y - wz) * viewScale + camera.shakeY
  };
}

export function screenToWorld(sx, sy) {
  return {
    x: (sx - centerX - camera.shakeX) / viewScale - camera.x,
    y: ((sy - centerY - camera.shakeY) / viewScale) / ISO_SCALE_Y - camera.y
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

function drawArenaFloor() {
  ctx.fillStyle = VOID_COLOR;
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  const arenaCenter = worldToScreen(0, 0);
  const radiusX = ARENA_RADIUS * viewScale;
  const radiusY = ARENA_RADIUS * ISO_SCALE_Y * viewScale;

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
  ctx.lineWidth = Math.max(0.6, 1 * viewScale);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(
    arenaCenter.x,
    arenaCenter.y,
    radiusX * 0.85,
    radiusY * 0.85,
    0,
    0,
    Math.PI * 2
  );
  ctx.strokeStyle = "rgba(150, 75, 85, 0.18)";
  ctx.lineWidth = Math.max(1, 1.25 * viewScale);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(arenaCenter.x, arenaCenter.y, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.strokeStyle = RIM_COLOR;
  ctx.lineWidth = Math.max(1.5, 2 * viewScale);
  ctx.stroke();
}

function drawGroundShadow(entity) {
  if (entity.shadow === false) return;

  const screenPos = worldToScreen(entity.x, entity.y);
  const baseSize = entity.width || 36;
  const radiusX = (entity.shadowRadiusX ?? baseSize * 0.62) * viewScale;
  const radiusY = (entity.shadowRadiusY ?? baseSize * 0.24) * ISO_SCALE_Y * viewScale;
  const offsetY = (entity.shadowOffsetY ?? 4) * ISO_SCALE_Y * viewScale;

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

function drawGroundPass(entities) {
  for (const entity of entities) {
    drawGroundShadow(entity);
  }

  // Floor telegraphs and expanding ground rings sit above shadows but below bodies.
  const effects = floorEffectQueue.splice(0);
  for (const effect of effects) {
    effect.draw(ctx, worldToScreen(effect.x, effect.y), viewScale);
  }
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
    entity.draw(ctx, screenPos, viewScale);
  }
}

export function renderFrame(impactFlashFrames = 0, lightsOut = false) {
  if (!ctx) return;

  const targetBlend = lightsOut ? 1 : 0;
  lightsOutBlend += (targetBlend - lightsOutBlend) * 0.075;
  if (Math.abs(targetBlend - lightsOutBlend) < 0.002) lightsOutBlend = targetBlend;

  updateViewScale();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  // Add the static depth-test pillars to this frame's normal render queue.
  for (const pillar of PILLARS) {
    queueEntity({
      ...pillar,
      draw: (context, position, scale) => drawMonolith(context, position, scale, pillar)
    });
  }

  const entities = renderQueue.splice(0);
  queueOrder = 0;

  // Pass 1: void, arena floor, tactical grid, warning ring, and rim.
  drawArenaFloor();

  // Pass 2: all ground shadows are drawn before any upright body.
  drawGroundPass(entities);

  // Pass 3: upright bodies are drawn back-to-front using world Y, then X.
  drawEntityPass(entities);

  // Manga ink inversion belongs between the world and the screen-space HUD.
  if (impactFlashFrames > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "difference";
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);
    ctx.restore();
  }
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
  ctx.shadowColor = primary
    ? "rgba(240, 217, 156, 0.48)"
    : "rgba(169, 233, 244, 0.36)";
  ctx.shadowBlur = pressed ? 20 : 8;

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = pressed
    ? "rgba(230, 235, 245, 0.20)"
    : "rgba(22, 23, 31, 0.80)";
  ctx.fill();

  ctx.shadowBlur = 0;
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

  drawHudButton(layout.dodge, "DODGE", Boolean(inputState.dodgePressed), false);
  drawHudButton(layout.parry, "PARRY", Boolean(inputState.parryPressed), true);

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
    const barWidth = Math.min(240, logicalWidth * 0.55);
    const barHeight = 7;
    const barX = center - barWidth * 0.5;
    const hpY = 25;
    const postureY = 49;
    const postureRatio = Math.max(0, Math.min(1, boss.posture / boss.maxPosture));
    const broken = boss.state === "STAGGERED";
    const pulse = 0.5 + Math.sin(now * 0.012) * 0.5;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = "#e6e6ef";
    ctx.fillText("T H E   E X E C U T I O N E R", center, 12);

    const segmentGap = 4;
    const segmentWidth = Math.min(52, (barWidth - segmentGap * (boss.maxHp - 1)) / boss.maxHp);
    const totalHpWidth = segmentWidth * boss.maxHp + segmentGap * (boss.maxHp - 1);
    const hpStart = center - totalHpWidth * 0.5;

    for (let index = 0; index < boss.maxHp; index += 1) {
      const x = hpStart + index * (segmentWidth + segmentGap);
      ctx.fillStyle = index < boss.hp
        ? (boss.phase >= 2 ? "#ff3154" : "#f3f3f8")
        : "#30232b";
      ctx.fillRect(x, hpY, segmentWidth, 5);
      ctx.strokeStyle = index < boss.hp ? "#ff7187" : "#62404a";
      ctx.lineWidth = 0.7;
      ctx.strokeRect(x, hpY, segmentWidth, 5);
    }

    ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = broken ? "#fff5cc" : "#8a8997";
    ctx.fillText(
      broken ? "STAGGERED — PARRY TO EXECUTE" : "POSTURE",
      center,
      42
    );

    ctx.fillStyle = "#1c1c24";
    ctx.fillRect(barX, postureY, barWidth, barHeight);
    ctx.save();
    ctx.beginPath();
    ctx.rect(barX, postureY, barWidth, barHeight);
    ctx.clip();
    ctx.fillStyle = broken && pulse > 0.35 ? "#ffffff" : "#ffd700";
    ctx.shadowColor = "#ffd700";
    ctx.shadowBlur = broken ? 16 : 7;
    ctx.fillRect(barX, postureY, barWidth * postureRatio, barHeight);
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
