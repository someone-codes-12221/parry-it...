export const WORLD_W = 450;
export const WORLD_H = 800;

const EPSILON = 1e-7;
const MAX_TRAIL_POINTS = 24;
const DASH_SPEED = 1350;
const MAX_SUBSTEP_RATIO = 0.45;

export class Player {
  constructor(engine) {
    this.engine = engine;
    this.onWallBounce = () => {};
    this.onDashSegment = () => false;
    this.reset();
  }

  reset() {
    this.x = WORLD_W / 2;
    this.y = WORLD_H * 0.65;
    this.prevX = this.x;
    this.prevY = this.y;
    this.radius = 14;

    this.vx = 0;
    this.vy = 0;

    this.maxBounces = 2;
    this.bouncesLeft = 0;
    this.isDashing = false;
    this.dashDistanceLeft = 0;

    this.hp = 3;
    this.maxHp = 3;
    this.hurtInvulnTimer = 0;
    this.hitIds = new Set();

    this.trail = [];
    this.angle = -Math.PI / 2;
  }

  computeBouncePath(startX, startY, dirX, dirY, maxDist = 620, maxBounces = this.maxBounces) {
    const points = [{ x: startX, y: startY }];
    const directionLength = Math.hypot(dirX, dirY);

    if (directionLength < EPSILON || !Number.isFinite(maxDist) || maxDist <= 0) {
      return points;
    }

    let x = startX;
    let y = startY;
    let dx = dirX / directionLength;
    let dy = dirY / directionLength;
    let distanceLeft = maxDist;
    let bounceCount = 0;

    const minX = this.radius;
    const maxX = WORLD_W - this.radius;
    const minY = this.radius;
    const maxY = WORLD_H - this.radius;
    const bounceLimit = Math.max(0, Math.floor(maxBounces));

    while (distanceLeft > EPSILON) {
      let hitDistanceX = Infinity;
      let hitDistanceY = Infinity;

      if (dx > EPSILON) hitDistanceX = (maxX - x) / dx;
      else if (dx < -EPSILON) hitDistanceX = (minX - x) / dx;

      if (dy > EPSILON) hitDistanceY = (maxY - y) / dy;
      else if (dy < -EPSILON) hitDistanceY = (minY - y) / dy;

      hitDistanceX = Math.max(0, hitDistanceX);
      hitDistanceY = Math.max(0, hitDistanceY);
      const wallDistance = Math.min(hitDistanceX, hitDistanceY);

      if (!Number.isFinite(wallDistance) || wallDistance >= distanceLeft - EPSILON) {
        x += dx * distanceLeft;
        y += dy * distanceLeft;
        points.push({ x, y });
        break;
      }

      x += dx * wallDistance;
      y += dy * wallDistance;
      distanceLeft -= wallDistance;

      const hitX = Math.abs(hitDistanceX - wallDistance) <= 1e-5;
      const hitY = Math.abs(hitDistanceY - wallDistance) <= 1e-5;

      x = Math.min(maxX, Math.max(minX, x));
      y = Math.min(maxY, Math.max(minY, y));
      points.push({ x, y });

      if (bounceCount >= bounceLimit) break;
      if (hitX) dx *= -1;
      if (hitY) dy *= -1;
      bounceCount += 1;
    }

    return points;
  }

  launch(direction, power = 0) {
    const directionLength = Math.hypot(direction?.x ?? 0, direction?.y ?? 0);
    if (directionLength < EPSILON) return false;

    const dirX = direction.x / directionLength;
    const dirY = direction.y / directionLength;
    const safePower = Math.min(1, Math.max(0, Number(power) || 0));

    this.vx = dirX * DASH_SPEED;
    this.vy = dirY * DASH_SPEED;
    this.angle = Math.atan2(dirY, dirX);

    this.isDashing = true;
    this.bouncesLeft = this.maxBounces;
    this.dashDistanceLeft = 420 + safePower * 240;
    this.hitIds.clear();
    return true;
  }

  takeDamage(fromX, fromY) {
    if (this.hurtInvulnTimer > 0 || this.hp <= 0) return false;

    let nx = this.x - fromX;
    let ny = this.y - fromY;
    let length = Math.hypot(nx, ny);

    if (length < EPSILON) {
      const speed = Math.hypot(this.vx, this.vy) || 1;
      nx = -this.vx / speed;
      ny = -this.vy / speed;
      length = 1;
    }

    nx /= length;
    ny /= length;

    this.hp = Math.max(0, this.hp - 1);
    this.hurtInvulnTimer = 1.0;

    this.vx += nx * 150;
    this.vy += ny * 150;

    if (this.isDashing) {
      const speed = Math.hypot(this.vx, this.vy) || 1;
      this.vx = (this.vx / speed) * DASH_SPEED;
      this.vy = (this.vy / speed) * DASH_SPEED;
    }

    return true;
  }

  addTrailPoint() {
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > MAX_TRAIL_POINTS) {
      this.trail.splice(0, this.trail.length - MAX_TRAIL_POINTS);
    }
  }

  finishDash() {
    if (!this.isDashing) return;
    this.isDashing = false;
    this.vx *= 0.52;
    this.vy *= 0.52;
  }

  notifyWallBounce(x, y, normalX, normalY) {
    this.hitIds.clear();
    this.onWallBounce(x, y, normalX, normalY);
  }

  update(simDt) {
    if (!Number.isFinite(simDt) || simDt <= 0) return;

    this.prevX = this.x;
    this.prevY = this.y;
    this.hurtInvulnTimer = Math.max(0, this.hurtInvulnTimer - simDt);

    if (this.isDashing) this.updateDash(simDt);
    else this.updateGlide(simDt);

    const speed = Math.hypot(this.vx, this.vy);
    if (speed > 8) this.angle = Math.atan2(this.vy, this.vx);
    if (this.isDashing || speed > 22) this.addTrailPoint();
  }

  updateDash(simDt) {
    if (this.dashDistanceLeft <= EPSILON || this.bouncesLeft < 0) {
      this.finishDash();
      this.updateGlide(simDt);
      return;
    }

    let frameDistanceLeft = DASH_SPEED * simDt;
    const maxSubstep = this.radius * MAX_SUBSTEP_RATIO;
    const minX = this.radius;
    const maxX = WORLD_W - this.radius;
    const minY = this.radius;
    const maxY = WORLD_H - this.radius;

    while (frameDistanceLeft > EPSILON && this.isDashing) {
      if (this.dashDistanceLeft <= EPSILON || this.bouncesLeft < 0) {
        this.finishDash();
        break;
      }

      let substepLeft = Math.min(
        frameDistanceLeft,
        maxSubstep,
        this.dashDistanceLeft
      );

      while (substepLeft > EPSILON && this.isDashing) {
        const speed = Math.hypot(this.vx, this.vy);
        if (speed < EPSILON) {
          this.finishDash();
          break;
        }

        const dirX = this.vx / speed;
        const dirY = this.vy / speed;

        let hitDistanceX = Infinity;
        let hitDistanceY = Infinity;

        if (dirX > EPSILON) hitDistanceX = (maxX - this.x) / dirX;
        else if (dirX < -EPSILON) hitDistanceX = (minX - this.x) / dirX;

        if (dirY > EPSILON) hitDistanceY = (maxY - this.y) / dirY;
        else if (dirY < -EPSILON) hitDistanceY = (minY - this.y) / dirY;

        hitDistanceX = Math.max(0, hitDistanceX);
        hitDistanceY = Math.max(0, hitDistanceY);

        const wallDistance = Math.min(hitDistanceX, hitDistanceY);
        const travelDistance = Math.min(substepLeft, wallDistance);
        const oldX = this.x;
        const oldY = this.y;

        this.x += dirX * travelDistance;
        this.y += dirY * travelDistance;
        substepLeft -= travelDistance;
        frameDistanceLeft -= travelDistance;
        this.dashDistanceLeft = Math.max(0, this.dashDistanceLeft - travelDistance);
        this.addTrailPoint();

        const wasBlocked = this.onDashSegment(oldX, oldY, this.x, this.y) === true;
        if (wasBlocked) {
          if (this.dashDistanceLeft <= EPSILON) {
            this.finishDash();
            break;
          }
          continue;
        }

        const hitWall = Number.isFinite(wallDistance) &&
          wallDistance <= travelDistance + EPSILON;

        if (hitWall) {
          const hitX = Math.abs(hitDistanceX - wallDistance) <= 1e-5;
          const hitY = Math.abs(hitDistanceY - wallDistance) <= 1e-5;
          let normalX = 0;
          let normalY = 0;

          if (hitX) {
            if (this.x <= minX + 1e-5) {
              this.x = minX;
              normalX = 1;
            } else {
              this.x = maxX;
              normalX = -1;
            }
            this.vx = -this.vx;
          }

          if (hitY) {
            if (this.y <= minY + 1e-5) {
              this.y = minY;
              normalY = 1;
            } else {
              this.y = maxY;
              normalY = -1;
            }
            this.vy = -this.vy;
          }

          this.bouncesLeft -= 1;
          this.engine.camera.addTrauma(0.22);
          this.engine.wallFlashTimer = 0.12;
          this.notifyWallBounce(this.x, this.y, normalX, normalY);

          if (this.bouncesLeft < 0 || this.dashDistanceLeft <= EPSILON) {
            this.finishDash();
            break;
          }
        }

        if (this.dashDistanceLeft <= EPSILON) {
          this.finishDash();
          break;
        }
      }
    }

    if (!this.isDashing && frameDistanceLeft > EPSILON) {
      this.updateGlide(frameDistanceLeft / DASH_SPEED);
    }
  }

  updateGlide(simDt) {
    if (simDt <= 0) return;

    const drag = Math.pow(0.14, simDt);
    this.vx *= drag;
    this.vy *= drag;

    let timeLeft = simDt;
    const maxSubstep = this.radius * MAX_SUBSTEP_RATIO;
    const minX = this.radius;
    const maxX = WORLD_W - this.radius;
    const minY = this.radius;
    const maxY = WORLD_H - this.radius;

    while (timeLeft > EPSILON) {
      const speed = Math.hypot(this.vx, this.vy);
      if (speed < 12) {
        this.vx = 0;
        this.vy = 0;
        break;
      }

      const stepDt = Math.min(timeLeft, maxSubstep / speed);
      this.x += this.vx * stepDt;
      this.y += this.vy * stepDt;
      timeLeft -= stepDt;

      let normalX = 0;
      let normalY = 0;

      if (this.x < minX) {
        this.x = minX;
        normalX = 1;
        this.vx = Math.abs(this.vx) * 0.72;
      } else if (this.x > maxX) {
        this.x = maxX;
        normalX = -1;
        this.vx = -Math.abs(this.vx) * 0.72;
      }

      if (this.y < minY) {
        this.y = minY;
        normalY = 1;
        this.vy = Math.abs(this.vy) * 0.72;
      } else if (this.y > maxY) {
        this.y = maxY;
        normalY = -1;
        this.vy = -Math.abs(this.vy) * 0.72;
      }

      if (normalX !== 0 || normalY !== 0) {
        this.notifyWallBounce(this.x, this.y, normalX, normalY);
      }
    }

    if (Math.hypot(this.vx, this.vy) < 12) {
      this.vx = 0;
      this.vy = 0;
    }
  }
}
