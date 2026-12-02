import { consumeAttack, consumeDodge, consumeParry } from "./input.js";
import { ARENA_RADIUS, ISO_SCALE_Y } from "./renderer.js";
import { audio } from "./audio.js";
import { particles } from "./particles.js";

const MOVE_SPEED = 235;
const DODGE_SPEED = 560;
const DODGE_DURATION = 0.20;
const DODGE_COOLDOWN = 0.04;
const PARRY_DURATION = 0.22;
const PARRY_RECOVERY_DURATION = 0.18;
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

    this.hp = 5;
    this.maxHp = 5;
    this.hurtInvulnTimer = 0;

    // Movement and parry are separate layers. Neither can overwrite the other.
    this.state = "IDLE";
    this.stateTimer = 0;
    this.parryState = "READY";
    this.parryTimer = 0;

    // Katana attacks are independent from movement and parry/dodge layers.
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.riposteTimer = 0;
    this.attackData = null;

    this.dodgeCooldown = 0;
    this.dodgeDirection = { x: 0, y: -1 };
    this._dodgeInvulnerableForResolution = false;
    this.staggerVelocity = { x: 0, y: 0 };

    this.afterimages = [];
    this.afterimageTimer = 0;
    this.afterimageCount = 0;
    this.clothNodes = [];
    this.clothLastX = this.x;
    this.clothLastY = this.y;
    this.motionX = 0;
    this.motionY = 0;
    this._resetCloth();
  }

  get isParrying() {
    return this.parryState === "ACTIVE";
  }

  get isInvulnerable() {
    // The final dash update remains protected through this frame's combat pass.
    return this.state === "DODGE" || this._dodgeInvulnerableForResolution;
  }

  _resetCloth() {
    const backX = -Math.cos(this.facingAngle);
    const backY = -Math.sin(this.facingAngle);
    const anchorX = this.x - Math.cos(this.facingAngle) * 7;
    const anchorY = this.y - 17 - Math.sin(this.facingAngle) * 7;
    this.clothNodes.length = 0;
    for (let index = 0; index < 5; index += 1) {
      this.clothNodes.push({
        x: anchorX + backX * index * 9,
        y: anchorY + backY * index * 9
      });
    }
    this.clothLastX = this.x;
    this.clothLastY = this.y;
  }

  _updateCloth(dt) {
    if (this.clothNodes.length !== 5) this._resetCloth();

    const velocityX = dt > 0 ? (this.x - this.clothLastX) / dt : 0;
    const velocityY = dt > 0 ? (this.y - this.clothLastY) / dt : 0;
    this.clothLastX = this.x;
    this.clothLastY = this.y;
    this.motionX = velocityX;
    this.motionY = velocityY;

    const speed = Math.hypot(velocityX, velocityY);
    let trailX = speed > 8 ? -velocityX / speed : -Math.cos(this.facingAngle);
    let trailY = speed > 8 ? -velocityY / speed : -Math.sin(this.facingAngle);
    const length = Math.hypot(trailX, trailY) || 1;
    trailX /= length;
    trailY /= length;
    const wind = Math.sin(performance.now() * 0.0018) * 0.18;

    // The player's scarf starts at shoulder height, above the ground anchor.
    const anchorX = this.x - Math.cos(this.facingAngle) * 7;
    const anchorY = this.y - 17 - Math.sin(this.facingAngle) * 7;
    this.clothNodes[0].x = anchorX;
    this.clothNodes[0].y = anchorY;

    for (let index = 1; index < 5; index += 1) {
      const previous = this.clothNodes[index - 1];
      const node = this.clothNodes[index];
      const sideX = -trailY;
      const sideY = trailX;
      const targetX = previous.x + trailX * 9 + sideX * wind * index;
      const targetY = previous.y + trailY * 9 + sideY * wind * index;
      const follow = Math.min(1, dt * (this.state === "DODGE" ? 18 : 11));
      node.x += (targetX - node.x) * follow;
      node.y += (targetY - node.y) * follow;

      const dx = node.x - previous.x;
      const dy = node.y - previous.y;
      const distance = Math.hypot(dx, dy) || 1;
      node.x = previous.x + dx / distance * 9;
      node.y = previous.y + dy / distance * 9;
    }
  }

  _drawCloth(ctx, scale) {
    if (this.clothNodes.length < 5) return;
    const points = this.clothNodes;
    const widths = [6.4, 5.2, 3.8, 2.2, 0.45];
    const left = [];
    const right = [];

    for (let index = 0; index < points.length; index += 1) {
      const previous = points[Math.max(0, index - 1)];
      const next = points[Math.min(points.length - 1, index + 1)];
      let dx = next.x - previous.x;
      let dy = (next.y - previous.y) * ISO_SCALE_Y;
      const length = Math.hypot(dx, dy) || 1;
      const px = -dy / length;
      const py = dx / length;
      const x = (points[index].x - this.x) * scale;
      const y = (points[index].y - this.y) * ISO_SCALE_Y * scale;
      const width = widths[index] * scale;
      left.push({ x: x + px * width, y: y + py * width });
      right.push({ x: x - px * width, y: y - py * width });
    }

    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let index = 1; index < left.length; index += 1) {
      ctx.lineTo(left[index].x, left[index].y);
    }
    for (let index = right.length - 1; index >= 0; index -= 1) {
      ctx.lineTo(right[index].x, right[index].y);
    }
    ctx.closePath();
    ctx.fillStyle = "#e8e8f0";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.88)";
    ctx.lineWidth = Math.max(0.6, 0.85 * scale);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    ctx.lineTo(left[2].x, left[2].y);
    ctx.strokeStyle = "rgba(255,255,255,0.62)";
    ctx.lineWidth = Math.max(0.5, scale * 0.6);
    ctx.stroke();
  }

  setState(nextState, duration = 0) {
    this.state = nextState;
    this.stateTimer = Math.max(0, duration);
  }

  _cancelAttack() {
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.attackData = null;
  }

  _startKatanaAttack(movement, boss, pillars = []) {
    if (this.state === "STAGGERED" || this.attackTimer > 0 || this.attackCooldown > 0) {
      return false;
    }

    const move = movement ?? { x: 0, y: 0, magnitude: 0 };
    const bossDx = boss ? boss.x - this.x : 0;
    const bossDy = boss ? boss.y - this.y : 0;
    const bossDistance = boss ? Math.hypot(bossDx, bossDy) : Infinity;
    let aimAngle = this.facingAngle;

    if (move.magnitude > 0.05) {
      aimAngle = Math.atan2(move.y, move.x);
    } else if (boss && bossDistance <= 160) {
      aimAngle = Math.atan2(bossDy, bossDx);
    } else if (this.state === "DODGE") {
      aimAngle = Math.atan2(this.dodgeDirection.y, this.dodgeDirection.x);
    }

    this.facingAngle = aimAngle;

    let attack;
    let lunge = 10;
    if (this.riposteTimer > 0) {
      attack = {
        kind: "RIPOSTE",
        step: 0,
        damage: 95,
        posture: 22,
        range: 120,
        arcWidth: 2.0,
        duration: 0.20,
        hitstopFrames: 3,
        color: "#fff0b8",
        angle: aimAngle
      };
      this.riposteTimer = 0;
      this.comboStep = 0;
      this.comboResetTimer = 0;
      lunge = 14;
    } else if (this.state === "DODGE") {
      attack = {
        kind: "DASH_STRIKE",
        step: 0,
        damage: 45,
        posture: 10,
        range: 110,
        arcWidth: 0.72,
        duration: 0.12,
        hitstopFrames: 0,
        color: "#ffffff",
        angle: aimAngle
      };
      lunge = 24;
    } else {
      if (this.comboResetTimer <= 0) this.comboStep = 0;
      const step = Math.max(0, Math.min(2, this.comboStep));
      const configs = [
        { damage: 30, posture: 6, range: 92, arcWidth: 1.4, duration: 0.14, hitstopFrames: 0, color: "#f4f7ff" },
        { damage: 35, posture: 8, range: 95, arcWidth: 1.4, duration: 0.14, hitstopFrames: 0, color: "#e7f3ff" },
        { damage: 60, posture: 14, range: 115, arcWidth: 1.75, duration: 0.20, hitstopFrames: 2, color: "#fff0c2" }
      ];
      attack = {
        kind: "COMBO",
        step,
        ...configs[step],
        // Alternating offsets make the second cut sweep the opposite side.
        angle: aimAngle + (step === 1 ? -0.10 : step === 2 ? 0.04 : 0.10)
      };
      this.comboStep = step === 2 ? 0 : step + 1;
      this.comboResetTimer = 0.45;
      lunge = step === 2 ? 16 : 11;
    }

    attack.elapsed = 0;
    attack.hitResolved = false;
    this.attackData = attack;
    this.attackTimer = attack.duration;
    this.attackCooldown = attack.kind === "RIPOSTE" ? 0.12 : 0.07;
    audio.playSlash(attack.step);
    if (attack.kind === "DASH_STRIKE") {
      particles.spawnDashThrust(
        this.x + Math.cos(aimAngle) * 46,
        this.y + Math.sin(aimAngle) * 46,
        aimAngle
      );
    } else if (attack.kind === "RIPOSTE") {
      particles.spawnCallout(this.x, this.y, "RIPOSTE!", "#fff0b8");
    }
    this._moveWithCollisions(
      Math.cos(aimAngle) * lunge,
      Math.sin(aimAngle) * lunge,
      pillars
    );
    return true;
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

  _startDodge(movement) {
    this._cancelAttack();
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
    audio.playDodge();
    this.afterimageTimer = 0;
    this.afterimageCount = 0;
    this.setState("DODGE", DODGE_DURATION);
  }

  _startParry() {
    this._cancelAttack();
    this.parryState = "ACTIVE";
    this.parryTimer = PARRY_DURATION;
  }

  _tryBufferedActions(movement) {
    // Stagger is the only state that disables both input layers.
    if (this.state === "STAGGERED") return false;

    let startedAction = false;

    // Independent checks let both buffers start on the same update.
    if (
      this.state !== "DODGE" &&
      this.dodgeCooldown <= 0 &&
      consumeDodge()
    ) {
      this._startDodge(movement);
      startedAction = true;
    }

    if (this.parryState === "READY" && consumeParry()) {
      this._startParry();
      startedAction = true;
    }

    return startedAction;
  }

  _updateParryLayer(dt) {
    if (this.parryState === "ACTIVE") {
      this.parryTimer = Math.max(0, this.parryTimer - dt);
      if (this.parryTimer <= 1e-6) {
        this.parryState = "RECOVERY";
        this.parryTimer = PARRY_RECOVERY_DURATION;
      }
      return;
    }

    if (this.parryState === "RECOVERY") {
      this.parryTimer = Math.max(0, this.parryTimer - dt);
      if (this.parryTimer <= 1e-6) {
        this.parryState = "READY";
      }
    }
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

  update(simDt, input, pillars = [], boss = null) {
    // Clear the prior frame's final-dash protection before the next combat pass.
    this._dodgeInvulnerableForResolution = false;
    const dt = Math.max(0, Number.isFinite(simDt) ? simDt : 0);
    this._updateAfterimages(dt);

    if (dt === 0) return;

    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.hurtInvulnTimer = Math.max(0, this.hurtInvulnTimer - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    if (this.comboResetTimer <= 0) this.comboStep = 0;
    this.riposteTimer = Math.max(0, this.riposteTimer - dt);
    if (this.attackData) {
      this.attackData.elapsed += dt;
      this.attackTimer = Math.max(0, this.attackData.duration - this.attackData.elapsed);
      if (this.attackData.elapsed > this.attackData.duration + 0.06) {
        this.attackData = null;
        this.attackTimer = 0;
      }
    } else {
      this.attackTimer = 0;
    }

    const movement = input?.movement ?? { x: 0, y: 0, magnitude: 0 };
    const moving = movement.magnitude > 0.01;

    // Advance parry independently before consuming new buffered inputs.
    if (this.state !== "STAGGERED") {
      this._updateParryLayer(dt);
      this._tryBufferedActions(movement);

      // Defence is consumed first, so it can cancel a swing immediately.
      // An attack pressed during an active dash becomes a Dash-Strike.
      if (
        this.state !== "STAGGERED" &&
        this.parryState !== "ACTIVE" &&
        this.attackTimer <= 0 &&
        this.attackCooldown <= 0 &&
        consumeAttack()
      ) {
        this._startKatanaAttack(movement, boss, pillars);
      }
    }

    const dodgeWasActive = this.state === "DODGE";

    switch (this.state) {
      case "DODGE": {
        // Parry never slows an active dodge: the full 560-unit dash is preserved.
        // Clamp the final movement step so total dash travel is exactly 0.20s.
        const dashDt = Math.min(dt, Math.max(0, this.stateTimer));
        this._moveWithCollisions(
          this.dodgeDirection.x * DODGE_SPEED * dashDt,
          this.dodgeDirection.y * DODGE_SPEED * dashDt,
          pillars
        );

        if (this.afterimageCount < 5) {
          this.afterimageTimer -= dt;
          if (this.afterimageTimer <= 0) {
            this._spawnAfterimage();
            this.afterimageTimer += AFTERIMAGE_INTERVAL;
          }
        }

        this.stateTimer = Math.max(0, this.stateTimer - dt);
        if (this.stateTimer <= 1e-6) {
          this.stateTimer = 0;
          this.dodgeCooldown = DODGE_COOLDOWN;
          this.setState(moving ? "MOVE" : "IDLE");
        }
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
        if (this.stateTimer <= 1e-6) {
          this.stateTimer = 0;
          this.staggerVelocity = { x: 0, y: 0 };
          this.setState(moving ? "MOVE" : "IDLE");
        }
        break;
      }

      case "IDLE":
      case "MOVE":
      default: {
        this._updateFacing(movement, dt);

        let movementScale = 1;
        if (this.parryState === "ACTIVE") movementScale = 0.15;
        else if (this.parryState === "RECOVERY") movementScale = 0.30;

        if (moving) {
          this._moveWithCollisions(
            movement.x * MOVE_SPEED * movementScale * dt,
            movement.y * MOVE_SPEED * movementScale * dt,
            pillars
          );
          this.setState("MOVE");
        } else {
          this.setState("IDLE");
        }
        break;
      }
    }

    // Combat resolves immediately after Player.update(). Preserve i-frames for
    // the final dash interval even when this update transitions back to MOVE.
    if (dodgeWasActive && this.state !== "DODGE") {
      this._dodgeInvulnerableForResolution = true;
    }

    this._updateCloth(dt);
  }

  reset() {
    this.x = 0;
    this.y = 120;
    this.facingAngle = -Math.PI / 2;
    this.hp = 5;
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.riposteTimer = 0;
    this.attackData = null;
    this.hurtInvulnTimer = 0;
    this.state = "IDLE";
    this.stateTimer = 0;
    this.parryState = "READY";
    this.parryTimer = 0;
    this.dodgeCooldown = 0;
    this.dodgeDirection = { x: 0, y: -1 };
    this._dodgeInvulnerableForResolution = false;
    this.staggerVelocity = { x: 0, y: 0 };
    this.afterimages.length = 0;
    this.afterimageTimer = 0;
    this.afterimageCount = 0;
    this.motionX = 0;
    this.motionY = 0;
    this._resetCloth();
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
    this._dodgeInvulnerableForResolution = false;
    this.setState("IDLE");
  }

  onParrySuccess() {
    if (!this.isParrying) return false;

    // Cancel only the parry layer. An active dash continues uninterrupted.
    this.parryState = "READY";
    this.parryTimer = 0;
    this.riposteTimer = 0.55;
    return true;
  }

  applyStagger(knockbackX = 0, knockbackY = 0) {
    if (!Number.isFinite(knockbackX) || !Number.isFinite(knockbackY)) return;

    this.staggerVelocity = { x: knockbackX, y: knockbackY };
    this._cancelAttack();
    this._dodgeInvulnerableForResolution = false;
    this.parryState = "READY";
    this.parryTimer = 0;
    this.setState("STAGGERED", STAGGER_DURATION);
  }

  _drawBody(ctx, screenPos, scale, alpha = 1) {
    const angle = screenAngle(this.facingAngle);
    const recovery = this.parryState === "RECOVERY" || this.state === "STAGGERED";
    const breathing = Math.sin(performance.now() * 0.0035) * 1.5 * scale;
    const lean = this.state === "DODGE"
      ? Math.atan2(this.dodgeDirection.x, -this.dodgeDirection.y) * 0.055
      : this.state === "MOVE"
        ? clamp(this.motionX / MOVE_SPEED, -1, 1) * 0.035
        : 0;

    ctx.save();
    ctx.translate(screenPos.x, screenPos.y);
    ctx.rotate(lean);
    ctx.translate(0, breathing);
    ctx.globalAlpha *= recovery ? 0.58 : alpha;
    this._drawCloth(ctx, scale);

    if (
      this.hurtInvulnTimer > 0 &&
      Math.floor((0.85 - this.hurtInvulnTimer) * 22) % 2 === 0
    ) {
      ctx.globalAlpha *= 0.48;
    }

    // A successful parry leaves a gold-white riposte-ready aura.
    if (this.riposteTimer > 0) {
      const pulse = 0.55 + Math.sin(performance.now() * 0.025) * 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, 31 * scale, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 215, 112, " + pulse + ")";
      ctx.lineWidth = Math.max(1, 1.7 * scale);
      ctx.stroke();
    }
    if (this.attackData) {
      const swingAngle = screenAngle(this.attackData.angle);
      const progress = clamp(this.attackData.elapsed / this.attackData.duration, 0, 1);
      const sweep = this.attackData.arcWidth * (0.28 + progress * 0.72);
      ctx.beginPath();
      ctx.arc(0, 0, this.attackData.range * 0.58 * scale,
        swingAngle - sweep * 0.5, swingAngle + sweep * 0.5);
      ctx.strokeStyle = this.attackData.kind === "RIPOSTE" ? "#fff0b8" : "#ffffff";
      ctx.lineWidth = Math.max(1.5, (this.attackData.kind === "RIPOSTE" ? 3 : 2) * scale);
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // The parry crescent is a separate visual layer, so it overlays dodge ghosts.
    if (this.parryState === "ACTIVE") {
      ctx.beginPath();
      ctx.arc(0, 0, 35 * scale, angle - 0.78, angle + 0.78);
      ctx.strokeStyle = "#f2d58a";
      ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255, 237, 184, 0.32)";
      ctx.lineWidth = Math.max(4, 5 * scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 35 * scale, angle - 0.78, angle + 0.78);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1.5, 2 * scale);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 35 * scale, angle - 0.65, angle + 0.65);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(0.8, 1.1 * scale);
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
    ctx.strokeStyle = "rgba(223,250,255,0.3)";
    ctx.lineWidth = Math.max(3, 4 * scale);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(7 * scale, -3 * scale);
    ctx.lineTo(27 * scale, -3 * scale);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(1.4, 2 * scale);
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
