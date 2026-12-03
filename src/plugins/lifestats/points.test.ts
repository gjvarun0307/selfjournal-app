import type { DayKey } from '@/core/days/days';
import { shiftDay } from '@/core/days/days';

import { rankOf, statPoints } from './points';

const TODAY = '2026-12-02' as DayKey;
const back = (n: number) => shiftDay(TODAY, -n);

function lastDays(n: number, amount: number) {
  return Array.from({ length: n }, (_, i) => ({ day: back(i), points: amount }));
}

describe('statPoints', () => {
  it('is 0 for no gains', () => {
    expect(statPoints([], TODAY)).toBe(0);
  });

  it('sums 6 daily ticks to about 55.7 (rank 2)', () => {
    const p = statPoints(lastDays(6, 10), TODAY);
    expect(p).toBeCloseTo(55.7, 1);
    expect(rankOf(p).rank).toBe(2);
  });

  it('sums 5 daily ticks to about 47.1 (rank 1)', () => {
    const p = statPoints(lastDays(5, 10), TODAY);
    expect(p).toBeCloseTo(47.1, 1);
    expect(rankOf(p).rank).toBe(1);
  });

  it('caps a day at 30', () => {
    const gains = [10, 10, 10, 10].map((points) => ({ day: TODAY, points }));
    expect(statPoints(gains, TODAY)).toBe(30);
  });

  it('decays a single gain by 0.97 per day', () => {
    expect(statPoints([{ day: back(60), points: 30 }], TODAY)).toBeCloseTo(30 * 0.97 ** 60, 6);
  });

  it('applies the cap before decay (a 100-point gain counts 30)', () => {
    expect(statPoints([{ day: back(60), points: 100 }], TODAY)).toBeCloseTo(30 * 0.97 ** 60, 6);
  });

  it('ignores gains older than the window', () => {
    expect(statPoints([{ day: back(401), points: 10 }], TODAY)).toBe(0);
  });

  it('counts future days as today', () => {
    expect(statPoints([{ day: shiftDay(TODAY, 3), points: 10 }], TODAY)).toBe(10);
  });
});

describe('rankOf', () => {
  it.each([
    [0, 1, 0],
    [50, 2, 0],
    [100, 2, 0.5],
    [500, 5, 1],
    [10000, 5, 1],
  ])('%d -> rank %d progress %d', (points, rank, progress) => {
    const r = rankOf(points);
    expect(r.rank).toBe(rank);
    expect(r.progress).toBeCloseTo(progress, 6);
  });

  it('keeps 49.9 in rank 1 and 499 in rank 4', () => {
    expect(rankOf(49.9).rank).toBe(1);
    expect(rankOf(499).rank).toBe(4);
  });
});

describe('scenarios', () => {
  function firstDayAt(perDay: number, target: number) {
    for (let n = 1; n <= 400; n++) {
      if (rankOf(statPoints(lastDays(n, perDay), TODAY)).rank >= target) return n;
    }
    return null;
  }

  it.each([
    [10, 2, 6],
    [10, 3, 20],
    [20, 5, 46],
  ])('%d a day reaches rank %d on day %d', (perDay, rank, day) => {
    expect(firstDayAt(perDay, rank)).toBe(day);
  });
});
