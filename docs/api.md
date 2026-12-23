# API reference

The full reference of `dotted-world-map`: [every call and option](#api-reference), [the errors](#security-features), [precomputed maps](#bundle-size-optimization), [the cache](#performance) and [what changed from 1.x](#migrating-from-1x-to-20). The [README](../README.md) has the quick start, the recipes and the FAQ.

## API Reference

### Constructor Options

```js
import DottedMap from 'dotted-world-map';

const map = new DottedMap({
  height: 60,           // Map height in points
  width: 100,           // Map width in points (specify either height or width)
  countries: ['USA', 'CAN'], // Country codes (see countries.geo.json)
  region: {             // Custom region bounds
    lat: { min: 20, max: 50 },
    lng: { min: -130, max: -60 }
  },
  grid: 'diagonal',     // 'diagonal' (default) | 'vertical' (the 1.x default)
  projection: {         // One of ten projections (default: none, Web Mercator)
    name: 'robinson',
    center: { lat: 0, lng: 0 }
  },
  avoidOuterPins: false // Prevent pins outside region/countries
});
```

### Regions across the 180th meridian

A `region` whose `lng.min` is greater than its `lng.max` crosses the 180th meridian: it runs east from `lng.min`, through 180°, to `lng.max`. `{ min: 170, max: -170 }` is 20° wide, centred on 180°.

```js
const bering = new DottedMap({
  height: 20,
  region: { lat: { min: 60, max: 72 }, lng: { min: 160, max: -160 } },
});
bering.getPin({ lat: 66, lng: 179.9 }); // next to the pin below, at the middle of the map
bering.getPin({ lat: 66, lng: -179.9 });
```

- The grid, `getPin`, `addPin`, `addArc` and `getPoints` work across it: a place at 179.9°E is next to one at 179.9°W, and an arc between them is short. A place outside the region is placed on the side it is nearer to.
- The `lat` and `lng` that `getPin` and `addPin` return stay between −180 and 180.
- `image.region` and a precomputed map keep the region as it was given, with `lng.min > lng.max`.
- A map of `countries` with no `region` gets the smallest box that holds them, and it crosses the meridian when that is smaller: Russia's runs from about 19.7°E to 169.9°W, and Fiji's is about 3° wide. Before, both took the whole width of the world.
- `dotted-world-map/svg-dotted-map` and `dotted-world-map/svg-dotted-map/countries` read a `region` with `lng.min > lng.max` the same way, and the `/countries` entry picks the same box for `countries` as the main entry.
- With a `projection`, the map is cut at the meridian opposite `center.lng`. Set `center.lng` inside the region (`180` for the one above) to draw it in one piece.
- A `region` from `180` to `-180`, or with `lng.min` equal to `lng.max`, has no width and is refused.

### Projections

`projection` takes the names and the `center` of dotted-map 3.x, so dotted-map code with a `projection` runs unchanged. With no `projection`, the map is in spherical Web Mercator (EPSG:3857), as in 1.x and 2.0.

| `name` | Projection | On |
| --- | --- | --- |
| `'mercator'` | Mercator | the WGS84 ellipsoid, as in dotted-map: a place is under a tenth of a row from where the default puts it at `height: 60` |
| `'equirectangular'` | Equirectangular (plate carrée) | the ellipsoid |
| `'robinson'` | Robinson | a sphere |
| `'equalEarth'` | Equal Earth | the ellipsoid |
| `'mollweide'` | Mollweide | a sphere |
| `'miller'` | Miller cylindrical | a sphere |
| `'sinusoidal'` | Sinusoidal | the ellipsoid |
| `'orthographic'` | Orthographic: the globe seen from far away | the ellipsoid |
| `'gallPeters'` | Gall–Peters: cylindrical equal-area, true at 45° | the ellipsoid |
| `'vanDerGrinten'` | Van der Grinten I | a sphere |

`center` is in degrees, and each of its numbers defaults to `0`. `center.lng` is the central meridian of every projection: the map is cut at the opposite meridian. `center.lat` is the latitude the orthographic globe is seen from; the other projections leave it out.

The maths are built in, without proj4, and are those proj4 2.23.0 does for the projection strings of dotted-map 3.1.0: a city falls in the same cell of the grid as in dotted-map 3.1.0 (`test/projection.test.ts` holds each projection to dotted-map's own output). With a projection:

- `region` is still in degrees, and the grid fits the box of 101 points along each side of the region and along its diagonal, as dotted-map does. On the orthographic globe this box can cut off the edge of the disc.
- `region` and pins can reach the poles (±90°), except in `'mercator'`, which keeps the Web Mercator range.
- No dot is drawn off the projection's outline: past the edge of a row of Robinson, or outside the circle of Van der Grinten. dotted-map takes such a cell to the edge, and draws a dot there when the edge is on land.
- `getPin` and `addPin` return `undefined` for a place on the far side of the orthographic globe, as dotted-map does.
- A precomputed map stores its `projection`. To place pins on it with the `without-countries` entry, pass the projection's maths: see [Precomputing the map](#precomputing-the-map).

### Methods

#### `map.addPin(options)`
Add a pin to the map.

```js
const pin = map.addPin({
  lat: 40.7589,         // Latitude
  lng: -73.9851,        // Longitude
  svgOptions: {         // Visual options
    color: '#ff0000',   // Pin color
    radius: 0.4         // Pin size in grid units: see `radius` under map.getSVG(options)
  },
  data: { name: 'NYC' }, // Custom data
  label: 'New York'     // The pin's name: a tooltip, and its name for a screen reader
});
```

`label` is written as the pin's `data-label` and as a `<title>` inside it, which the browser shows as a tooltip on hover and a screen reader reads as the pin's name. It is trimmed and XML-escaped like a `title`, and one that is empty or only white space writes nothing. A `label` that is not a string throws a `TypeError`. `data` is never written into the SVG.

Every `svgOptions` can be left out. A pin with no `svgOptions.radius` is drawn at twice the map's `radius`, so `map.addPin({ lat, lng })` is a dot of 0.6 on dots of 0.3, and with `getSVG({ radius: 0.22 })` it is 0.44. A pin with no `svgOptions.color` is drawn in the map's `color`. A pin's own `svgOptions.radius` is drawn as given, `0` too.

Upgrading from 1.x: a pin with no `svgOptions.radius` was drawn at the map's `radius`, the same size as a dot, so it could not be seen. To keep that, pass the map's radius as the pin's `svgOptions.radius`.

#### `map.getPin(coordinates)`
Get pin coordinates for a lat/lng position.

```js
const pin = map.getPin({ lat: 40.7589, lng: -73.9851 });
// Returns: { x, y, lat, lng }
```

`x` and `y` are those of the grid cell nearest to the place, and `lat` and `lng` those of the cell's centre. In a [projection](#projections), a cell whose centre is off the projection's outline gives the place's own `lat` and `lng`, and a place on the far side of the orthographic globe gives `undefined`.

#### `map.addArc(options)`
Add an arc: a curve from one place to another.

```js
const london = map.addPin({ lat: 51.5072, lng: -0.1276 });

const arc = map.addArc({
  from: london,                       // { lat, lng }: a place, or the point addPin() returned
  to: { lat: 40.7128, lng: -74.006 }, // { lat, lng }
  svgOptions: {                       // Visual options
    color: '#e8590c',                 // Stroke colour (default: the map's color)
    width: 0.3,                       // Stroke width in grid units, 0 or more (default: 0.3)
    curvature: 0.2                    // How far it bows, as a fraction of its length (default: 0.2)
  },
  data: { route: 'LHR-JFK' }          // Custom data
});
// Returns: { from: { x, y, lat, lng }, to: { x, y, lat, lng }, data, svgOptions }
```

An arc ends exactly where `from` and `to` fall on the map, in its projection, Web Mercator: what `addArc()` returns has each `x` and `y` in full, and the SVG with 3 decimals. A pin snaps to the nearest cell of the grid, so a pin and an arc end on the same `lat` and `lng` can be up to about 0.7 grid units apart. To end an arc on a pin, pass the point that `addPin()` returns as `from` or `to`, as above: the arc then ends on the pin's cell, where `getSVG()` draws the pin. That holds on the edge of the map too, where a pin's cell can be past 180° of longitude and its `lat` and `lng` a place on the other side of the map. It is the point that this map's `addPin()` returned that does it: a copy of its `lat` and `lng` is a place like any other.

The map is flat and does not wrap: an arc from Tokyo to San Francisco crosses the world map from right to left, and does not leave it at 180° of longitude. On a region that [crosses the 180th meridian](#regions-across-the-180th-meridian), it goes across it. An end outside the map's region is outside the viewBox, as a pin there is. `avoidOuterPins` is for pins only: an arc may start or end at sea.

The arc is a quadratic curve. `curvature` is how far its middle is from the straight line between its ends, as a fraction of that line's length: `0` draws the straight line, and the default, `0.2`, bows it by a fifth of its length toward the top of the map, whichever way it goes. A negative curvature bows it toward the bottom. An arc straight up or down bows to the right.

`getSVG()` draws every arc in one group after the pins, one `<path>` each, in the order they were added. The arc above, on `new DottedMap({ height: 60 })`:

```svg
…<g data-pin="">…</g><g data-arc="" fill="none" stroke="currentColor" stroke-width="0.3" stroke-linecap="round"><path d="M63 14.722Q47.724 7.12 36.953 20.354" pathLength="1" stroke="#e8590c" stroke-width="0.3"/></g></g></svg>
```

The group holds the stroke of each arc that sets none: the map's `color`, 0.3 wide. An arc's own `svgOptions.color` and `svgOptions.width` are its path's `stroke` and `stroke-width`. Page CSS on `[data-arc]` restyles every arc, and a map with no arc has no `<g data-arc="">`. `data` is not drawn.

Each path has `pathLength="1"`: to CSS the arc is 1 long, whatever its size, so a dash of 1 and a gap of 2 cover it, and moving the dash animates its drawing with no script. On a map drawn with `getSVG({ className: 'routes' })` and inline in the page:

```css
@media (prefers-reduced-motion: no-preference) {
  .routes [data-arc] path {
    stroke-dasharray: 1 2;
    stroke-dashoffset: 1;
    animation: draw-arc 2s ease-out forwards;
  }
}

@keyframes draw-arc {
  to { stroke-dashoffset: 0; }
}
```

At an offset of 1 the arc is in the gap and nothing shows; at 0 the dash covers it. An `<img>` cannot see the page's CSS, so it draws the arcs whole. The [arcs guide](https://dotted-world-map.com/arcs/) has the animation running.

The `lat` and `lng` of `from` and `to` are checked as a pin's are (the point of a pin was checked by `addPin()`), and the error names the end: `from.lat must be a finite number, got undefined`, `to.lng must be between -180 and 180, got 181`.

#### `map.getPoints()`
Get all points on the map.

```js
const points = map.getPoints();
// Returns: a dot of the grid as { x, y }, a pin as { x, y, lat, lng, data?, svgOptions? }
```

Only a pin has `lat`, `lng`, `data` and `svgOptions`. In TypeScript a point is `GridDot | Point`, and a check such as `point.lat !== undefined` narrows it to a pin's `Point`.

#### `map.getSVG(options)`
Generate SVG string. Every option can be left out, and so can the argument: `map.getSVG()` draws circles of radius 0.3 in `currentColor`. An SVG that is inline in a page then takes the page's text colour; in a file or an `<img>` it is black.

```js
const svg = map.getSVG({
  shape: 'circle',          // 'circle' | 'hexagon' (default: 'circle')
  backgroundColor: '#f0f0f0', // Background color (default: 'transparent')
  color: '#333333',         // Point color (default: 'currentColor')
  radius: 0.3,              // Point size in grid units, a finite number of 0 or more (default: 0.3); see below
  title: 'Offices',         // The map's name for screen readers (default: none)
  description: 'Our 4 offices', // What the map shows, for screen readers; needs a title (default: none)
  className: 'w-full text-slate-400', // The class of the root <svg> (default: none)
  countryColors: { FRA: '#e11d48' }, // A colour for the dots of each country listed (default: none); see below
  interactive: false        // Pins the keyboard reaches, for dotted-world-map/interactive (default: false); see below
});
```

`radius` is in grid units: one unit is the distance between two neighbouring dots in a row, so at `0.5` a dot touches the neighbouring dot. The default is `0.3` for both shapes, which leaves a gap of 0.4 between two dots. It means the same size for both shapes:

| `shape` | `radius` is | A dot is | At `radius: 0.5` |
| --- | --- | --- | --- |
| `'circle'` | the radius of the circle | 2 × `radius` wide and tall | a circle touches the next one in its row |
| `'hexagon'` | the distance from the centre to the middle of a side | 2 × `radius` wide, and 4 × `radius` ÷ √3 (about 2.31 × `radius`) tall | on the diagonal grid, the hexagons tile edge to edge |

A hexagon has a corner straight up, a corner straight down, and a flat side on the left and on the right. Its corners are at `(x, y ± 2r/√3)` and `(x ± r, y ± r/√3)`, so it wraps exactly around the circle of the same `radius`. A pin's `svgOptions.radius` means the same.

Upgrading from 1.x: `radius` defaults to `0.3` (1.x: `0.5`), so pass `radius: 0.5` to keep dots that touch. A hexagon is drawn smaller for the same `radius`. 1.x put its corners 2 × `radius` from the centre, which is √3 times (about 1.73) the size above. Multiply a hexagon's `radius`, and a pin's `svgOptions.radius` on a hexagon map, by 1.732 to keep the same picture: `0.22` becomes `0.38`. A circle of a given `radius` is drawn as before.

`title` and `description` say what a screen reader gets:

- With a `title`, the map is one named image. The root has `role="img"` and `aria-label` with the title, a `<title>` is its first child, and a `<desc>` with the `description` follows when there is one:
  `<svg … role="img" aria-label="Offices"><title>Offices</title><desc>Our 4 offices</desc>…`
- Without a `title`, the root has `aria-hidden="true"`: an unnamed picture of dots is decoration, and a screen reader skips it. Thousands of unnamed shapes are not read out. A `title` that is empty or only white space counts as none, and a `description` is written only with a `title`.

Pass a `title` when the map carries meaning, such as office locations. A map inside an element that has its own label, or in an `<img>` with an `alt`, needs none. Both texts are trimmed and XML-escaped, and the characters XML cannot hold (such as NUL) are left out. A `title` or a `description` that is not a string throws a `TypeError` that names the option.

`className` sets the `class` of the root `<svg>`, so utility classes or a CSS module can size and theme the map with no change to the string: `map.getSVG({ className: 'w-full text-slate-400' })` gives `<svg … class="w-full text-slate-400" …>`. It is trimmed and XML-escaped, and the characters XML cannot hold are left out. Without it, or when it is empty or only white space, the root has no `class`. No other element has a `class` or an `id`. A `className` that is not a string throws a `TypeError` that names the option.

The dots of each country are in a group of their own, and every pin is in one group after them, so the page's CSS and scripts can reach them:

```svg
<svg …><g fill="currentColor"><g data-country="USA">…</g><g data-country="CAN">…</g>…<g data-pin="">…</g></g></svg>
```

`data-country` is the country's code, as in `countries` (`FRA`). The groups come in the order of each country's first drawn dot, from the top, and a country with no dot on the map has no group. A pin replaces the dot under it. `<g data-pin="">` is written on a map with no pin too. A map with arcs has a `<g data-arc="">` after the pins: see [`map.addArc(options)`](#mapaddarcoptions).

Each pin has a `data-index`, and a `data-label` and a `<title>` when it has a `label`:

```svg
<g data-pin=""><circle cx="17" cy="4.33" r="0.6" data-index="0" data-label="Paris"><title>Paris</title></circle>…</g>
```

`data-index` is the number of `addPin()` calls on the map before the one that added the pin, counting those that stored nothing (a pin `avoidOuterPins` rejected) and those whose pin a later one replaced. So for pins added in a loop, `data-index` is the pin's index in the list, and a script finds its data with `pins[index]`.

With `interactive: true`, each pin also has `tabindex="0"` and `role="button"`, so the Tab key reaches it (in the order of the SVG, which is the order of `getPoints()`, not of `addPin()`), and [`dotted-world-map/interactive`](#dotted-world-mapinteractive) calls `onClick` on Enter. The root then has `role="group"` (with the `title` as its `aria-label`) in place of `role="img"` or `aria-hidden="true"`: a screen reader reads nothing inside an image or a hidden element, and it would skip the buttons. It still skips the dots, which have no name. Give each pin a `label`: it is the button's name. An `interactive` that is not a boolean throws a `TypeError`.

With the default `color`, each dot takes the colour of its group, so three lines of CSS highlight countries on a map inside `.map`:

```css
.map { color: #8c959f; }
.map [data-country='FRA'],
.map [data-country='DEU'] { color: #0969da; }
```

A `color` passed to `getSVG()` is the dots' `fill`: set `fill` in place of `color` in these rules to override it. One listener on `.map` handles hover and click for every country: `event.target.closest('[data-country]')?.dataset.country`. [`dotted-world-map/interactive`](#dotted-world-mapinteractive) is that listener, for pins too.

Page CSS cannot reach an SVG used as a file, an `<img>` or a CSS background: a social image, an export, an email. There, `countryColors` writes the colours into the SVG. It maps a country's code to a CSS colour, so it covers both a highlight and a simple choropleth:

```js
map.getSVG({ color: '#8c959f', countryColors: { FRA: '#0969da', DEU: '#0969da' } });
// <g fill="#8c959f">…<g data-country="FRA" fill="currentColor" color="#0969da">…</g>…
```

Each colour is checked as `color` is, and goes on the country's group as its `color`, with `fill="currentColor"` so that it shows whatever the map's `color` is. No dot and no pin gets a `fill` from it: a pin stays in its own colour or the map's. A code that is not in `countries.geo.json` throws the same `Invalid country codes: …` error as the constructor's `countries`; the `without-countries` entry has no list of codes, so there a code that no group has colours nothing. A country with no dots on the map draws nothing. A `countryColors` that is not an object throws a `TypeError` that names it.

Use CSS on `data-country` for a map inline in a page: it follows the page's theme, and hover needs no new SVG. Use `countryColors` when the SVG leaves the page. CSS on the group still wins over `countryColors`, so the two can be mixed.

A colour (`color`, `backgroundColor`, each colour of `countryColors`, and a pin's or an arc's `svgOptions.color`) is written as given when it is one of:

- a hex colour of 3, 4, 6 or 8 digits: `#abc`, `#abcd`, `#a1b2c3`, `#a1b2c3d4`;
- a word of letters: a named colour, `currentColor`, `transparent`, `inherit`;
- `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, `color-mix()` or `var()`, such as `rgb(0 0 0 / 50%)`, `oklch(60% 0.15 50)` or `var(--dot)`. Inside the brackets it takes letters, digits, spaces, balanced brackets and `. , % / + - #`, and never `url(`.

Anything else throws: see [Options that cannot be drawn](#options-that-cannot-be-drawn).

### Static Methods

#### `getMapJSON(options)`
Precompute map data for lightweight bundle.

```js
import { getMapJSON } from 'dotted-world-map';

const mapData = getMapJSON({ height: 60, grid: 'diagonal' });
```

It takes the map options of `new DottedMap()` and returns a JSON string in the versioned format that [Precomputing the map](#precomputing-the-map) describes. With `avoidOuterPins: true` the result also holds the country polygons, which `avoidOuterPins` needs on a precomputed map.

#### `clearCache()`
Empties the cache of computed grids, which holds at most 16 of them (see [Performance](#performance)). It takes no argument and returns nothing.

```js
import { clearCache } from 'dotted-world-map';

clearCache();
```

### `dotted-world-map/interactive`

An optional entry for hover, focus, click and Enter on the pins, arcs and countries of a map that is already in the page, drawn in the browser or sent as HTML from a server. It reads only the SVG's hooks (`data-index`, `data-label`, `data-country`) and imports nothing, so a page that draws the map on the server ships this entry and not the library.

```js
import { interactive } from 'dotted-world-map/interactive';

const offices = [{ name: 'London', staff: 40 }, { name: 'Tokyo', staff: 12 }];
// The SVG was drawn with: for (const o of offices) map.addPin({ ...o, label: o.name })
const detach = interactive(document.querySelector('#map'), {
  pins: offices,                  // `data` of a pin is pins[data-index]
  countries: { GBR: 'Head office' }, // `data` of a country is countries[code]
  onHover(target, event) {
    // target is null when the pointer or the focus leaves a pin or a country.
  },
  onClick(target, event) {
    if (target.type === 'pin') console.log(target.data?.staff);
  },
});
// detach() removes the listener.
```

`interactive(element, options)` adds one listener function to `element`, the `<svg>` or any element around it, for `pointerover`, `pointerout`, `focusin`, `focusout`, `click` and `keydown`. Every pin and country shares it, so an SVG that is drawn again inside `element` needs no new call. It returns a function that removes the listener.

Each callback gets a target and the DOM event:

| Field | Pin | Arc | Country |
| --- | --- | --- | --- |
| `type` | `'pin'` | `'arc'` | `'country'` |
| `index` | its `data-index` | its `data-index` | `undefined` |
| `country` | `undefined` | `undefined` | its `data-country`, such as `'FRA'` |
| `label` | its `data-label`, if any | its `data-label`, if any | `undefined` |
| `data` | `pins[index]` | `arcs[index]` | `countries[country]` |
| `element` | the pin's `<circle>` or `<polygon>` | the arc's element | the country's `<g>` |

- `onHover(target, event)` is called when the pointer or the keyboard focus moves onto a pin, an arc or a country, and with `null` when it moves off to anything else. Moving between two dots of the same country does not call it, but the gap between two dots is not the country: a tooltip on a country hides and shows again as the pointer crosses the gaps.
- `onClick(target, event)` is called on a click, and on Enter or Space on a focused pin (with `interactive: true` in `getSVG()`). Space has its default, scrolling the page, prevented.
- An arc is an element with a `data-index` inside a `<g data-arc="">`. The arcs of `map.addArc()` have no `data-index` yet, so the entry does not report them; it reads them once they do.

A tooltip is an element of the page that `onHover` fills and places: see the [tooltip guide](https://dotted-world-map.com/tooltips/). Each pin's `<title>` is also the browser's own tooltip, with no script.

In TypeScript, `interactive<TPin, TArc, TCountry>` types the `data` of each kind, and `target.type === 'pin'` narrows a `MapTarget` to a pin. The types use the DOM's `Element` and `Event`, so the project's `lib` needs `"dom"`.

### `dotted-world-map/globe`

The world's land as dots on a sphere, drawn as the half that faces a given place (an orthographic view), as an SVG string. `DottedGlobe` and `clearGlobeCache` need no DOM, so they run on the server, at the edge or in a build. `spin` turns a globe in the browser. The entry exports `DottedGlobe` (by name and by default), `spin` and `clearGlobeCache`, and the types `GlobeSettings`, `GlobePin`, `GlobePinOptions`, `Arc`, `ArcOptions`, `Limb`, `Outline`, `GlobeSvgSettings`, `LatLng`, `SpinOptions`, `SpinTarget` and `Spinner`.

```js
import { DottedGlobe, spin, clearGlobeCache } from 'dotted-world-map/globe';

const globe = new DottedGlobe({ height: 60 });
globe.addPin({ lat: 51.5, lng: -0.13, svgOptions: { color: '#e11d48' } });
globe.addArc({ from: { lat: 51.5, lng: -0.13 }, to: { lat: 35.7, lng: 139.7 } });
const svg = globe.getSVG({ center: { lat: 30, lng: 0 }, outline: true, title: 'World globe' });

// In the browser:
const spinner = spin(document.getElementById('globe'), globe, { speed: 10 });
spinner.stop();
```

Each option is checked when it is given, and an option that cannot be drawn throws an error that names it: a `TypeError` for a wrong type (`title must be a string, got 5`) and a `RangeError` for a value out of range or a string that is not a colour (`limb.size must be between 0 and 1, got 2`, `svgOptions.color must be a CSS colour, got "url(x)"`). A colour is what `getSVG()` of the map takes: a hex colour, a word such as `red`, `currentColor` or `transparent`, or a CSS colour function or `var()`.

#### `new DottedGlobe({ height })`

| Option | Default | What it is |
| --- | --- | --- |
| `height` | required | The globe's diameter in grid units, the distance between two neighbouring dots of a row. A globe of `height: 60` has about 13,000 places for a dot, and land on about 3,800. |

Throws a `RangeError` when `height` is not a positive finite number (`height must be a positive finite number, got 0`, for any type), and when the sphere would have more than 1,000,000 places for a dot (`A globe of height 2000 has 14511992 places for a dot, above the limit of 1000000: lower height`). The dots of each `height` are computed once and kept in a cache of at most 16 globes. `globe.height` is the height it was given. `DottedGlobe<TData>` types the `data` of its pins.

#### `globe.addPin({ lat, lng, data, svgOptions })`

Stores a pin, drawn at its place on each view that faces it, and returns a copy of it.

| Option | Default | What it is |
| --- | --- | --- |
| `lat` | required | From -90 to 90. |
| `lng` | required | From -180 to 180. |
| `data` | none | Anything; kept on the pin. |
| `svgOptions.color` | the globe's `color` | A CSS colour. |
| `svgOptions.radius` | twice the `radius` of `getSVG()`, so 0.6 | In grid units, 0 or more. |

Throws a `TypeError` when the pin is not an object (`pin must be an object with lat and lng, got …`) or `lat` or `lng` is not a finite number, and a `RangeError` when one is out of range (`pin.lat must be between -90 and 90, got 95`), `svgOptions.radius` is below 0, or `svgOptions.color` is not a colour.

#### `globe.addArc({ from, to, svgOptions })`

Stores the shortest arc over the sphere from `from` to `to`, a great circle, drawn where it faces the viewer, and returns a copy of it. Two equal places have no arc; between two antipodes it goes through the North Pole.

| Option | Default | What it is |
| --- | --- | --- |
| `from`, `to` | required | `{ lat, lng }`, checked as a pin's place (`arc.from.lat must be …`). |
| `svgOptions.color` | the globe's `color` | A CSS colour. |
| `svgOptions.width` | 0.2 | The width of the line in grid units, 0 or more. |

Throws a `TypeError` when the arc is not an object (`arc must be an object with from and to, got …`), and as `addPin` does for each place and for `svgOptions`.

#### `globe.getSVG(options)`

Writes the half of the globe that faces `center` as an SVG string. The `viewBox` is `height + 1` wide and high, from -0.5. Every option can be left out.

| Option | Default | What it is |
| --- | --- | --- |
| `center` | `{ lat: 0, lng: 0 }` | The place at the centre of the view: `lat` from -90 to 90, `lng` any finite number. |
| `color` | `'currentColor'` | The colour of the dots, and of the pins, arcs and outline that set none of their own. |
| `backgroundColor` | `'transparent'` | A rectangle under the globe; none for `transparent`. |
| `radius` | `0.3` | The radius of a dot at the centre, in grid units, 0 or more. |
| `limb.size` | `0.5` | The factor of a dot's radius at the edge of the disc, from 0 to 1. `{ size: 1 }` draws every dot alike. |
| `limb.opacity` | `1` | The factor of a dot's opacity at the edge of the disc, from 0 to 1. |
| `outline` | `false` | A circle around the sphere: `true`, or `{ color, width }` (by default the globe's `color` and 0.1). |
| `countryColors` | none | A colour for the dots of each country it lists, by its code: `{ FRA: '#e11d48' }`. |
| `title` | none | The globe's name for a screen reader: the SVG gets `role="img"`, `aria-label` and a `<title>`. Without it the SVG is `aria-hidden="true"`. |
| `description` | none | A sentence after the `title`, in a `<desc>`. |
| `className` | none | The `class` of the root `<svg>`. |

Throws a `TypeError` for a `center` that is not an object, a number option that is not a finite number, a `limb` that is not an object, an `outline` that is neither a boolean nor an object, a `countryColors` that is not an object, and a `title`, `description` or `className` that is not a string. Throws a `RangeError` for a number out of its range and for a colour that is not one, `countryColors.FRA` included. A code of `countryColors` that is not in `countries.geo.json` throws an `Error`: `Invalid country codes: XXX`. Text is escaped, as the map's is.

#### `spin(element, globe, options)`

Draws `globe` into `element` (any `HTMLElement`, such as a `<div>`) and turns it on each animation frame, and by dragging. Each frame is one `globe.getSVG(options)` with the frame's `center`, written to `element.innerHTML`. It returns `{ stop }`: `stop()` stops the turning and the dragging, removes its listeners and leaves the last frame drawn.

| Option | Default | What it is |
| --- | --- | --- |
| `speed` | `10` | Degrees of longitude a second; positive turns it as the Earth does. 0 turns it only when it is dragged. It is 0 when the reader asks for reduced motion (`prefers-reduced-motion: reduce`). |
| `drag` | `true` | Turn the globe by dragging it with a mouse, a pen or a finger; the element gets `touch-action: none` and `cursor: grab`. |
| `onFrame` | none | Called after each frame is drawn, with the `{ lat, lng }` centre of its view. |
| every option of `getSVG()` | as `getSVG()` | `center` is where it starts. |

Throws a `TypeError` when `speed` is not a finite number (`speed must be a finite number, got NaN`). The first frame is drawn before `spin` returns, so an option that `getSVG()` refuses throws from `spin`.

#### `clearGlobeCache()`

Empties the cache of computed globes, which holds at most 16 of them. It takes no argument and returns nothing.

### TypeScript

`DottedMap` is a class in both entries, exported by name and by default: `new DottedMap(…) instanceof DottedMap` is `true`. The types of its arguments and results are named exports of the entry they belong to:

```ts
import { DottedMap } from 'dotted-world-map';
import type { GridDot, Pin, Point, Region, SvgSettings } from 'dotted-world-map';
```

| Type | What it is |
| --- | --- |
| `Settings`, `MapSettings` | `Settings` is the argument of `new DottedMap()` and of `getMapJSON()`, and `MapSettings` is the same without `avoidOuterPins`. Main entry only. |
| `WithoutCountriesSettings` | The argument of `new DottedMap()` in the `without-countries` entry. That entry only. |
| `MapData` | A precomputed map: `JSON.parse(getMapJSON(…))`. |
| `Region` | A `region`: `{ lat: { min, max }, lng: { min, max } }`. |
| `Pin`, `SvgOptions` | The argument of `addPin()` and `getPin()`, and its `svgOptions`. |
| `Point` | The point of a pin: what `addPin()` and `getPin()` return, with `x`, `y`, `lat`, `lng`, `data?` and `svgOptions?`. |
| `GridDot` | A dot of the grid: `{ x, y }`. `getPoints()` returns `(GridDot \| Point)[]`. |
| `Arc`, `ArcSvgOptions` | The argument of `addArc()`, and its `svgOptions`. |
| `PlacedArc` | An arc as `addArc()` returns it: `from` and `to`, each with `x`, `y`, `lat` and `lng`, then `data?` and `svgOptions?`. |
| `SvgSettings` | The argument of `getSVG()`. |
| `Projection`, `ProjectionName` | A `projection`: `{ name, center? }`, as dotted-map 3.x types it, and its ten names. |
| `ProjectionMaths` | The maths of one projection, such as `robinson`: the `projection` of the `without-countries` entry. |

The type argument of a map is the type of its pins' and arcs' `data`. `Pin`, `Point`, `Arc` and `PlacedArc` take the same argument:

```ts
interface Office {
  name: string;
}

const map = new DottedMap<Office>({ height: 60 });
const point = map.addPin({ lat: 48.8534, lng: 2.3488, data: { name: 'Paris' } });
point?.data?.name; // string | undefined
map.getPoints(); // (GridDot | Point<Office>)[]

map.addPin({ lat: 40.73061, lng: -73.935242, data: { nmae: 'New York' } });
// error TS2353: Object literal may only specify known properties, and 'nmae' does not exist in type 'Office'.
```

A map with no type argument takes any `data`, and gives it back as `unknown`.

Upgrading from 1.x: `data` was `any`, so write `new DottedMap<MyData>(…)` where the code reads `point.data`. `const { DottedMap } = require(…)` may replace `require(…).default`. Build a map with `new`: a class throws when it is called without, and 1.x did not. A method that is read off a map still works without it, as in `const { getSVG } = map`. `getPoints()` returns `(GridDot | Point)[]` (1.x: `Point[]`, though a dot never had `lat` or `lng`): check `point.lat !== undefined` before reading a pin's `lat`, `lng` or `data`.

### Map data

Map data: Natural Earth, public domain. The country outlines in `src/countries.geo.json` are [Natural Earth](https://www.naturalearthdata.com/)'s Admin 0 countries at 1:110m, version 4.1.0, as the [`world-atlas`](https://www.npmjs.com/package/world-atlas) package carries them; Bermuda and Malta, which that scale leaves out, are from its 1:50m data. `scripts/build-countries.mjs` writes the file (`node scripts/build-countries.mjs`; running it again changes nothing), keeps each country's code and name as they were, splits French Guiana (`GUF`) from France as before, and cuts the rings of Fiji and Russia at 180°.

Disputed borders are Natural Earth's default view, which draws a border where the land is controlled in practice. Crimea is drawn as part of Russia (`RUS`), not Ukraine (`UKR`). Kosovo (`CS-KM`), Northern Cyprus (`CYN`), Somaliland (`SOL`), Western Sahara (`ESH`), Taiwan (`TWN`) and the West Bank (`PSE`) are each their own country, as they were. A map that needs another view of a border can draw its own countries with the `without-countries` entry.

## Security Features

### Escaped Output
Every string written into the SVG is escaped, and every number written is a finite number, so no option can add markup or script to the output.

### Options that cannot be drawn
A colour, a radius or a shape that cannot be drawn is not replaced by a default. `getSVG()`, `addPin()` and `addArc()` throw an error whose message names the option, and nothing is written or stored:

| Option | Valid | Error |
| --- | --- | --- |
| `shape` | `'circle'` or `'hexagon'`. | `RangeError`; `TypeError` when it is not a string |
| `color`, `backgroundColor`, `svgOptions.color`, each colour of `countryColors` (named as `countryColors.FRA`) | A colour in CSS syntax: the forms are listed under [`map.getSVG(options)`](#mapgetsvgoptions). | `RangeError`; `TypeError` when it is not a string |
| `radius`, `svgOptions.radius`, and an arc's `svgOptions.width` | A finite number of 0 or more. A string such as `'5px'` is not read as a number. | `TypeError` when it is not a finite number; `RangeError` when it is negative |
| An arc's `svgOptions.curvature` | A finite number: negative bows the arc the other way. | `TypeError` |

A pin's `svgOptions` are checked in `addPin()`, and an arc's in `addArc()`, so the error points at the pin or the arc. `getSVG()` checks them again when it writes them, for a point or an arc that changed after it was added.

```js
try {
  map.addPin({
    lat: 40.7,
    lng: -73.9,
    svgOptions: { color: 'javascript:alert(1)' },
  });
} catch (error) {
  console.error(error.message); // 'svgOptions.color must be a CSS colour, got "javascript:alert(1)"'
}

try {
  map.getSVG({ color: '#12345' });
} catch (error) {
  console.error(error.message); // 'color must be a CSS colour, got "#12345"'
}

try {
  map.getSVG({ radius: '5px' });
} catch (error) {
  console.error(error.message); // 'radius must be a finite number, got "5px"'
}

try {
  map.getSVG({ shape: 'square' });
} catch (error) {
  console.error(error.message); // "shape must be 'circle' or 'hexagon', got \"square\""
}
```

Upgrading from 1.x: the default `color` is `currentColor` (1.x wrote `current`, which is not a colour, and browsers drew black), so pass `color: '#000'` to keep black dots when the SVG is inline in a page whose text is not black. A colour, a radius or a shape that 1.x replaced without a word by `#000000`, `0.5` or circles now throws: fix the value, or catch the error where the value comes from user input. A radius above 1000 is drawn as given. A pin's `svgOptions.radius` of `0` is drawn with `r="0"` (1.x drew the map's radius): leave it out to get the default, twice the map's radius. `getSVG()` can be called with no argument.

### Input Validation
`new DottedMap()` and `getMapJSON()` check their settings and throw before any map is computed:

| Setting | Limit | Error |
| --- | --- | --- |
| `height`, `width` | Each one given must be a finite number above 0 (`NaN`, `Infinity`, `0` and negative numbers are refused). At least one is required. | `RangeError`; `Error` when both are missing |
| `region.lat.min`, `region.lat.max` | Between −85.0511287798066 and 85.0511287798066, the Web Mercator latitude range, with no `projection` or with `'mercator'`: Mercator has no value at the poles. Between −90 and 90 in the other projections. | `RangeError` |
| `region.lng.min`, `region.lng.max` | Between −180 and 180. `lng.min > lng.max` crosses the 180th meridian (see [Regions across the 180th meridian](#regions-across-the-180th-meridian)); `lng.min` equal to `lng.max`, or `180` to `-180`, is refused, as is `lat.min` at or above `lat.max`. | `RangeError` out of range; `Error` with no width or height |
| Grid size | At most 1,000,000 cells (columns × rows). The world map reaches it at a height of about 690 on the vertical grid and about 640 on the diagonal grid, which has more rows. | `RangeError` |
| `countries` | An array of country codes: the ids of `countries.geo.json`, which are ISO 3166-1 alpha-3 codes in capitals (`FRA`). Northern Cyprus and Somaliland have no ISO code: they are `CYN` and `SOL`. Kosovo is `CS-KM`. | `Error` |
| `grid` | `'diagonal'` (the default) or `'vertical'` (the default in 1.x). | `Error` |
| `projection` | An object whose `name` is one of the ten of [Projections](#projections). | `RangeError` for another name; `TypeError` when it is not an object |
| `projection.center` | An object; `lat` between −90 and 90 and `lng` between −180 and 180, each a number or left out. | `RangeError`; `TypeError` when it is not an object |
| `region` and `projection` | The projection draws some of the region: an orthographic globe with the whole region on its far side draws none. | `RangeError` |

A map of `countries` without a `region` uses the countries' own bounding box, which may pass the latitude limit (Antarctica does), and crosses the 180th meridian for Russia and Fiji.

```js
try {
  new DottedMap({ height: NaN });
} catch (error) {
  console.error(error.message); // "height must be a positive finite number, got NaN"
}

try {
  new DottedMap({
    height: 60,
    region: { lat: { min: -90, max: 90 }, lng: { min: -180, max: 180 } },
  });
} catch (error) {
  console.error(error.message); // "region.lat.min must be between -85.0511287798066 and 85.0511287798066, got -90"
}

try {
  new DottedMap({ height: 2000 });
} catch (error) {
  console.error(error.message); // "The map grid has 4204 columns × 2310 rows = 9711240 cells, above the limit of 1000000: lower height or width"
}

try {
  new DottedMap({ height: 60, countries: ['INVALID'] });
} catch (error) {
  console.error(error.message); // "Invalid country codes: INVALID"
}

try {
  new DottedMap({ height: 60, countries: ['-99'] });
} catch (error) {
  console.error(error.message); // "Invalid country codes: -99 (-99 was the id of two territories: use CYN for Northern Cyprus or SOL for Somaliland)"
}
```

Upgrading from 1.x: a `height` or `width` of `0` is now an error (leave the setting out instead), the limit of 10,000 on each side is replaced by the cell limit, and a `region` must stay inside the ranges above. The country code `'-99'` is now an error: use `'SOL'` for Somaliland, which is what `'-99'` drew, and `'CYN'` for Northern Cyprus, which 1.x could not draw on its own.

## Bundle Size Optimization

### Precomputing the map

For browser and React Native apps, you can precompute the grid to reduce bundle size and improve performance:

```js
// Step 1: Precompute during development
const { getMapJSON } = require('dotted-world-map');

const mapJsonString = getMapJSON({ height: 60, grid: 'diagonal' });
console.log(mapJsonString);
// Save this string to a file for your frontend
```

The string is a compact JSON object with a format version. This is France at `height: 8` on the vertical grid:

```json
{"version":2,"grid":"vertical","width":8,"height":8,"region":{"lat":{"min":41.38,"max":51.149},"lng":{"min":-4.592,"max":9.56}},"rows":[[],[4,1],[2,6],[1,6],[2,5],[2,5],[2,5],[4,1]],"countries":["FRA"],"countryRuns":[0,29]}
```

`rows` has one array for each row of the grid, from the top. A row lists its runs of dots from the left, two numbers for each run: the column of its first dot, then the number of dots in it. `[2,6]` is six dots, in columns 2 to 7. `countries` lists the codes of the countries that have dots, in the order of their first dot, and `countryRuns` gives each dot its country, in the order of `rows`: two numbers for each run of dots in one country, the index of the country in `countries`, then the number of dots. `[0,29]` is all 29 dots in France. The `without-countries` entry rebuilds every dot, its country and the projection from these fields, so nothing else is stored. A map without `countries` and `countryRuns` is drawn with every dot in one `<g>`, with no `data-country`.

A map whose `region` [crosses the 180th meridian](#regions-across-the-180th-meridian) keeps `lng.min > lng.max`, still at `version: 2`: its dots are stored by column and row, so any 2.x `without-countries` entry draws them. Read it with this release or a later one to place pins and arcs on it: an earlier one puts them in the wrong place, most of them off the map.

The world map without the country polygons, in bytes, in the format of 1.x and in this one. The country of each dot (`countries` and `countryRuns`) is 60 to 67% of it:

| `height`, `grid` | 1.x format | 2.0 | 2.0 gzipped |
| --- | ---: | ---: | ---: |
| 60, vertical | 64,429 | 5,683 | 2,235 |
| 60, diagonal | 124,511 | 6,351 | 2,428 |
| 200, vertical | 767,944 | 21,873 | 7,442 |
| 200, diagonal | 1,440,881 | 25,137 | 8,291 |

`getMapJSON` leaves the country polygons out, because only `avoidOuterPins` reads them and they are nearly all of the data: the world map at `height: 60` on the default grid is 6.4 KB without them and 182 KB with them. Pass `avoidOuterPins: true` to `getMapJSON` only when the app builds the map with `avoidOuterPins: true`:

```js
const mapJsonString = getMapJSON({ height: 60, grid: 'diagonal', avoidOuterPins: true });
```

`new DottedMap({ map, avoidOuterPins: true })` from the `without-countries` entry throws when `map` has no polygons. The error says to pass `avoidOuterPins: true` to `getMapJSON`.

The `without-countries` entry checks each field of the map it reads before it builds a map, and throws an error that names the field. Among them:

| Field | Refused | Error |
| --- | --- | --- |
| `width`, `height` | A value that is not a finite number | `TypeError`: `map.width must be a finite number` |
| `width`, `height` | 0 or less, which no `viewBox` can draw | `RangeError`: `map.width must be more than 0, got -5` |
| `poly`, with `avoidOuterPins: true` | Anything but a GeoJSON `Feature` with a `MultiPolygon` geometry whose coordinates are polygons of one or more rings, each a closed ring (its last position the same as its first) of 4 or more `[lng, lat]` pairs of finite numbers | `TypeError`: `map.poly must be a GeoJSON Feature with a MultiPolygon geometry: polygons of closed rings of 4 or more [lng, lat] pairs of finite numbers` |

`poly` is read only with `avoidOuterPins: true`, and checked once for each map object, as the dots are: a map object that was read once is not walked again. No other field of the JSON is read: a `land` key, for one, is ignored.

A map made with a [`projection`](#projections) stores it, with its centre in full: `"projection":{"name":"robinson","center":{"lat":0,"lng":0}}`. The `without-countries` entry draws such a map with no maths at all. To place pins on it, import the projection's maths from that entry and pass them as `projection`; a bundler keeps only the projections the app imports:

```js
import DottedMap, { robinson } from 'dotted-world-map/without-countries';
import map from './robinson-map.json'; // getMapJSON({ height: 60, projection: { name: 'robinson' } })

const dottedMap = new DottedMap({ map, projection: robinson });
dottedMap.addPin({ lat: 48.8566, lng: 2.3522 });
```

Without them, `addPin` and `getPin` throw an error that names the import, and the constructor throws when `projection` is the maths of another projection than `map.projection`. The main entry exports the same ten names.

```js
// Step 2: Use lightweight version in your app
import DottedMap from 'dotted-world-map/without-countries';
import MyMapString from './myMap'; // Your precomputed map data

const MyComponent = () => {
  // Super fast because it's precomputed ⚡️
  const map = new DottedMap({ map: JSON.parse(MyMapString) });

  map.addPin({
    lat: 40.73061,
    lng: -73.935242,
    svgOptions: { color: '#d6ff79', radius: 0.4 },
  });

  const svgMap = map.getSVG({
    radius: 0.22, // In grid units: at 0.5 a dot touches the next one
    color: '#423B38',
    shape: 'circle',
    backgroundColor: '#020300',
  });

  return (
    <div>
      <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svgMap)}`} />
    </div>
  );
};
```

Upgrading from 1.x: regenerate every precomputed map with `getMapJSON` from 2.0. A map made by 1.x has no `version`, and the `without-countries` entry refuses it: `new DottedMap({ map })` throws `map.version must be 2, got undefined: regenerate the map with getMapJSON from 2.x`. Code that read fields of the JSON itself, such as `points` or `X_MIN`, must change: the format holds only the fields shown above, and `poly` with `avoidOuterPins: true`. A map whose fields are not what `getMapJSON` writes throws an error that names the field.

### Bundle Size Comparison

What an app's bundle pays, with every dependency inside: the ES module entry bundled and minified by the repository's tsup, for the browser. The numbers are from [`docs/numbers.md`](numbers.md), which `node scripts/measure.mjs` writes after `npm run build`; gzip is `node:zlib` at its default level.

| Bundle | Minified | Gzipped | Use Case |
|--------|---------:|--------:|----------|
| `dotted-world-map` | 67,441 B | 46,243 B | Full functionality with countries |
| `dotted-world-map/without-countries` and a precomputed world map (`height: 60`) | 17,878 B | 8,005 B | Precomputed maps only |
| The same with `robinson` imported to place a pin, and a precomputed Robinson world map (`height: 60`) | 20,133 B | 9,090 B | A precomputed map in a projection, with pins: only the projection imported is bundled |
| The precomputed world map alone (`getMapJSON({ height: 60 })`: default grid, no polygons) | 6,351 B | 2,428 B | The data the `without-countries` entry reads (1.x format: 124,511 B) |

The package has no runtime dependency, so the published entry files hold all of it: 67,693 B (`index.mjs`) and 15,894 B (`without-countries.mjs`) minified. `npm run size`, which CI runs, fails when the gzipped size of a published file grows by more than 10% over `size-baseline.json`.

## Performance

The first map with given settings computes its grid: each grid cell is tested against the country polygons whose bounding box holds it, and a cell in open sea against none. The grid is then cached.

Time to build the world map on the default grid, from [`docs/numbers.md`](numbers.md), which `node scripts/measure.mjs` writes after `npm run build` (Node 26.15.0, Intel Core i7-14700; times vary by machine):

| `height` | dots | first map in a fresh process (median of 5) | second map, from the cache (median of 5) |
|---|---:|---:|---:|
| 60 | 3,085 | 42.1 ms | 0.049 ms |
| 100 | 8,549 | 76.9 ms | 0.053 ms |

### Caching

A later map with the same settings reads its grid from the cache instead of building it again.

The cache holds at most 16 grids, one for each combination of `height`, `width`, `countries`, `region` and `grid`. The 17th pushes out the least recently used one, which is computed again the next time it is asked for. `getMapJSON()` reads and fills the same cache as `new DottedMap()`.

`clearCache()` empties the cache, for a server that wants the memory back or a test that needs a cold start:

```js
import DottedMap, { clearCache } from 'dotted-world-map';

new DottedMap({ height: 60 }); // computed
new DottedMap({ height: 60 }); // from the cache
clearCache();
new DottedMap({ height: 60 }); // computed again
```

## Migrating from 1.x to 2.0

2.0 changes defaults, markup and the precomputed format, and it throws where 1.x drew something wrong without a word. Each row is one breaking change: what changed, and what a 1.x caller does to keep working. The sections linked from a row have the details.

| Change in 2.0 | What to do |
| --- | --- |
| **Name:** renamed from `@setkernel/dotted-map-next` to `dotted-world-map` (#125). | Change the install line and the imports: `npm install dotted-world-map`, `import { DottedMap } from 'dotted-world-map'`, and `dotted-world-map/without-countries`. |
| **Node.js:** the package needs Node.js 22.12 or newer (1.x: 14). | Upgrade Node. Node 20 reached end of life in April 2026. |
| **Dependencies:** `proj4` is no longer a dependency: the projection is built in. | If your own code imports `proj4`, add it to your own `dependencies`. |
| **Class:** `DottedMap` is a class, exported by name too. Calling it without `new` throws (1.x worked without). Pin `data` is typed by the map's type argument and read back as `unknown` without one (1.x: `any`). See [TypeScript](#typescript). | Call it with `new`. Write `new DottedMap<MyData>(…)` where the code reads `point.data`. |
| **`getPoints()` type:** it returns `(GridDot \| Point)[]` (1.x: `Point[]`, though a dot of the grid never had `lat` or `lng`). See [`map.getPoints()`](#mapgetpoints). | Check `point.lat !== undefined` before reading a pin's `lat`, `lng` or `data`, and type a list of its points as `(GridDot \| Point)[]`. |
| **Grid:** `grid` defaults to `'diagonal'` (1.x: `'vertical'`). | Pass `grid: 'vertical'` to keep the 1.x points. |
| **Dot size:** `radius` defaults to `0.3` (1.x: `0.5`), in grid units for both shapes. See [`map.getSVG(options)`](#mapgetsvgoptions). | Pass `radius: 0.5` to keep dots that touch. |
| **Hexagon size:** a hexagon's `radius` reaches the middle of a side, as a circle's does. 1.x put the corners at 2 × `radius`, √3 times wider. | Multiply a hexagon's `radius`, and a pin's `svgOptions.radius` on a hexagon map, by 1.732: `0.22` becomes `0.38`. |
| **Colour:** `color` defaults to `currentColor` (1.x wrote `current`, which is not a colour, and browsers drew black). | Pass `color: '#000'` to keep black dots on a page whose text is not black. |
| **Invalid options throw:** `getSVG()` and `addPin()` throw on a colour, radius or shape they cannot draw (1.x drew `#000000`, `0.5` or circles instead). See [Options that cannot be drawn](#options-that-cannot-be-drawn). | Fix the value. Catch the error where the value comes from user input. |
| **Pin size:** a pin with no `svgOptions.radius` is drawn at twice the map's `radius` (1.x: the same size as a dot). A pin's `svgOptions.radius: 0` is drawn as `r="0"` (1.x: the map's `radius`). | Pass the map's radius as the pin's `svgOptions.radius` to keep 1.x pins. Leave `svgOptions.radius` out to get the default. |
| **Pins stay on their map:** a pin belongs to the map it was added to. In 1.x it went into the cached grid, so every later map with the same settings drew it too. | Call `addPin` on each map that shows the pin. |
| **Pins that cannot be placed:** with `avoidOuterPins`, `addPin` and `getPin` return `undefined` for a place outside the countries and store nothing (1.x stored a pin drawn at (0, 0)). A `lat` or `lng` that is missing, not finite or out of range throws, and `lng: 181` no longer wraps round. | Check the result before reading `x` or `y`. Check coordinates that come from user input, or catch the error. |
| **Map settings are checked:** a `height` or `width` that is `0`, negative or not finite throws, a `region` outside the Web Mercator range throws, and a grid over 1,000,000 cells throws (1.x: up to 10,000 on each side). See [Input Validation](#input-validation). | Leave a size out instead of passing `0`. Keep a `region` off the poles. Lower `height` or `width` for a map over the limit. |
| **Country ids:** `'-99'` throws: Northern Cyprus is `'CYN'` and Somaliland is `'SOL'` (1.x gave both `'-99'`, and drew Somaliland). | Use `'SOL'` for what `'-99'` drew, or `'CYN'`. |
| **Markup:** the dots share one `fill` on a `<g>`, numbers have at most 3 decimals and there is no padding; the dots of each country are in a `<g data-country="…">` and the pins come after every dot in a `<g data-pin="">`; `backgroundColor` is a `<rect>`, not an inline `style`; every string is escaped. See [`map.getSVG(options)`](#mapgetsvgoptions). | Change CSS selectors, scripts and snapshot tests that read the markup. |
| **viewBox:** it starts at `-0.5` and is up to one unit larger, so the dots on the edges are not cut. | Nothing to do, unless an overlay is placed by a fraction of the image: measure it again. |
| **Precomputed maps:** `getMapJSON` writes a new, versioned format, and the `without-countries` entry throws on a 1.x map or on a field that is not what `getMapJSON` writes. See [Precomputing the map](#precomputing-the-map). | Make every precomputed map again with `getMapJSON` from 2.0. Code that read `points` or `X_MIN` from the JSON must change. |
| **Country outlines:** `getMapJSON` leaves the country polygons out unless `avoidOuterPins` is `true`, and the `without-countries` entry throws when `avoidOuterPins` is set and the map has no polygons. | Pass `avoidOuterPins: true` to `getMapJSON` when the app sets it on the map. |
