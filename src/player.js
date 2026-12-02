import { consumeDodge, consumeParry } from "./input.js";
import { ARENA_RADIUS, ISO_SCALE_Y } from "./renderer.js";

const MOVE_SPEED = 235;
const DODGE_SPEED = 560;
const DODGE_DURATION = 0.20;
const DODGE_IFRAME_DURATION = 0.16;
const DODGE_COOLDOWN = 0.12;
const PARRY_DURATION = 0.18;
const PARRY_RECOVERY_DURATION = 0.24;
const STAGGER_DURATION = 0.40;
const AFTERIMAGE_LIFETIME = 0.24;
const AFTERIMAGE_INTERVAL = 0.04;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function screenAngle(worldAngle) {
  return Math.atan2(
    Math.sin(worldAngle) * ISO_SCALE_Y,
    Math.cos(worldAngle)
  );
}

function drawCloakShape(ctx, scale, color = "#1a1a22", trim = "#e8e8f0") {
  ctx.beginPath();
  ctx.moveTo(-7 * scale, -10 * scale);
  ctx.lineTo(-4 * scale, -15 * scale);
  ctx.lineTo(4 * scale, -15 * scale);
  ctx.lineTo(7 * scale, -10 * scale);
  ctx.lineTo(11 * scale, 8 * scale);
  ctx.lineTo(0, 16 * scale);
  ctx.lineTo(-11 * scale, 8 * scale);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();

  ctx.strokeStyle = trim;
  ctx.lineWidth = Math.max(0.8, 1.15 * scale);
  ctx.lineJoin = "round";
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-7 * scale, -4 * scale);
  ctx.lineTo(0, 2 * scale);
  ctx.lineTo(7 * scale, -4 * scale);
  ctx.strokeStyle = "rgba(232, 232, 240, 0.52)";
  ctx.lineWidth = Math.max(0.6, 0.8 * scale);
  ctx.stroke();
}

function drawGhost(ctx, screenPos, scale, ghost) {
  const alpha = clamp(ghost.life / ghost.maxLife, 0, 1) * 0.58;
  ctx.save();
  ctx.translate(screenPos.x, screenPos.y);
  ctx.globalAlpha = alpha;
  drawCloakShape(ctx, scale, "#dffaff", "#8eeeff");
  ctx.beginPath();
  ctx.arc(0, -14 * scale, 5.2 * scale, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
}

export class Player {
  constructor() {
    this.x = 0;
    this.y = 120;
    this.radius = 16;
    this.facingAngle = -Math.PI / 2;

    this.hp = 3;
    this.maxHp = 3;
    this.hurtInvulnTimer = 0;

    this.state = "IDLE";
    this.stateTimer = 0;
    this.dodgeCooldown = 0;
    this.dodgeDirection = { x: 0, y: -1 };
    this.isInvulnerable = false;
    this.isParrying = false;

    this.staggerVelocity = { x: 0, y: 0 };
    this.afterimages = [];
    this.afterimageTimer = 0;
    this.afterimageCount = 0;
  }

  setState(nextState, duration = 0) {
    this.state = nextState;
    this.stateTimer = Math.max(0, duration);
  }

  _updateFacing(movement, dt) {
    if (!movement || movement.magnitude < 0.05) return;

    const target = Math.atan2(movement.y, movement.x);
    let difference = target - this.facingAngle;

    while (difference > Math.PI) difference -= Math.PI * 2;
    while (difference < -Math.PI) difference += Math.PI * 2;

    const smoothing = 1 - Math.exp(-14 * dt);
    this.facingAngle += difference * smoothing;
  }

  _tryBufferedActions(movement) {
    if (this.state !== "IDLE" && this.state !== "MOVE") return false;

    if (this.dodgeCooldown <= 0 && consumeDodge()) {
      this._startDodge(movement);
      return true;
    }

    if (consumeParry()) {
      this._startParry();
      return true;
    }

    return false;
  }

  _startDodge(movement) {
    let directionX = 0;
    let directionY = 0;

    if (movement && movement.magnitude > 0.001) {
      const length = Math.hypot(movement.x, movement.y) || 1;
      directionX = movement.x / length;
      directionY = movement.y / length;
    } else {
      directionX = Math.cos(this.facingAngle);
      directionY = Math.sin(this.facingAngle);
    }

    this.dodgeDirection = { x: directionX, y: directionY };
    this.facingAngle = Math.atan2(directionY, directionX);
    this.afterimageTimer = 0;
    this.afterimageCount = 0;
    this.setState("DODGE", DODGE_DURATION);
  }

  _startParry() {
    this.isParrying = true;
    this.setState("PARRY_ACTIVE", PARRY_DURATION);
  }

  _spawnAfterimage() {
    this.afterimages.push({
      x: this.x,
      y: this.y,
      life: AFTERIMAGE_LIFETIME,
      maxLife: AFTERIMAGE_LIFETIME
    });

    if (this.afterimages.length > 5) {
      this.afterimages.shift();
    }

    this.afterimageCount += 1;
  }

  _updateAfterimages(dt) {
    for (const ghost of this.afterimages) {
      ghost.life = Math.max(0, ghost.life - dt);
    }
    this.afterimages = this.afterimages.filter((ghost) => ghost.life > 0);
  }

  _moveWithCollisions(dx, dy, pillars) {
    this.x += dx;
    this.y += dy;

    // Multiple short resolution passes handle tight spaces without snagging.
    for (let pass = 0; pass < 2; pass += 1) {
      for (const pillar of pillars) {
        const minimumDistance = this.radius + (pillar.radius ?? 22);
        let offsetX = this.x - pillar.x;
        let offsetY = this.y - pillar.y;
        let distance = Math.hypot(offsetX, offsetY);

        if (distance >= minimumDistance) continue;

        if (distance < 0.0001) {
          offsetX = 1;
          offsetY = 0;
          distance = 1;
        }

        const normalX = offsetX / distance;
        const normalY = offsetY / distance;
        const pushDistance = minimumDistance - distance;

        this.x += normalX * pushDistance;
        this.y += normalY * pushDistance;
      }
    }

    const arenaLimit = ARENA_RADIUS - this.radius;
    const arenaDistance = Math.hypot(this.x, this.y);

    if (arenaDistance > arenaLimit) {
      const correction = arenaLimit / arenaDistance;
      this.x *= correction;
      this.y *= correction;
    }
  }

  update(simDt, input, pillars = []) {
    const dt = Math.max(0, Number.isFinite(simDt) ? simDt : 0);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this._updateAfterimages(dt);

    if (dt === 0) {
      this.isParrying = this.state === "PARRY_ACTIVE";
      this.isInvulnerable =
        this.state === "DODGE" &&
        this.stateTimer > DODGE_DURATION - DODGE_IFRAME_DURATION;
      return;
    }

    this.hurtInvulnTimer = Math.max(0, this.hurtInvulnTimer - dt);

    const movement = input?.movement ?? { x: 0, y: 0, magnitude: 0 };
    const moving = movement.magnitude > 0.01;

    // Buffered actions are consumed immediately when the state becomes legal.
    const startingState = this.state;
    this._tryBufferedActions(movement);

    this.isInvulnerable = false;
    this.isParrying = false;

    switch (this.state) {
      case "DODGE": {
        const dx = this.dodgeDirection.x * DODGE_SPEED * dt;
        const dy = this.dodgeDirection.y * DODGE_SPEED * dt;
        this._moveWithCollisions(dx, dy, pillars);

        if (this.afterimageCount < 5) {
          this.afterimageTimer -= dt;
          if (this.afterimageTimer <= 0) {
            this._spawnAfterimage();
            this.afterimageTimer += AFTERIMAGE_INTERVAL;
          }
        }

        this.stateTimer = Math.max(0, this.stateTimer - dt);
        this.isInvulnerable =
          this.stateTimer > DODGE_DURATION - DODGE_IFRAME_DURATION;

        if (this.stateTimer <= 0) {
          this.dodgeCooldown = DODGE_COOLDOWN;
          this.isInvulnerable = false;
          this.setState("IDLE");
        }
        break;
      }

      case "PARRY_ACTIVE": {
        this._updateFacing(movement, dt);
        if (moving) {
          this._moveWithCollisions(
            movement.x * MOVE_SPEED * 0.15 * dt,
            movement.y * MOVE_SPEED * 0.15 * dt,
            pillars
          );
        }

        this.isParrying = true;
        this.stateTimer = Math.max(0, this.stateTimer - dt);
        if (this.stateTimer <= 0) {
          this.setState("PARRY_RECOVERY", PARRY_RECOVERY_DURATION);
        }
        break;
      }

      case "PARRY_RECOVERY": {
        this._updateFacing(movement, dt);
        if (moving) {
          this._moveWithCollisions(
            movement.x * MOVE_SPEED * 0.30 * dt,
            movement.y * MOVE_SPEED * 0.30 * dt,
            pillars
          );
        }

        this.stateTimer = Math.max(0, this.stateTimer - dt);
        if (this.stateTimer <= 0) this.setState("IDLE");
        break;
      }

      case "STAGGERED": {
        this._moveWithCollisions(
          this.staggerVelocity.x * dt,
          this.staggerVelocity.y * dt,
          pillars
        );

        const damping = Math.exp(-8 * dt);
        this.staggerVelocity.x *= damping;
        this.staggerVelocity.y *= damping;

        this.stateTimer = Math.max(0, this.stateTimer - dt);
        if (this.stateTimer <= 0) {
          this.staggerVelocity = { x: 0, y: 0 };
          this.setState("IDLE");
        }
        break;
      }

      case "IDLE":
      case "MOVE":
      default: {
        this._updateFacing(movement, dt);
        if (moving) {
          this._moveWithCollisions(
            movement.x * MOVE_SPEED * dt,
            movement.y * MOVE_SPEED * dt,
            pillars
          );
          this.setState("MOVE");
        } else {
          this.setState("IDLE");
        }
        break;
      }
    }

    // Recovery/stagger completion can spend a buffer on this first legal frame.
    if (
      startingState !== this.state &&
      (this.state === "IDLE" || this.state === "MOVE")
    ) {
      this._tryBufferedActions(movement);
    }

    this.isParrying = this.state === "PARRY_ACTIVE";
    if (this.state !== "DODGE") this.isInvulnerable = false;
  }

  dashSnapThrough(target) {
    if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return;

    let directionX = target.x - this.x;
    let directionY = target.y - this.y;
    const length = Math.hypot(directionX, directionY) || 1;
    directionX /= length;
    directionY /= length;

    this.x = target.x + directionX * (this.radius + (target.radius ?? 24) + 14);
    this.y = target.y + directionY * (this.radius + (target.radius ?? 24) + 14);

    const arenaLimit = ARENA_RADIUS - this.radius;
    const distanceFromCenter = Math.hypot(this.x, this.y);
    if (distanceFromCenter > arenaLimit) {
      const clampRatio = arenaLimit / distanceFromCenter;
      this.x *= clampRatio;
      this.y *= clampRatio;
    }

    this.facingAngle = Math.atan2(directionY, directionX);
    this.isInvulnerable = false;
    this.isParrying = false;
    this.setState("IDLE");
  }

  onParrySuccess() {
    if (this.state !== "PARRY_ACTIVE" && this.state !== "PARRY_RECOVERY") {
      return false;
    }

    this.setState("IDLE");
    this.isParrying = false;
    this.isInvulnerable = false;
    this.dodgeCooldown = 0;
    return true;
  }

  applyStagger(knockbackX = 0, knockbackY = 0) {
    if (!Number.isFinite(knockbackX) || !Number.isFinite(knockbackY)) return;

    this.staggerVelocity = { x: knockbackX, y: knockbackY };
    this.isParrying = false;
    this.isInvulnerable = false;
    this.setState("STAGGERED", STAGGER_DURATION);
  }

  _drawBody(ctx, screenPos, scale, alpha = 1) {
    const angle = screenAngle(this.facingAngle);
    const recovery = this.state === "PARRY_RECOVERY" || this.state === "STAGGERED";

    ctx.save();
    ctx.translate(screenPos.x, screenPos.y);
    ctx.globalAlpha *= recovery ? 0.58 : alpha;

    if (
      this.hurtInvulnTimer > 0 &&
      Math.floor((0.85 - this.hurtInvulnTimer) * 22) % 2 === 0
    ) {
      ctx.globalAlpha *= 0.48;
    }

    if (this.state === "PARRY_ACTIVE") {
      ctx.beginPath();
      ctx.arc(0, 0, 35 * scale, angle - 0.78, angle + 0.78);
      ctx.strokeStyle = "#f2d58a";
      ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(255, 237, 184, 0.9)";
      ctx.shadowBlur = 12 * scale;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 35 * scale, angle - 0.65, angle + 0.65);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(0.8, 1.1 * scale);
      ctx.shadowBlur = 0;
      ctx.stroke();
    }

    drawCloakShape(ctx, scale);
    ctx.beginPath();
    ctx.arc(0, -14 * scale, 5.2 * scale, 0, Math.PI * 2);
    ctx.fillStyle = "#111117";
    ctx.fill();
    ctx.strokeStyle = "#e8e8f0";
    ctx.lineWidth = Math.max(0.7, 0.9 * scale);
    ctx.stroke();

    // A slim blade glint tracks the projected facing direction.
    ctx.save();
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(7 * scale, -3 * scale);
    ctx.lineTo(27 * scale, -3 * scale);
    ctx.strokeStyle = "#f7fbff";
    ctx.lineWidth = Math.max(1.4, 2 * scale);
    ctx.lineCap = "round";
    ctx.shadowColor = "#dffaff";
    ctx.shadowBlur = 8 * scale;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(27 * scale, -3 * scale);
    ctx.lineTo(23 * scale, -5 * scale);
    ctx.lineTo(23 * scale, -1 * scale);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  queueRender(queueEntity) {
    for (const ghost of this.afterimages) {
      queueEntity({
        x: ghost.x,
        y: ghost.y,
        shadow: false,
        draw: (ctx, screenPos, scale) => drawGhost(ctx, screenPos, scale, ghost)
      });
    }

    queueEntity({
      x: this.x,
      y: this.y,
      width: this.radius * 2,
      shadowRadiusX: 18,
      shadowRadiusY: 8,
      draw: (ctx, screenPos, scale) => this._drawBody(ctx, screenPos, scale)
    });
  }
}
