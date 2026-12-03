/** Life stats numbers (spec §5). One place to tune them. */
export const POINTS = { habitTick: 10, cleanDay: 10, journalEntry: 5 } as const;
export const DAILY_CAP = 30;
export const KEEP = 0.97;
export const RANK_THRESHOLDS = [0, 50, 150, 300, 500] as const;
export const WINDOW_DAYS = 400;
export const MAX_STATS_PER_TARGET = 2;
export const MIN_STATS = 3;
export const MAX_STATS = 6;
