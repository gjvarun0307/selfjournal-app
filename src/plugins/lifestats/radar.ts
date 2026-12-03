/** One vertex per value: the first straight up, then clockwise. */
export function radarVertices(
  values: number[],
  radius: number,
  center: { x: number; y: number },
  max = 5,
): { x: number; y: number }[] {
  return values.map((value, i) => {
    const angle = (2 * Math.PI * i) / values.length;
    const r = (radius * value) / max;
    return { x: center.x + r * Math.sin(angle), y: center.y - r * Math.cos(angle) };
  });
}
