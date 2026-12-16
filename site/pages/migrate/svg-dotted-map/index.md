<!--
question: How do I migrate from svg-dotted-map to dotted-world-map?
name: Migrate from svg-dotted-map
description: dotted-world-map as an svg-dotted-map alternative: change one import and keep createMap, points and addMarkers. What differs, and the measured sizes.
answer: Change one import: `createMap` from `dotted-world-map/svg-dotted-map` takes the options of svg-dotted-map's `createMap` and returns the same `points` and `addMarkers`, so the code that draws them stays as it is. A map with the `countries` option imports `dotted-world-map/svg-dotted-map/countries` instead. The land comes from this package's outlines, so some points on coasts and islands differ.
related: migrate/magic-ui, migrate/dotted-map, compare
-->
Run `npm uninstall svg-dotted-map`, then `npm install dotted-world-map`. On a server it needs Node.js 22.12 or later.

## The import change

These are the calls of svg-dotted-map's README, with a string in place of its React component: `createMap()` gives the points, `addMarkers()` puts each marker on the grid, and the code draws a circle for each. It runs with its import changed and nothing else.

<!--migrate:map.mjs-->

A map with `countries` imports the other entry:

| svg-dotted-map 2.x | dotted-world-map |
| --- | --- |
| `import { createMap } from 'svg-dotted-map'` | `import { createMap } from 'dotted-world-map/svg-dotted-map'` |
| The same import, for a map with `countries` | `import { createMap } from 'dotted-world-map/svg-dotted-map/countries'` |

## What stays the same

- The options: `width`, `height`, `mapSamples`, `radius`, `region` and `countries`, with the same defaults.
- The grid: the same rows and columns for the same options, and the `x` and `y` of a point are the numbers svg-dotted-map gives for the same cell.
- `points`: an array of `{ x, y }`, row by row from the top, and from left to right in a row.
- `addMarkers()`: each marker moves to its cell of the grid and keeps every field but `lat` and `lng`. On a map without `countries`, each marker is where svg-dotted-map puts it.
- The last map is kept: a component that calls `createMap()` with the same options on each render builds the grid once.
- You draw the points, as before: `createMap()` makes no SVG.

## What differs

| What | svg-dotted-map 2.x | dotted-world-map |
| --- | --- | --- |
| Which cells are land | Its own outlines. | The outlines of this package, which are more detailed: some points on coasts and islands differ. |
| `countries` | An option of `createMap()`. | An option of the `/countries` entry. The `/svg-dotted-map` entry has no outlines, and throws an error that names the other entry. |
| The box of a country | The box of its outlines. | The box of this package's outlines: the grid and the markers of a map with `countries` differ. |
| A code that is not a country | Left out of the map. | Throws `Invalid country codes`. |
| Northern Cyprus and Somaliland | Both have the code `-99`. | `CYN` and `SOL`. |
| A `width` or `height` that is not a positive number | No points, or a call that never returns. | Throws a `RangeError`. A number in a string, such as `'150'`, throws it too. |
| A grid of more than a million cells | Runs for as long as it takes. | Throws a `RangeError`. |
| Types | Only `createMap` is exported. | `CreateMapOptions`, `CreatedMap`, `Marker`, `Point` and `Region` are exported too. |

[Migrating from svg-dotted-map](https://github.com/setkernel/dotted-world-map/blob/main/docs/migrating-from-svg-dotted-map.md) has the whole list.

## A map of some countries

The `/countries` entry tests each point against the country outlines, so it takes `countries`. It ships those outlines: import it only for such a map.

<!--example:france.mjs-->

## Measured

<!--measured-->

Sizes are in bytes. The row to read is the one named `createMap`: it measures the entry this page moves you to, bundled with what it imports. The rows named "entry" and "main entry" measure `index.mjs`, the entry with `DottedMap` and the country outlines, which this change does not import.

<!--versus:svg-dotted-map-->

The [comparison page](/compare/) has every library and every row.
