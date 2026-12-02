const MIN_DRAG_PX = 18;
const POWER_DISTANCE_PX = 130;

export class Input {
  constructor(canvas, renderer, onFlick) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.onFlick = typeof onFlick === "function" ? onFlick : () => {};

    this.aimPointerId = null;
    this.isAiming = false;
    this.hasValidAim = false;

    this.startX = 0;
    this.startY = 0;
    this.currX = 0;
    this.currY = 0;

    this.startClientX = 0;
    this.startClientY = 0;
    this.pullDist = 0;
    this.aimDir = { x: 0, y: 0 };
    this.power = 0;

    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerUp = this.handlePointerUp.bind(this);
    this.handlePointerCancel = this.handlePointerCancel.bind(this);
    this.handleWindowBlur = this.handleWindowBlur.bind(this);

    canvas.addEventListener("pointerdown", this.handlePointerDown, { passive: false });
    canvas.addEventListener("pointermove", this.handlePointerMove, { passive: false });
    canvas.addEventListener("pointerup", this.handlePointerUp, { passive: false });
    canvas.addEventListener("pointercancel", this.handlePointerCancel, { passive: false });
    window.addEventListener("blur", this.handleWindowBlur);
  }

  getWorldPoint(clientX, clientY) {
    return this.renderer.screenToWorld(clientX, clientY);
  }

  handlePointerDown(event) {
    if (this.aimPointerId !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    event.preventDefault();

    this.aimPointerId = event.pointerId;
    this.isAiming = true;
    this.hasValidAim = false;
    this.pullDist = 0;
    this.power = 0;
    this.aimDir.x = 0;
    this.aimDir.y = 0;

    this.startClientX = event.clientX;
    this.startClientY = event.clientY;

    const point = this.getWorldPoint(event.clientX, event.clientY);
    this.startX = point.x;
    this.startY = point.y;
    this.currX = point.x;
    this.currY = point.y;

    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail if the browser has already cancelled the pointer.
    }
  }

  updatePointer(event) {
    const point = this.getWorldPoint(event.clientX, event.clientY);
    this.currX = point.x;
    this.currY = point.y;

    const dx = this.startClientX - event.clientX;
    const dy = this.startClientY - event.clientY;
    this.pullDist = Math.hypot(dx, dy);
    this.hasValidAim = this.pullDist >= MIN_DRAG_PX;

    if (!this.hasValidAim) {
      this.aimDir.x = 0;
      this.aimDir.y = 0;
      this.power = 0;
      return;
    }

    this.aimDir.x = dx / this.pullDist;
    this.aimDir.y = dy / this.pullDist;
    this.power = Math.min(this.pullDist / POWER_DISTANCE_PX, 1);
  }

  handlePointerMove(event) {
    if (event.pointerId !== this.aimPointerId) return;
    event.preventDefault();
    this.updatePointer(event);
  }

  handlePointerUp(event) {
    if (event.pointerId !== this.aimPointerId) return;
    event.preventDefault();

    this.updatePointer(event);
    if (this.hasValidAim) {
      this.onFlick(
        { x: this.aimDir.x, y: this.aimDir.y },
        this.power
      );
    }

    this.clearAim();
  }

  handlePointerCancel(event) {
    if (event.pointerId !== this.aimPointerId) return;
    event.preventDefault();
    this.clearAim();
  }

  handleWindowBlur() {
    this.clearAim();
  }

  clearAim() {
    const activePointerId = this.aimPointerId;
    this.aimPointerId = null;
    this.isAiming = false;
    this.hasValidAim = false;
    this.pullDist = 0;
    this.power = 0;
    this.aimDir.x = 0;
    this.aimDir.y = 0;

    if (activePointerId !== null) {
      try {
        if (this.canvas.hasPointerCapture(activePointerId)) {
          this.canvas.releasePointerCapture(activePointerId);
        }
      } catch {
        // The pointer may already have been released by the browser.
      }
    }
  }

  destroy() {
    this.clearAim();
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("pointerup", this.handlePointerUp);
    this.canvas.removeEventListener("pointercancel", this.handlePointerCancel);
    window.removeEventListener("blur", this.handleWindowBlur);
  }
}
