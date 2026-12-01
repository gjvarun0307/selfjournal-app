/** A random index in [0, poolSize), never `last` when there is another choice. */
export function pickIndex(poolSize: number, last: number | null, random: () => number): number {
  if (poolSize <= 1) return 0;
  const draw = (n: number) => Math.min(Math.floor(random() * n), n - 1);
  if (last === null || last < 0 || last >= poolSize) return draw(poolSize);
  const i = draw(poolSize - 1);
  return i >= last ? i + 1 : i;
}
