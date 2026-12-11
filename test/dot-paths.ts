// getSVG writes the dots of each group as one `<path>`, with one subpath for
// each dot (setkernel/dotted-world-map#183). `expandDotPaths` writes each such
// path back as the elements its dots were before: a `<circle>` or a
// `<polygon>` for each dot, with the numbers getSVG gives a pin of the same
// size. Tests compare those with the elements they expect, so they still check
// the position and the size of every dot. It throws on anything in a path
// that getSVG does not write.

// A command, or a number: `.5`, `-.5`, `10`, `1.5e+21`.
const TOKEN = /([MmalvzZ]|-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?) ?/y;

// A number as getSVG writes it: with at most 3 decimals. It also takes away
// the float error of the sums of relative moves.
const short = (value: number) => Number(value.toFixed(3));

const dotsOf = (d: string): string[] => {
  const tokens: string[] = [];
  for (let position = 0; position < d.length;) {
    TOKEN.lastIndex = position;
    const match = TOKEN.exec(d);
    if (!match) {
      throw new Error(`Not path data at ${position}: ${d.slice(position)}`);
    }
    tokens.push(match[1]);
    position = TOKEN.lastIndex;
  }

  let next = 0;
  const command = (letter: string) => {
    if (tokens[next] !== letter) {
      throw new Error(`Expected ${letter} at token ${next}: ${tokens[next]}`);
    }
    next += 1;
  };
  const numbers = (count: number) =>
    Array.from({ length: count }, () => {
      const token = tokens[next];
      if (token === undefined || /^[a-z]$/i.test(token)) {
        throw new Error(`Expected a number at token ${next}: ${token}`);
      }
      next += 1;
      return Number(token);
    });

  const dots: string[] = [];
  // Where the subpath of the dot before started: each one ends there.
  let [x, y] = [0, 0];
  while (next < tokens.length) {
    // The first move is from (0, 0), so `M` and `m` add alike.
    command(dots.length === 0 ? 'M' : 'm');
    const [dx, dy] = numbers(2);
    [x, y] = [x + dx, y + dy];
    if (tokens[next] === 'a') {
      // Two half circles: to the right edge and back to the left one.
      command('a');
      const arcs = numbers(14);
      const r = arcs[0];
      const circle = [r, r, 0, 1, 0, 2 * r, 0, r, r, 0, 1, 0, -2 * r, 0];
      if (arcs.some((value, i) => value !== circle[i])) {
        throw new Error(`Not a circle from its left edge: a${arcs}`);
      }
      dots.push(`<circle cx="${short(x + r)}" cy="${short(y)}" r="${r}"/>`);
    } else {
      // Five sides from the top corner, clockwise, and `z` for the sixth.
      command('l');
      const [ax, ay] = numbers(2);
      command('v');
      const [by] = numbers(1);
      command('l');
      const [cx, cy, ex, ey] = numbers(4);
      command('v');
      const [fy] = numbers(1);
      command('z');
      const a = [x + ax, y + ay];
      const b = [a[0], a[1] + by];
      const c = [b[0] + cx, b[1] + cy];
      const e = [c[0] + ex, c[1] + ey];
      const f = [e[0], e[1] + fy];
      const corners = [a, b, c, e, f, [x, y]];
      dots.push(
        `<polygon points="${corners.map((corner) => corner.map(short)).join(' ')}"/>`,
      );
    }
  }
  return dots;
};

export const expandDotPaths = (svg: string): string =>
  svg.replace(/<path d="([^"]*)"\/>/g, (_, d: string) => dotsOf(d).join(''));
