/// <reference lib="dom" />
// `dotted-world-map/webgl`: `createGlobe` with the options of cobe 2.1.0, so
// its users switch by changing the import. It draws with WebGL, and draws the
// SVG globe into the same place instead when there is no WebGL context, when
// the browser says WebGL would be slow (`failIfMajorPerformanceCaveat`), when
// the shaders do not build or when the context is lost.
import { anchors } from './anchors';
import { glRenderer, type Renderer } from './gl';
import {
  applySettings,
  initialSettings,
  type GlobeOptions,
  type Settings,
} from './scene';
import { getGlobeSVG, globeContent } from './svg';

export type { Arc, GlobeOptions, Marker, RGB } from './scene';
/** cobe's name for the options. */
export type COBEOptions = GlobeOptions;
export { getGlobeSVG };

export interface Globe {
  /**
   * Sets the options given, as `createGlobe` takes them, and draws. Throws as
   * `createGlobe` does for an option that cannot be drawn, and then sets none.
   */
  update: (state: Partial<GlobeOptions>) => void;
  /**
   * Stops drawing and removes what the globe added to the page: the wrapper
   * `<div>`, with the canvas put back in its place, the anchors, the `<style>`
   * and the SVG globe. `createGlobe` can then be called on the same canvas
   * again, as a component that mounts twice does.
   */
  destroy: () => void;
}

const SVG = 'http://www.w3.org/2000/svg';
let globes = 0;

/**
 * Draws a dotted globe on `canvas` with the options of cobe 2.1.0, and
 * returns `{ update, destroy }`. As cobe does, it wraps the canvas in a
 * `<div>` that holds the CSS anchors of markers and arcs with an `id`. Given
 * an element that is not a canvas, it draws the SVG globe into it. Throws,
 * before it changes the page, a `TypeError` or a `RangeError` that names an
 * option that cannot be drawn: `markers[0].location`, `baseColor[2]`, ….
 */
export const createGlobe = (
  canvas: HTMLCanvasElement | HTMLElement,
  options: GlobeOptions = {},
): Globe => {
  // The options that `initialSettings` does not check.
  const { context, onRender } = options ?? {};
  if (
    context !== undefined &&
    (typeof context !== 'object' || context === null)
  ) {
    throw new TypeError(`context must be an object, got ${typeof context}`);
  }
  if (onRender !== undefined && typeof onRender !== 'function') {
    throw new TypeError(`onRender must be a function, got ${typeof onRender}`);
  }
  const id = `dwm-globe-${(globes += 1)}`;
  const isCanvas =
    typeof (canvas as HTMLCanvasElement).getContext === 'function';
  const ratio = options?.devicePixelRatio || 1;
  const settings: Settings = initialSettings(
    options,
    isCanvas
      ? (canvas as HTMLCanvasElement).width / ratio
      : canvas.clientWidth || 600,
    isCanvas
      ? (canvas as HTMLCanvasElement).height / ratio
      : canvas.clientHeight || 600,
  );

  let wrapper: HTMLElement = canvas;
  let renderer: Renderer | undefined;
  if (isCanvas) {
    wrapper = document.createElement('div');
    wrapper.style.cssText = 'position:relative;width:100%;height:100%';
    canvas.parentElement?.insertBefore(wrapper, canvas);
    wrapper.append(canvas);
    const attributes: WebGLContextAttributes = {
      alpha: true,
      antialias: true,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: true,
      ...context,
    };
    const element = canvas as HTMLCanvasElement;
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
    try {
      gl =
        element.getContext('webgl2', attributes) ??
        element.getContext('webgl', attributes);
    } catch {
      // A context that throws is no context: the SVG globe is drawn.
    }
    if (gl && !gl.isContextLost()) renderer = glRenderer(gl);
  }
  const bound = anchors(wrapper);

  let svg: SVGSVGElement | undefined;
  let hidden: string | undefined;
  const useSVG = () => {
    renderer?.destroy();
    renderer = undefined;
    if (svg) return;
    svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    if (isCanvas) {
      for (const name of ['class', 'style']) {
        const value = canvas.getAttribute(name);
        if (value !== null) svg.setAttribute(name, value);
      }
      hidden = canvas.style.display;
      canvas.style.display = 'none';
    }
    wrapper.append(svg);
  };
  if (!renderer) useSVG();

  let destroyed = false;
  const draw = () => {
    if (destroyed) return;
    bound.update(settings);
    if (renderer) {
      renderer.render(settings);
    } else if (svg) {
      const { width, height } = settings;
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.setAttribute('width', String(width));
      svg.setAttribute('height', String(height));
      svg.innerHTML = globeContent(settings, id);
    }
  };
  const lost = () => {
    useSVG();
    draw();
  };
  canvas.addEventListener('webglcontextlost', lost);

  let frame: number | undefined;
  if (onRender && typeof requestAnimationFrame === 'function') {
    // onRender may call destroy, and then no frame is drawn or queued. An
    // option it sets that is refused throws after the next frame is queued,
    // so the error reaches the page and the globe keeps turning.
    const loop = () => {
      const state: Partial<GlobeOptions> = {};
      onRender(state);
      if (destroyed) return;
      frame = requestAnimationFrame(loop);
      applySettings(settings, state);
      draw();
    };
    frame = requestAnimationFrame(loop);
  }
  draw();

  return {
    update: (state) => {
      applySettings(settings, state);
      draw();
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      canvas.removeEventListener('webglcontextlost', lost);
      renderer?.destroy();
      bound.remove();
      svg?.remove();
      if (hidden !== undefined) canvas.style.display = hidden;
      // The canvas goes back where the wrapper is, which is where the canvas
      // was, and the wrapper goes: a globe made again on the canvas wraps it
      // once, not once more for each time.
      if (wrapper !== canvas) {
        const parent = wrapper.parentElement;
        if (parent) parent.insertBefore(canvas, wrapper);
        else canvas.remove();
        wrapper.remove();
      }
    },
  };
};

export default createGlobe;
