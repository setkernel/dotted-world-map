// `spin`: turns a globe in the browser by drawing it again on each animation
// frame, and by dragging. It is the one part of the entry that needs a
// browser, and only when it is called: a bundle that does not import it does
// not carry it.
import type { DottedGlobe, GlobeSvgSettings, LatLng } from './index';

/** What `spin` reads from a pointer event. */
interface PointerLike {
  clientX: number;
  clientY: number;
  pointerId: number;
}

/**
 * The parts of a DOM element that `spin` uses, such as the `<div>` that holds
 * the globe: any `HTMLElement` has them. The entry has no DOM types, so it
 * works on the server.
 */
export interface SpinTarget {
  innerHTML: string;
  clientWidth: number;
  clientHeight: number;
  style: { touchAction: string; cursor: string };
  addEventListener(type: string, listener: (event: object) => void): void;
  removeEventListener(type: string, listener: (event: object) => void): void;
  setPointerCapture(pointerId: number): void;
}

export interface SpinOptions extends GlobeSvgSettings {
  /**
   * Degrees of longitude a second. When positive the globe turns as the Earth
   * does: the land moves from west to east, left to right. 0 turns it only
   * when it is dragged. Default: 10, and 0 when the reader asks for reduced
   * motion.
   */
  speed?: number;
  /**
   * Turn the globe by dragging it with a mouse, a pen or a finger. The
   * element then takes `touch-action: none`, so a drag on it does not scroll
   * the page. Default: true.
   */
  drag?: boolean;
  /** Called after each frame is drawn, with the centre of its view. */
  onFrame?: (center: LatLng) => void;
}

export interface Spinner {
  /**
   * Stops the turning and the dragging. The last frame stays drawn. When
   * dragging was on, it removes the pointer listeners and puts the element's
   * `style.touchAction` and `style.cursor` back to what they were before
   * `spin` set them. A second call does nothing.
   */
  stop(): void;
}

// What `spin` needs of the browser, read when it is called.
interface Browser {
  requestAnimationFrame(callback: (time: number) => void): number;
  cancelAnimationFrame(handle: number): void;
  matchMedia?(query: string): { matches: boolean };
}

// A longitude from -180 up to 180.
const wrap = (lng: number): number => ((((lng + 180) % 360) + 360) % 360) - 180;

/**
 * Draws `globe` into `element` and turns it: `speed` degrees a second, and by
 * dragging. Each frame is one `globe.getSVG(options)` with the frame's
 * `center`, written to `element.innerHTML`. The first frame is drawn before
 * `spin` returns, so options that `getSVG` refuses throw here.
 */
export const spin = <TData>(
  element: SpinTarget,
  globe: DottedGlobe<TData>,
  { speed = 10, drag = true, onFrame, ...settings }: SpinOptions = {},
): Spinner => {
  if (typeof speed !== 'number' || !Number.isFinite(speed)) {
    throw new TypeError(
      `speed must be a finite number, got ${typeof speed === 'number' ? speed : typeof speed}`,
    );
  }
  const browser = globalThis as unknown as Browser;
  const rate = browser.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ? 0
    : speed;
  // A copy of the centre, which the frames move: a centre that `getSVG`
  // refuses is refused by the first frame.
  const center =
    settings.center === undefined ? { lat: 0, lng: 0 } : { ...settings.center };
  const draw = () => {
    element.innerHTML = globe.getSVG({ ...settings, center });
    onFrame?.({ ...center });
  };
  draw();

  // The drag in progress: its pointer, where it started, and the centre then.
  let held:
    { id: number; x: number; y: number; lat: number; lng: number } | undefined;
  let last: number | undefined;
  let frame: number | undefined;
  let changed = false;
  let stopped = false;
  const tick = (time: number) => {
    frame = undefined;
    // The centre that faces the viewer moves west as the land moves east.
    if (rate && !held && last !== undefined) {
      center.lng = wrap(center.lng - (rate * (time - last)) / 1000);
      changed = true;
    }
    last = time;
    if (changed) {
      changed = false;
      draw();
    }
    // A globe that does not turn waits for the next drag. `onFrame` may have
    // stopped it.
    if ((rate || held) && !stopped) wake();
  };
  const wake = () => {
    if (frame === undefined && !stopped) {
      frame = browser.requestAnimationFrame(tick);
    }
  };
  if (rate) wake();

  // A drag across the disc's radius turns the globe by a radian, so the place
  // under the pointer follows it near the centre. The disc is `height` of the
  // `height + 1` units of the viewBox. One pointer drags at a time: a second
  // finger neither moves the globe nor ends the first finger's drag.
  const down = (event: object) => {
    if (held) return;
    const { clientX, clientY, pointerId } = event as PointerLike;
    element.setPointerCapture(pointerId);
    held = {
      id: pointerId,
      x: clientX,
      y: clientY,
      lat: center.lat,
      lng: center.lng,
    };
    wake();
  };
  const move = (event: object) => {
    const { clientX, clientY, pointerId } = event as PointerLike;
    if (!held || pointerId !== held.id) return;
    const pixels =
      (Math.min(element.clientWidth, element.clientHeight) / 2) *
      (globe.height / (globe.height + 1));
    const degrees = pixels > 0 ? 180 / Math.PI / pixels : 1;
    center.lng = wrap(held.lng - (clientX - held.x) * degrees);
    center.lat = Math.max(
      -90,
      Math.min(90, held.lat + (clientY - held.y) * degrees),
    );
    changed = true;
    wake();
  };
  const up = (event: object) => {
    if (!held || (event as PointerLike).pointerId !== held.id) return;
    held = undefined;
    // The turning starts again from where the drag left it, without a jump.
    last = undefined;
  };
  const listeners: [string, (event: object) => void][] = [
    ['pointerdown', down],
    ['pointermove', move],
    ['pointerup', up],
    ['pointercancel', up],
  ];
  const { touchAction, cursor } = element.style;
  if (drag) {
    element.style.touchAction = 'none';
    element.style.cursor = 'grab';
    for (const [type, listener] of listeners) {
      element.addEventListener(type, listener);
    }
  }

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      if (frame !== undefined) browser.cancelAnimationFrame(frame);
      frame = undefined;
      held = undefined;
      if (drag) {
        for (const [type, listener] of listeners) {
          element.removeEventListener(type, listener);
        }
        element.style.touchAction = touchAction;
        element.style.cursor = cursor;
      }
    },
  };
};
