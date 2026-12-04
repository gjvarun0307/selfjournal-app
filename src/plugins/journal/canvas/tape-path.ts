/**
 * A closed SVG path for a washi strip `wPx` × `hPx`: straight long edges, zig-zag (torn) short ends.
 * Each short end has 2 × `teeth` points, alternating between a small inset and the box edge; the first and
 * last points of an end sit on the top and bottom edges, so the long edges stay straight.
 */
export function tapePath(wPx: number, hPx: number, teeth = 4): string {
  const n = Math.max(1, Math.floor(teeth)) * 2;
  const inset = Math.min(wPx / 4, Math.max(1, hPx * 0.12));
  const y = (k: number) => (k * hPx) / (n - 1);
  const left: string[] = [];
  const right: string[] = [];
  for (let k = 0; k < n; k++) {
    left.push(`${k % 2 === 0 ? inset : 0} ${y(k)}`);
  }
  for (let k = n - 1; k >= 0; k--) {
    right.push(`${k % 2 === 0 ? wPx - inset : wPx} ${y(k)}`);
  }
  return `M${[...left, ...right].join(" L")} Z`;
}
