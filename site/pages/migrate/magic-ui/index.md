<!--
question: How do I migrate Magic UI's Dotted Map to dotted-world-map?
name: Migrate Magic UI's Dotted Map
description: Magic UI's Dotted Map on dotted-world-map, an alternative to svg-dotted-map: change one import in dotted-map.tsx. What stays the same, what differs, the sizes.
answer: Change one line of the component: in `dotted-map.tsx`, import `createMap` from `dotted-world-map/svg-dotted-map` instead of `svg-dotted-map`. That entry has svg-dotted-map's `createMap`, so the component, its props and the pages that use it stay as they are. The land comes from this package's outlines, so some points on coasts and islands differ.
related: migrate/svg-dotted-map, react, compare
-->
Run `npm uninstall svg-dotted-map`, then `npm install dotted-world-map`.

## The import change

Magic UI's Dotted Map is a file of your project, `dotted-map.tsx`, in `components/magicui/` or where `npx shadcn add` put it. Change the import at its top:

| Before | After |
| --- | --- |
| `import { createMap } from "svg-dotted-map"` | `import { createMap } from "dotted-world-map/svg-dotted-map"` |

The component uses the library in two calls: `createMap()` with its `width`, `height` and `mapSamples` props, and `addMarkers()` with its `markers` prop. It then draws a circle for each point and each marker, and with `stagger` it moves every other row by half a step. This file makes the same calls with the component's default props and one marker, and draws the same circles as a string, so that the build of this page can run it:

<!--migrate:dotted-map.mjs-->

The tests of this package run the component itself, as Magic UI publishes it, with that one line changed: [`test/svg-dotted-map.test.ts`](https://github.com/setkernel/dotted-world-map/blob/main/test/svg-dotted-map.test.ts).

## What stays the same

- The component: its props, `width`, `height`, `mapSamples`, `markers`, `markerColor`, `dotRadius` and `stagger`, its markup and its classes.
- The grid: the same rows and columns for the same props, and the `x` and `y` of a point are the numbers svg-dotted-map gives for the same cell, so `stagger` shifts the same rows.
- The markers: each one is where svg-dotted-map puts it, with its `size`.
- The last map is kept: the component calls `createMap()` on each render, and the grid is built once.

## What differs

- Which cells are land. svg-dotted-map has its own outlines, and this package's are more detailed: some points on coasts and islands differ.
- A `width` or `height` prop that is not a positive number throws a `RangeError`, where svg-dotted-map gives no points or never returns. A number in a string, such as `"150"`, throws it too.
- A `mapSamples` prop that asks for more than a million cells throws a `RangeError`, where svg-dotted-map runs for as long as it takes.
- Where the component is rendered on a server, this package needs Node.js 22.12 or later.

[Migrate from svg-dotted-map](/migrate/svg-dotted-map/) has the differences of `createMap()` itself, and the entry for a map of some countries.

## A component of this package

This package has a React component of its own, in the shadcn format too: `npx shadcn@latest add https://dotted-world-map.com/r/dotted-map.json`. It draws the SVG of `getSVG()` in the page, with pins, a title for screen readers, countries and hexagons, and it has no `"use client"`: a server component sends the map to the browser, and none of the library. Its props are in [`examples/react`](https://github.com/setkernel/dotted-world-map/tree/main/examples/react).

## Measured

<!--measured-->

Sizes are in bytes. The component is a client component, so the library is in the JavaScript your visitors download. The row to read is the one named `createMap`: it measures the entry this page moves you to, bundled with what it imports. The rows named "entry" and "main entry" measure `index.mjs`, the entry with `DottedMap` and the country outlines, which this change does not import.

<!--versus:svg-dotted-map-->

The [comparison page](/compare/) has every library and every row.
