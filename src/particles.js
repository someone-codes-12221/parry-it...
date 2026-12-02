import {
  ISO_SCALE_Y,
  queueEntity,
  queueFloorEffect,
  setAmbientAsh
} from "./renderer.js";

export const MAX_PARTICLES = 120;
export const MAX_SCARS = 25;
const CALLOUT_LIFETIME = 0.55;
const ASH_COUNT = 28;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function hash01(index, salt = 0) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function drawSlashRibbon(ctx, screenPos, scale, particle) {
  const progress = 1 - particle.life / particle.maxLife;
  const fade = Math.pow(clamp01(1 - progress), 0.72);

  ctx.save();
  ctx.translate(screenPos.x, screenPos.y);
  ctx.rotate(particle.angle);
  ctx.scale(scale, scale * ISO_SCALE_Y);

  const halfLength = particle.length * 0.5;
  const curve = particle.curve;
  const upper = [];
  const lower = [];
  const segments = 12;

  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments;
    const x = (t - 0.5) * particle.length;
    const y = -curve * 4 * t * (1 - t);
    const taper = Math.pow(Math.sin(Math.PI * t), 0.72);
    const width = Math.max(0.35, particle.width * taper * fade);
    upper.push({ x, y: y - width });
    lower.push({ x, y: y + width });
  }

  ctx.beginPath();
  ctx.moveTo(upper[0].x, upper[0].y);
  for (let i = 1; i < upper.length; i += 1) {
    ctx.lineTo(upper[i].x, upper[i].y);
  }
  for (let i = lower.length - 1; i >= 0; i -= 1) {
    ctx.lineTo(lower[i].x, lower[i].y);
  }
  ctx.closePath();

  ctx.fillStyle = particle.color;
  ctx.globalAlpha = fade * 0.9;
  ctx.fill();

  ctx.strokeStyle = particle.edgeColor;
  ctx.lineWidth = 1.1;
  ctx.globalAlpha = fade;
  ctx.stroke();

  // A narrow bright inner edge keeps the crescent crisp without GPU blur.
  ctx.beginPath();
  ctx.moveTo(upper[1].x, upper[1].y + 1.2);
  for (let i = 2; i < upper.length - 1; i += 1) {
    ctx.lineTo(upper[i].x, upper[i].y + 1.2);
  }
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 0.8;
  ctx.globalAlpha = fade * 0.72;
  ctx.stroke();
  ctx.restore();
}

export class ParticleManager {
  constructor() {
    this.items = [];
    this.floorScars = [];
    this.floorScarWrite = 0;
    this.ash = [];
    this.ashBlend = 0;
    this._initAsh();
  }

  _initAsh() {
    this.ash.length = 0;
    for (let index = 0; index < ASH_COUNT; index += 1) {
      this.ash.push({
        x: (hash01(index, 1) - 0.5) * 590,
        y: (hash01(index, 2) - 0.5) * 590,
        phase: hash01(index, 3) * Math.PI * 2,
        drift: 0.35 + hash01(index, 4) * 0.8,
        size: 0.65 + hash01(index, 5) * 1.25
      });
    }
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

  spawnFloorScar(x, y, type = "CRACK", angle = -Math.PI / 2) {
    const scar = {
      x,
      y,
      type,
      angle,
      emberLife: type === "CRACK" ? 2.4 : 1.35,
      emberMaxLife: type === "CRACK" ? 2.4 : 1.35,
      arms: []
    };

    if (type === "CRACK") {
      for (let arm = 0; arm < 9; arm += 1) {
        const armAngle = (Math.PI * 2 * arm) / 9 + (hash01(arm, x + y) - 0.5) * 0.24;
        const length = 28 + hash01(arm, x - y) * 58;
        const bend = (hash01(arm, 17) - 0.5) * 14;
        scar.arms.push({
          angle: armAngle,
          length,
          bend,
          split: hash01(arm, 29) > 0.54
        });
      }
    }

    if (this.floorScars.length < MAX_SCARS) {
      this.floorScars.push(scar);
      if (this.floorScars.length === MAX_SCARS) this.floorScarWrite = 0;
    } else {
      this.floorScars[this.floorScarWrite] = scar;
      this.floorScarWrite = (this.floorScarWrite + 1) % MAX_SCARS;
    }
    return scar;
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
    this.spawnSlashRibbon(x, y, angle, "#ffffff");
  }

  spawnSlashRibbon(x, y, angle = -Math.PI / 4, color = "#ffffff") {
    this._push({
      type: "SLASH_RIBBON",
      x,
      y,
      angle,
      color,
      edgeColor: color === "#ff2a4b" ? "#ff9cab" : "#dffaff",
      life: 0.18,
      maxLife: 0.18,
      length: 178,
      width: 14,
      curve: 20
    });
  }

  spawnKatanaImpact(x, y, angle = 0, color = "#ffffff", heavy = false) {
    this._push({
      type: "SLASH_RIBBON",
      x,
      y,
      angle: angle + Math.PI * 0.5,
      color,
      edgeColor: heavy ? "#fff0b8" : "#ffffff",
      life: heavy ? 0.24 : 0.19,
      maxLife: heavy ? 0.24 : 0.19,
      length: heavy ? 204 : 148,
      width: heavy ? 19 : 12,
      curve: heavy ? 30 : 19
    });
    this.spawnSparks(
      x,
      y,
      heavy ? 18 : 11,
      heavy ? ["#ffffff", "#fff0b8", "#ffd56a"] : ["#ffffff", "#eaf5ff", color],
      angle
    );
    this.spawnFloorRing(x, y, {
      radius: 5,
      maxRadius: heavy ? 92 : 62,
      life: heavy ? 0.34 : 0.26,
      color: heavy ? "#fff0b8" : color,
      lineWidth: heavy ? 2.8 : 1.8
    });
  }

  spawnDashThrust(x, y, angle = 0) {
    this._push({
      type: "SPEAR_STREAK",
      x,
      y,
      vx: Math.cos(angle),
      vy: Math.sin(angle),
      life: 0.14,
      maxLife: 0.14,
      length: 126,
      width: 6
    });
  }

  update(simDt, rawDt = simDt, lightsOut = false) {
    const worldDt = Math.max(0, Number.isFinite(simDt) ? simDt : 0);
    const realDt = Math.max(0, Number.isFinite(rawDt) ? rawDt : 0);

    const targetAshBlend = lightsOut ? 1 : 0;
    this.ashBlend += (targetAshBlend - this.ashBlend) * Math.min(1, realDt * 2.8);

    for (const mote of this.ash) {
      const speed = (12 + this.ashBlend * 34) * mote.drift;
      mote.x += (Math.sin(mote.phase) * 0.22 + 0.18) * speed * realDt;
      mote.y += Math.cos(mote.phase * 0.73) * speed * 0.32 * realDt;
      mote.phase += realDt * (0.6 + this.ashBlend * 1.7);

      if (mote.x > 315) mote.x = -315;
      if (mote.x < -315) mote.x = 315;
      if (mote.y > 315) mote.y = -315;
      if (mote.y < -315) mote.y = 315;
    }

    for (const scar of this.floorScars) {
      scar.emberLife = Math.max(0, scar.emberLife - realDt);
    }

    for (const particle of this.items) {
      // Callouts and decorative ribbons decay during hitstop; world sparks freeze.
      const dt = particle.type === "CALLOUT" || particle.type === "SLASH_RIBBON"
        ? realDt
        : worldDt;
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

    let writeIndex = 0;
    for (let readIndex = 0; readIndex < this.items.length; readIndex += 1) {
      const particle = this.items[readIndex];
      if (particle.life <= 0) continue;
      this.items[writeIndex] = particle;
      writeIndex += 1;
    }
    this.items.length = writeIndex;
  }

  _queueScarRender() {
    for (const scar of this.floorScars) {
      queueFloorEffect({
        x: scar.x,
        y: scar.y,
        draw: (ctx, screenPos, scale) => {
          ctx.save();
          ctx.translate(screenPos.x, screenPos.y);
          ctx.scale(scale, scale * ISO_SCALE_Y);
          ctx.lineCap = "round";
          ctx.lineJoin = "round";

          if (scar.type === "CRACK") {
            ctx.strokeStyle = "rgba(3, 3, 6, 0.78)";
            ctx.lineWidth = 4.2;
            for (const arm of scar.arms) {
              const c = Math.cos(arm.angle);
              const s = Math.sin(arm.angle);
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(c * arm.length * 0.42 + s * arm.bend, s * arm.length * 0.42 - c * arm.bend);
              ctx.lineTo(c * arm.length, s * arm.length);
              ctx.stroke();

              if (arm.split) {
                ctx.beginPath();
                ctx.moveTo(c * arm.length * 0.58, s * arm.length * 0.58);
                ctx.lineTo(c * arm.length * 0.76 - s * 9, s * arm.length * 0.76 + c * 9);
                ctx.stroke();
              }
            }
            if (scar.emberLife > 0) {
              const emberAlpha = scar.emberLife / scar.emberMaxLife;
              ctx.beginPath();
              ctx.ellipse(0, 0, 52, 52, 0, 0, Math.PI * 2);
              ctx.strokeStyle = "rgba(255, 83, 49, " + (emberAlpha * 0.32) + ")";
              ctx.lineWidth = 1.4;
              ctx.stroke();
            }
          } else {
            const dx = Math.cos(scar.angle);
            const dy = Math.sin(scar.angle);
            const px = -dy;
            const py = dx;
            ctx.beginPath();
            ctx.moveTo(-dx * 90 + px * 4, -dy * 90 + py * 4);
            ctx.lineTo(dx * 90 + px * 4, dy * 90 + py * 4);
            ctx.lineTo(dx * 90 - px * 4, dy * 90 - py * 4);
            ctx.lineTo(-dx * 90 - px * 4, -dy * 90 - py * 4);
            ctx.closePath();
            ctx.fillStyle = "rgba(2, 2, 4, 0.72)";
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(-dx * 84, -dy * 84);
            ctx.lineTo(dx * 84, dy * 84);
            ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
            ctx.lineWidth = 2;
            ctx.stroke();

            if (scar.emberLife > 0) {
              ctx.strokeStyle = "rgba(255, 55, 75, " + (scar.emberLife / scar.emberMaxLife * 0.18) + ")";
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          }

          ctx.restore();
        }
      });
    }
  }

  queueRender() {
    setAmbientAsh(this.ash, this.ashBlend);
    this._queueScarRender();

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

          if (particle.type === "SLASH_RIBBON") {
            drawSlashRibbon(ctx, { x: 0, y: 0 }, scale, particle);
          } else if (particle.type === "SPEAR_STREAK") {
            const angle = Math.atan2(particle.vy * ISO_SCALE_Y, particle.vx);
            ctx.rotate(angle);
            const length = particle.length * scale;
            const width = particle.width * scale;
            ctx.beginPath();
            ctx.moveTo(-length * 0.58, -width * 0.18);
            ctx.lineTo(length * 0.36, -width * 0.34);
            ctx.lineTo(length * 0.62, 0);
            ctx.lineTo(length * 0.36, width * 0.34);
            ctx.lineTo(-length * 0.58, width * 0.18);
            ctx.closePath();
            ctx.fillStyle = "rgba(239,248,255,0.92)";
            ctx.fill();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = Math.max(0.8, scale);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-length * 0.42, 0);
            ctx.lineTo(length * 0.55, 0);
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = Math.max(1, 1.7 * scale);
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
            ctx.stroke();
            ctx.lineWidth = Math.max(0.5, 0.8 * scale);
            ctx.strokeStyle = "#ffffff";
            ctx.stroke();
          }

          ctx.restore();
        }
      });
    }
  }

  clearScars() {
    this.floorScars.length = 0;
    this.floorScarWrite = 0;
  }

  clear() {
    this.items.length = 0;
    this.clearScars();
    this._initAsh();
    this.ashBlend = 0;
  }
}

export const particles = new ParticleManager();
