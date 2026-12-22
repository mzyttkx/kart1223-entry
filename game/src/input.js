// Keyboard and mouse input. Arrows / WASD drive, Space or Shift drifts,
// E / Enter / mouse click fires the item, P pauses, M mutes, R restarts.
// Holding the mouse and moving it also steers toward the pointer side,
// so the game is playable keyboard-only, mouse-assisted, or both.

const keys = new Set();
let mouseDown = false;
let mouseX = 0;
let itemPressed = false;
const pressedOnce = new Set();

/** Attach listeners once; `onFirstGesture` unlocks audio. */
export function initInput(canvas, onFirstGesture) {
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) {
      keys.add(e.code);
      pressedOnce.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Enter') itemPressed = true;
    }
    onFirstGesture();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  canvas.addEventListener('pointerdown', (e) => {
    mouseDown = true;
    mouseX = e.clientX;
    itemPressed = true;
    pressedOnce.add('Pointer');
    onFirstGesture();
  });
  window.addEventListener('pointermove', (e) => { mouseX = e.clientX; });
  window.addEventListener('pointerup', () => { mouseDown = false; });
}

const down = (...codes) => codes.some((c) => keys.has(c));

/** Current driving input for the player kart. */
export function driveInput(viewWidth) {
  let steer = 0;
  if (down('ArrowLeft', 'KeyA')) steer -= 1;
  if (down('ArrowRight', 'KeyD')) steer += 1;
  if (steer === 0 && mouseDown) {
    // Mouse steering: lean toward the side of the screen being held.
    const offset = (mouseX / Math.max(1, viewWidth) - 0.5) * 2;
    if (Math.abs(offset) > 0.12) steer = Math.max(-1, Math.min(1, offset * 1.6));
  }
  return {
    throttle: down('ArrowUp', 'KeyW') || mouseDown ? 1 : 0,
    brake: down('ArrowDown', 'KeyS') ? 1 : 0,
    steer,
    drift: down('Space', 'ShiftLeft', 'ShiftRight'),
  };
}

/** True once per item-button press (consumed by the caller). */
export function consumeItemPress() {
  const was = itemPressed;
  itemPressed = false;
  return was;
}

/** True once per fresh key/pointer press of `code` (consumed). */
export function consumePress(code) {
  const was = pressedOnce.has(code);
  pressedOnce.delete(code);
  return was;
}

/** Drop stale one-shot presses (screen changes, countdowns). */
export function clearPresses() {
  pressedOnce.clear();
  itemPressed = false;
}
