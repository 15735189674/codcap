export interface TrackCoeff {
  completion: number;
  bookmark: number;
  revisit: number;
  like: number;
  comment: number;
  transfer: number;
}

export const TRACK_COEFF: Record<string, TrackCoeff> = {
  "泛财经/知识口播": { completion: 1.00, bookmark: 1.00, revisit: 1.00, like: 1.00, comment: 1.00, transfer: 1.00 },
  "职场/成长/干货":   { completion: 0.95, bookmark: 1.05, revisit: 1.10, like: 0.95, comment: 1.00, transfer: 0.95 },
  "美妆/穿搭/种草":   { completion: 1.00, bookmark: 0.95, revisit: 0.90, like: 1.15, comment: 1.00, transfer: 1.15 },
  "剧情/搞笑/娱乐":   { completion: 1.15, bookmark: 0.80, revisit: 0.80, like: 1.20, comment: 1.05, transfer: 1.10 },
  "美食/生活/家居":   { completion: 1.05, bookmark: 1.05, revisit: 0.95, like: 1.05, comment: 1.00, transfer: 1.05 },
  "情感/心理/励志":   { completion: 1.00, bookmark: 0.95, revisit: 0.95, like: 1.15, comment: 1.10, transfer: 1.15 },
  "科技/数码/测评":   { completion: 0.90, bookmark: 1.25, revisit: 1.20, like: 0.90, comment: 1.05, transfer: 1.00 },
  "教育/考试/学习":   { completion: 0.85, bookmark: 1.25, revisit: 1.25, like: 0.90, comment: 1.00, transfer: 0.95 }
};
