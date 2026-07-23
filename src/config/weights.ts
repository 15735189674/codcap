export const ATTRACTION_WEIGHTS = {
  jump2s: 0.30,
  comp5s: 0.20,
  playPct: 0.25,
  overall: 0.15,
  playtime: 0.10
};

export const ENGAGEMENT_WEIGHTS = {
  bookmark: 0.35,
  revisit: 0.25,
  comment: 0.20,
  like: 0.12,
  transfer: 0.08
};

export const OVERALL_WEIGHTS = {
  attraction: 0.45,
  engagement: 0.55
};

export const THRESHOLDS = {
  disinterestPenaltyMax: 0.21,
  disinterestVeto: 0.27,
  upgrades: {
    bookmark: 2.7,
    revisit: 2.6,
    transfer: 0.8
  }
};
