export const MAX_PARTICLES = 140;

const PALETTE = {
  cyan: "#5ce1e6",
  white: "#f4fbff",
  gold: "#ffc857",
  crimson: "#ff3658",
  amber: "#ffbd4a"
};

export class ParticleManager {
  constructor() {
    this.particles = [];
  }

  add(particle) {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(particle);
  }

  sparkBurst(x, y, color = "cyan", count = 7, spread = Math.PI * 2) {
    const tint = PALETTE[color] || color || PALETTE.cyan;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * spread - spread * 0.5;
      const speed = 70 + Math.random() * 240;
      const life = 0.16 + Math.random() * 0.18;
      this.add({
        type: "spark",
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        length: 5 + Math.random() * 11,
        width: 1 + Math.random() * 1.5,
        color: tint
      });
    }
  }

  shatter(x, y, count = 9) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 210;
      const life = 0.32 + Math.random() * 0.28;
      this.add({
        type: "shard",
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 12,
        size: 3 + Math.random() * 5,
        life,
        maxLife: life,
        color: i % 3 === 0 ? PALETTE.white : PALETTE.crimson
      });
    }
  }

  pulseRing(x, y, color = "cyan", maxRadius = 42) {
    const life = 0.34;
    this.add({
      type: "ring",
      x, y,
      radius: 4,
      maxRadius,
      life,
      maxLife: life,
      color: PALETTE[color] || color || PALETTE.cyan
    });
  }

  callout(x, y, text, color = "white") {
    const life = 0.55;
    this.add({
      type: "callout",
      x, y,
      vy: -28,
      text: String(text).toUpperCase(),
      life,
      maxLife: life,
      color: PALETTE[color] || color || PALETTE.white
    });
  }

  clear() {
    this.particles.length = 0;
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const particle = this.particles[i];
      particle.life -= dt;

      if (particle.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      if (particle.type === "spark" || particle.type === "shard") {
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vx *= Math.pow(particle.type === "spark" ? 0.12 : 0.28, dt);
        particle.vy *= Math.pow(particle.type === "spark" ? 0.12 : 0.28, dt);
        if (particle.type === "shard") {
          particle.rotation += particle.spin * dt;
          particle.vy += 90 * dt;
        }
      } else if (particle.type === "ring") {
        const progress = 1 - particle.life / particle.maxLife;
        particle.radius = 4 + (particle.maxRadius - 4) * progress;
      } else if (particle.type === "callout") {
        particle.y += particle.vy * dt;
      }
    }
  }

  render(ctx) {
    for (const particle of this.particles) {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;

      if (particle.type === "spark") {
        const speed = Math.hypot(particle.vx, particle.vy) || 1;
        const dx = particle.vx / speed;
        const dy = particle.vy / speed;
        ctx.beginPath();
        ctx.moveTo(particle.x - dx * particle.length * 0.25, particle.y - dy * particle.length * 0.25);
        ctx.lineTo(particle.x + dx * particle.length * 0.75, particle.y + dy * particle.length * 0.75);
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = particle.width;
        ctx.shadowColor = particle.color;
        ctx.shadowBlur = 7;
        ctx.stroke();
      } else if (particle.type === "shard") {
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.rotation);
        ctx.beginPath();
        ctx.moveTo(particle.size, 0);
        ctx.lineTo(-particle.size * 0.75, -particle.size * 0.55);
        ctx.lineTo(-particle.size * 0.4, particle.size * 0.8);
        ctx.closePath();
        ctx.fillStyle = particle.color;
        ctx.fill();
      } else if (particle.type === "ring") {
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = 1.7;
        ctx.shadowColor = particle.color;
        ctx.shadowBlur = 6;
        ctx.stroke();
      } else if (particle.type === "callout") {
        ctx.font = "bold 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = particle.color;
        ctx.shadowColor = particle.color;
        ctx.shadowBlur = 7;
        ctx.fillText(particle.text, particle.x, particle.y);
      }

      ctx.restore();
    }
  }
}
