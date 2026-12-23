import { DottedMap } from 'dotted-world-map';

// World map: a drop-in for Aceternity's World Map. It takes the same props,
// `dots` (each `{ start, end }`) and `lineColor`, and draws an animated arc
// for each dot over a dotted map. The arcs come from the library's `addArc`,
// so each one ends on its city, where Aceternity's formula for the arcs does
// not match the map's projection.
//
// Copy this file into your project. It needs a release of `dotted-world-map`
// with `addArc`; 2.0.1 has none. Usage and options:
// https://github.com/setkernel/dotted-world-map/tree/main/examples/react
//
// It has no hooks, no "use client" and no animation library. In a React Server
// Component the map is drawn on the server, and the browser gets the SVG with
// a <style> that animates the arcs: no JavaScript runs. The dots are in
// `currentColor`, so `className` themes them with Tailwind's `dark:` classes:
//
//   <WorldMap className="text-neutral-300 dark:text-neutral-700" />
//
// `lineColor` is the colour of the arcs and of the pins at their ends.
// (The comment is below the import because the shadcn CLI drops comments that
// come before the first line of code.)

export type WorldMapPlace = {
  lat: number;
  lng: number;
  /** Accepted as in Aceternity's component; not drawn. */
  label?: string;
};

export type WorldMapDot = { start: WorldMapPlace; end: WorldMapPlace };

export type WorldMapProps = {
  /** The arcs to draw, each from `start` to `end`. Default: Aceternity's example. */
  dots?: WorldMapDot[];
  /** A CSS colour for the arcs and their ends. Default: '#0ea5e9', as Aceternity's. */
  lineColor?: string;
  /** The class of the <svg>: size it here, and colour the dots with a text colour. */
  className?: string;
  /** The map's name for screen readers. Without it the map is decoration, hidden from them. */
  title?: string;
  /** The number of rows of dots: more is finer. Default: 60. */
  height?: number;
};

/** The arcs of Aceternity's World Map example. */
export const defaultDots: WorldMapDot[] = [
  {
    start: { lat: 64.2008, lng: -149.4937 },
    end: { lat: 34.0522, lng: -118.2437 },
  },
  {
    start: { lat: 64.2008, lng: -149.4937 },
    end: { lat: -15.7975, lng: -47.8919 },
  },
  {
    start: { lat: -15.7975, lng: -47.8919 },
    end: { lat: 38.7223, lng: -9.1393 },
  },
  {
    start: { lat: 51.5074, lng: -0.1278 },
    end: { lat: 28.6139, lng: 77.209 },
  },
  {
    start: { lat: 28.6139, lng: 77.209 },
    end: { lat: 43.1332, lng: 131.9113 },
  },
  {
    start: { lat: 28.6139, lng: 77.209 },
    end: { lat: -1.2921, lng: 36.8219 },
  },
];

const CLASS = 'dwm-world-map';

// Each arc draws itself in a second, half a second after the one before. The
// stroke is `currentColor`; the colour of the arcs is the `color` that
// `--dwm-line` gives them.
const css = (arcs: number) =>
  `.${CLASS} [data-arc],.${CLASS} [data-pin]{color:var(--dwm-line)}` +
  `.${CLASS} [data-arc] path{stroke-dasharray:1;stroke-dashoffset:1;animation:dwm-draw 1s ease-out both}` +
  Array.from(
    { length: arcs },
    (_, i) =>
      `.${CLASS} [data-arc] path:nth-child(${i + 1}){animation-delay:${i * 0.5}s}`,
  ).join('') +
  '@keyframes dwm-draw{to{stroke-dashoffset:0}}' +
  `@media (prefers-reduced-motion:reduce){.${CLASS} [data-arc] path{animation:none;stroke-dashoffset:0}}`;

/** The world in dots, with an animated arc for each of `dots`. */
export function WorldMap({
  dots = defaultDots,
  lineColor = '#0ea5e9',
  className,
  title,
  height = 60,
}: WorldMapProps) {
  const map = new DottedMap({ height });
  // Each place is a pin once, and its arcs end on that pin.
  const pins = new Map<string, { lat: number; lng: number }>();
  const pinAt = ({ lat, lng }: WorldMapPlace) => {
    const key = `${lat},${lng}`;
    let pin = pins.get(key);
    if (!pin) {
      pin = map.addPin({ lat, lng }) ?? { lat, lng };
      pins.set(key, pin);
    }
    return pin;
  };
  for (const { start, end } of dots) {
    map.addArc({ from: pinAt(start), to: pinAt(end) });
  }
  const svg = map
    .getSVG({
      title,
      className: className ? `${CLASS} ${className}` : CLASS,
      color: 'currentColor',
    })
    // The library escapes every string it writes into the SVG; the <style> is
    // ours, and has numbers only.
    .replace(/^(<svg[^>]*>)/, `$1<style>${css(dots.length)}</style>`);
  return (
    <div
      style={{ ['--dwm-line' as string]: lineColor }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
