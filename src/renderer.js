import { WORLD_W, WORLD_H } from "./player.js";

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", {
      alpha: false,
      desynchronized: true
    });

    if (!this.ctx) {
      throw new Error("SLINGBLADE requires a Canvas 2D rendering context.");
    }

    this.logicalW = 1;
    this.logicalH = 1;
    this.dpr = 1;
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
  }

  resize(width, height, dpr) {
    this.logicalW = Math.max(1, width);
    this.logicalH = Math.max(1, height);
    this.dpr = Math.min(Math.max(1, dpr || 1), 2);

    const pixelWidth = Math.max(1, Math.round(this.logicalW * this.dpr));
    const pixelHeight = Math.max(1, Math.round(this.logicalH * this.dpr));

    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }

    this.scale = Math.min(
      this.logicalW / WORLD_W,
      this.logicalH / WORLD_H
    ) * 0.94;

    this.offsetX = (this.logicalW - WORLD_W * this.scale) * 0.5;
    this.offsetY = (this.logicalH - WORLD_H * this.scale) * 0.5;
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    return {
      x: (localX - this.offsetX) / this.scale,
      y: (localY - this.offsetY) / this.scale
    };
  }

  render(engine, input, player, fps) {
    const ctx = this.ctx;
    const dpr = this.dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0b0b10";
    ctx.fillRect(0, 0, this.logicalW, this.logicalH);

    ctx.setTransform(
      dpr * this.scale,
      0,
      0,
      dpr * this.scale,
      dpr * this.offsetX,
      dpr * this.offsetY
    );

    ctx.save();
    ctx.translate(engine.camera.shakeX, engine.camera.shakeY);
    this.drawArena(ctx, engine);
    this.drawPreview(ctx, input, player);
    this.drawTrail(ctx, player);
    this.drawPlayer(ctx, input, player);
    ctx.restore();

    this.drawHud(ctx, engine, player, fps);
  }

  drawArena(ctx, engine) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WORLD_W, WORLD_H);
    ctx.clip();

    ctx.fillStyle = "#0b0b10";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.strokeStyle = "#13131c";
    ctx.lineWidth = 1;

    for (let x = 50; x < WORLD_W; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_H);
      ctx.stroke();
    }

    for (let y = 50; y < WORLD_H; y += 50) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_W, y);
      ctx.stroke();
    }

    const flash = Math.min(1, engine.wallFlashTimer / 0.12);
    ctx.strokeStyle = flash > 0
      ? "rgba(232, 247, 255, " + (0.25 + flash * 0.75) + ")"
      : "#2a2a38";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, WORLD_W - 2, WORLD_H - 2);

    if (flash > 0) {
      ctx.strokeStyle = "rgba(92, 225, 230, " + (flash * 0.22) + ")";
      ctx.lineWidth = 5;
      ctx.strokeRect(2, 2, WORLD_W - 4, WORLD_H - 4);
    }

    ctx.restore();
  }

  drawPreview(ctx, input, player) {
    if (!input.isAiming || !input.hasValidAim) return;

    const path = player.computeBouncePath(
      player.x,
      player.y,
      input.aimDir.x,
      input.aimDir.y,
      620,
      player.maxBounces
    );

    if (path.length < 2) return;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(path[0].x, path[0].y);
    for (let i = 1; i < path.length; i += 1) {
      ctx.lineTo(path[i].x, path[i].y);
    }

    ctx.strokeStyle = "rgba(232, 247, 255, 0.9)";
    ctx.lineWidth = 1.7;
    ctx.setLineDash([8, 7]);
    ctx.shadowColor = "rgba(92, 225, 230, 0.45)";
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    const minX = player.radius;
    const maxX = WORLD_W - player.radius;
    const minY = player.radius;
    const maxY = WORLD_H - player.radius;

    for (let i = 1; i < path.length; i += 1) {
      const point = path[i];
      const isWallPoint =
        Math.abs(point.x - minX) < 0.01 ||
        Math.abs(point.x - maxX) < 0.01 ||
        Math.abs(point.y - minY) < 0.01 ||
        Math.abs(point.y - maxY) < 0.01;

      if (!isWallPoint) continue;

      ctx.save();
      ctx.translate(point.x, point.y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = "#5ce1e6";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(input.startX, input.startY, 12 + Math.min(input.pullDist, 130) * 0.035, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(232, 247, 255, 0.22)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(input.startX, input.startY, 3, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(232, 247, 255, 0.55)";
    ctx.fill();

    ctx.restore();
  }

  drawTrail(ctx, player) {
    const points = player.trail;
    if (points.length < 2) return;

    const upper = [];
    const lower = [];
    const lastIndex = points.length - 1;

    for (let i = 0; i <= lastIndex; i += 1) {
      const before = points[Math.max(0, i - 1)];
      const after = points[Math.min(lastIndex, i + 1)];
      let tangentX = after.x - before.x;
      let tangentY = after.y - before.y;
      const length = Math.hypot(tangentX, tangentY) || 1;

      tangentX /= length;
      tangentY /= length;

      const halfWidth = 0.5 + (i / Math.max(1, lastIndex)) * 7;
      const normalX = -tangentY;
      const normalY = tangentX;

      upper.push({
        x: points[i].x + normalX * halfWidth,
        y: points[i].y + normalY * halfWidth
      });
      lower.push({
        x: points[i].x - normalX * halfWidth,
        y: points[i].y - normalY * halfWidth
      });
    }

    const gradient = ctx.createLinearGradient(
      points[0].x,
      points[0].y,
      points[lastIndex].x,
      points[lastIndex].y
    );
    gradient.addColorStop(0, "rgba(255, 255, 255, 0)");
    gradient.addColorStop(0.55, "rgba(255, 255, 255, 0.16)");
    gradient.addColorStop(1, "rgba(255, 255, 255, 0.88)");

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(upper[0].x, upper[0].y);
    for (let i = 1; i < upper.length; i += 1) {
      ctx.lineTo(upper[i].x, upper[i].y);
    }
    for (let i = lower.length - 1; i >= 0; i -= 1) {
      ctx.lineTo(lower[i].x, lower[i].y);
    }
    ctx.closePath();

    ctx.fillStyle = gradient;
    ctx.shadowColor = player.isDashing ? "#5ce1e6" : "#ffffff";
    ctx.shadowBlur = player.isDashing ? 16 : 9;
    ctx.fill();
    ctx.restore();
  }

  drawPlayer(ctx, input, player) {
    const speed = Math.hypot(player.vx, player.vy);
    let angle = speed > 12 ? Math.atan2(player.vy, player.vx) : player.angle;

    if (input.isAiming && input.hasValidAim && !player.isDashing) {
      angle = Math.atan2(input.aimDir.y, input.aimDir.x);
    }

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(angle);

    ctx.shadowColor = player.isDashing ? "#5ce1e6" : "rgba(255,255,255,0.5)";
    ctx.shadowBlur = player.isDashing ? 18 : 8;

    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();

    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = player.isDashing ? "#5ce1e6" : "rgba(255,255,255,0.42)";
    ctx.lineWidth = player.isDashing ? 2 : 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-6, 0);
    ctx.strokeStyle = player.isDashing ? "rgba(92,225,230,0.95)" : "rgba(11,11,16,0.45)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();
  }

  drawHud(ctx, engine, player, fps) {
    ctx.save();
    ctx.setTransform(
      this.dpr * this.scale,
      0,
      0,
      this.dpr * this.scale,
      this.dpr * this.offsetX,
      this.dpr * this.offsetY
    );

    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(220, 228, 240, 0.62)";
    ctx.fillText("FPS  " + String(Math.round(fps)).padStart(2, "0"), 18, 18);

    const bounces = player.isDashing
      ? Math.max(0, player.bouncesLeft)
      : player.maxBounces;
    ctx.fillText("BOUNCES  " + String(bounces), 18, 35);
    ctx.fillText("FOCUS  " + engine.focus.toFixed(2) + "s", 18, 52);

    const barWidth = 190;
    const barHeight = 4;
    const barX = (WORLD_W - barWidth) * 0.5;
    const barY = WORLD_H - 34;
    const focusRatio = Math.max(0, Math.min(1, engine.focus / 1.5));

    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fillRect(barX, barY, barWidth, barHeight);

    ctx.fillStyle = focusRatio < 0.25 ? "#ff2a4b" : "#5ce1e6";
    ctx.fillRect(barX, barY, barWidth * focusRatio, barHeight);

    ctx.restore();
  }
}
