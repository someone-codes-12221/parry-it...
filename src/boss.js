import { ARENA_RADIUS, ISO_SCALE_Y, queueEntity } from "./renderer.js";
import { particles } from "./particles.js";
import { audio } from "./audio.js";

const PATTERNS = ["SLAM", "FLURRY", "CLEAVE", "VOLLEY"];
const STAGGER_DURATION = 3.0;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalize(x, y) {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

function screenAngle(angle) {
  return Math.atan2(Math.sin(angle) * ISO_SCALE_Y, Math.cos(angle));
}

function drawBoss(ctx, screenPos, scale, boss) {
  const activeWindup = boss.state === "WINDUP";
  const activeAttack = boss.state === "ATTACK_ACTIVE";
  const staggered = boss.state === "STAGGERED";
  const phaseTwo = boss.phase >= 2;
  const crimsonWindup = activeWindup && boss.currentPattern === "CLEAVE";
  const bladeColor = phaseTwo || crimsonWindup ? "#ff3457" : "#f4f3ff";
  const glowColor = phaseTwo || crimsonWindup ? "#ff1745" : "#ffffff";
  const pulse = 0.5 + Math.sin(performance.now() * 0.012) * 0.5;
  const facing = screenAngle(boss.facingAngle);

  ctx.save();
  ctx.translate(screenPos.x, screenPos.y);

  // Broad, sharply tapered ink silhouette.
  ctx.beginPath();
  ctx.moveTo(-17 * scale, -8 * scale);
  ctx.lineTo(-39 * scale, -25 * scale);
  ctx.lineTo(-31 * scale, -63 * scale);
  ctx.lineTo(-23 * scale, -91 * scale);
  ctx.lineTo(-13 * scale, -111 * scale);
  ctx.lineTo(13 * scale, -111 * scale);
  ctx.lineTo(23 * scale, -91 * scale);
  ctx.lineTo(31 * scale, -63 * scale);
  ctx.lineTo(39 * scale, -25 * scale);
  ctx.lineTo(17 * scale, -8 * scale);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fillStyle = staggered ? "#29242b" : "#101016";
  ctx.fill();
  ctx.strokeStyle = staggered ? "#ffd700" : "#d0d0dc";
  ctx.lineWidth = Math.max(1, 1.6 * scale);
  ctx.stroke();

  // Jagged shoulder plates and cloak edge.
  ctx.beginPath();
  ctx.moveTo(-34 * scale, -68 * scale);
  ctx.lineTo(-55 * scale, -53 * scale);
  ctx.lineTo(-41 * scale, -38 * scale);
  ctx.lineTo(-24 * scale, -57 * scale);
  ctx.closePath();
  ctx.fillStyle = "#171720";
  ctx.fill();
  ctx.strokeStyle = "rgba(208, 208, 220, 0.75)";
  ctx.lineWidth = Math.max(0.8, scale);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(34 * scale, -68 * scale);
  ctx.lineTo(55 * scale, -53 * scale);
  ctx.lineTo(41 * scale, -38 * scale);
  ctx.lineTo(24 * scale, -57 * scale);
  ctx.closePath();
  ctx.fillStyle = "#171720";
  ctx.fill();
  ctx.stroke();

  // Helmet / face plate.
  ctx.beginPath();
  ctx.moveTo(-15 * scale, -93 * scale);
  ctx.lineTo(-10 * scale, -116 * scale);
  ctx.lineTo(0, -123 * scale);
  ctx.lineTo(10 * scale, -116 * scale);
  ctx.lineTo(15 * scale, -93 * scale);
  ctx.lineTo(0, -82 * scale);
  ctx.closePath();
  ctx.fillStyle = "#08080d";
  ctx.fill();
  ctx.strokeStyle = "#777887";
  ctx.lineWidth = Math.max(0.7, scale);
  ctx.stroke();

  // Two narrow, always-readable eye slits.
  ctx.shadowColor = phaseTwo ? "#ff1745" : "#ffffff";
  ctx.shadowBlur = (staggered ? 5 : 13 + pulse * 4) * scale;
  ctx.fillStyle = phaseTwo ? "#ff1745" : "#ffffff";
  ctx.fillRect(-10 * scale, -105 * scale, 7 * scale, 2.5 * scale);
  ctx.fillRect(3 * scale, -105 * scale, 7 * scale, 2.5 * scale);
  ctx.shadowBlur = 0;

  // Massive executioner's greatsword. The raised angle is distinct during wind-up.
  const swordAngle = facing + (activeWindup ? -0.62 : activeAttack ? 0.35 : -0.18);
  ctx.save();
  ctx.translate(25 * scale, -70 * scale);
  ctx.rotate(swordAngle + Math.PI * 0.5);

  ctx.beginPath();
  ctx.moveTo(-8 * scale, 20 * scale);
  ctx.lineTo(-6 * scale, -71 * scale);
  ctx.lineTo(0, -111 * scale);
  ctx.lineTo(6 * scale, -71 * scale);
  ctx.lineTo(8 * scale, 20 * scale);
  ctx.closePath();
  ctx.fillStyle = phaseTwo ? "#241019" : "#272832";
  ctx.fill();
  ctx.strokeStyle = bladeColor;
  ctx.lineWidth = Math.max(1, 1.3 * scale);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, -105 * scale);
  ctx.lineTo(0, 14 * scale);
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = Math.max(1, activeWindup ? 3.2 * scale : 1.5 * scale);
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = (activeWindup ? 22 : activeAttack ? 15 : 5) * scale;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-17 * scale, 15 * scale);
  ctx.lineTo(17 * scale, 15 * scale);
  ctx.strokeStyle = "#b8b8c6";
  ctx.lineWidth = Math.max(2, 4 * scale);
  ctx.shadowBlur = 0;
  ctx.stroke();

  if (activeWindup || activeAttack) {
    ctx.beginPath();
    ctx.arc(0, -106 * scale, (activeWindup ? 8 : 5) * scale, 0, Math.PI * 2);
    ctx.fillStyle = glowColor;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 18 * scale;
    ctx.fill();
  }

  ctx.restore();

  if (activeWindup && boss.currentPattern === "VOLLEY") {
    ctx.save();
    ctx.translate(screenPos.x - 31 * scale, screenPos.y - 73 * scale);
    ctx.beginPath();
    ctx.arc(0, 0, 9 * scale, 0, Math.PI * 2);
    ctx.fillStyle = phaseTwo ? "#ff3154" : "#fff5cc";
    ctx.shadowColor = phaseTwo ? "#ff1745" : "#ffffff";
    ctx.shadowBlur = 22 * scale;
    ctx.fill();
    ctx.restore();
  }

  if (staggered) {
    ctx.beginPath();
    ctx.ellipse(0, -58 * scale, 48 * scale, 74 * scale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 215, 0, 0.30)";
    ctx.lineWidth = 2 * scale;
    ctx.stroke();
  }

  ctx.restore();
}

export class Boss {
  constructor() {
    this.x = 0;
    this.y = -90;
    this.radius = 28;
    this.hp = 4;
    this.maxHp = 4;
    this.posture = 0;
    this.maxPosture = 100;
    this.phase = 1;
    this.facingAngle = Math.PI / 2;

    this.state = "IDLE_STALK";
    this.stateTimer = 0.78;
    this.currentPattern = null;
    this.comboStep = 0;
    this.volleyWait = false;
    this.orbitDirection = 1;

    this.patternBag = [];
    this.recentPatterns = [];
    this.lungeDirection = { x: 0, y: 1 };
  }

  reset() {
    this.x = 0;
    this.y = -90;
    this.radius = 28;
    this.hp = 4;
    this.maxHp = 4;
    this.posture = 0;
    this.maxPosture = 100;
    this.phase = 1;
    this.facingAngle = Math.PI / 2;
    this.state = "IDLE_STALK";
    this.stateTimer = 0.78;
    this.currentPattern = null;
    this.comboStep = 0;
    this.volleyWait = false;
    this.orbitDirection = 1;
    this.patternBag.length = 0;
    this.recentPatterns.length = 0;
    this.lungeDirection = { x: 0, y: 1 };
  }

  setState(state, duration = 0) {
    this.state = state;
    this.stateTimer = Math.max(0, duration);
  }

  _timerScale() {
    return this.phase >= 2 ? 0.8 : 1;
  }

  _moveWithCollisions(dx, dy, pillars = []) {
    this.x += dx;
    this.y += dy;

    for (let pass = 0; pass < 3; pass += 1) {
      for (const pillar of pillars) {
        const minDistance = this.radius + (pillar.radius ?? 22);
        let ox = this.x - pillar.x;
        let oy = this.y - pillar.y;
        let distance = Math.hypot(ox, oy);

        if (distance >= minDistance) continue;
        if (distance < 0.0001) {
          ox = 1;
          oy = 0;
          distance = 1;
        }

        this.x += (ox / distance) * (minDistance - distance);
        this.y += (oy / distance) * (minDistance - distance);
      }
    }

    const limit = ARENA_RADIUS - this.radius;
    const distance = Math.hypot(this.x, this.y);
    if (distance > limit) {
      const ratio = limit / distance;
      this.x *= ratio;
      this.y *= ratio;
    }
  }

  _updateFacing(player, dt) {
    const target = Math.atan2(player.y - this.y, player.x - this.x);
    let difference = target - this.facingAngle;
    while (difference > Math.PI) difference -= Math.PI * 2;
    while (difference < -Math.PI) difference += Math.PI * 2;
    this.facingAngle += difference * (1 - Math.exp(-9 * dt));
  }

  _stalk(dt, player, pillars) {
    const toPlayer = normalize(player.x - this.x, player.y - this.y);
    const tangent = { x: -toPlayer.y * this.orbitDirection, y: toPlayer.x * this.orbitDirection };
    const approach = Math.hypot(player.x - this.x, player.y - this.y) > 128 ? 0.78 : 0.28;
    const movement = normalize(
      toPlayer.x * approach + tangent.x * (1 - approach),
      toPlayer.y * approach + tangent.y * (1 - approach)
    );
    const speed = this.phase >= 2 ? 120 : 95;

    this._moveWithCollisions(movement.x * speed * dt, movement.y * speed * dt, pillars);
    this._updateFacing(player, dt);
  }

  _choosePattern() {
    if (this.patternBag.length === 0) {
      const candidates = PATTERNS.filter(
        (pattern) => !this.recentPatterns.slice(-2).includes(pattern)
      );
      const bag = candidates.length > 0 ? candidates : [...PATTERNS];

      for (let i = bag.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }

      if (this.recentPatterns.length > 0 && bag[0] === this.recentPatterns[this.recentPatterns.length - 1]) {
        const swapIndex = bag.findIndex((pattern) => pattern !== bag[0]);
        if (swapIndex > 0) [bag[0], bag[swapIndex]] = [bag[swapIndex], bag[0]];
      }
      this.patternBag = bag;
    }

    const pattern = this.patternBag.shift();
    this.recentPatterns.push(pattern);
    if (this.recentPatterns.length > 3) this.recentPatterns.shift();
    return pattern;
  }

  _queueAttack(combat, values) {
    combat.spawnAttack({
      x: this.x,
      y: this.y,
      source: this,
      timer: 0,
      hitResolved: false,
      activeDuration: 0.12,
      ...values
    });
  }

  _startFlurryBeat(player, combat, delay, state = "WINDUP") {
    this._updateFacing(player, 0.016);
    this.lungeDirection = normalize(player.x - this.x, player.y - this.y);
    this._queueAttack(combat, {
      shape: "ARC",
      type: "PARRYABLE",
      radius: 145,
      angle: this.facingAngle,
      arcWidth: 1.5,
      telegraphDuration: delay,
      activeDuration: 0.12
    });
    this.setState(state, delay);
  }

  _beginPattern(player, combat, projectiles) {
    this.currentPattern = this._choosePattern();
    this.comboStep = 0;
    const scale = this._timerScale();

    if (this.currentPattern === "SLAM") {
      const windup = (this.phase >= 2 ? 0.80 : 0.95) * scale;
      this._queueAttack(combat, {
        shape: "CIRCLE",
        type: "PARRYABLE",
        radius: 165,
        telegraphDuration: windup,
        activeDuration: 0.12
      });
      this.setState("WINDUP", windup);
      return;
    }

    if (this.currentPattern === "FLURRY") {
      this._startFlurryBeat(player, combat, 0.55 * scale, "WINDUP");
      return;
    }

    if (this.currentPattern === "CLEAVE") {
      this._updateFacing(player, 0.016);
      const windup = 0.75 * scale;
      this._queueAttack(combat, {
        shape: "ARC",
        type: "UNPARRYABLE",
        radius: 175,
        angle: this.facingAngle,
        arcWidth: 1.9,
        telegraphDuration: windup,
        activeDuration: 0.14
      });
      this.lungeDirection = normalize(player.x - this.x, player.y - this.y);
      this.setState("WINDUP", windup);
      return;
    }

    // Dead Man's Volley: retreat, charge, launch, then wait for the live orb.
    const windup = 0.65 * scale;
    this.setState("WINDUP", windup);
    this.volleyWait = false;
  }

  _finishAction() {
    this.volleyWait = false;
    this.orbitDirection *= -1;
    this.currentPattern = null;
    this.setState("IDLE_STALK", 0.36);
  }

  _beginPhaseTransition(player, engine, combat, projectiles) {
    if (this.phase >= 2 || this.state === "DEFEATED") return;

    this.phase = 2;
    this.setState("PHASE_TRANSITION", 1.2);
    this.currentPattern = null;
    this.volleyWait = false;
    combat.clearAttacksFor(this);
    projectiles.setMaxVolleys(5);
    engine.lightsOut = true;
    audio.playPhaseTwo();
    engine.hitstopTimer = 0.08;
    engine.impactFlashFrames = 3;
    engine.camera.addTrauma(0.7);

    let away = normalize(player.x - this.x, player.y - this.y);
    if (Math.hypot(player.x - this.x, player.y - this.y) < 0.001) {
      away = { x: 0, y: 1 };
    }
    player._moveWithCollisions(away.x * 42, away.y * 42, []);

    particles.spawnCallout(this.x, this.y, "PHASE II", "#ff4b66");
    particles.spawnFloorRing(this.x, this.y, {
      radius: 24,
      maxRadius: 205,
      life: 0.75,
      color: "#ff3457",
      lineWidth: 4,
      fill: true
    });
  }

  addPosture(amount, combat) {
    if (this.state === "DEFEATED" || this.state === "STAGGERED") return false;
    this.posture = clamp(this.posture + amount, 0, this.maxPosture);

    if (this.posture >= this.maxPosture) {
      this.setState("STAGGERED", STAGGER_DURATION);
      audio.playPostureBreak();
      this.currentPattern = null;
      this.volleyWait = false;
      combat?.clearAttacksFor(this);
      particles.spawnCallout(this.x, this.y, "BREAK!", "#ffd700");
      particles.spawnFloorRing(this.x, this.y, {
        radius: 22,
        maxRadius: 132,
        life: 0.65,
        color: "#ffd700",
        lineWidth: 4,
        fill: true
      });
      return true;
    }

    return false;
  }

  takeDamage(amount, player, engine, combat, projectiles) {
    if (this.state === "DEFEATED") return;

    this.hp = clamp(this.hp - amount, 0, this.maxHp);
    if (this.hp <= 0) {
      this.currentPattern = null;
      this.volleyWait = false;
      this.setState("DEFEATED");
      combat?.clearAttacksFor(this);
      projectiles?.clearAll();
      particles.spawnCallout(this.x, this.y, "DEFEATED", "#ffffff");
      particles.spawnFloorRing(this.x, this.y, {
        radius: 28,
        maxRadius: 180,
        life: 0.8,
        color: "#ffffff",
        lineWidth: 4
      });
      return;
    }

    if (this.phase === 1 && this.hp <= 2) {
      this._beginPhaseTransition(player, engine, combat, projectiles);
    }
  }

  takeFinisherHit(player, engine, combat, projectiles) {
    if (this.state !== "STAGGERED") return false;

    this.posture = 0;
    this.stateTimer = 0;
    this.takeDamage(1, player, engine, combat, projectiles);

    if (this.state !== "DEFEATED" && this.state !== "PHASE_TRANSITION") {
      this.setState("IDLE_STALK", 0.48);
    }
    return true;
  }

  update(dt, player, combat, projectiles, engine, pillars) {
    const simDt = Math.max(0, Number.isFinite(dt) ? dt : 0);
    if (simDt <= 0 || this.state === "DEFEATED") return;

    if (this.phase === 1 && this.hp <= 2 && this.state !== "PHASE_TRANSITION") {
      this._beginPhaseTransition(player, engine, combat, projectiles);
      return;
    }

    switch (this.state) {
      case "IDLE_STALK": {
        this._stalk(simDt, player, pillars);
        this.stateTimer = Math.max(0, this.stateTimer - simDt);
        if (this.stateTimer <= 0) {
          this._beginPattern(player, combat, projectiles);
        }
        break;
      }

      case "WINDUP": {
        if (this.currentPattern === "VOLLEY") {
          const away = normalize(this.x - player.x, this.y - player.y);
          this._moveWithCollisions(away.x * 36 * simDt, away.y * 36 * simDt, pillars);
          this._updateFacing(player, simDt);
        }

        this.stateTimer = Math.max(0, this.stateTimer - simDt);
        if (this.stateTimer <= 0) {
          if (this.currentPattern === "VOLLEY") {
            projectiles.spawnBossOrb(this, player);
            this.volleyWait = true;
            this.setState("RECOVERY", 5.0);
          } else {
            this.setState("ATTACK_ACTIVE", this.currentPattern === "CLEAVE" ? 0.14 : 0.12);
          }
        }
        break;
      }

      case "ATTACK_ACTIVE": {
        if (this.currentPattern === "CLEAVE") {
          this._moveWithCollisions(
            this.lungeDirection.x * 205 * simDt,
            this.lungeDirection.y * 205 * simDt,
            pillars
          );
        } else if (this.currentPattern === "FLURRY") {
          this._moveWithCollisions(
            this.lungeDirection.x * 38 * simDt,
            this.lungeDirection.y * 38 * simDt,
            pillars
          );
        }

        this.stateTimer = Math.max(0, this.stateTimer - simDt);
        if (this.stateTimer <= 0) {
          if (this.currentPattern === "FLURRY" && this.comboStep < 2) {
            this.comboStep += 1;
            const delay = (this.comboStep === 1 ? 0.48 : 0.22) * this._timerScale();
            this.lungeDirection = normalize(player.x - this.x, player.y - this.y);
            this._startFlurryBeat(player, combat, delay, "RECOVERY");
          } else {
            this.setState("RECOVERY", 0.48 * this._timerScale());
          }
        }
        break;
      }

      case "RECOVERY": {
        if (this.volleyWait) {
          this.stateTimer = Math.max(0, this.stateTimer - simDt);
          if (!projectiles.hasActiveProjectiles() || this.stateTimer <= 0) {
            if (this.stateTimer <= 0) projectiles.clearBossVolley();
            this._finishAction();
          }
          break;
        }

        this.stateTimer = Math.max(0, this.stateTimer - simDt);
        if (this.stateTimer <= 0) {
          if (this.currentPattern === "FLURRY" && this.comboStep < 2) {
            this.setState("ATTACK_ACTIVE", 0.12);
          } else {
            this._finishAction();
          }
        }
        break;
      }

      case "STAGGERED": {
        this.stateTimer = Math.max(0, this.stateTimer - simDt);
        if (this.stateTimer <= 0) {
          this.posture = 0;
          this.setState("IDLE_STALK", 0.42);
        }
        break;
      }

      case "PHASE_TRANSITION": {
        this.stateTimer = Math.max(0, this.stateTimer - simDt);
        if (this.stateTimer <= 0) {
          this.setState("IDLE_STALK", 0.55);
        }
        break;
      }

      case "DEFEATED":
      default:
        break;
    }
  }

  queueRender() {
    queueEntity({
      x: this.x,
      y: this.y,
      width: 92,
      shadowRadiusX: 56,
      shadowRadiusY: 18,
      draw: (ctx, screenPos, scale) => drawBoss(ctx, screenPos, scale, this)
    });
  }
}
