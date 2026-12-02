import { ARENA_RADIUS, queueEntity, worldToScreen } from "./renderer.js";
import { particles } from "./particles.js";
import { audio } from "./audio.js";

function normalize(x, y) {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

function dealProjectileHit(player, orb, engine) {
  if (player.hurtInvulnTimer > 0 || player.isInvulnerable || player.isParrying) return;

  player.hp = Math.max(0, player.hp - 1);
  if (engine.stats) engine.stats.damageTaken += 1;
  audio.playPlayerHit();
  player.hurtInvulnTimer = 0.85;

  const away = normalize(player.x - orb.x, player.y - orb.y);
  player.applyStagger(away.x * 220, away.y * 220);
  engine.camera.addTrauma(0.55);
}

export class ProjectileManager {
  constructor() {
    this.items = [];
    this.nextTrailSample = 0;
  }

  spawnBossOrb(boss, player) {
    const direction = normalize(player.x - boss.x, player.y - boss.y);
    const speed = 285;
    const orb = {
      x: boss.x + direction.x * (boss.radius + 10),
      y: boss.y + direction.y * (boss.radius + 10),
      vx: direction.x * speed,
      vy: direction.y * speed,
      radius: 14,
      speed,
      owner: "BOSS",
      volleyCount: 0,
      maxVolleys: boss.phase >= 2 ? 5 : 4,
      active: true,
      trail: [],
      trailClock: 0
    };

    this.items.push(orb);
    return orb;
  }

  hasActiveProjectiles() {
    return this.items.some((orb) => orb.active);
  }

  setMaxVolleys(value) {
    for (const orb of this.items) {
      if (orb.active) orb.maxVolleys = value;
    }
  }

  clearAll() {
    for (const orb of this.items) orb.active = false;
    this._compact();
  }

  clearBossVolley() {
    for (const orb of this.items) {
      if (orb.active) orb.active = false;
    }
    this._compact();
  }

  _compact() {
    let writeIndex = 0;
    for (let readIndex = 0; readIndex < this.items.length; readIndex += 1) {
      const orb = this.items[readIndex];
      if (!orb.active) continue;
      this.items[writeIndex] = orb;
      writeIndex += 1;
    }
    this.items.length = writeIndex;
  }

  _spawnImpact(orb, color, label) {
    particles.spawnSparks(
      orb.x,
      orb.y,
      label === "SHATTER!" ? 24 : 12,
      color,
      Math.atan2(orb.vy, orb.vx)
    );
    particles.spawnFloorRing(orb.x, orb.y, {
      radius: 8,
      maxRadius: label === "SHATTER!" ? 104 : 64,
      life: 0.42,
      color: color[0],
      lineWidth: label === "SHATTER!" ? 3.5 : 2.5
    });
    particles.spawnCallout(orb.x, orb.y, label, color[0]);
  }

  _deflectFromPlayer(orb, player, boss, engine, inputState) {
    orb.owner = "PLAYER";
    orb.volleyCount += 1;
    orb.speed *= 1.28;

    if (engine.stats) {
      engine.stats.perfectParries += 1;
      engine.stats.maxVolley = Math.max(engine.stats.maxVolley, orb.volleyCount);
    }
    const now = engine.stats?.elapsedTime ?? 0;
    engine.parryStreak = now - (engine.lastParryAt ?? -Infinity) <= 1.4
      ? (engine.parryStreak ?? 0) + 1
      : 1;
    engine.lastParryAt = now;
    audio.playVolley(orb.volleyCount);

    const towardBoss = normalize(boss.x - player.x, boss.y - player.y);
    const movement = inputState?.movement ?? { x: 0, y: 0, magnitude: 0 };
    const steerX = Number.isFinite(movement.x) ? movement.x : 0;
    const steerY = Number.isFinite(movement.y) ? movement.y : 0;
    const aim = normalize(
      towardBoss.x * 0.75 + steerX * 0.25,
      towardBoss.y * 0.75 + steerY * 0.25
    );

    orb.vx = aim.x * orb.speed;
    orb.vy = aim.y * orb.speed;
    player.onParrySuccess();

    engine.hitstopTimer = 0.06;
    engine.impactFlashFrames = 2;
    engine.camera.addTrauma(0.45);
    this._spawnImpact(orb, ["#ffd700", "#ffffff", "#fff5cc"], "VOLLEY x" + orb.volleyCount);
  }

  _bossReturn(orb, player, engine) {
    orb.owner = "BOSS";
    orb.speed *= 1.22;
    audio.playVolley(orb.volleyCount + 1);
    const aim = normalize(player.x - orb.x, player.y - orb.y);
    orb.vx = aim.x * orb.speed;
    orb.vy = aim.y * orb.speed;

    engine.hitstopTimer = 0.05;
    particles.spawnSparks(
      orb.x,
      orb.y,
      13,
      ["#ffffff", "#dcecff"],
      Math.atan2(orb.vy, orb.vx)
    );
    particles.spawnCallout(orb.x, orb.y, "RETURNED!", "#ffffff");
  }

  _shatterBoss(orb, boss, player, engine, combat) {
    orb.active = false;

    audio.playVolley(orb.volleyCount + 2);
    boss.addPosture(65, combat);
    boss.takeDamage(160, player, engine, combat, this);

    engine.hitstopTimer = 0.10;
    engine.impactFlashFrames = 4;
    engine.camera.addTrauma(0.75);
    this._spawnImpact(orb, ["#ffffff", "#ffd700", "#fff5cc"], "SHATTER!");
  }

  update(simDt, player, boss, engine, combat, inputState = {}) {
    const dt = Math.max(0, Number.isFinite(simDt) ? simDt : 0);
    if (dt <= 0) return;

    for (const orb of this.items) {
      if (!orb.active) continue;

      // Keep a short world-space trail for a clean, allocation-bounded glow tail.
      orb.trailClock -= dt;
      if (orb.trailClock <= 0) {
        orb.trail.push({ x: orb.x, y: orb.y, life: 0.18, maxLife: 0.18 });
        if (orb.trail.length > 7) orb.trail.shift();
        orb.trailClock = 0.025;
      }

      for (let i = 0; i < orb.trail.length; i += 1) {
        orb.trail[i].life = Math.max(0, orb.trail[i].life - dt);
      }
      let trailWrite = 0;
      for (let i = 0; i < orb.trail.length; i += 1) {
        if (orb.trail[i].life <= 0) continue;
        orb.trail[trailWrite] = orb.trail[i];
        trailWrite += 1;
      }
      orb.trail.length = trailWrite;

      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;

      if (Math.hypot(orb.x, orb.y) > ARENA_RADIUS + 40) {
        orb.active = false;
        continue;
      }

      if (orb.owner === "BOSS") {
        const playerDistance = Math.hypot(player.x - orb.x, player.y - orb.y);
        if (playerDistance <= player.radius + orb.radius) {
          // Test parry first so a Dash-Parry reflects instead of consuming i-frames.
          if (player.isParrying) {
            this._deflectFromPlayer(orb, player, boss, engine, inputState);
          } else if (player.isInvulnerable) {
            // A dash cleanly passes through and disposes of the colliding orb.
            orb.active = false;
          } else {
            dealProjectileHit(player, orb, engine);
            orb.active = false;
          }
        }
      } else if (orb.owner === "PLAYER") {
        const bossDistance = Math.hypot(boss.x - orb.x, boss.y - orb.y);
        if (bossDistance <= boss.radius + orb.radius) {
          if (orb.volleyCount >= orb.maxVolleys || boss.state === "STAGGERED") {
            this._shatterBoss(orb, boss, player, engine, combat);
          } else {
            this._bossReturn(orb, player, engine);
          }
        }
      }
    }

    this._compact();
  }

  queueRender() {
    for (const orb of this.items) {
      if (!orb.active) continue;

      queueEntity({
        x: orb.x,
        y: orb.y,
        width: orb.radius * 2,
        shadowRadiusX: 20,
        shadowRadiusY: 8,
        draw: (ctx, screenPos, scale) => {
          ctx.save();

          for (const sample of orb.trail) {
            const trailPos = worldToScreen(sample.x, sample.y);
            const alpha = Math.max(0, sample.life / sample.maxLife) * 0.36;
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(trailPos.x, trailPos.y, orb.radius * scale * 0.62, 0, Math.PI * 2);
            ctx.fillStyle = orb.owner === "BOSS" ? "#ff3858" : "#fff5cc";
            ctx.fill();
          }

          ctx.globalAlpha = 1;
          ctx.translate(screenPos.x, screenPos.y);
          ctx.beginPath();
          ctx.arc(0, 0, orb.radius * scale, 0, Math.PI * 2);
          ctx.fillStyle = orb.owner === "BOSS" ? "#ff3455" : "#fff8d8";
          ctx.shadowColor = orb.owner === "BOSS" ? "#ff244a" : "#ffd700";
          ctx.shadowBlur = 18 * scale;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(-orb.radius * scale * 0.25, -orb.radius * scale * 0.28, orb.radius * scale * 0.38, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.shadowBlur = 0;
          ctx.fill();

          ctx.restore();
        }
      });
    }
  }
}

export const projectiles = new ProjectileManager();
