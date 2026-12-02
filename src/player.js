export const WORLD_W = 450;
export const WORLD_H = 800;

const EPSILON = 1e-7;
const MAX_TRAIL_POINTS = 24;
const MAX_SUBSTEP = 14 * 0.45;
const DASH_SPEED = 1350;

export class Player {
  constructor(engine) {
    this.engine = engine;

    this.x = WORLD_W / 2;
    this.y = WORLD_H * 0.65;
    this.radius = 14;

    this.vx = 0;
    this.vy = 0;

    this.maxBounces = 2;
    this.bouncesLeft = 0;
    this.isDashing = false;
    this.dashDistanceLeft = 0;

    this.trail = [];
    this.onWallBounce = () => {};
    this.angle = -Math.PI / 2;
  }

  computeBouncePath(startX, startY, dirX, dirY, maxDist = 620, maxBounces = this.maxBounces) {
    const points = [{ x: startX, y: startY }];
    const directionLength = Math.hypot(dirX, dirY);

    if (
      directionLength < EPSILON ||
      !Number.isFinite(maxDist) ||
      maxDist <= 0
    ) {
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

      // maxBounces counts actual reflections. The next wall contact ends the preview.
      if (bounceCount >= bounceLimit) break;

      if (hitX) dx *= -1;
      if (hitY) dy *= -1;
      bounceCount += 1;

      // A zero-distance contact is safe because the reflected direction points inward.
      if (wallDistance <= EPSILON && !hitX && !hitY) break;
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

    // A fresh flick always takes control, including while a previous dash is active.
    return true;
  }

  addTrailPoint() {
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > MAX_TRAIL_POINTS) {
      this.trail.splice(0, this.trail.length - MAX_TRAIL_POINTS);
    }
  }

  update(simDt) {
    if (!Number.isFinite(simDt) || simDt <= 0) return;

    if (this.isDashing) {
      this.updateDash(simDt);
    } else {
      this.updateGlide(simDt);
    }

    if (Math.hypot(this.vx, this.vy) > 8) {
      this.angle = Math.atan2(this.vy, this.vx);
    }

    if (this.isDashing || Math.hypot(this.vx, this.vy) > 22) {
      this.addTrailPoint();
    }
  }

  updateDash(simDt) {
    const initialSpeed = Math.hypot(this.vx, this.vy);
    if (initialSpeed < EPSILON) {
      this.isDashing = false;
      return;
    }

    let frameDistanceLeft = initialSpeed * simDt;
    const maxSubstep = this.radius * 0.45;
    const minX = this.radius;
    const maxX = WORLD_W - this.radius;
    const minY = this.radius;
    const maxY = WORLD_H - this.radius;

    while (frameDistanceLeft > EPSILON && this.isDashing) {
      if (this.dashDistanceLeft <= EPSILON) {
        this.dashDistanceLeft = 0;
        this.isDashing = false;
        break;
      }

      let substepLeft = Math.min(
        frameDistanceLeft,
        maxSubstep,
        this.dashDistanceLeft
      );

      // Resolve a wall contact at its exact point, then spend any remaining
      // part of this small sub-step travelling along the reflected direction.
      while (substepLeft > EPSILON && this.isDashing) {
        const speed = Math.hypot(this.vx, this.vy);
        if (speed < EPSILON) {
          this.isDashing = false;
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

        this.x += dirX * travelDistance;
        this.y += dirY * travelDistance;
        substepLeft -= travelDistance;
        frameDistanceLeft -= travelDistance;
        this.dashDistanceLeft -= travelDistance;
        this.addTrailPoint();

        const hitWall = Number.isFinite(wallDistance) &&
          wallDistance <= travelDistance + EPSILON;

        if (!hitWall) break;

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
        this.onWallBounce(this.x, this.y, normalX, normalY);

        if (this.bouncesLeft < 0) {
          this.isDashing = false;
          break;
        }

        if (this.dashDistanceLeft <= EPSILON) {
          this.dashDistanceLeft = 0;
          this.isDashing = false;
          break;
        }
      }
    }

    if (this.dashDistanceLeft <= EPSILON) {
      this.dashDistanceLeft = 0;
      this.isDashing = false;
    }
  }

  updateGlide(simDt) {
    // Exponential drag makes stopping consistent across different frame rates.
    const friction = Math.exp(-18 * simDt);
    this.vx *= friction;
    this.vy *= friction;

    this.x += this.vx * simDt;
    this.y += this.vy * simDt;

    const minX = this.radius;
    const maxX = WORLD_W - this.radius;
    const minY = this.radius;
    const maxY = WORLD_H - this.radius;

    if (this.x < minX) {
      this.x = minX;
      this.vx = Math.max(0, this.vx);
    } else if (this.x > maxX) {
      this.x = maxX;
      this.vx = Math.min(0, this.vx);
    }

    if (this.y < minY) {
      this.y = minY;
      this.vy = Math.max(0, this.vy);
    } else if (this.y > maxY) {
      this.y = maxY;
      this.vy = Math.min(0, this.vy);
    }

    if (Math.hypot(this.vx, this.vy) < 10) {
      this.vx = 0;
      this.vy = 0;
    }
  }
}
