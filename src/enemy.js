import { WORLD_W, WORLD_H } from "./player.js";

const TAU = Math.PI * 2;
const SHIELD_HALF_ARC = (130 * Math.PI / 180) * 0.5;
const SPAWN_TELEGRAPH = 0.70;
const MAX_BULLETS = 48;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function angleDelta(from, to) {
  return ((to - from + Math.PI * 3) % TAU) - Math.PI;
}

function distanceSquared(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function closestPointOnSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq > 1e-8
    ? clamp(((px - ax) * dx + (py - ay) * dy) / lengthSq, 0, 1)
    : 0;

  return { x: ax + dx * t, y: ay + dy * t };
}

export class EnemyManager {
  constructor(engine, particles, hooks = {}) {
    this.engine = engine;
    this.particles = particles;
    this.onEnemyKilled = hooks.onEnemyKilled || (() => {});
    this.onPlayerDamaged = hooks.onPlayerDamaged || (() => {});
    this.onWaveClear = hooks.onWaveClear || (() => {});

    this.enemies = [];
    this.bullets = [];
    this.spawns = [];
    this.wave = 1;
    this.nextEnemyId = 1;
    this.waveClearTimer = 0;
    this.waveClearShown = false;
  }

  reset(player) {
    this.enemies.length = 0;
    this.bullets.length = 0;
    this.spawns.length = 0;
    this.nextEnemyId = 1;
    this.waveClearTimer = 0;
    this.waveClearShown = false;
    this.startWave(1, player);
  }

  typesForWave(wave) {
    if (wave === 1) return ["CHASER", "CHASER", "CHASER", "CHASER"];
    if (wave === 2) {
      return ["CHASER", "CHASER", "CHASER", "CHASER", "SHOOTER", "SHOOTER"];
    }
    if (wave === 3) {
      return ["CHASER", "CHASER", "CHASER", "SHOOTER", "SHOOTER", "SHIELD", "SHIELD"];
    }

    const total = Math.min(14, 5 + wave * 2);
    const chasers = Math.round(total * 0.46);
    const shooters = Math.round(total * 0.31);
    const shields = total - chasers - shooters;
    const types = [];

    for (let i = 0; i < chasers; i += 1) types.push("CHASER");
    for (let i = 0; i < shooters; i += 1) types.push("SHOOTER");
    for (let i = 0; i < shields; i += 1) types.push("SHIELD");

    return types;
  }

  chooseSpawnPoint(player, reserved) {
    const minDistanceSq = 110 * 110;
    const minSpacingSq = 54 * 54;
    let candidate = null;

    for (let attempt = 0; attempt < 90; attempt += 1) {
      const x = 34 + Math.random() * (WORLD_W - 68);
      const y = 38 + Math.random() * (WORLD_H - 76);

      // Keep spawn telegraphs out of the fixed HUD corners.
      const overlapsTopLeftHud = x < 150 && y < 112;
      const overlapsTopRightHud = x > WORLD_W - 112 && y < 72;
      if (overlapsTopLeftHud || overlapsTopRightHud) continue;
      if (distanceSquared(x, y, player.x, player.y) < minDistanceSq) continue;

      let spaced = true;
      for (const point of reserved) {
        if (distanceSquared(x, y, point.x, point.y) < minSpacingSq) {
          spaced = false;
          break;
        }
      }
      if (spaced) {
        candidate = { x, y };
        break;
      }
    }

    if (candidate) return candidate;

    // Fallback points must obey the same HUD exclusion as random candidates.
    const fallback = [
      { x: 35, y: 180 },
      { x: WORLD_W - 35, y: 180 },
      { x: 35, y: WORLD_H - 42 },
      { x: WORLD_W - 35, y: WORLD_H - 42 },
      { x: WORLD_W / 2, y: 45 },
      { x: WORLD_W / 2, y: WORLD_H - 45 },
      { x: 225, y: 210 },
      { x: 225, y: 690 }
    ].filter((point) => (
      !(point.x < 150 && point.y < 112) &&
      !(point.x > WORLD_W - 112 && point.y < 72)
    ));

    let best = fallback[0];
    let bestScore = -Infinity;
    for (const point of fallback) {
      const playerDistance = distanceSquared(point.x, point.y, player.x, player.y);
      let nearestReserved = Infinity;
      for (const reservedPoint of reserved) {
        nearestReserved = Math.min(
          nearestReserved,
          distanceSquared(point.x, point.y, reservedPoint.x, reservedPoint.y)
        );
      }
      const spacingScore = reserved.length === 0 ? 1e9 : nearestReserved;
      const score = Math.min(playerDistance, minDistanceSq * 4) + Math.min(spacingScore, minSpacingSq * 4);
      if (score > bestScore) {
        best = point;
        bestScore = score;
      }
    }
    return { x: best.x, y: best.y };
  }

  startWave(wave, player) {
    this.wave = wave;
    this.engine.currentWave = wave;
    this.engine.flickCombo = 0;
    this.enemies.length = 0;
    this.bullets.length = 0;
    this.spawns.length = 0;
    this.waveClearTimer = 0;
    this.waveClearShown = false;

    const reserved = [];
    for (const type of this.typesForWave(wave)) {
      const point = this.chooseSpawnPoint(player, reserved);
      reserved.push(point);
      this.spawns.push({
        x: point.x,
        y: point.y,
        type,
        timer: SPAWN_TELEGRAPH,
        duration: SPAWN_TELEGRAPH
      });
    }
  }

  spawnEnemy(spawn, player) {
    const angleToPlayer = Math.atan2(player.y - spawn.y, player.x - spawn.x);
    const common = {
      id: this.nextEnemyId++,
      type: spawn.type,
      x: spawn.x,
      y: spawn.y,
      angle: angleToPlayer,
      hp: 1,
      radius: 15
    };

    if (spawn.type === "SHOOTER") {
      const cadence = Math.max(1.35, 2.5 - (this.wave - 1) * 0.075);
      this.enemies.push({
        ...common,
        radius: 16,
        shotCooldown: 0.65 + Math.random() * 0.55,
        aimRemaining: 0,
        aimAngle: angleToPlayer,
        fireInterval: cadence
      });
    } else if (spawn.type === "SHIELD") {
      this.enemies.push({
        ...common,
        radius: 19,
        turnSpeed: 1.8
      });
    } else {
      this.enemies.push({
        ...common,
        radius: 15,
        speed: 92
      });
    }
  }

  update(simDt, player) {
    if (!Number.isFinite(simDt) || simDt <= 0) return;

    for (let i = this.spawns.length - 1; i >= 0; i -= 1) {
      const spawn = this.spawns[i];
      spawn.timer -= simDt;
      if (spawn.timer <= 0) {
        this.spawnEnemy(spawn, player);
        this.spawns.splice(i, 1);
      }
    }

    for (const enemy of this.enemies) {
      this.updateEnemy(enemy, player, simDt);
    }

    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const bullet = this.bullets[i];
      bullet.prevX = bullet.x;
      bullet.prevY = bullet.y;
      bullet.x += bullet.vx * simDt;
      bullet.y += bullet.vy * simDt;

      if (
        bullet.x < bullet.radius ||
        bullet.x > WORLD_W - bullet.radius ||
        bullet.y < bullet.radius ||
        bullet.y > WORLD_H - bullet.radius
      ) {
        this.bullets.splice(i, 1);
      }
    }

    if (this.waveClearShown) {
      this.waveClearTimer = Math.max(0, this.waveClearTimer - simDt);
      if (this.waveClearTimer <= 0) {
        this.startWave(this.wave + 1, player);
      }
    } else if (this.enemies.length === 0 && this.spawns.length === 0) {
      this.waveClearShown = true;
      this.waveClearTimer = 1.3;
      this.bullets.length = 0;
      this.onWaveClear(this.wave);
    }
  }

  updateEnemy(enemy, player, dt) {
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const distance = Math.hypot(dx, dy) || 1;
    const targetAngle = Math.atan2(dy, dx);

    if (enemy.type === "CHASER") {
      enemy.angle = targetAngle;
      enemy.x += (dx / distance) * enemy.speed * dt;
      enemy.y += (dy / distance) * enemy.speed * dt;
      enemy.x = clamp(enemy.x, enemy.radius, WORLD_W - enemy.radius);
      enemy.y = clamp(enemy.y, enemy.radius, WORLD_H - enemy.radius);
      return;
    }

    if (enemy.type === "SHOOTER") {
      enemy.angle = targetAngle;

      if (distance < 190) {
        enemy.x -= (dx / distance) * 72 * dt;
        enemy.y -= (dy / distance) * 72 * dt;
      } else if (distance > 280) {
        enemy.x += (dx / distance) * 62 * dt;
        enemy.y += (dy / distance) * 62 * dt;
      }

      enemy.x = clamp(enemy.x, enemy.radius + 8, WORLD_W - enemy.radius - 8);
      enemy.y = clamp(enemy.y, enemy.radius + 8, WORLD_H - enemy.radius - 8);

      if (enemy.aimRemaining > 0) {
        enemy.aimRemaining -= dt;
        if (enemy.aimRemaining <= 0) {
          this.fireBullet(enemy);
          enemy.shotCooldown = enemy.fireInterval;
        }
      } else {
        enemy.shotCooldown -= dt;
        if (enemy.shotCooldown <= 0) {
          enemy.aimAngle = targetAngle;
          enemy.aimRemaining = 0.55;
        }
      }
      return;
    }

    if (enemy.type === "SHIELD") {
      const delta = angleDelta(enemy.angle, targetAngle);
      enemy.angle += clamp(delta, -enemy.turnSpeed * dt, enemy.turnSpeed * dt);
    }
  }

  fireBullet(enemy) {
    const speed = 235;
    const bullet = {
      x: enemy.x + Math.cos(enemy.aimAngle) * (enemy.radius + 5),
      y: enemy.y + Math.sin(enemy.aimAngle) * (enemy.radius + 5),
      prevX: enemy.x + Math.cos(enemy.aimAngle) * (enemy.radius + 5),
      prevY: enemy.y + Math.sin(enemy.aimAngle) * (enemy.radius + 5),
      vx: Math.cos(enemy.aimAngle) * speed,
      vy: Math.sin(enemy.aimAngle) * speed,
      radius: 6
    };

    if (this.bullets.length >= MAX_BULLETS) this.bullets.shift();
    this.bullets.push(bullet);
  }

  handleDashSegment(player, ax, ay, bx, by) {
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      if (player.hitIds.has(enemy.id)) continue;

      const closest = closestPointOnSegment(enemy.x, enemy.y, ax, ay, bx, by);
      const hitRadius = player.radius + enemy.radius + 4;
      if (distanceSquared(closest.x, closest.y, enemy.x, enemy.y) >= hitRadius * hitRadius) {
        continue;
      }

      player.hitIds.add(enemy.id);

      if (enemy.type === "SHIELD") {
        let nx = closest.x - enemy.x;
        let ny = closest.y - enemy.y;
        let normalLength = Math.hypot(nx, ny);

        if (normalLength < 1e-6) {
          nx = player.x - enemy.x;
          ny = player.y - enemy.y;
          normalLength = Math.hypot(nx, ny) || 1;
        }

        nx /= normalLength;
        ny /= normalLength;
        const approachAngle = Math.atan2(ny, nx);
        const frontProtected = Math.abs(angleDelta(enemy.angle, approachAngle)) <= SHIELD_HALF_ARC;

        if (frontProtected) {
          const velocityDot = player.vx * nx + player.vy * ny;
          player.vx -= 2 * velocityDot * nx;
          player.vy -= 2 * velocityDot * ny;
          player.x = enemy.x + nx * (player.radius + enemy.radius + 2);
          player.y = enemy.y + ny * (player.radius + enemy.radius + 2);

          this.engine.camera.addTrauma(0.16);
          this.particles.sparkBurst(player.x, player.y, "amber", 9);
          this.particles.callout(enemy.x, enemy.y - enemy.radius - 12, "BLOCKED", "amber");
          return true;
        }

        this.killEnemy(enemy, player, { flank: true });
        return false;
      }

      this.particles.sparkBurst(closest.x, closest.y, "cyan", 6);
      this.killEnemy(enemy, player, { flank: false });
    }

    return false;
  }

  killEnemy(enemy, player, details = {}) {
    const index = this.enemies.findIndex((item) => item.id === enemy.id);
    if (index < 0) return;
    this.enemies.splice(index, 1);
    this.onEnemyKilled(enemy, player, details);
  }

  damagePlayer(player, sourceX, sourceY) {
    if (!player.takeDamage(sourceX, sourceY)) return false;

    this.bullets = this.bullets.filter((bullet) =>
      distanceSquared(bullet.x, bullet.y, player.x, player.y) > 65 * 65
    );
    this.engine.camera.addTrauma(0.65);
    this.engine.damageFlashFrames = 3;
    this.particles.sparkBurst(player.x, player.y, "crimson", 10);
    this.onPlayerDamaged(player, sourceX, sourceY);
    return true;
  }

  resolvePlayerContacts(player) {
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const bullet = this.bullets[i];
      const hitRadius = player.radius + bullet.radius;
      const relativeStartX = (bullet.prevX ?? bullet.x) - player.prevX;
      const relativeStartY = (bullet.prevY ?? bullet.y) - player.prevY;
      const relativeEndX = bullet.x - player.x;
      const relativeEndY = bullet.y - player.y;
      const nearest = closestPointOnSegment(
        0, 0,
        relativeStartX, relativeStartY,
        relativeEndX, relativeEndY
      );
      if (nearest.x * nearest.x + nearest.y * nearest.y >= hitRadius * hitRadius) {
        continue;
      }

      this.bullets.splice(i, 1);
      this.damagePlayer(player, bullet.x, bullet.y);
      if (player.hp <= 0 || player.hurtInvulnTimer > 0) break;
    }

    if (player.isDashing || player.hurtInvulnTimer > 0 || player.hp <= 0) return;

    for (const enemy of this.enemies) {
      const hitRadius = player.radius + enemy.radius;
      const nearest = closestPointOnSegment(
        enemy.x, enemy.y,
        player.prevX, player.prevY,
        player.x, player.y
      );
      if (distanceSquared(nearest.x, nearest.y, enemy.x, enemy.y) < hitRadius * hitRadius) {
        this.damagePlayer(player, enemy.x, enemy.y);
        break;
      }
    }
  }
}
