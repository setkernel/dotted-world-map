<!--
question: How do I migrate from dotted-map to dotted-world-map?
name: Migrate from dotted-map
description: dotted-world-map as a dotted-map alternative: change the import, then see what stays the same, which defaults differ and the measured sizes and speed.
answer: Change the import from `dotted-map` to `dotted-world-map`: `new DottedMap()`, `addPin()`, `getPoints()`, `getSVG()` and `getMapJSON()` keep their names and their options. Then check the defaults: `grid`, `radius` and `color` have new ones, a hexagon's `radius` is measured in another way, and there is no `projection` option, because this library draws Web Mercator only.
related: migrate/aceternity, migrate/svg-dotted-map, compare
-->
Run `npm uninstall dotted-map`, then `npm install dotted-world-map`. On a server it needs Node.js 22.12 or later, where dotted-map 3.x needs Node.js 18.

## The import change

These are the calls of the example in dotted-map's README, with its two pins. It passes `grid`, `radius`, `color`, `shape` and `backgroundColor`, so none of the new defaults apply to it, and it runs with its import changed and nothing else.

<!--migrate:map.mjs-->

The other imports change in the same way:

| dotted-map 3.x | dotted-world-map |
| --- | --- |
| `import DottedMap from 'dotted-map'` | `import DottedMap from 'dotted-world-map'`, or `import { DottedMap } from 'dotted-world-map'` |
| `import DottedMap from 'dotted-map/without-countries'` | `import DottedMap from 'dotted-world-map/without-countries'` |
| `import { DottedMapWithoutCountries } from 'dotted-map'` | `import DottedMapWithoutCountries from 'dotted-world-map/without-countries'` |
| `require('dotted-map').default` | `require('dotted-world-map').default`, or `.DottedMap` |

## What stays the same

- The calls and their options: `new DottedMap({ height, width, countries, region, grid, avoidOuterPins })`, `addPin({ lat, lng, data, svgOptions })`, `getPin({ lat, lng })`, `getPoints()`, `getSVG({ shape, radius, color, backgroundColor })` and `getMapJSON()`.
- The `without-countries` entry, which draws a map that `getMapJSON()` computed earlier.
- The grids, `vertical` and `diagonal`, and the shapes, `circle` and `hexagon`.
- A country as its code of three letters, such as `FRA`, and a `region` as a box of latitude and longitude.
- The projection of dotted-map's default, Mercator.
- A pin belongs to the map it was added to, and a map is an instance of its class.
- TypeScript types ship with the package, and the licence is MIT.

## What differs

| What | dotted-map 3.x | dotted-world-map | To keep the look of 3.x |
| --- | --- | --- | --- |
| Projections | Mercator and others, with the `projection` option. | Web Mercator only: a `projection` is ignored. | For another projection, stay on dotted-map. |
| Grid | `grid` defaults to `vertical`. | `diagonal`: every other row is shifted by half a dot. | `grid: 'vertical'` |
| Dot size | `radius` defaults to `0.5`: the dots touch. | `0.3`. | `radius: 0.5` |
| Hexagon size | A hexagon's corners are at twice its `radius`. | A hexagon's `radius` reaches the middle of a side, as a circle's does. | Multiply a hexagon's `radius` by √3: `0.22` becomes `0.38`. |
| Colour | `color` defaults to `current`, which is not a colour: browsers draw black. | `currentColor`: the text colour of the page, and black in an `<img>`. | `color: '#000'` |
| Pin size | A pin with no `svgOptions.radius` has the map's `radius`. | Twice the map's `radius`. | Give each pin the map's `radius` as its `svgOptions.radius`. |
| World | From longitude -168 to 168. | From -179 to 179: the map is wider. | `region: { lat: { min: -56, max: 71 }, lng: { min: -168, max: 168 } }` |
| A value it cannot draw | Written into the SVG as it is. | `new DottedMap()`, `addPin()` and `getSVG()` throw an error that names the option. | Catch the error where a value comes from a user. |
| Precomputed maps | The JSON of its `getMapJSON()`. | Another JSON format: a map from dotted-map throws. | Make each map again with this package's `getMapJSON()`. |
| Markup | Each dot has its own `fill`, and the `viewBox` starts at `0 0`. | The dots of a country are in a `<g data-country="…">`, the pins come last, and the `viewBox` starts at `-0.5 -0.5`, so that no dot is cut. | Change the CSS, scripts and snapshot tests that read the markup. |

This map has the options of the last column: the vertical grid, dots that touch, and dotted-map's crop of the world.

<!--example:defaults.mjs-->

[Migrating from dotted-map](https://github.com/setkernel/dotted-world-map/blob/main/docs/migrating-from-dotted-map.md) has the whole list, with each error that is thrown now and a component worked through.

## Measured

<!--measured-->

Each library is measured at its own defaults, so the rows of points give the number of dots of each. Sizes are in bytes. Timings vary between runs and machines: read them as a ratio.

<!--versus:dotted-map-->

The [comparison page](/compare/) has every library and every row.
