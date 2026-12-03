import { radarVertices } from './radar';

const C = { x: 100, y: 100 };

describe('radarVertices', () => {
  it('puts the first point straight up', () => {
    const v = radarVertices([5, 5, 5], 100, C);
    expect(v[0].x).toBeCloseTo(100, 6);
    expect(v[0].y).toBeCloseTo(0, 6);
    expect(v).toHaveLength(3);
  });

  it('goes clockwise', () => {
    const v = radarVertices([5, 5, 5, 5], 100, C);
    expect(v[1].x).toBeGreaterThan(100);
    expect(v[1].y).toBeCloseTo(100, 6);
  });

  it('puts a zero value at the center', () => {
    const v = radarVertices([0, 3], 100, C);
    expect(v[0].x).toBeCloseTo(100, 6);
    expect(v[0].y).toBeCloseTo(100, 6);
  });
});
