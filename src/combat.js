import { consumeParry } from "./input.js";
import { ISO_SCALE_Y, queueFloorEffect } from "./renderer.js";
import { particles } from "./particles.js";

const PARRY_HITSTOP = 0.065;
const COUNTER_HITSTOP = 0.10;
const FINISHER_HITSTOP = 0.12;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalize(x, y) {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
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

function drawAttackTelegraph(ctx, screenPos, scale, attack) {
  const active = attackIsActive(attack);
  const progress = clamp(
    attack.timer / Math.max(0.001, attack.telegraphDuration),
    0,
    1
  );
  const color = active
    ? attack.type === "UNPARRYABLE" ? "#ff2a4b" : "#ffffff"
    : attack.type === "UNPARRYABLE" ? "#ff2a4b" : "#fff5cc";

  ctx.save();
  ctx.translate(screenPos.x, screenPos.y);
  ctx.scale(scale, scale * ISO_SCALE_Y);
  ctx.globalAlpha = active ? 0.88 : 0.46 + progress * 0.3;
  ctx.lineWidth = active ? 3 : 1.8;
  ctx.strokeStyle = color;
  ctx.fillStyle = attack.type === "UNPARRYABLE"
    ? "rgba(255, 42, 75, 0.14)"
    : "rgba(255, 215, 0, 0.12)";

  if (attack.shape === "ARC") {
    const start = attack.angle - attack.arcWidth * 0.5;
    const end = attack.angle + attack.arcWidth * 0.5;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, attack.radius, start, end);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, active ? attack.radius : attack.radius * progress, start, end);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, attack.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, active ? attack.radius : attack.radius * progress, 0, Math.PI * 2);
    ctx.fill();
  }

  if (active) {
    ctx.globalAlpha = 0.22;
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

export class CombatManager {
  constructor() {
    this.attacks = [];
  }

  spawnAttack(values) {
    const attack = {
      shape: "CIRCLE",
      type: "PARRYABLE",
      x: 0,
      y: 0,
      radius: 100,
      angle: 0,
      arcWidth: Math.PI,
      telegraphDuration: 0.5,
      activeDuration: 0.12,
      timer: 0,
      hitResolved: false,
      visualOnly: false,
      source: null,
      ...values
    };

    this.attacks.push(attack);
    return attack;
  }

  clearAttacksFor(source) {
    this.attacks = this.attacks.filter((attack) => attack.source !== source);
  }

  clearAll() {
    this.attacks.length = 0;
  }

  _overlaps(attack, player) {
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

  _spawnParryImpact(attack, player, engine) {
    const direction = Math.atan2(attack.source.y - player.y, attack.source.x - player.x);
    player.onParrySuccess();

    engine.hitstopTimer = PARRY_HITSTOP;
    engine.impactFlashFrames = 3;
    engine.camera.addTrauma(0.45);

    particles.spawnSparks(
      player.x,
      player.y,
      14,
      ["#ffffff", "#ffd700", "#fff5cc"],
      direction
    );
    particles.spawnFloorRing(player.x, player.y, {
      radius: 9,
      maxRadius: 72,
      life: 0.38,
      color: "#ffd700",
      lineWidth: 3
    });
    particles.spawnCallout(player.x, player.y, "PARRY", "#fff5cc");
    attack.source?.addPosture?.(25, this);
  }

  _spawnCounterImpact(attack, player, engine) {
    const toSource = normalize(attack.source.x - player.x, attack.source.y - player.y);
    engine.hitstopTimer = COUNTER_HITSTOP;
    engine.impactFlashFrames = 4;
    engine.camera.addTrauma(0.70);

    particles.spawnSparks(
      player.x,
      player.y,
      22,
      ["#ff2a4b", "#ffffff", "#ffd5dc"],
      Math.atan2(toSource.y, toSource.x)
    );
    particles.spawnFloorRing(player.x, player.y, {
      radius: 10,
      maxRadius: 94,
      life: 0.48,
      color: "#ff2a4b",
      lineWidth: 3.5
    });
    particles.spawnCallout(player.x, player.y, "STEP-IN!", "#ffffff");
    attack.source?.addPosture?.(40, this);
  }

  _playerHit(attack, player, engine) {
    attack.hitResolved = true;
    player.hp = Math.max(0, player.hp - 1);
    player.hurtInvulnTimer = 0.85;

    let awayX = player.x - attack.x;
    let awayY = player.y - attack.y;
    const distance = Math.hypot(awayX, awayY);
    const away = distance > 0.001
      ? { x: awayX / distance, y: awayY / distance }
      : { x: 0, y: 1 };

    player.applyStagger(away.x * 220, away.y * 220);
    engine.camera.addTrauma(0.55);
  }

  _resolveAttack(attack, player, engine) {
    if (attack.hitResolved || attack.visualOnly || !this._overlaps(attack, player)) {
      return;
    }

    // Only gold/white attacks can be parried.
    if (attack.type === "PARRYABLE" && player.isParrying) {
      attack.hitResolved = true;
      this._spawnParryImpact(attack, player, engine);
      return;
    }

    // Crimson attacks demand a dodge. Dodging into them is a Step-In Counter.
    if (attack.type === "UNPARRYABLE" && player.state === "DODGE" && player.isInvulnerable) {
      const towardSource = normalize(attack.source.x - player.x, attack.source.y - player.y);
      const dot =
        player.dodgeDirection.x * towardSource.x +
        player.dodgeDirection.y * towardSource.y;

      attack.hitResolved = true;
      if (dot > 0.35) {
        this._spawnCounterImpact(attack, player, engine);
      }
      return;
    }

    // Any valid i-frame cleanly evades an attack that was not countered.
    if (player.isInvulnerable || player.hurtInvulnTimer > 0) {
      attack.hitResolved = true;
      return;
    }

    this._playerHit(attack, player, engine);
  }

  tryFinisher(player, boss, engine, projectiles) {
    if (boss.state !== "STAGGERED") return false;

    const distance = Math.hypot(player.x - boss.x, player.y - boss.y);
    if (distance > 95 || !consumeParry()) return false;

    const direction = normalize(boss.x - player.x, boss.y - player.y);
    const slashAngle = Math.atan2(
      direction.y * ISO_SCALE_Y,
      direction.x
    ) - Math.PI * 0.5;

    player.dashSnapThrough(boss);
    boss.takeFinisherHit(player, engine, this, projectiles);

    engine.hitstopTimer = FINISHER_HITSTOP;
    engine.impactFlashFrames = 5;
    engine.camera.addTrauma(0.85);

    particles.spawnSlash(
      (player.x + boss.x) * 0.5,
      (player.y + boss.y) * 0.5,
      slashAngle
    );
    particles.spawnCallout(boss.x, boss.y, "EXECUTE", "#ffffff");
    particles.spawnFloorRing(boss.x, boss.y, {
      radius: 20,
      maxRadius: 150,
      life: 0.48,
      color: "#ffffff",
      lineWidth: 4
    });
    return true;
  }

  update(simDt, player, boss, engine) {
    const dt = Math.max(0, Number.isFinite(simDt) ? simDt : 0);
    if (dt <= 0) return;

    for (const attack of this.attacks) {
      if (attack.hitResolved && !attack.visualOnly) {
        attack.timer += dt;
        continue;
      }

      attack.timer += dt;
      if (attackIsActive(attack)) {
        this._resolveAttack(attack, player, engine);
      }

      const end = attack.telegraphDuration + attack.activeDuration;
      if (attack.timer >= end && !attack.hitResolved) {
        attack.hitResolved = true;
      }
    }

    let writeIndex = 0;
    for (let readIndex = 0; readIndex < this.attacks.length; readIndex += 1) {
      const attack = this.attacks[readIndex];
      const end = attack.telegraphDuration + attack.activeDuration;
      if (attack.timer >= end) continue;
      this.attacks[writeIndex] = attack;
      writeIndex += 1;
    }
    this.attacks.length = writeIndex;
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
  }
}

export const combat = new CombatManager();
