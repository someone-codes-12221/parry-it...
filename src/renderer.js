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

const renderQueue = [];
let queueOrder = 0;

const TEST_PILLARS = [
  {
    x: -110,
    y: -60,
    width: 48,
    height: 78,
    shadowRadiusX: 30,
    shadowRadiusY: 12
  },
  {
    x: 110,
    y: 70,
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

function drawArenaFloor() {
  ctx.fillStyle = VOID_COLOR;
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  const arenaCenter = worldToScreen(0, 0);
  const radiusX = ARENA_RADIUS * viewScale;
  const radiusY = ARENA_RADIUS * ISO_SCALE_Y * viewScale;

  ctx.beginPath();
  ctx.ellipse(arenaCenter.x, arenaCenter.y, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.fillStyle = FLOOR_COLOR;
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
  ctx.lineWidth = Math.max(0.6, 1 * viewScale);
  ctx.stroke();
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
  ctx2d.fillStyle = "#1c1c24";
  ctx2d.fill();

  // Narrow side plane gives the pillar a readable 2.5D edge.
  ctx2d.beginPath();
  ctx2d.moveTo(right, top + bevel);
  ctx2d.lineTo(right + depth, top);
  ctx2d.lineTo(right + depth, base - bevel * 0.25);
  ctx2d.lineTo(right, base);
  ctx2d.closePath();
  ctx2d.fillStyle = "#15151c";
  ctx2d.fill();

  // Top bevel catches the arena light.
  ctx2d.beginPath();
  ctx2d.moveTo(left, top + bevel);
  ctx2d.lineTo(left + depth, top);
  ctx2d.lineTo(right + depth, top);
  ctx2d.lineTo(right, top + bevel);
  ctx2d.closePath();
  ctx2d.fillStyle = "#3a3a48";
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
    const screenPos = worldToScreen(entity.x, entity.y, 0);
    entity.draw(ctx, screenPos, viewScale);
  }
}

export function renderFrame() {
  if (!ctx) return;

  updateViewScale();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  // Add the static depth-test pillars to this frame's normal render queue.
  for (const pillar of TEST_PILLARS) {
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

export function drawDebugReadout(fps) {
  if (!ctx) return;

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#5a5a68";
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textBaseline = "top";
  ctx.fillText(
    "FPS: " + Math.round(fps) + "  DPR: " + dpr.toFixed(2) + "  ARENA: READY",
    12,
    12
  );
  ctx.restore();
}
