export interface RiskItem {
  word: string;
  reason: string;
  level: 'high' | 'medium' | 'low';
}

export interface SegmentAnalysis {
  title: string;
  approximateTime: string; // approximate seconds range, e.g. "0-3s"
  text: string;
  emotion: number; // 0-100
  score: number; // 0-100
  riskLevel: 'high' | 'medium' | 'low';
  riskReason: string;
  picture: string; // 画面建议
  camera: string; // 景别与运镜
  transition: string; // 转场节奏
  broll: string; // 空镜 / B-roll
  subtitle: string; // 字幕
  music: string; // 背景音乐
}

export interface AnalysisResult {
  detectedContentType: string; // e.g., AI工具教程, 电商避坑, 案例拆解, 行业观点, 清单总结
  estimatedDuration: number;
  overallScore: number;
  scoreReasons: string[];
  segments: SegmentAnalysis[];
  risks: RiskItem[];
  suggestions: string; // Markdown rules optimization
  attractionDiagnosis?: string; // 内容吸引力专属诊断
  engagementDiagnosis?: string; // 观众参与度专属诊断
  d1Diagnosis?: string; // D1前置准入
  d2Diagnosis?: string; // D2冷启动
  d3Diagnosis?: string; // D3高权重
  d4Diagnosis?: string; // D4-7天长效
  d5Diagnosis?: string; // D5账号整体
  likeRate?: number;
  commentRate?: number;
  bookmarkRate?: number;
  revisitRate?: number;
  transferRate?: number;
  negRate?: number;
  overallCompletionRate?: number;
  jump2sRate?: number;
  completion5sRate?: number;
  avgPlaytimePercent?: number;
  avgPlaytime?: number;
  chartData?: any[];
  engagementChartData?: any[];
  lowPoints?: any[];
  dimensions?: any[];
  emotionCurveDetails?: any[];
  segmentEmotions?: number[];
  completionMin?: number;
  completionMax?: number;
  baseGrade?: string;
  finalGrade?: string;
  gradeShiftText?: string;
  homogeneityExplain?: any;
  positionLabels?: any;
  shadowAnalysis?: {
    contentForm: 'knowledge' | 'emotion' | 'entertainment' | 'hybrid';
    transitionType: 'none' | 'hard_break' | 'analogy_reversal';
    transitionCoherence: number;
    reversalPayoff: number;
    knowledgeDepth: number;
    actionability: number;
    bookmarkUtility: number;
    shareMotive: number;
    commentMotive: number;
    shadowTransitionAdjustment: string;
    shadowSpreadScore: number;
    shadowBookmarkScore: number;
    shadowCommentScore: number;
    officialBookmarkPositionScore: number;
    officialCommentPositionScore: number;
  };
}

export interface Case {
  id: string;
  title: string;
  source: string;
  tags: string[];
  notes: string;
  script: string;
  analysis: AnalysisResult;
  category?: string; // Automatically classified vertical, e.g., AI工具教程, 电商避坑, 案例拆解, 行业观点, 清单总结
  updatedAt: string;
}

export interface Idea {
  id: string;
  content: string;
  tags: string[];
  status: 'inbox' | 'developing' | 'done';
  videoUrl?: string;
  transcription?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DistilledSkill {
  id: string;
  name: string;
  description: string;
  scripts: string[];
  rules: string;
  injection?: string;
  report?: string;
  createdAt: string;
  updatedAt: string;
}
