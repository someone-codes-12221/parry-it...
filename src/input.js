const MAX_RADIUS = 60;
const DEADZONE_RATIO = 0.12;
const INPUT_BUFFER_SECONDS = 0.10;
const EDGE_GUARD = 20;
const BUTTON_SAFE_MARGIN = 28;
const BUTTON_GAP = 14;

let canvas = null;
let logicalWidth = window.innerWidth;
let logicalHeight = window.innerHeight;

let joystickPointerId = null;
let attackPointerId = null;
let parryPointerId = null;
let dodgePointerId = null;

let joystickOrigin = { x: 0, y: 0 };
let joystickKnob = { x: 0, y: 0 };
let joystickVector = { x: 0, y: 0, magnitude: 0 };

let attackBufferTimer = 0;
let parryBufferTimer = 0;
let dodgeBufferTimer = 0;
let attackPressed = false;
let parryPressed = false;
let dodgePressed = false;

const keysDown = new Set();

export function getHudLayout(width = logicalWidth, height = logicalHeight) {
  const attack = {
    x: width - BUTTON_SAFE_MARGIN - 42,
    y: height - BUTTON_SAFE_MARGIN - 42,
    radius: 42
  };
  const parry = {
    x: attack.x - (attack.radius + 32 + BUTTON_GAP),
    y: attack.y,
    radius: 32
  };
  const dodge = {
    x: attack.x,
    y: attack.y - (attack.radius + 32 + BUTTON_GAP),
    radius: 32
  };

  // Slightly smaller hit circles keep the three visible rings clearly separated.
  return {
    attack: { ...attack, hitRadius: 38 },
    parry: { ...parry, hitRadius: 29 },
    dodge: { ...dodge, hitRadius: 29 }
  };
}

function updateViewportSize() {
  if (!canvas) return;
  const bounds = canvas.getBoundingClientRect();
  logicalWidth = Math.max(1, bounds.width || window.innerWidth);
  logicalHeight = Math.max(1, bounds.height || window.innerHeight);
}

function pointFromEvent(event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top
  };
}

function withinButton(point, button) {
  const dx = point.x - button.x;
  const dy = point.y - button.y;
  return dx * dx + dy * dy <= button.hitRadius * button.hitRadius;
}

function capturePointer(event) {
  try {
    canvas.setPointerCapture?.(event.pointerId);
  } catch {
    // Pointer capture can fail after the browser has cancelled a pointer.
  }
}

function updateJoystick(point) {
  const dx = point.x - joystickOrigin.x;
  const dy = point.y - joystickOrigin.y;
  const distance = Math.hypot(dx, dy);
  const clampedDistance = Math.min(MAX_RADIUS, distance);
  const directionX = distance > 0 ? dx / distance : 0;
  const directionY = distance > 0 ? dy / distance : 0;

  joystickKnob.x = joystickOrigin.x + directionX * clampedDistance;
  joystickKnob.y = joystickOrigin.y + directionY * clampedDistance;

  const rawMagnitude = clampedDistance / MAX_RADIUS;
  let magnitude = 0;
  if (rawMagnitude > DEADZONE_RATIO) {
    magnitude = Math.min(1, (rawMagnitude - DEADZONE_RATIO) / (1 - DEADZONE_RATIO));
  }

  joystickVector = {
    x: directionX * magnitude,
    y: directionY * magnitude,
    magnitude
  };
}

function refreshPressedStates() {
  attackPressed = attackPointerId !== null || keysDown.has("KeyJ");
  parryPressed = parryPointerId !== null ||
    keysDown.has("KeyK") ||
    keysDown.has("Space");
  dodgePressed = dodgePointerId !== null ||
    keysDown.has("KeyL") ||
    keysDown.has("ShiftLeft") ||
    keysDown.has("ShiftRight");
}

function onPointerDown(event) {
  event.preventDefault();
  updateViewportSize();

  const point = pointFromEvent(event);
  const layout = getHudLayout();

  // Test the right-thumb action arc before allowing a left-side joystick press.
  if (withinButton(point, layout.attack)) {
    if (attackPointerId === null) {
      attackPointerId = event.pointerId;
      attackBufferTimer = INPUT_BUFFER_SECONDS;
      refreshPressedStates();
      capturePointer(event);
    }
    return;
  }

  if (withinButton(point, layout.parry)) {
    if (parryPointerId === null) {
      parryPointerId = event.pointerId;
      parryBufferTimer = INPUT_BUFFER_SECONDS;
      refreshPressedStates();
      capturePointer(event);
    }
    return;
  }

  if (withinButton(point, layout.dodge)) {
    if (dodgePointerId === null) {
      dodgePointerId = event.pointerId;
      dodgeBufferTimer = INPUT_BUFFER_SECONDS;
      refreshPressedStates();
      capturePointer(event);
    }
    return;
  }

  if (
    point.x < logicalWidth * 0.5 &&
    point.x >= EDGE_GUARD &&
    point.y < logicalHeight - EDGE_GUARD &&
    joystickPointerId === null
  ) {
    joystickPointerId = event.pointerId;
    joystickOrigin = { x: point.x, y: point.y };
    joystickKnob = { ...joystickOrigin };
    joystickVector = { x: 0, y: 0, magnitude: 0 };
    capturePointer(event);
  }
}

function onPointerMove(event) {
  if (event.pointerId !== joystickPointerId) return;
  event.preventDefault();
  updateJoystick(pointFromEvent(event));
}

function onPointerUp(event) {
  if (event.pointerId === joystickPointerId) {
    joystickPointerId = null;
    joystickVector = { x: 0, y: 0, magnitude: 0 };
    joystickOrigin = { x: 0, y: 0 };
    joystickKnob = { x: 0, y: 0 };
  }
  if (event.pointerId === attackPointerId) attackPointerId = null;
  if (event.pointerId === parryPointerId) parryPointerId = null;
  if (event.pointerId === dodgePointerId) dodgePointerId = null;
  refreshPressedStates();
}

function resetAllControls() {
  joystickPointerId = null;
  attackPointerId = null;
  parryPointerId = null;
  dodgePointerId = null;

  joystickOrigin = { x: 0, y: 0 };
  joystickKnob = { x: 0, y: 0 };
  joystickVector = { x: 0, y: 0, magnitude: 0 };

  attackBufferTimer = 0;
  parryBufferTimer = 0;
  dodgeBufferTimer = 0;
  keysDown.clear();
  refreshPressedStates();
}

const CONTROL_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
  "KeyJ", "KeyK", "Space", "KeyL", "ShiftLeft", "ShiftRight"
]);

function onKeyDown(event) {
  if (!CONTROL_KEYS.has(event.code)) return;
  event.preventDefault();

  const wasDown = keysDown.has(event.code);
  keysDown.add(event.code);

  if (!wasDown) {
    if (event.code === "KeyJ") attackBufferTimer = INPUT_BUFFER_SECONDS;
    if (event.code === "KeyK" || event.code === "Space") {
      parryBufferTimer = INPUT_BUFFER_SECONDS;
    }
    if (
      event.code === "KeyL" ||
      event.code === "ShiftLeft" ||
      event.code === "ShiftRight"
    ) {
      dodgeBufferTimer = INPUT_BUFFER_SECONDS;
    }
  }

  refreshPressedStates();
}

function onKeyUp(event) {
  if (!CONTROL_KEYS.has(event.code)) return;
  event.preventDefault();
  keysDown.delete(event.code);
  refreshPressedStates();
}

export function initInput(targetCanvas) {
  canvas = targetCanvas;
  updateViewportSize();

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("pointermove", onPointerMove, { passive: false });
  canvas.addEventListener("pointerup", onPointerUp, { passive: false });
  canvas.addEventListener("pointercancel", resetAllControls, { passive: false });

  window.addEventListener("resize", updateViewportSize, { passive: true });
  window.addEventListener("orientationchange", updateViewportSize, { passive: true });
  window.addEventListener("blur", resetAllControls);
  window.addEventListener("keydown", onKeyDown, { passive: false });
  window.addEventListener("keyup", onKeyUp, { passive: false });

  return getInputState();
}

function currentMovement() {
  const keyboardX =
    Number(keysDown.has("KeyD") || keysDown.has("ArrowRight")) -
    Number(keysDown.has("KeyA") || keysDown.has("ArrowLeft"));
  const keyboardY =
    Number(keysDown.has("KeyS") || keysDown.has("ArrowDown")) -
    Number(keysDown.has("KeyW") || keysDown.has("ArrowUp"));
  const keyboardLength = Math.hypot(keyboardX, keyboardY);
  const keyboardMovement = keyboardLength > 0
    ? { x: keyboardX / keyboardLength, y: keyboardY / keyboardLength, magnitude: 1 }
    : { x: 0, y: 0, magnitude: 0 };

  return joystickVector.magnitude > 0 ? { ...joystickVector } : keyboardMovement;
}

function inputSnapshot() {
  return {
    movement: currentMovement(),
    joystick: {
      active: joystickPointerId !== null,
      originX: joystickOrigin.x,
      originY: joystickOrigin.y,
      knobX: joystickKnob.x,
      knobY: joystickKnob.y
    },
    attackPressed,
    parryPressed,
    dodgePressed
  };
}

export function updateInput() {
  return inputSnapshot();
}

export function advanceInputBuffers(rawDt = 0) {
  const dt = Math.max(0, Number.isFinite(rawDt) ? rawDt : 0);
  attackBufferTimer = Math.max(0, attackBufferTimer - dt);
  parryBufferTimer = Math.max(0, parryBufferTimer - dt);
  dodgeBufferTimer = Math.max(0, dodgeBufferTimer - dt);
}

export function getInputState() {
  return inputSnapshot();
}

export function consumeAttack() {
  if (attackBufferTimer <= 0) return false;
  attackBufferTimer = 0;
  return true;
}

export function consumeParry() {
  if (parryBufferTimer <= 0) return false;
  parryBufferTimer = 0;
  return true;
}

export function consumeDodge() {
  if (dodgeBufferTimer <= 0) return false;
  dodgeBufferTimer = 0;
  return true;
}

export function resetInput() {
  resetAllControls();
}
