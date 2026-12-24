/** Recognizes double taps and defers single-tap actions until the gesture is resolved. */

const DOUBLE_TAP_INTERVAL_MS = 350;
const MAX_TAP_MOVEMENT_PX = 3;
const MAX_TOUCH_TAP_SEPARATION_PX = 24;
const MAX_POINTER_TAP_SEPARATION_PX = 8;

interface Tap {
  readonly x: number;
  readonly y: number;
  readonly time: number;
  readonly pointerType: string;
}

/** Recognize two stationary primary-pointer taps without consuming selection or pan drags. */
export function bindPlotTap(plot: HTMLElement, onDoubleTap: () => void) {
  const win = plot.ownerDocument.defaultView!;
  // Run after the plot's pointerup handlers, even when selection is rebound.
  const releaseTarget = plot.parentElement!;
  let pressed: (Tap & { pointerId: number }) | undefined;
  let previous: Tap | undefined;
  let singleTapTimer: number | undefined;

  /** Cancel the deferred action for a single tap. */
  function cancelSingleTap() {
    if (singleTapTimer !== undefined) win.clearTimeout(singleTapTimer);
    singleTapTimer = undefined;
  }

  /** Record a primary pointer press as a possible tap. */
  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) {
      pressed = undefined;
      previous = undefined;
      return;
    }

    pressed = {
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      pointerType: event.pointerType,
      pointerId: event.pointerId,
    };
  }

  /** Reject a tap candidate when pointer movement exceeds the threshold. */
  function move(event: PointerEvent) {
    if (pressed?.pointerId !== event.pointerId) return;
    if (
      Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >
      MAX_TAP_MOVEMENT_PX
    ) {
      pressed = undefined;
      previous = undefined;
    }
  }

  /** Recognize a second nearby tap within the allowed interval. */
  function up(event: PointerEvent) {
    if (!event.composedPath().includes(plot)) return;

    move(event);
    if (pressed?.pointerId !== event.pointerId) return;
    const tap = pressed;
    pressed = undefined;

    if (event.timeStamp - tap.time > DOUBLE_TAP_INTERVAL_MS) {
      previous = undefined;
      return;
    }

    const maxSeparation =
      tap.pointerType === 'touch'
        ? MAX_TOUCH_TAP_SEPARATION_PX
        : MAX_POINTER_TAP_SEPARATION_PX;
    const isDoubleTap =
      previous &&
      previous.pointerType === tap.pointerType &&
      event.timeStamp - previous.time <= DOUBLE_TAP_INTERVAL_MS &&
      Math.hypot(tap.x - previous.x, tap.y - previous.y) <= maxSeparation;
    if (isDoubleTap) {
      previous = undefined;
      cancelSingleTap();
      onDoubleTap();
    } else {
      previous = { ...tap, time: event.timeStamp };
    }
  }

  /** Discard the current and previous tap candidates. */
  function cancel() {
    pressed = undefined;
    previous = undefined;
  }

  plot.addEventListener('pointerdown', down, true);
  plot.addEventListener('pointermove', move, true);
  releaseTarget.addEventListener('pointerup', up);
  plot.addEventListener('pointercancel', cancel);

  return {
    reset() {
      cancel();
      cancelSingleTap();
    },
    deferSingleTap(action: () => void) {
      cancelSingleTap();
      singleTapTimer = win.setTimeout(() => {
        singleTapTimer = undefined;
        action();
      }, DOUBLE_TAP_INTERVAL_MS);
    },
    dispose() {
      cancelSingleTap();
      plot.removeEventListener('pointerdown', down, true);
      plot.removeEventListener('pointermove', move, true);
      releaseTarget.removeEventListener('pointerup', up);
      plot.removeEventListener('pointercancel', cancel);
    },
  };
}
