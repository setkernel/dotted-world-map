// The SVG globe: the same dots, markers and arcs as the WebGL one, projected
// by `getView` in ./scene, for a browser with no WebGL (or a slow one) and
// for the server. A dot is a solid disc of the area of WebGL's soft one, and
// the globe's shading is a radial gradient.
import {
  arcPoints,
  dotStrength,
  DOT,
  getDots,
  getView,
  halo,
  initialSettings,
  markerPoint,
  RADIUS,
  shade,
  type GlobeOptions,
  type RGB,
  type Settings,
} from './scene';

const round = (value: number) => Math.round(value * 10) / 10;
const css = (color: RGB) =>
  `rgb(${color.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255)).join(',')})`;
// The radii of the gradients' stops, as a fraction of the globe's radius.
const STOPS = [0, 0.3, 0.5, 0.65, 0.75, 0.85, 0.9, 0.94, 0.97, 0.99, 1];
const HALO = 1.15;

/**
 * The inside of the SVG globe of one frame: what goes in its `<svg>`. `id`
 * starts the ids of its gradients, which differ for each globe of a page.
 */
export const globeContent = (settings: Settings, id = 'dwm'): string => {
  const { width, height } = settings;
  const view = getView(settings);
  const x = (clip: number) => round(((clip + 1) / 2) * width);
  const y = (clip: number) => round(((1 - clip) / 2) * height);
  // Globe units to pixels.
  const unit = (view.zoom * height) / 2;
  const cx = x(view.shift[0]);
  const cy = y(view.shift[1]);
  const radius = round(RADIUS * unit);
  const keep = 1 - view.flatten;
  const opacity = (1 + settings.opacity) / 2;
  const parts: string[] = [];

  const body = STOPS.map(
    (d) =>
      `<stop offset="${d}" stop-color="${css(shade(settings, 0, Math.sqrt(1 - d * d)))}"/>`,
  ).join('');
  const glow = STOPS.map((d) => {
    const at = 1 + (HALO - 1) * d;
    return `<stop offset="${round((at / HALO) * 1000) / 1000}" stop-color="${css(settings.glowColor)}" stop-opacity="${round(halo(at, view.flatten) * 1000) / 1000}"/>`;
  }).join('');
  parts.push(
    `<defs><radialGradient id="${id}-globe">${body}</radialGradient><radialGradient id="${id}-glow"><stop offset="${round((1 / HALO) * 1000) / 1000}" stop-opacity="0"/>${glow}</radialGradient></defs>`,
    `<g opacity="${opacity}"><circle cx="${cx}" cy="${cy}" r="${round(HALO * RADIUS * unit)}" fill="url(#${id}-glow)"/>`,
  );
  if (keep > 0) {
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="url(#${id}-globe)"${keep < 1 ? ` opacity="${round(keep * 100) / 100}"` : ''}/>`,
    );
  }

  // The dots, one path for each colour.
  const dots = getDots(settings.mapSamples);
  const count =
    settings.mapBaseBrightness > 0 ? dots.positions.length / 3 : dots.land;
  const dot = round(0.55 * DOT * RADIUS * unit) || 0.1;
  const paths = new Map<string, string>();
  for (let i = 0; i < count; i += 1) {
    const at = view.project([
      dots.positions[3 * i] * RADIUS,
      dots.positions[3 * i + 1] * RADIUS,
      dots.positions[3 * i + 2] * RADIUS,
    ]);
    if (!at.visible) continue;
    const weight = i < dots.land ? 1 : settings.mapBaseBrightness;
    const color = css(
      shade(settings, dotStrength(settings, weight, at.facing), at.facing),
    );
    paths.set(
      color,
      `${paths.get(color) ?? ''}M${x(at.x) - dot} ${y(at.y)}a${dot} ${dot} 0 1 0 ${2 * dot} 0a${dot} ${dot} 0 1 0 ${-2 * dot} 0`,
    );
  }
  for (const [color, d] of paths)
    parts.push(`<path fill="${color}" d="${d}"/>`);
  parts.push('</g>');

  for (const arc of settings.arcs) {
    const points = arcPoints(settings, arc).map(view.project);
    let d = '';
    points.forEach((point, i) => {
      if (!point.visible) return;
      d += `${i && points[i - 1].visible ? 'L' : 'M'}${x(point.x)} ${y(point.y)}`;
    });
    if (d) {
      parts.push(
        `<path fill="none" stroke="${css(arc.color ?? settings.arcColor)}" stroke-width="${round(0.01 * settings.arcWidth * settings.scale * (height / 2) * 10) / 10}" stroke-linecap="round" d="${d}"/>`,
      );
    }
  }
  for (const marker of settings.markers) {
    const at = view.project(markerPoint(settings, marker));
    if (!at.visible) continue;
    parts.push(
      `<circle cx="${x(at.x)}" cy="${y(at.y)}" r="${round((marker.size / 2) * unit)}" fill="${css(marker.color ?? settings.markerColor)}"/>`,
    );
  }
  return parts.join('');
};

/**
 * The globe of `options` as an SVG string, `width` × `height` (default 600 ×
 * 600): the SVG globe that `createGlobe` draws without WebGL, for a page
 * drawn on the server or a still image. `onRender` is not called. Throws a
 * `RangeError` when `width` or `height` is not a positive finite number, and
 * a `TypeError` or a `RangeError` that names any other option that cannot be
 * drawn, as `createGlobe` does.
 */
export const getGlobeSVG = (options: GlobeOptions = {}): string => {
  // The size is written into the root's attributes as it is: `initialSettings`
  // checks it, with every other option given.
  const settings = initialSettings(options, 600, 600);
  const { width, height } = settings;
  // The ids of the gradients come from a hash of the SVG drawn with a
  // placeholder id: equal options give the same SVG, and two globes that look
  // different, inlined in one page, do not paint with each other's gradients.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${globeContent(settings, ID)}</svg>`;
  return svg.split(ID).join(`dwm-${hash(svg)}`);
};

// Not in a drawn SVG otherwise: its numbers, colours and paths hold no `_`.
const ID = 'dwm_id';

/** Two 32-bit FNV-1a hashes of `text`, with different seeds, in base 36. */
const hash = (text: string): string =>
  [0x811c9dc5, 0x01000193]
    .map((seed) => {
      let h = seed;
      for (let i = 0; i < text.length; i += 1) {
        h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
      }
      return (h >>> 0).toString(36);
    })
    .join('');
