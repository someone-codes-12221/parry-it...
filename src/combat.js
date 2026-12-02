import { consumeParry } from "./input.js";
import { queueEntity, queueFloorEffect, ISO_SCALE_Y } from "./renderer.js";
import { particles } from "./particles.js";

const PARRY_HITSTOP = 0.065;
const COUNTER_HITSTOP = 0.10;
const FINISHER_HITSTOP = 0.12;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function angleDifference(a, b) {
  let difference = a - b;
  while (difference > Math.PI) difference -= Math.PI * 2;
  while (difference < -Math.PI) difference += Math.PI * 2;
  return Math.abs(difference);
}

function attackIsActive(attack) {
  return (
    attack.timer >= attack.telegraphDuration &&
    attack.timer < attack.telegraphDuration + attack.activeDuration
  );
}

function attackColor(attack) {
  if (attack.type === "UNPARRYABLE") return "#ff2a4b";
  return "#fff5cc";
}

function drawAttackTelegraph(ctx, screenPos, scale, attack) {
  const isActive = attackIsActive(attack);
  const ratio = clamp(attack.timer / Math.max(0.001, attack.telegraphDuration), 0, 1);
  const color = isActive
    ? (attack.type === "UNPARRYABLE" ? "#ff2a4b" : "#ffffff")
    : attackColor(attack);

  ctx.save();
  ctx.translate(screenPos.x, screenPos.y);
  ctx.scale(scale, scale * ISO_SCALE_Y);

  ctx.globalAlpha = isActive ? 0.82 : 0.42 + ratio * 0.28;
  ctx.lineWidth = isActive ? 3 : 2;
  ctx.strokeStyle = color;
  ctx.fillStyle = attack.type === "UNPARRYABLE"
    ? "rgba(255, 42, 75, 0.15)"
    : "rgba(255, 215, 0, 0.13)";

  if (attack.shape === "ARC") {
    const halfArc = attack.arcWidth * 0.5;
    const start = attack.angle - halfArc;
    const end = attack.angle + halfArc;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, attack.radius, start, end);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, isActive ? attack.radius : attack.radius * ratio, start, end);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, attack.radius, start, end);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, attack.radius, 0, Math.PI * 2);
    ctx.stroke();

    const innerRadius = isActive ? attack.radius : attack.radius * ratio;
    ctx.beginPath();
    ctx.arc(0, 0, innerRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  if (isActive) {
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (attack.shape === "ARC") {
      ctx.moveTo(0, 0);
      ctx.arc(
        0,
        0,
        attack.radius,
        attack.angle - attack.arcWidth * 0.5,
        attack.angle + attack.arcWidth * 0.5
      );
      ctx.closePath();
    } else {
      ctx.arc(0, 0, attack.radius, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  ctx.restore();
}

function drawTotem(ctx, screenPos, scale, totem) {
  const staggered = totem.staggerTimer > 0;
  const pulse = 0.5 + Math.sin(performance.now() * 0.012) * 0.5;

  ctx.save();
  ctx.translate(screenPos.x, screenPos.y);

  // Carved base and upright training monolith.
  ctx.beginPath();
  ctx.ellipse(0, 1 * scale, 31 * scale, 12 * ISO_SCALE_Y * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-20 * scale, -12 * scale);
  ctx.lineTo(-15 * scale, -65 * scale);
  ctx.lineTo(-10 * scale, -77 * scale);
  ctx.lineTo(10 * scale, -77 * scale);
  ctx.lineTo(15 * scale, -65 * scale);
  ctx.lineTo(20 * scale, -12 * scale);
  ctx.lineTo(12 * scale, 0);
  ctx.lineTo(-12 * scale, 0);
  ctx.closePath();
  ctx.fillStyle = staggered ? "#393126" : "#211f29";
  ctx.fill();
  ctx.strokeStyle = staggered ? "#ffd700" : "#777586";
  ctx.lineWidth = Math.max(1, 1.5 * scale);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-15 * scale, -65 * scale);
  ctx.lineTo(-10 * scale, -77 * scale);
  ctx.lineTo(10 * scale, -77 * scale);
  ctx.lineTo(15 * scale, -65 * scale);
  ctx.closePath();
  ctx.fillStyle = staggered ? "#ffd700" : "#45414f";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, -47 * scale, 5.5 * scale, 0, Math.PI * 2);
  ctx.fillStyle = staggered ? "#fff5cc" : "#ff526b";
  ctx.shadowColor = staggered ? "#ffd700" : "#ff2a4b";
  ctx.shadowBlur = (staggered ? 13 + pulse * 8 : 7) * scale;
  ctx.fill();

  ctx.restore();
}

export class CombatManager {
  constructor() {
    this.totem = {
      x: 0,
      y: -40,
      radius: 24,
      posture: 0,
      maxPosture: 100,
      staggerTimer: 0,
      attackCooldown: 0.42,
      nextAttack: "CIRCLE"
    };

    this.attacks = [];
  }

  _createTotemAttack(player) {
    const totem = this.totem;
    const attack = {
      x: totem.x,
      y: totem.y,
      shape: totem.nextAttack === "CIRCLE" ? "CIRCLE" : "ARC",
      type: totem.nextAttack === "CIRCLE" ? "PARRYABLE" : "UNPARRYABLE",
      radius: totem.nextAttack === "CIRCLE" ? 145 : 155,
      angle: Math.atan2(player.y - totem.y, player.x - totem.x),
      arcWidth: 1.4,
      telegraphDuration: totem.nextAttack === "CIRCLE" ? 0.75 : 0.80,
      activeDuration: 0.12,
      timer: 0,
      hitResolved: false,
      source: totem
    };

    this.attacks.push(attack);
    totem.nextAttack = totem.nextAttack === "CIRCLE" ? "ARC" : "CIRCLE";
    totem.attackCooldown = 2.2;
  }

  _breakPosture(source) {
    if (source !== this.totem || source.staggerTimer > 0) return;

    source.posture = source.maxPosture;
    source.staggerTimer = 3.0;
    source.attackCooldown = 3.0;
    this.attacks.length = 0;

    particles.spawnCallout(source.x, source.y, "BREAK!", "#ffd700");
    particles.spawnFloorRing(source.x, source.y, {
      radius: 18,
      maxRadius: 112,
      life: 0.62,
      color: "#ffd700",
      lineWidth: 4,
      fill: true
    });
  }

  _dealPosture(source, amount) {
    if (!source || !Number.isFinite(source.posture)) return;
    source.posture = clamp(source.posture + amount, 0, source.maxPosture ?? 100);

    if (source.posture >= (source.maxPosture ?? 100)) {
      this._breakPosture(source);
    }
  }

  _isOverlapping(attack, player) {
    const dx = player.x - attack.x;
    const dy = player.y - attack.y;
    const distance = Math.hypot(dx, dy);

    if (distance > attack.radius + player.radius) return false;

    if (attack.shape === "ARC") {
      const angle = Math.atan2(dy, dx);
      return angleDifference(angle, attack.angle) <= attack.arcWidth * 0.5;
    }

    return true;
  }

  _resolveAttack(attack, player, engine) {
    if (attack.hitResolved || !this._isOverlapping(attack, player)) return;

    const source = attack.source;

    if (attack.type === "PARRYABLE" && player.isParrying) {
      attack.hitResolved = true;
      player.onParrySuccess();

      engine.hitstopTimer = PARRY_HITSTOP;
      engine.impactFlashFrames = 3;
      engine.camera.addTrauma(0.45);

      const angle = Math.atan2(source.y - player.y, source.x - player.x);
      particles.spawnSparks(player.x, player.y, 14, ["#ffffff", "#ffd700", "#fff5cc"], angle);
      particles.spawnFloorRing(player.x, player.y, {
        radius: 9,
        maxRadius: 72,
        life: 0.38,
        color: "#ffd700",
        lineWidth: 3
      });
      particles.spawnCallout(player.x, player.y, "PARRY", "#fff5cc");
      this._dealPosture(source, 25);
      return;
    }

    if (
      attack.type === "UNPARRYABLE" &&
      player.state === "DODGE" &&
      player.isInvulnerable
    ) {
      const toSourceX = source.x - player.x;
      const toSourceY = source.y - player.y;
      const toSourceLength = Math.hypot(toSourceX, toSourceY) || 1;
      const dot =
        player.dodgeDirection.x * (toSourceX / toSourceLength) +
        player.dodgeDirection.y * (toSourceY / toSourceLength);

      if (dot > 0.35) {
        attack.hitResolved = true;
        engine.hitstopTimer = COUNTER_HITSTOP;
        engine.impactFlashFrames = 4;
        engine.camera.addTrauma(0.70);

        const angle = Math.atan2(toSourceY, toSourceX);
        particles.spawnSparks(
          player.x,
          player.y,
          22,
          ["#ff2a4b", "#ffffff", "#ffd5dc"],
          angle
        );
        particles.spawnFloorRing(player.x, player.y, {
          radius: 10,
          maxRadius: 94,
          life: 0.48,
          color: "#ff2a4b",
          lineWidth: 3.5
        });
        particles.spawnCallout(player.x, player.y, "STEP-IN!", "#ffffff");
        this._dealPosture(source, 40);
      }
      // A dodge away or sideways is a clean evade. Leave hitResolved false
      // until the active window ends, allowing the same attack to be tested
      // again if the player changes direction during its active frames.
      return;
    }

    // An active parry and dodge i-frames both suppress damage; only the
    // explicitly matching counter above can deflect the un-parryable attack.
    if (player.isParrying || player.isInvulnerable || player.hurtInvulnTimer > 0) {
      return;
    }

    attack.hitResolved = true;
    player.hp = Math.max(0, player.hp - 1);
    player.hurtInvulnTimer = 0.85;

    let knockbackX = player.x - attack.x;
    let knockbackY = player.y - attack.y;
    let distance = Math.hypot(knockbackX, knockbackY);

    if (distance < 0.001) {
      knockbackX = 0;
      knockbackY = 1;
      distance = 1;
    }

    player.applyStagger(
      (knockbackX / distance) * 220,
      (knockbackY / distance) * 220
    );
    engine.camera.addTrauma(0.55);
  }

  tryFinisher(player, engine) {
    const totem = this.totem;
    if (totem.staggerTimer <= 0) return false;

    const distance = Math.hypot(player.x - totem.x, player.y - totem.y);
    if (distance > 95 || !consumeParry()) return false;

    let directionX = totem.x - player.x;
    let directionY = totem.y - player.y;
    const length = Math.hypot(directionX, directionY) || 1;
    directionX /= length;
    directionY /= length;

    player.dashSnapThrough(totem);
    engine.hitstopTimer = FINISHER_HITSTOP;
    engine.impactFlashFrames = 5;
    engine.camera.addTrauma(0.85);

    particles.spawnSlash(
      (player.x + totem.x) * 0.5,
      (player.y + totem.y) * 0.5,
      Math.atan2(directionY, directionX) - Math.PI * 0.5
    );
    particles.spawnCallout(totem.x, totem.y, "EXECUTE", "#ffffff");
    particles.spawnFloorRing(totem.x, totem.y, {
      radius: 20,
      maxRadius: 150,
      life: 0.48,
      color: "#ffffff",
      lineWidth: 4
    });

    totem.posture = 0;
    totem.staggerTimer = 0;
    totem.attackCooldown = 0.85;
    this.attacks.length = 0;
    return true;
  }

  update(simDt, player, engine) {
    const dt = Math.max(0, Number.isFinite(simDt) ? simDt : 0);
    const totem = this.totem;

    if (dt > 0) {
      if (totem.staggerTimer > 0) {
        totem.staggerTimer = Math.max(0, totem.staggerTimer - dt);

        if (totem.staggerTimer === 0) {
          totem.posture = 0;
          totem.attackCooldown = 0.85;
        }
      } else {
        totem.attackCooldown -= dt;
        if (totem.attackCooldown <= 0) {
          this._createTotemAttack(player);
        }
      }

      for (const attack of this.attacks) {
        attack.timer += dt;
      }

      for (const attack of this.attacks) {
        if (attackIsActive(attack)) {
          this._resolveAttack(attack, player, engine);
        }

        const attackEnd = attack.telegraphDuration + attack.activeDuration;
        if (attack.timer >= attackEnd && !attack.hitResolved) {
          attack.hitResolved = true;
        }
      }

      this.attacks = this.attacks.filter(
        (attack) => attack.timer < attack.telegraphDuration + attack.activeDuration
      );
    }
  }

  queueRender() {
    for (const attack of this.attacks) {
      queueFloorEffect({
        x: attack.x,
        y: attack.y,
        draw: (ctx, screenPos, scale) =>
          drawAttackTelegraph(ctx, screenPos, scale, attack)
      });
    }

    const totem = this.totem;
    queueEntity({
      x: totem.x,
      y: totem.y,
      width: 52,
      shadowRadiusX: 32,
      shadowRadiusY: 13,
      draw: (ctx, screenPos, scale) => drawTotem(ctx, screenPos, scale, totem)
    });
  }
}

export const combat = new CombatManager();
