import { ISO_SCALE_Y, queueEntity, queueFloorEffect } from "./renderer.js";

export const MAX_PARTICLES = 120;
const CALLOUT_LIFETIME = 0.55;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

export class ParticleManager {
  constructor() {
    this.items = [];
  }

  _push(particle) {
    if (this.items.length >= MAX_PARTICLES) {
      this.items.shift();
    }
    this.items.push(particle);
    return particle;
  }

  spawnSparks(x, y, count, colors = ["#ffffff", "#ffd700"], direction = 0) {
    const total = Math.max(0, Math.floor(count));

    for (let i = 0; i < total; i += 1) {
      const fan = ((i / Math.max(1, total - 1)) - 0.5) * Math.PI * 1.45;
      const angle = direction + fan + Math.sin(i * 12.9898) * 0.16;
      const speed = 95 + ((i * 37) % 155);
      const life = 0.16 + ((i * 17) % 14) / 100;

      this._push({
        type: "SPARK",
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        drag: 5.8,
        length: 7 + ((i * 11) % 13),
        color: colors[i % colors.length]
      });
    }
  }

  spawnFloorRing(x, y, options = {}) {
    const life = options.life ?? 0.42;
    this._push({
      type: "FLOOR_RING",
      x,
      y,
      radius: options.radius ?? 12,
      maxRadius: options.maxRadius ?? 88,
      life,
      maxLife: life,
      color: options.color ?? "#ffd700",
      lineWidth: options.lineWidth ?? 2.5,
      fill: options.fill ?? false
    });
  }

  spawnCallout(x, y, text, color = "#ffffff") {
    this._push({
      type: "CALLOUT",
      x,
      y,
      text: String(text).toUpperCase(),
      color,
      life: CALLOUT_LIFETIME,
      maxLife: CALLOUT_LIFETIME,
      age: 0,
      drift: 36
    });
  }

  spawnSlash(x, y, angle = -Math.PI / 4) {
    this._push({
      type: "SLASH",
      x,
      y,
      angle,
      life: 0.19,
      maxLife: 0.19,
      length: 1400
    });
  }

  update(simDt, rawDt = simDt) {
    const worldDt = Math.max(0, Number.isFinite(simDt) ? simDt : 0);
    const realDt = Math.max(0, Number.isFinite(rawDt) ? rawDt : 0);

    for (const particle of this.items) {
      // Callouts remain legible and fade gently during hitstop; all other FX freeze.
      const dt = particle.type === "CALLOUT" ? realDt : worldDt;
      if (dt <= 0) continue;

      particle.life = Math.max(0, particle.life - dt);

      if (particle.type === "SPARK") {
        const damping = Math.exp(-particle.drag * dt);
        particle.vx *= damping;
        particle.vy *= damping;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
      } else if (particle.type === "CALLOUT") {
        particle.age += dt;
      } else if (particle.type === "FLOOR_RING") {
        const progress = 1 - particle.life / particle.maxLife;
        particle.currentRadius =
          particle.radius + (particle.maxRadius - particle.radius) * progress;
      }
    }

    // Compact in place to avoid allocating a fresh array every animation frame.
    let writeIndex = 0;
    for (let readIndex = 0; readIndex < this.items.length; readIndex += 1) {
      const particle = this.items[readIndex];
      if (particle.life <= 0) continue;
      this.items[writeIndex] = particle;
      writeIndex += 1;
    }
    this.items.length = writeIndex;
  }

  queueRender() {
    for (const particle of this.items) {
      if (particle.type === "FLOOR_RING") {
        queueFloorEffect({
          x: particle.x,
          y: particle.y,
          draw: (ctx, screenPos, scale) => {
            const progress = 1 - particle.life / particle.maxLife;
            const radius = particle.currentRadius ??
              particle.radius + (particle.maxRadius - particle.radius) * progress;

            ctx.save();
            ctx.translate(screenPos.x, screenPos.y);
            ctx.scale(scale, scale * ISO_SCALE_Y);
            ctx.globalAlpha = clamp01(particle.life / particle.maxLife);
            ctx.beginPath();
            ctx.ellipse(0, 0, radius, radius, 0, 0, Math.PI * 2);
            if (particle.fill) {
              ctx.fillStyle = particle.color;
              ctx.globalAlpha *= 0.12;
              ctx.fill();
              ctx.globalAlpha = clamp01(particle.life / particle.maxLife);
            }
            ctx.strokeStyle = particle.color;
            ctx.lineWidth = particle.lineWidth;
            ctx.stroke();
            ctx.restore();
          }
        });
        continue;
      }

      if (particle.type === "CALLOUT") {
        const progress = 1 - particle.life / particle.maxLife;
        queueEntity({
          x: particle.x,
          y: particle.y,
          wz: progress * particle.drift,
          shadow: false,
          draw: (ctx, screenPos, scale) => {
            ctx.save();
            ctx.globalAlpha = clamp01(particle.life / particle.maxLife);
            ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.lineWidth = 3;
            ctx.strokeStyle = "rgba(8, 8, 12, 0.92)";
            ctx.strokeText(particle.text, screenPos.x, screenPos.y - 20 * scale);
            ctx.fillStyle = particle.color;
            ctx.shadowColor = particle.color;
            ctx.shadowBlur = 8 * scale;
            ctx.fillText(particle.text, screenPos.x, screenPos.y - 20 * scale);
            ctx.restore();
          }
        });
        continue;
      }

      queueEntity({
        x: particle.x,
        y: particle.y,
        shadow: false,
        draw: (ctx, screenPos, scale) => {
          const alpha = clamp01(particle.life / particle.maxLife);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(screenPos.x, screenPos.y);

          if (particle.type === "SLASH") {
            ctx.rotate(particle.angle);
            ctx.beginPath();
            ctx.moveTo(-particle.length * scale * 0.5, 0);
            ctx.lineTo(particle.length * scale * 0.5, 0);
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 5 * scale * alpha + 1;
            ctx.shadowColor = "#ffffff";
            ctx.shadowBlur = 18 * scale;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-particle.length * scale * 0.5, 0);
            ctx.lineTo(particle.length * scale * 0.5, 0);
            ctx.strokeStyle = "#bdeeff";
            ctx.lineWidth = 1.2 * scale;
            ctx.stroke();
          } else {
            const angle = Math.atan2(
              particle.vy * ISO_SCALE_Y,
              particle.vx
            );
            ctx.rotate(angle);
            ctx.beginPath();
            ctx.moveTo(-particle.length * scale * 0.5, 0);
            ctx.lineTo(particle.length * scale * 0.5, 0);
            ctx.strokeStyle = particle.color;
            ctx.lineWidth = Math.max(1, 1.8 * scale);
            ctx.lineCap = "round";
            ctx.shadowColor = particle.color;
            ctx.shadowBlur = 5 * scale;
            ctx.stroke();
          }

          ctx.restore();
        }
      });
    }
  }

  clear() {
    this.items.length = 0;
  }
}

export const particles = new ParticleManager();
