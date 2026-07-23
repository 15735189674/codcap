export interface Range {
  min: number;
  max: number;
}

export const METRIC_RANGES: Record<string, Range> = {
  bookmarkRate: { min: 0.2, max: 4.0 },
  likeRate: { min: 0.3, max: 5.0 },
  revisitRate: { min: 0.1, max: 4.0 },
  jump2sRate: { min: 10.0, max: 80.0 },
  completion5sRate: { min: 20.0, max: 90.0 },
  commentRate: { min: 0.01, max: 0.6 },
  transferRate: { min: 0.05, max: 1.2 },
  negRate: { min: 0.001, max: 0.3 },
  avgPlaytimePercent: { min: 10.0, max: 70.0 }
};

export const COMPLETION_RANGES = {
  short: { min: 8.0, max: 40.0 },
  medium: { min: 3.0, max: 22.0 },
  long: { min: 2.0, max: 12.0 },
  extraLong: { min: 1.0, max: 8.0 }
};
