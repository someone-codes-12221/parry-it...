import { WORLD_W, WORLD_H } from "./player.js";

const SHIELD_HALF_ARC = (130 * Math.PI / 180) * 0.5;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    // Prefer the browser's normal composited canvas path. The
    // desynchronized hint can produce intermittent partial-frame flicker
    // on some mobile browsers during rapid canvas redraws.
    this.ctx = canvas.getContext("2d", {
      alpha: false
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

    this.scale = Math.min(this.logicalW / WORLD_W, this.logicalH / WORLD_H) * 0.94;
    this.offsetX = (this.logicalW - WORLD_W * this.scale) * 0.5;
    this.offsetY = (this.logicalH - WORLD_H * this.scale) * 0.5;
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.offsetX) / this.scale,
      y: (clientY - rect.top - this.offsetY) / this.scale
    };
  }

  render(engine, input, player, fps, enemyManager, particles) {
    const ctx = this.ctx;
    const dpr = this.dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0b0b10";
    ctx.fillRect(0, 0, this.logicalW, this.logicalH);

    ctx.setTransform(
      dpr * this.scale, 0, 0, dpr * this.scale,
      dpr * this.offsetX, dpr * this.offsetY
    );

    ctx.save();
    ctx.translate(engine.camera.shakeX, engine.camera.shakeY);
    this.drawArena(ctx, engine);
    this.drawPreview(ctx, input, player);
    this.drawSpawnTelegraphs(ctx, enemyManager.spawns);
    this.drawEnemies(ctx, enemyManager.enemies);
    this.drawBullets(ctx, enemyManager.bullets);
    this.drawTrail(ctx, player);
    this.drawPlayer(ctx, input, player);
    particles.render(ctx);
    this.drawWaveBanner(ctx, enemyManager);
    ctx.restore();

    this.drawHud(ctx, engine, player, fps, enemyManager.wave);
    this.drawScreenFlashes(engine, player);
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
      player.x, player.y,
      input.aimDir.x, input.aimDir.y,
      620, player.maxBounces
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

      if (isWallPoint) {
        ctx.save();
        ctx.translate(point.x, point.y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = "#5ce1e6";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-4, -4, 8, 8);
        ctx.restore();
      }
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

  drawSpawnTelegraphs(ctx, spawns) {
    for (const spawn of spawns) {
      const progress = Math.max(0, Math.min(1, spawn.timer / spawn.duration));
      const radius = 7 + progress * 15;
      const alpha = 0.3 + (1 - progress) * 0.62;

      ctx.save();
      ctx.translate(spawn.x, spawn.y);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "#ff3658";
      ctx.lineWidth = 1.5;
      ctx.shadowColor = "#ff3658";
      ctx.shadowBlur = 9;

      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.shadowBlur = 0;
      const tick = 5;
      for (let i = 0; i < 4; i += 1) {
        const a = i * Math.PI * 0.5;
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(ux * (radius + 2), uy * (radius + 2));
        ctx.lineTo(ux * (radius + tick), uy * (radius + tick));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawEnemies(ctx, enemies) {
    for (const enemy of enemies) {
      ctx.save();
      ctx.translate(enemy.x, enemy.y);
      ctx.rotate(enemy.angle);

      if (enemy.type === "CHASER") {
        ctx.beginPath();
        ctx.moveTo(19, 0);
        ctx.lineTo(-12, -11);
        ctx.lineTo(-8, 0);
        ctx.lineTo(-12, 11);
        ctx.closePath();
        ctx.fillStyle = "#a51f3c";
        ctx.fill();
        ctx.strokeStyle = "#ff3658";
        ctx.lineWidth = 1.5;
        ctx.shadowColor = "#ff3658";
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-5, 0);
        ctx.strokeStyle = "#ffdce3";
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (enemy.type === "SHOOTER") {
        ctx.strokeStyle = "#ff3658";
        ctx.lineWidth = 2;
        ctx.shadowColor = "#ff3658";
        ctx.shadowBlur = 9;
        ctx.strokeRect(-12, -12, 24, 24);
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(255, 54, 88, 0.45)";
        ctx.strokeRect(-6, -6, 12, 12);

        if (enemy.aimRemaining > 0) {
          ctx.save();
          ctx.rotate(-enemy.angle + enemy.aimAngle);
          ctx.setLineDash([2, 6]);
          ctx.beginPath();
          ctx.moveTo(18, 0);
          ctx.lineTo(280, 0);
          ctx.strokeStyle = "rgba(255, 54, 88, 0.7)";
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      } else if (enemy.type === "SHIELD") {
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
          const angle = (i / 6) * Math.PI * 2;
          const x = Math.cos(angle) * 19;
          const y = Math.sin(angle) * 19;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = "#35101b";
        ctx.fill();
        ctx.strokeStyle = "#b52c46";
        ctx.lineWidth = 2;
        ctx.shadowColor = "#ff3658";
        ctx.shadowBlur = 8;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, 28, -SHIELD_HALF_ARC, SHIELD_HALF_ARC);
        ctx.strokeStyle = "#ffc857";
        ctx.lineWidth = 5;
        ctx.shadowColor = "#ffc857";
        ctx.shadowBlur = 13;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(24, 0);
        ctx.strokeStyle = "rgba(255, 200, 87, 0.9)";
        ctx.lineWidth = 1.5;
        ctx.shadowBlur = 0;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  drawBullets(ctx, bullets) {
    for (const bullet of bullets) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(bullet.x, bullet.y, bullet.radius, 0, Math.PI * 2);
      ctx.fillStyle = "#ff3658";
      ctx.shadowColor = "#ff3658";
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bullet.x - 1.5, bullet.y - 1.5, 2, 0, Math.PI * 2);
      ctx.fillStyle = "#ffe8ed";
      ctx.fill();
      ctx.restore();
    }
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
      upper.push({ x: points[i].x + normalX * halfWidth, y: points[i].y + normalY * halfWidth });
      lower.push({ x: points[i].x - normalX * halfWidth, y: points[i].y - normalY * halfWidth });
    }

    const gradient = ctx.createLinearGradient(
      points[0].x, points[0].y,
      points[lastIndex].x, points[lastIndex].y
    );
    gradient.addColorStop(0, "rgba(255,255,255,0)");
    gradient.addColorStop(0.55, "rgba(255,255,255,0.16)");
    gradient.addColorStop(1, "rgba(255,255,255,0.88)");

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(upper[0].x, upper[0].y);
    for (let i = 1; i < upper.length; i += 1) ctx.lineTo(upper[i].x, upper[i].y);
    for (let i = lower.length - 1; i >= 0; i -= 1) ctx.lineTo(lower[i].x, lower[i].y);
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

    const blinkPhase = Math.floor((1 - player.hurtInvulnTimer) * 13);
    const blinking = player.hurtInvulnTimer > 0 && blinkPhase % 2 === 0;

    ctx.save();
    ctx.globalAlpha = blinking ? 0.28 : 1;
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

  drawWaveBanner(ctx, enemyManager) {
    if (!enemyManager.waveClearShown || enemyManager.waveClearTimer <= 0) return;

    const fade = Math.min(1, (1.3 - enemyManager.waveClearTimer) * 5, enemyManager.waveClearTimer * 4);
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 24px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    ctx.fillStyle = "#f4fbff";
    ctx.shadowColor = "#5ce1e6";
    ctx.shadowBlur = 18;
    ctx.fillText("WAVE " + enemyManager.wave + " CLEAR", WORLD_W / 2, WORLD_H * 0.43);
    ctx.restore();
  }

  drawHud(ctx, engine, player, fps, wave) {
    ctx.save();
    ctx.setTransform(
      this.dpr * this.scale, 0, 0, this.dpr * this.scale,
      this.dpr * this.offsetX, this.dpr * this.offsetY
    );
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    ctx.textBaseline = "top";

    for (let i = 0; i < player.maxHp; i += 1) {
      const x = 19 + i * 17;
      ctx.save();
      ctx.translate(x, 20);
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.rect(-4, -4, 8, 8);
      ctx.fillStyle = i < player.hp ? "#f4fbff" : "rgba(180,190,205,0.10)";
      ctx.strokeStyle = i < player.hp ? "#f4fbff" : "rgba(180,190,205,0.35)";
      ctx.lineWidth = 1;
      if (i < player.hp) ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = "rgba(220,228,240,0.62)";
    ctx.fillText("FPS " + String(Math.round(fps)).padStart(2, "0"), 18, 39);
    const bounces = player.isDashing ? Math.max(0, player.bouncesLeft) : player.maxBounces;
    ctx.fillText("BOUNCES " + bounces, 18, 55);
    ctx.fillText("FOCUS " + engine.focus.toFixed(2) + "s", 18, 71);

    ctx.textAlign = "right";
    ctx.fillStyle = "#f4fbff";
    ctx.font = "bold 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    ctx.fillText("WAVE " + String(wave).padStart(2, "0"), WORLD_W - 18, 19);

    if (engine.flickCombo >= 2) {
      ctx.fillStyle = "#5ce1e6";
      ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      ctx.fillText("x" + engine.flickCombo, WORLD_W - 18, 39);
    }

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

  drawScreenFlashes(engine, player) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (engine.damageFlashFrames > 0) {
      // Damage feedback stays local to the player; never flash the whole display.
      const screenX = this.offsetX + player.x * this.scale;
      const screenY = this.offsetY + player.y * this.scale;
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.strokeStyle = "#ff2a4b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(screenX, screenY, 24 * this.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Combo feedback is handled by local particles; no display-wide inversion.
  }
}
