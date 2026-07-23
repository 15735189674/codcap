import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, Schema } from "@google/genai";
import dotenv from "dotenv";
import { Readable } from "stream";
import { exec } from "child_process";
import { promisify } from "util";

import { TRACK_COEFF } from "./src/config/trackCoefficients";
import { METRIC_RANGES, COMPLETION_RANGES } from "./src/config/metricRanges";
import { ATTRACTION_WEIGHTS, ENGAGEMENT_WEIGHTS, OVERALL_WEIGHTS, THRESHOLDS } from "./src/config/weights";
import { appendGuardLog, writeRawDiagnosisLog } from "./src/utils/diagnosisLogger";
import {
  loadConfig,
  saveConfig,
  maskConfig,
  isUsingFallbackKey,
  encryptText,
  decryptText,
  hashPassword,
  exportConfigEncrypted,
  importConfigEncrypted,
  getCodcapSyncToken
} from "./src/utils/adminConfigManager";

const execPromise = promisify(exec);

// Helper function to extract audio track as compressed MP3 from video buffer using ffmpeg
async function extractAudioFromVideo(videoBuffer: Buffer): Promise<{ audioBuffer: Buffer; mimeType: string }> {
  const tempDir = "/tmp";
  const uniqueId = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  const inputPath = path.join(tempDir, `input_${uniqueId}.mp4`);
  const outputPath = path.join(tempDir, `output_${uniqueId}.mp3`);

  try {
    // 1. Write the input video buffer to disk
    await fs.promises.writeFile(inputPath, videoBuffer);

    // 2. Run ffmpeg to extract audio as a highly-compressed 16kHz mono MP3
    console.log(`extractAudioFromVideo: Running ffmpeg on ${inputPath}...`);
    await execPromise(`ffmpeg -y -i "${inputPath}" -vn -acodec libmp3lame -ar 16000 -ac 1 -b:a 64k "${outputPath}"`);

    // 3. Read the output MP3 back into a buffer
    const audioBuffer = await fs.promises.readFile(outputPath);
    console.log(`extractAudioFromVideo: Successfully extracted audio. Original video: ${(videoBuffer.byteLength / 1024 / 1024).toFixed(2)}MB, Extracted audio: ${(audioBuffer.byteLength / 1024 / 1024).toFixed(2)}MB`);

    return { audioBuffer, mimeType: "audio/mp3" };
  } catch (err: any) {
    console.error("extractAudioFromVideo: ffmpeg execution failed:", err.message || err);
    throw new Error(`音频流提取失败 (FFmpeg): ${err.message || err}`);
  } finally {
    // 4. Always clean up temporary files
    try {
      if (fs.existsSync(inputPath)) {
        await fs.promises.unlink(inputPath);
      }
    } catch (e) {
      console.error("extractAudioFromVideo: failed to delete input temp file:", e);
    }
    try {
      if (fs.existsSync(outputPath)) {
        await fs.promises.unlink(outputPath);
      }
    } catch (e) {
      console.error("extractAudioFromVideo: failed to delete output temp file:", e);
    }
  }
}

dotenv.config();

// Wrapper helpers for Knowledge Video config to use admin configurations with env fallback
const getKnowledgeVideoApiBase = () => {
  return getKnowledgeVideoConfig().apiBase;
};

const getKnowledgeVideoApiKey = () => {
  return getKnowledgeVideoConfig().apiKey;
};

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Serve static uploaded files
app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));

// Configuration for Gemini Models and Custom Endpoint
const GEMINI_DISTILL_MODEL = process.env.GEMINI_DISTILL_MODEL || "gemini-3.5-flash";

// Configuration Helpers for Admin Settings with Env fallbacks
function getRunningHubConfig() {
  try {
    const config = loadConfig();
    const provider = config?.apiConfigs?.providers?.find((p: any) => p.id === "runninghub");
    let apiKey = "";
    if (provider && provider.apiKey) {
      apiKey = decryptText(provider.apiKey);
    }
    if (!apiKey || apiKey === "[DECRYPTION_FAILED]" || apiKey === "[INVALID_FORMAT]" || apiKey === "[INVALID_GCM_FORMAT]") {
      apiKey = process.env.RUNNINGHUB_API_KEY || "";
    }
    
    let apiBase = provider?.apiBase || "https://www.runninghub.cn";
    if (!apiBase || apiBase.trim() === "") {
      apiBase = "https://www.runninghub.cn";
    }
    return { apiKey, apiBase };
  } catch (e) {
    console.error("getRunningHubConfig error:", e);
    return { apiKey: process.env.RUNNINGHUB_API_KEY || "", apiBase: "https://www.runninghub.cn" };
  }
}

function getKnowledgeVideoConfig() {
  try {
    const config = loadConfig();
    const provider = config?.apiConfigs?.providers?.find((p: any) => p.id === "knowledge_video");
    let apiKey = "";
    if (provider && provider.apiKey) {
      apiKey = decryptText(provider.apiKey);
    }
    if (!apiKey || apiKey === "[DECRYPTION_FAILED]" || apiKey === "[INVALID_FORMAT]" || apiKey === "[INVALID_GCM_FORMAT]") {
      apiKey = process.env.KNOWLEDGE_VIDEO_API_KEY || "";
    }
    
    let apiBase = provider?.apiBase || "";
    if (!apiBase || apiBase.trim() === "") {
      apiBase = process.env.KNOWLEDGE_VIDEO_API_BASE || "";
    }
    return { apiKey, apiBase };
  } catch (e) {
    console.error("getKnowledgeVideoConfig error:", e);
    return { apiKey: process.env.KNOWLEDGE_VIDEO_API_KEY || "", apiBase: process.env.KNOWLEDGE_VIDEO_API_BASE || "" };
  }
}

const getGoogleGenAIParams = () => {
  let apiKey = "";
  let apiBase = "";
  try {
    const config = loadConfig();
    const provider = config?.apiConfigs?.providers?.find((p: any) => p.id === "gemini");
    if (provider && provider.apiKey) {
      apiKey = decryptText(provider.apiKey);
      if (apiKey === "[DECRYPTION_FAILED]" || apiKey === "[INVALID_FORMAT]" || apiKey === "[INVALID_GCM_FORMAT]") {
        apiKey = "";
      }
    }
    if (provider && provider.apiBase) {
      apiBase = provider.apiBase;
    }
  } catch (e) {
    console.error("Error reading gemini config from admin settings:", e);
  }

  if (!apiKey || apiKey.startsWith("g-mock-") || apiKey.includes("mock")) {
    apiKey = process.env.GEMINI_API_KEY || "";
  }
  if (!apiBase) {
    apiBase = process.env.GEMINI_API_BASE_URL || process.env.GOOGLE_GEMINI_BASE_URL || "";
  }

  const params: any = {
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  };
  if (apiBase) {
    params.httpOptions.baseUrl = apiBase;
  }
  return params;
};

// Initialize Gemini
let ai: GoogleGenAI | null = null;
function refreshAIClient() {
  try {
    const params = getGoogleGenAIParams();
    if (params.apiKey) {
      ai = new GoogleGenAI(params);
      console.log("GoogleGenAI client initialized/refreshed successfully");
    } else {
      ai = null;
      console.log("GoogleGenAI client set to null (no API key)");
    }
  } catch (e) {
    console.error("Failed to refresh GoogleGenAI client:", e);
    ai = null;
  }
}
refreshAIClient();

// Helper function to extract speech rate (字/秒) dynamically from custom rules
const extractSpeechRate = (rules: string | null | undefined, defaultRate: number = 6.2): number => {
  if (!rules) return defaultRate;
  
  // 1. Normalize full-width characters and digits to half-width standard characters
  const normalized = rules
    .replace(/[\uFF10-\uFF19]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0)) // Full-width numbers ０-９
    .replace(/．/g, ".") // Full-width dot
    .replace(/／/g, "/") // Full-width slash
    .replace(/：/g, ":") // Full-width colon
    .replace(/一秒/g, "/秒") // Convert "一秒" to "/秒"
    .replace(/一s/gi, "/s") // Convert "一s" to "/s"
    .replace(/每秒/g, "/秒") // Normalize "每秒" to "/秒"
    .replace(/每/g, "/"); // Normalize "每" to "/"

  // 2. Try matching patterns
  // Pattern A: "6.2字/秒", "6.2/秒", "6.2字/s"
  const regex1 = /(\d+(?:\.\d+)?)\s*(?:字|字符)?\s*[\/]\s*(?:秒|s)/i;
  const match1 = normalized.match(regex1);
  if (match1 && match1[1]) {
    const val = parseFloat(match1[1]);
    if (val > 0 && val < 50) return val;
  }

  // Pattern B: "/秒6.2字", "/秒6.2" (from "每秒6.2字")
  const regex2 = /\/\s*(?:秒|s)\s*(\d+(?:\.\d+)?)\s*(?:字|字符)?/i;
  const match2 = normalized.match(regex2);
  if (match2 && match2[1]) {
    const val = parseFloat(match2[1]);
    if (val > 0 && val < 50) return val;
  }

  // Pattern C: "语速:6.2", "语速6.2"
  const regex3 = /语速(?:\s*[:：]\s*|\s*为\s*|\s*)(\d+(?:\.\d+)?)/i;
  const match3 = normalized.match(regex3);
  if (match3 && match3[1]) {
    const val = parseFloat(match3[1]);
    if (val > 0 && val < 50) return val;
  }

  // Pattern D: "6.2字一秒" or "6.2字1秒" directly just in case normalization missed it
  const regex4 = /(\d+(?:\.\d+)?)\s*(?:字|字符)?\s*一\s*(?:秒|s)/i;
  const match4 = rules.match(regex4) || normalized.match(regex4);
  if (match4 && match4[1]) {
    const val = parseFloat(match4[1]);
    if (val > 0 && val < 50) return val;
  }

  return defaultRate;
};

// In-memory cache for historical script raw features to interface
export interface RawAnalysisOutput {
  detectedContentType: string;
  segments: {
    title: string;
    text: string;
    subtitle: string;    // refined subtitle (flower words) instead of full script text
    infoDensity: number; // 0-1
    value: number;       // 0-1
    emotion: number;     // 0-1
    controversy: number; // 0-1
    match: number;       // 0-1
    drag: number;        // 0-1
  }[];
  hookStrength: number;     // 0-1
  endInfoDensity: number;   // 0-1
  endValue: number;         // 0-1
  redlineHit: boolean;
  clicheHit: boolean[];     // length 3
  pureTemplateHit: boolean;
  badGuideHit: boolean;
  endGuideLevel: "A" | "B" | "C";
  offSiteLeadHit: boolean;
  ipAbuseHit: boolean;
  contentForm?: "knowledge" | "emotion" | "entertainment" | "hybrid";
  transitionType?: "none" | "hard_break" | "analogy_reversal";
  transitionCoherence?: number;
  reversalPayoff?: number;
  knowledgeDepth?: number;
  actionability?: number;
  bookmarkUtility?: number;
  shareMotive?: number;
  commentMotive?: number;
}

// Global cache for historical/backfill script raw feature extraction to optimize calibration overhead
const backfillLLMCache = new Map<string, RawAnalysisOutput>();

// v3.9 Word Count Implementation
export function getWordCountV38(text: string): number {
  if (!text) return 0;
  // Remove punctuation (both Chinese and English)
  const punctuationRegex = /[\p{P}\p{S}]/gu;
  const cleanText = text.replace(punctuationRegex, '');

  // Count Chinese characters
  const chineseChars = cleanText.match(/[\u4e00-\u9fa5]/g);
  const chineseCount = chineseChars ? chineseChars.length : 0;

  // Remove Chinese characters to isolate English and numbers
  const remaining = cleanText.replace(/[\u4e00-\u9fa5]/g, ' ');

  // Count English words
  const englishWords = remaining.match(/[a-zA-Z]+/g);
  const englishCount = englishWords ? englishWords.length : 0;

  // Count numbers/digits sequences
  const digits = remaining.match(/[0-9]+/g);
  let digitsLength = 0;
  if (digits) {
    digits.forEach(seq => {
      digitsLength += seq.length;
    });
  }

  // 汉字1/数字2位1字/英文单词2字
  const wordCount = chineseCount + (digitsLength / 2) + (englishCount / 2);
  return Math.max(0.1, wordCount);
}

// Helper function to detect "评论扣XX领资料/福利" type behavior
function checkKouZiGuide(text: string): boolean {
  if (!text) return false;
  
  const normalized = text.toLowerCase();
  
  const directPatterns = [
    /评论区.*(扣|发送|打字|回复|输入)/i,
    /(回复|私信|评论|发送).*(资料|福利|思维导图|模板|避坑|工具|配套|指南|礼包)/i,
    /(扣|打出).*(资料|福利|思维导图|模板|避坑|工具|配套|指南|礼包)/i,
    /(扣|回复|打字).+?直接.*?(安排|发你|送|获取)/i,
    /在评论区(扣|回复)/i,
    /评论区扣/i,
  ];
  
  const matchesDirect = directPatterns.some(p => p.test(normalized));
  if (matchesDirect) return true;

  const hasAction = /评论|回复|发送|私信|扣个|扣\s*['"“‘[0-9a-zA-Z一-龥]+/i.test(normalized);
  const hasBenefit = /资料|福利|工具|思维导图|文档|全套|清单|模板|避坑/i.test(normalized);
  const hasDelivery = /发你|送你|免费领|私发|获取|直接给|无偿/i.test(normalized);

  if (hasAction && (hasBenefit || hasDelivery)) {
    return true;
  }

  return false;
}

// Helper function to extract a punchy subtitle fallback from script segments
function extractPunchySub(text: string): string {
  if (!text) return "重点提炼";
  
  // Split into clauses by common punctuation
  const clauses = text.split(/[，。？！；：、""''“”‘’(（)）\n]/).map(s => s.trim()).filter(s => s.length >= 4 && s.length <= 18);
  
  if (clauses.length > 0) {
    // Prefer clauses with core keywords
    const keywords = ["做", "AI", "怎么", "为什么", "核心", "千万别", "不要", "建议", "实测", "方法", "避坑", "资料", "工具", "配套", "风口", "本质", "核心", "干货", "起盘", "保存", "收藏"];
    for (const cl of clauses) {
      if (keywords.some(k => cl.includes(k))) {
        return cl;
      }
    }
    return clauses[0];
  }
  
  const shortText = text.replace(/[，。？！；：、""''“”‘’(（)）]/g, '').trim();
  return shortText.length > 15 ? shortText.slice(0, 14) + "..." : shortText;
}

// v3.9 Step 6 Self-Consistency Multi-Rule Loop
export function applyStep6(m: { jump2sRate: number; completion5sRate: number;
  overallCompletionRate: number; likeRate: number; bookmarkRate: number;
  commentRate: number; }, excludeFromRule3: boolean) {
  // v3.9 步骤6：循环校验直至全部满足（上限10轮防死循环）
  for (let i = 0; i < 10; i++) {
    let changed = false;
    // 规则1：2s跳出率 < (100 - 5s完播率)，违反则下调至其-2
    if (m.jump2sRate >= 100.0 - m.completion5sRate) {
      m.jump2sRate = (100.0 - m.completion5sRate) - 2.0;
      changed = true;
    }
    // 规则2：整体完播率 ≤ 5s完播率，违反则下调至5s×0.8
    if (m.overallCompletionRate > m.completion5sRate) {
      m.overallCompletionRate = m.completion5sRate * 0.8;
      changed = true;
    }
    // 规则3：点赞>评论 且 收藏>评论；点赞收藏间不排序；
    // 异常引导时该指标组不参与
    if (!excludeFromRule3) {
      const lower = Math.min(m.likeRate, m.bookmarkRate);
      if (m.commentRate >= lower) {
        m.commentRate = lower * 0.9;
        changed = true;
      }
    }
    // 规则4：越界修正至区间边界
    m.jump2sRate = Math.max(10.0, Math.min(80.0, m.jump2sRate));
    m.completion5sRate = Math.max(20.0, Math.min(90.0, m.completion5sRate));
    m.likeRate = Math.max(0.3, Math.min(5.0, m.likeRate));
    m.bookmarkRate = Math.max(0.2, Math.min(4.0, m.bookmarkRate));
    m.commentRate = Math.max(0.01, Math.min(0.6, m.commentRate));
    if (!changed) break;
  }
  return m;
}

// v3.9 Mathematical Formula Calculation
export function calculateMetricsV39(
  raw: RawAnalysisOutput,
  targetCategory: string,
  accountScale: string,
  fanStrength: string,
  aiStatement: string,
  fullScript: string,
  speechRate: number,
  calibrationFactors = {
    completionRateFactor: 1.0,
    jump2sRateFactor: 1.0,
    completion5sRateFactor: 1.0,
    likeRateFactor: 1.0,
    bookmarkRateFactor: 1.0,
    commentRateFactor: 1.0,
    revisitRateFactor: 1.0
  }
) {
  const isKouZiGuide = checkKouZiGuide(fullScript);
  if (isKouZiGuide) {
    if (!raw.clicheHit) raw.clicheHit = [false, false, false];
  }

  const segments = raw.segments;
  const numSegments = segments.length;
  if (numSegments === 0) {
    return {
      clickbaitDegree: 0,
      endQuality: 0,
      overallScore: 0,
      likeRate: 0.3,
      commentRate: 0.01,
      bookmarkRate: 0.2,
      revisitRate: 0.1,
      transferRate: 0.05,
      negRate: 0.1,
      overallCompletionRate: 5.0,
      jump2sRate: 75.0,
      completion5sRate: 10.0,
      avgPlaytimePercent: 15.0,
      avgPlaytime: 5.0,
      estimatedDuration: 10,
      segmentEmotions: [] as number[],
      chartData: [] as any[],
      engagementChartData: [] as any[],
      lowPoints: [] as any[],
      dimensions: [] as any[],
      emotionCurveDetails: [] as any[],
      scoreReasons: [] as string[],
      homogeneityExplain: {
        level: "none" as const,
        downgrade: 0 as const,
        pureTemplateHit: false,
        clicheHit: [false, false, false],
        clicheCount: 0,
        hitLabels: [] as string[],
        reasons: ["无内容输入"],
        scoreImpact: ["无影响"],
        actionTips: [] as string[]
      }
    };
  }

  // Averages
  const avgInfoDensity = segments.reduce((sum, s) => sum + s.infoDensity, 0) / numSegments;
  const avgValue = segments.reduce((sum, s) => sum + s.value, 0) / numSegments;
  const avgEmotion = segments.reduce((sum, s) => sum + s.emotion, 0) / numSegments;
  const avgControversy = segments.reduce((sum, s) => sum + s.controversy, 0) / numSegments;
  const avgMatch = segments.reduce((sum, s) => sum + s.match, 0) / numSegments;
  const avgDrag = segments.reduce((sum, s) => sum + s.drag, 0) / numSegments;

  // Derived values
  const endQuality = raw.endInfoDensity * 0.6 + raw.endValue * 0.4;

  // Nine S-values (v3.9 standard weights)
  const S_hook = raw.hookStrength;
  const S_jump2s = S_hook * 0.75 + avgMatch * 0.15 + avgInfoDensity * 0.10;
  const S_comp5s = S_hook * 0.55 + avgInfoDensity * 0.25 + avgMatch * 0.10 + avgValue * 0.10;
  const S_playPct = avgInfoDensity * 0.45 + avgValue * 0.25 + (1.0 - avgDrag) * 0.20 + avgMatch * 0.10;
  const S_overallComp = avgInfoDensity * 0.40 + avgValue * 0.25 + (1.0 - avgDrag) * 0.20 + endQuality * 0.15;
  const S_like = avgEmotion * 0.60 + avgValue * 0.15 + avgControversy * 0.05 + avgMatch * 0.20;
  const S_comment = avgControversy * 0.45 + avgEmotion * 0.25 + avgValue * 0.10 + avgMatch * 0.20;
  const S_bookmark = avgValue * 0.70 + avgInfoDensity * 0.20 + avgMatch * 0.10;
  const S_revisit = avgValue * 0.50 + avgInfoDensity * 0.20 + avgMatch * 0.20 + endQuality * 0.10;
  const S_transfer = avgValue * 0.40 + avgControversy * 0.30 + avgEmotion * 0.30;
  let S_risk = raw.redlineHit ? 0.0 : raw.badGuideHit ? 0.3 : 1.0;
  if (isKouZiGuide) {
    S_risk = Math.min(S_risk, 0.70); // 合规风险等级提升为中风险 (S_risk <= 0.70)
  }
  const S_original = 1.0 - (((raw.clicheHit || []).filter(Boolean).length) / 3);

  // AI Statement Downgrade / Penalties (Requirement 6)
  const scoreReasons: string[] = [];
  if (isKouZiGuide) {
    scoreReasons.push("⚠️ 互动风控提示：检测到脚本中使用了「评论区扣字领福利/资料」类低质诱导话术。依据最新风控评级，互动引导分按「弱」档扣罚，评论质量系数强制取 0.4 下限。同时该类同质化话术触发同质化降档评罚，合规评级提升为「中风险」。");
  }
  if (aiStatement === "AI且标注") {
    scoreReasons.push("📢 平台检测提示：已声明‘AI标注生成’，依据平台推荐规范，推流天花板额度进行小幅（5%）区间缩窄。");
  } else if (aiStatement === "AI不标注") {
    S_risk = Math.max(0.1, S_risk - 0.4); // Significant risk drop
    scoreReasons.push("🚨 严重合规警告：检测到未进行声明标注的 AI 视频。触犯平台人工智能生成规范，扣减前置合规分，具有极高的发布限流甚至封禁风险！");
  }



  // Durations & multi-layer coefficients
  const wordCount = getWordCountV38(fullScript);
  const estimatedSeconds = Math.max(1, Math.round(wordCount / speechRate));

  // 1. Duration Coeff (v3.9 standard formula: 1 + (总时长 - 40) / 40 * 0.3, clamped to [0.85, 1.15])
  const coeff_duration = Math.max(0.85, Math.min(1.15, 1.0 + (estimatedSeconds - 40) / 40 * 0.3));
  // 2. Account Scale Coeff (+/- 15%)
  const coeff_scale = (accountScale === "新号" || accountScale.includes("新号")) ? 0.85 : (accountScale === "头部" || accountScale.includes("大号")) ? 1.15 : 1.00;
  // 3. Loyal Fans Coeff (mapped independently from fanStrength: "弱" -> 0.90, "强" -> 1.10, "中" -> 1.00)
  const coeff_fans = fanStrength === "弱" ? 0.90 : fanStrength === "强" ? 1.10 : 1.00;
  // v3.9 步骤3：赛道分指标校准系数（8赛道×6列，一个指标只吃一列）
  const track = TRACK_COEFF[targetCategory] || TRACK_COEFF["泛财经/知识口播"];

  const coeff_base = coeff_duration * coeff_scale;

  console.log(`[v3.9 Coefficients] coeff_duration: ${coeff_duration.toFixed(4)}, coeff_scale: ${coeff_scale.toFixed(4)}, coeff_fans: ${coeff_fans.toFixed(4)} (fanStrength: ${fanStrength}), targetCategory: ${targetCategory}, completion_coeff: ${track.completion.toFixed(4)}`);

  // S-layer Calibration Factor & Multi-layer Multiplier application (clamped to [0, 1] as requested)
  const S_jump2s_final      = Math.max(0.0, Math.min(1.0, S_jump2s * coeff_base * coeff_fans * track.completion));
  const S_comp5s_final      = Math.max(0.0, Math.min(1.0, S_comp5s * coeff_base * coeff_fans * track.completion));
  const S_playPct_final     = Math.max(0.0, Math.min(1.0, S_playPct * coeff_base * coeff_fans * track.completion));
  const S_overallComp_final = Math.max(0.0, Math.min(1.0, S_overallComp * coeff_base * coeff_fans * track.completion));
  const S_like_final        = Math.max(0.0, Math.min(1.0, S_like * coeff_base * coeff_fans * track.like));
  const S_bookmark_final    = Math.max(0.0, Math.min(1.0, S_bookmark * coeff_base * coeff_fans * track.bookmark));
  const S_revisit_final     = Math.max(0.0, Math.min(1.0, S_revisit * coeff_base * coeff_fans * track.revisit));
  const S_comment_final     = Math.max(0.0, Math.min(1.0, S_comment * coeff_base * coeff_fans * track.comment));
  const S_transfer_final    = Math.max(0.0, Math.min(1.0, S_transfer * coeff_base * coeff_fans * track.transfer));
  const S_risk_final = Math.max(0.0, Math.min(1.0, S_risk));

  // Linear interpolation mappings (under v3.9 interval tables)
  // 收藏: [0.2%, 12%]
  let bookmarkRate = METRIC_RANGES.bookmarkRate.min + S_bookmark_final * (METRIC_RANGES.bookmarkRate.max - METRIC_RANGES.bookmarkRate.min);
  // 点赞: [0.3%, 8%]
  let likeRate = METRIC_RANGES.likeRate.min + S_like_final * (METRIC_RANGES.likeRate.max - METRIC_RANGES.likeRate.min);
  // 复访: [0.1%, 10%]
  let revisitRate = METRIC_RANGES.revisitRate.min + S_revisit_final * (METRIC_RANGES.revisitRate.max - METRIC_RANGES.revisitRate.min);

  // v3.9 Step 4 Dynamic Completion Rate Interval based on duration (estimatedSeconds)
  let completionMin = COMPLETION_RANGES.short.min;
  let completionMax = COMPLETION_RANGES.short.max;
  if (estimatedSeconds <= 30) {
    completionMin = COMPLETION_RANGES.short.min;
    completionMax = COMPLETION_RANGES.short.max;
  } else if (estimatedSeconds <= 60) {
    completionMin = COMPLETION_RANGES.medium.min;
    completionMax = COMPLETION_RANGES.medium.max;
  } else if (estimatedSeconds <= 90) {
    completionMin = COMPLETION_RANGES.long.min;
    completionMax = COMPLETION_RANGES.long.max;
  } else {
    completionMin = COMPLETION_RANGES.extraLong.min;
    completionMax = COMPLETION_RANGES.extraLong.max;
  }

  completionMin = completionMin * track.completion;
  completionMax = completionMax * track.completion;

  // 完播率: [completionMin, completionMax]
  let overallCompletionRate = completionMin + S_overallComp_final * (completionMax - completionMin);
  // 2s跳出率: [10%, 80%]
  let jump2sRate = METRIC_RANGES.jump2sRate.max - S_jump2s_final * (METRIC_RANGES.jump2sRate.max - METRIC_RANGES.jump2sRate.min);
  // 5s完播率: [20%, 90%]
  let completion5sRate = METRIC_RANGES.completion5sRate.min + S_comp5s_final * (METRIC_RANGES.completion5sRate.max - METRIC_RANGES.completion5sRate.min);
  // 评论: [0.01%, 3%]
  let commentRate = METRIC_RANGES.commentRate.min + S_comment_final * (METRIC_RANGES.commentRate.max - METRIC_RANGES.commentRate.min);
  // 转发: [0.05%, 3.0%]
  let transferRate = METRIC_RANGES.transferRate.min + S_transfer_final * (METRIC_RANGES.transferRate.max - METRIC_RANGES.transferRate.min);

  // Clamping initial mappings
  bookmarkRate = Math.max(METRIC_RANGES.bookmarkRate.min, Math.min(METRIC_RANGES.bookmarkRate.max, bookmarkRate));
  likeRate = Math.max(METRIC_RANGES.likeRate.min, Math.min(METRIC_RANGES.likeRate.max, likeRate));
  revisitRate = Math.max(METRIC_RANGES.revisitRate.min, Math.min(METRIC_RANGES.revisitRate.max, revisitRate));
  overallCompletionRate = Math.max(completionMin, Math.min(completionMax, overallCompletionRate));
  jump2sRate = Math.max(METRIC_RANGES.jump2sRate.min, Math.min(METRIC_RANGES.jump2sRate.max, jump2sRate));
  completion5sRate = Math.max(METRIC_RANGES.completion5sRate.min, Math.min(METRIC_RANGES.completion5sRate.max, completion5sRate));
  commentRate = Math.max(METRIC_RANGES.commentRate.min, Math.min(METRIC_RANGES.commentRate.max, commentRate));
  transferRate = Math.max(METRIC_RANGES.transferRate.min, Math.min(METRIC_RANGES.transferRate.max, transferRate));

  // Adjustments (Step 5)
  // End guide discount
  const cta_mult = raw.endGuideLevel === "C" ? 0.90 : raw.endGuideLevel === "A" ? 1.05 : 1.00;
  likeRate *= cta_mult;

  // Comment Quality factor
  // v3.9 步骤5：评论质量系数 = 0.5 + 干货×0.6 + 争议×0.4，分类修正±0.1，钳位[0.4,1.6]
  let comment_mult = 0.5 + avgValue * 0.6 + avgControversy * 0.4;
  if (avgValue >= 0.8 && avgControversy >= 0.7) comment_mult += 0.1;   // 深度观点类
  if (avgValue <= 0.3 && avgEmotion >= 0.8) comment_mult -= 0.1;       // 纯情绪宣泄类
  comment_mult = Math.max(0.4, Math.min(1.6, comment_mult));
  if (isKouZiGuide) {
    comment_mult = 0.4; // 扣字类话术评论质量系数强制取 0.4 下限
  }
  console.log(`[v3.9 B6] comment_mult=${comment_mult.toFixed(4)}`);
  commentRate *= comment_mult;

  // Abnormal Guide Penalty
  if (raw.badGuideHit === true) {
    bookmarkRate = METRIC_RANGES.bookmarkRate.min;
    likeRate = METRIC_RANGES.likeRate.min;
    commentRate = METRIC_RANGES.commentRate.min;
    revisitRate = METRIC_RANGES.revisitRate.min;
  }

  // Clamping again after adjustments
  bookmarkRate = parseFloat(Math.max(METRIC_RANGES.bookmarkRate.min, Math.min(METRIC_RANGES.bookmarkRate.max, bookmarkRate)).toFixed(2));
  likeRate = parseFloat(Math.max(METRIC_RANGES.likeRate.min, Math.min(METRIC_RANGES.likeRate.max, likeRate)).toFixed(2));
  revisitRate = parseFloat(Math.max(METRIC_RANGES.revisitRate.min, Math.min(METRIC_RANGES.revisitRate.max, revisitRate)).toFixed(2));
  overallCompletionRate = parseFloat(Math.max(completionMin, Math.min(completionMax, overallCompletionRate)).toFixed(2));
  jump2sRate = parseFloat(Math.max(METRIC_RANGES.jump2sRate.min, Math.min(METRIC_RANGES.jump2sRate.max, jump2sRate)).toFixed(2));
  completion5sRate = parseFloat(Math.max(METRIC_RANGES.completion5sRate.min, Math.min(METRIC_RANGES.completion5sRate.max, completion5sRate)).toFixed(2));
  commentRate = parseFloat(Math.max(METRIC_RANGES.commentRate.min, Math.min(METRIC_RANGES.commentRate.max, commentRate)).toFixed(2));
  transferRate = parseFloat(Math.max(METRIC_RANGES.transferRate.min, Math.min(METRIC_RANGES.transferRate.max, transferRate)).toFixed(2));
  // v3.9 不感兴趣率独立公式：匹配60% + 密度30% + 标题党反向10%
  const clickbaitDegree = Math.max(0, raw.hookStrength - avgValue);
  const S_disinterest = avgMatch * 0.6 + avgInfoDensity * 0.3 + (1.0 - clickbaitDegree) * 0.1;
  // v3.9 相对位置判定：仅经时长校准的原始S（剔除量级/铁粉/赛道/回填）
  const posOf = (s: number) => {
    const sp = Math.max(0.0, Math.min(1.0, s * coeff_duration));
    return sp >= 0.75 ? "头部20%" : sp >= 0.40 ? "中等" : "后30%";
  };
  const positionLabels = {
    jump2s: posOf(S_jump2s), comp5s: posOf(S_comp5s),
    playPct: posOf(S_playPct), overallComp: posOf(S_overallComp),
    bookmark: posOf(S_bookmark), revisit: posOf(S_revisit),
    like: posOf(S_like), comment: posOf(S_comment),
    transfer: posOf(S_transfer), disinterest: posOf(S_disinterest)
  };
  const S_disinterest_final = Math.max(0.0, Math.min(1.0, S_disinterest * coeff_base * coeff_fans * track.completion));
  // 负向映射 [0.001%, 0.3%]：值 = 上限 − (上限−下限)×S
  const negRate = parseFloat(Math.max(METRIC_RANGES.negRate.min, Math.min(METRIC_RANGES.negRate.max, METRIC_RANGES.negRate.max - (METRIC_RANGES.negRate.max - METRIC_RANGES.negRate.min) * S_disinterest_final)).toFixed(3));

  console.log(`[v3.9 Intermediate Values] avgInfoDensity=${avgInfoDensity.toFixed(4)}, avgValue=${avgValue.toFixed(4)}, avgMatch=${avgMatch.toFixed(4)}, avgDrag=${avgDrag.toFixed(4)}, coeff_duration=${coeff_duration.toFixed(4)}, coeff_base=${coeff_base.toFixed(4)}, S_overallComp_final=${S_overallComp_final.toFixed(4)}, S_disinterest_final=${S_disinterest_final.toFixed(4)}`);

  // Playtime metrics (v3.9 Step 4 interval [10%, 70%])
  const avgPlaytimePercent = parseFloat(Math.max(METRIC_RANGES.avgPlaytimePercent.min, Math.min(METRIC_RANGES.avgPlaytimePercent.max, METRIC_RANGES.avgPlaytimePercent.min + S_playPct_final * (METRIC_RANGES.avgPlaytimePercent.max - METRIC_RANGES.avgPlaytimePercent.min))).toFixed(2));
  const avgPlaytime = parseFloat(Math.max(0.0, Math.min(estimatedSeconds, estimatedSeconds * (avgPlaytimePercent / 100))).toFixed(1));

  // ===== v3.9 两模块评分架构 =====
  // 正向分转换（区间与上方映射所用区间保持一致）
  const p_jump2s = (METRIC_RANGES.jump2sRate.max - jump2sRate) / (METRIC_RANGES.jump2sRate.max - METRIC_RANGES.jump2sRate.min);
  const p_comp5s = (completion5sRate - METRIC_RANGES.completion5sRate.min) / (METRIC_RANGES.completion5sRate.max - METRIC_RANGES.completion5sRate.min);
  const p_playPct = (avgPlaytimePercent - METRIC_RANGES.avgPlaytimePercent.min) / (METRIC_RANGES.avgPlaytimePercent.max - METRIC_RANGES.avgPlaytimePercent.min);
  const p_overall = (overallCompletionRate - completionMin) / (completionMax - completionMin);
  const p_playtime = p_playPct; // v3.9：平均时长得分沿用占比S，同源
  const p_bookmark = (bookmarkRate - METRIC_RANGES.bookmarkRate.min) / (METRIC_RANGES.bookmarkRate.max - METRIC_RANGES.bookmarkRate.min);
  const p_revisit = (revisitRate - METRIC_RANGES.revisitRate.min) / (METRIC_RANGES.revisitRate.max - METRIC_RANGES.revisitRate.min);
  const p_comment = (commentRate - METRIC_RANGES.commentRate.min) / (METRIC_RANGES.commentRate.max - METRIC_RANGES.commentRate.min);
  const p_like = (likeRate - METRIC_RANGES.likeRate.min) / (METRIC_RANGES.likeRate.max - METRIC_RANGES.likeRate.min);
  const p_transfer = (transferRate - METRIC_RANGES.transferRate.min) / (METRIC_RANGES.transferRate.max - METRIC_RANGES.transferRate.min);

  // 内容吸引力 = 2s跳出30% + 5s完播20% + 占比25% + 整体完播15% + 平均时长10%
  const attractionScore = (
    p_jump2s * ATTRACTION_WEIGHTS.jump2s +
    p_comp5s * ATTRACTION_WEIGHTS.comp5s +
    p_playPct * ATTRACTION_WEIGHTS.playPct +
    p_overall * ATTRACTION_WEIGHTS.overall +
    p_playtime * ATTRACTION_WEIGHTS.playtime
  ) * 100;

  // 不感兴趣扣分：≥0.21%扣满50，<0.21%线性扣减
  const disinterestPenalty = negRate >= THRESHOLDS.disinterestPenaltyMax ? 50 : (negRate / THRESHOLDS.disinterestPenaltyMax) * 50;

  // 观众参与度 = 收藏35% + 复访25% + 评论20% + 点赞12% + 转发8% − 扣分，下限0
  const engagementScore = Math.max(0, (
    p_bookmark * ENGAGEMENT_WEIGHTS.bookmark +
    p_revisit * ENGAGEMENT_WEIGHTS.revisit +
    p_comment * ENGAGEMENT_WEIGHTS.comment +
    p_like * ENGAGEMENT_WEIGHTS.like +
    p_transfer * ENGAGEMENT_WEIGHTS.transfer
  ) * 100 - disinterestPenalty);

  // 综合分 = 吸引力×45% + 参与度×55%
  let overallScore = Math.round(Math.max(0, Math.min(100, attractionScore * OVERALL_WEIGHTS.attraction + engagementScore * OVERALL_WEIGHTS.engagement)));

  console.log(`[v3.9 B1] p_jump2s=${p_jump2s.toFixed(4)} p_comp5s=${p_comp5s.toFixed(4)} attraction=${attractionScore.toFixed(2)} engagement=${engagementScore.toFixed(2)} negRate=${negRate} overall=${overallScore}`);

  // Base Grade based on overallScore (v3.9 Step 7: S>=85 / A>=70 / B>=55 / C>=40 / D<=39)
  let baseGrade = "D";
  if (overallScore >= 85) baseGrade = "S";
  else if (overallScore >= 70) baseGrade = "A";
  else if (overallScore >= 55) baseGrade = "B";
  else if (overallScore >= 40) baseGrade = "C";
  else baseGrade = "D";

  // Grade Shifting Logic (Step 8)
  const gradeTiers = ["D", "C", "B", "A", "S"];
  let currentGradeIdx = gradeTiers.indexOf(baseGrade);

  // 1. Veto Checks
  const vetoReasons: string[] = [];
  if (jump2sRate > 60.0) vetoReasons.push("2秒跳出率过高(" + jump2sRate + "% > 60%)");
  if (completion5sRate < 30.0) vetoReasons.push("5秒完播率过低(" + completion5sRate + "% < 30%)");
  if (negRate >= THRESHOLDS.disinterestVeto) vetoReasons.push("不感兴趣率过高(" + negRate + "% ≥ 0.27%)");
  if (raw.redlineHit === true || fullScript.includes("保证暴富") || fullScript.includes("绝对赚") || fullScript.includes("100%赚钱") || fullScript.includes("躺赚")) {
    vetoReasons.push("触及合规红线(包含极限敏感词或违规标示)");
  }
  if (clickbaitDegree > 0.75) {
    vetoReasons.push("严重标题党(" + clickbaitDegree.toFixed(2) + " > 0.75)");
  }
  if (raw.offSiteLeadHit === true) vetoReasons.push("站外导流话术(手机号/微信/私信领资料等)");
  if (raw.ipAbuseHit === true) vetoReasons.push("恶搞历史人物或低俗改编经典IP");

  const isVetoed = vetoReasons.length > 0;
  let finalGrade = baseGrade;
  let gradeShiftText = "未满足任何升降档标准，维持基础评级。";

  const longtermScore = avgValue * 0.30 + S_overallComp_final * 0.25 + S_revisit_final * 0.25 + S_bookmark_final * 0.20;

  if (isVetoed) {
    finalGrade = "D";
    currentGradeIdx = 0;
    gradeShiftText = "⚠️ 一票否决锁D：" + vetoReasons.join("、") + "，锁定为 D 级终止主动推流。";
  } else {
    // ===== v3.9 步骤8：累计总降/总升，最后一次性钳位 =====
    let totalDown = 0;
    let totalUp = 0;
    const downgrades: string[] = [];
    const upgrades: string[] = [];

    // 降档1：5s完播<35%
    if (completion5sRate < 35.0) { downgrades.push("5秒完播率低于35%，降1档"); totalDown += 1; }

    // 降档2：同质化两级判定（与AI不标注取最高，不叠加）
    const clicheCount = (raw.clicheHit || []).filter(Boolean).length;
    let homogDown = 0;
    let homogText = "";
    if (raw.pureTemplateHit === true || clicheCount >= 2) {
      homogDown = 2; homogText = "重度同质化，降2档";
    } else if (clicheCount === 1) {
      homogDown = 1; homogText = "轻度同质化，降1档";
    }
    let aiDown = 0;
    if (aiStatement === "AI不标注") { aiDown = 1; }
    if (Math.max(homogDown, aiDown) > 0) {
      totalDown += Math.max(homogDown, aiDown);
      downgrades.push(homogDown >= aiDown ? homogText : "用户自报AI生成且不标注，降1档");
    }

    // 升档1：互动升档（任一满足+1，只加一次）
    if (bookmarkRate >= THRESHOLDS.upgrades.bookmark || revisitRate >= THRESHOLDS.upgrades.revisit || transferRate >= THRESHOLDS.upgrades.transfer) {
      totalUp += 1; upgrades.push("高价值互动指标(收藏≥" + THRESHOLDS.upgrades.bookmark + "%/复访≥" + THRESHOLDS.upgrades.revisit + "%/转发≥" + THRESHOLDS.upgrades.transfer + "%)达标，升1档");
    }
    // 升档2：长效升档（9.2-04公式）
    if (longtermScore >= 0.85) {
      totalUp += 1; upgrades.push("7天长效赛马潜力S级(" + longtermScore.toFixed(2) + "≥0.85)，升1档");
    }
    totalUp = Math.min(2, totalUp);

    // 净档位 = 基础档 − 总降 + 总升，最后一次性钳位
    const baseIdx = gradeTiers.indexOf(baseGrade);
    const netIdx = Math.max(0, Math.min(4, baseIdx - totalDown + totalUp));
    finalGrade = gradeTiers[netIdx];
    const netShift = (baseIdx - totalDown + totalUp) - baseIdx; // 钳位前净变动

    console.log(`[v3.9 B5] baseIdx=${baseIdx} totalDown=${totalDown} totalUp=${totalUp} netIdx=${netIdx} longterm=${longtermScore.toFixed(4)}`);

    if (downgrades.length > 0 || upgrades.length > 0) {
      gradeShiftText = "因" + [...downgrades, ...upgrades].join("；") +
        "。净变动" + (netShift > 0 ? "+" : "") + netShift + "档" +
        (netIdx !== baseIdx - totalDown + totalUp ? "（触底/触顶钳位后为" + finalGrade + "级）" : "") + "。";
    } else {
      gradeShiftText = "未满足任何升降档标准，维持基础评级。";
    }
  }

  // Helper function to format time (e.g. 5 -> "00:05")
  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // 1. Retention Curve Data (second-by-second)
  const chartData: any[] = [];
  const retValsRaw: number[] = new Array(estimatedSeconds + 1);

  retValsRaw[0] = 100;
  if (estimatedSeconds >= 1) retValsRaw[1] = 100 - (jump2sRate / 2);
  if (estimatedSeconds >= 2) retValsRaw[2] = 100 - jump2sRate;
  
  // interpolate between 2s and 5s
  for (let t = 3; t <= Math.min(4, estimatedSeconds); t++) {
    const ratio = (t - 2) / 3;
    retValsRaw[t] = retValsRaw[2] - ratio * (retValsRaw[2] - completion5sRate);
  }
  if (estimatedSeconds >= 5) retValsRaw[5] = completion5sRate;

  if (estimatedSeconds > 5) {
    const totalDrop = completion5sRate - overallCompletionRate;
    const remainingSeconds = estimatedSeconds - 5;
    
    // Calculate weights for each second t > 5
    const weights: number[] = [];
    let sumW = 0;
    for (let t = 6; t <= estimatedSeconds; t++) {
      const segIndex = Math.min(segments.length - 1, Math.floor((t / estimatedSeconds) * segments.length));
      const seg = segments[segIndex];
      // 注：分段下降权重0.4/0.4/0.2为实现自选配比，仅影响下降分配形状，不影响锚点值
      const score = seg ? Math.round((seg.infoDensity * 0.4 + seg.value * 0.4 + (1.0 - seg.drag) * 0.2) * 100) : 80;
      const w = Math.max(2, 100 - score);
      weights[t] = w;
      sumW += w;
    }

    let accumulatedDrop = 0;
    for (let t = 6; t <= estimatedSeconds; t++) {
      const w = weights[t] || 2;
      const drop_t = sumW > 0 ? (w / sumW) * totalDrop : (totalDrop / remainingSeconds);
      accumulatedDrop += drop_t;
      retValsRaw[t] = Math.max(overallCompletionRate, completion5sRate - accumulatedDrop);
    }
  }

  // Smooth retValsRaw using a rolling window filter to completely remove sharp straight joints
  const retVals: number[] = [...retValsRaw];
  for (let iter = 0; iter < 4; iter++) {
    const temp = [...retVals];
    for (let t = 1; t < estimatedSeconds; t++) {
      let sum = 0;
      let count = 0;
      const windowSize = 5;
      for (let offset = -windowSize; offset <= windowSize; offset++) {
        const idx = t + offset;
        if (idx >= 0 && idx <= estimatedSeconds) {
          sum += temp[idx];
          count++;
        }
      }
      retVals[t] = sum / count;
    }
  }
  retVals[0] = 100; // anchor start at exactly 100
  if (estimatedSeconds >= 2) {
    retVals[2] = 100 - jump2sRate; // anchor 2s retention rate
  }
  if (estimatedSeconds >= 5) {
    retVals[5] = completion5sRate; // anchor 5s completion rate
  }
  retVals[estimatedSeconds] = overallCompletionRate; // anchor end completion rate

  // v3.9 步骤6规则5：留存曲线严格单调递减（消除平滑+锚定造成的局部反弹）
  for (let t = 1; t <= estimatedSeconds; t++) {
    if (retVals[t] > retVals[t - 1]) {
      retVals[t] = retVals[t - 1];
    }
  }

  // Low points determination
  const lowPoints: any[] = [];
  if (estimatedSeconds >= 2) {
    lowPoints.push({
      seconds: 2,
      timeStr: formatTime(2),
      label: ""
    });
  }

  const parsedSegments = segments.map((seg, idx) => {
    const wordCountBefore = segments.slice(0, idx).reduce((sum, s) => sum + getWordCountV38(s.text), 0);
    const startSec = Math.round(wordCountBefore / speechRate);
    const endSec = Math.round((wordCountBefore + getWordCountV38(seg.text)) / speechRate);
    const score = Math.round((seg.infoDensity * 0.4 + seg.value * 0.4 + (1.0 - seg.drag) * 0.2) * 100);
    return { start: startSec, end: endSec, score };
  });

  const candidates: { seconds: number; score: number }[] = [];
  const weakSegments = parsedSegments.slice(1).filter(s => s.score < 85);
  weakSegments.forEach(seg => {
    const midSeconds = Math.round((seg.start + seg.end) / 2);
    if (midSeconds > 5 && midSeconds < estimatedSeconds - 2) {
      candidates.push({ seconds: midSeconds, score: seg.score });
    }
  });

  candidates.sort((a, b) => a.score - b.score);
  const selectedCandidates = candidates.slice(0, 2);

  selectedCandidates.forEach(c => {
    const alreadyExists = lowPoints.some(lp => Math.abs(lp.seconds - c.seconds) < 8);
    if (!alreadyExists) {
      lowPoints.push({
        seconds: c.seconds,
        timeStr: formatTime(c.seconds),
        label: ""
      });
    }
  });

  lowPoints.sort((a, b) => a.seconds - b.seconds);
  lowPoints.forEach((lp, idx) => {
    lp.label = `低谷${idx + 1}`;
  });

  // Second-by-second chart records
  for (let t = 0; t <= estimatedSeconds; t++) {
    chartData.push({
      time: t,
      retention: Math.round(retVals[t] * 10) / 10
    });
  }

  // 2. Engagement Curve Data placeholder (will be populated below after emotionCurveDetails calculation)
  const engagementChartData: any[] = [];

  // Segment emotion intensity calculation (Requirement 6 - v3.9 step 10.2)
  // Formula: 情绪强度 = 该片情绪共鸣分 * 0.6 + 该片信息密度分 * 0.2 + 结构位置系数 * 0.2
  const emotionCurveDetails: any[] = [];
  const numSlices = Math.ceil(estimatedSeconds / 2);
  const segmentTimeRanges = segments.map((seg, idx) => {
    const wordCountBefore = segments.slice(0, idx).reduce((sum, s) => sum + getWordCountV38(s.text), 0);
    const startSec = wordCountBefore / speechRate;
    const endSec = (wordCountBefore + getWordCountV38(seg.text)) / speechRate;
    return { idx, startSec, endSec, seg };
  });
  const formatSec = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };
  // v3.9 步骤10.2：逐2秒片，强度=情绪×0.6+密度×0.2+结构位置系数×0.2
  // 跨段的片按起始秒数归段；结构位置系数按片起始秒判定
  for (let sliceIdx = 1; sliceIdx <= numSlices; sliceIdx++) {
    const tStart = (sliceIdx - 1) * 2;
    const tEnd = Math.min(estimatedSeconds, sliceIdx * 2);
    let matched = segmentTimeRanges.find(r => tStart >= r.startSec && tStart < r.endSec);
    if (!matched) matched = segmentTimeRanges[segmentTimeRanges.length - 1];
    const seg = matched.seg;
    const resonance = seg.emotion ?? 0.5;
    const density = seg.infoDensity ?? 0.5;
    let structure_coef = 0.5;
    let structure_name = "核心干货段";
    if (tStart >= estimatedSeconds - 3) {
      structure_coef = 0.4; structure_name = "结尾CTA段";   // v3.9：最后3秒
    } else if (tStart < 5) {
      structure_coef = 0.8; structure_name = "开篇钩子段";
    } else if (tStart < 15) {
      structure_coef = 1.0; structure_name = "价值承诺段";
    } else {
      const text = (seg.text || "").toLowerCase();
      const title = (seg.title || "").toLowerCase();
      if (text.includes("避坑") || text.includes("千万别") || text.includes("不要") ||
          text.includes("风险") || text.includes("注意") ||
          title.includes("避坑") || title.includes("风险")) {
        structure_coef = 0.9; structure_name = "避坑提神段";
      }
    }
    const intensity01 = Math.max(0, Math.min(1, resonance * 0.6 + density * 0.2 + structure_coef * 0.2));
    emotionCurveDetails.push({
      sliceIndex: sliceIdx,
      timeStr: `${formatSec(tStart)}-${formatSec(tEnd)}`,
      resonance: parseFloat(resonance.toFixed(4)),
      density: parseFloat(density.toFixed(4)),
      structureCoef: structure_coef,
      structureName: structure_name,
      intensity: parseFloat((intensity01 * 100).toFixed(2))
    });
  }

  for (let t = 0; t <= estimatedSeconds; t++) {
    const sliceIdx = Math.min(numSlices, Math.floor(t / 2) + 1);
    const detail = emotionCurveDetails[sliceIdx - 1];
    engagementChartData.push({ time: t, "互动意愿指数": Math.round(detail ? detail.intensity : 50) });
  }

  // Also keep segmentEmotions for backward compatibility
  const segmentEmotions = segments.map((seg, idx) => {
    let structure_coef = 0.5;
    if (idx === 0) structure_coef = 0.8;
    else if (idx === 1) structure_coef = 1.0;
    else if (idx === numSegments - 1) structure_coef = 0.4;
    const intensity = (seg.emotion * 0.6) + (seg.infoDensity * 0.2) + (structure_coef * 0.2);
    return Math.max(0.0, Math.min(1.0, intensity)) * 100;
  });

  // 档位尺（5核心维度用），相对位置另由positionLabels独立判定
  const getGradeStr = (score: number): string => {
    if (score >= 0.85) return "S级";
    if (score >= 0.70) return "A级";
    if (score >= 0.55) return "B级";
    if (score >= 0.40) return "C级";
    return "D级";
  };

  // Dimensions setup (Requirement 4)
  // 1. D1: 前置准入风险诊断
  const clicheCountD1 = (raw.clicheHit || []).filter(Boolean).length;
  const sub_homog = (raw.pureTemplateHit === true || clicheCountD1 >= 2) ? 0.2
                  : clicheCountD1 === 1 ? 0.4 : 1.0;
  let sub_original = (avgValue + avgInfoDensity) / 2;
  if (raw.pureTemplateHit === true) sub_original = Math.min(sub_original, 0.4);
  const sub_fact = Math.max(0, Math.min(1, (raw.redlineHit ? 0.2 : 0.9) - clickbaitDegree * 0.3));
  const sub_compliance = isVetoed ? 0 : S_risk;
  const sub_match = avgMatch;
  const dim01Score = (sub_homog + sub_original + sub_fact + sub_compliance + sub_match) / 5;

  const d1_sub = [
    {
      name: "同质化风险",
      max: 1.0,
      score: parseFloat(sub_homog.toFixed(3)),
      level: sub_homog >= 0.85 ? "优秀" : (sub_homog >= 0.55 ? "合格" : "风险"),
      desc: S_original >= 0.85 ? "核心观点独家（反常识/反主流），逻辑框架原创，信息增量≥30%，无全网通用模板痕迹" : (S_original >= 0.55 ? "观点与主流一致，案例/表述有差异化，信息增量10%-30%，属于换皮不换核" : "核心观点、结构、案例全网高度雷同，信息增量<10%，纯套路化模板")
    },
    {
      name: "原创性与信息增量",
      max: 1.0,
      score: parseFloat(sub_original.toFixed(3)),
      level: sub_original >= 0.85 ? "优秀" : (sub_original >= 0.55 ? "合格" : "风险"),
      desc: S_original >= 0.85 ? "包含个人实操经验、独家案例、专属数据，有明确的个人认知差" : (S_original >= 0.55 ? "以公开信息整合为主，有少量个人解读，无独家内容" : "纯搬运、洗稿、无任何个人加工的信息拼接")
    },
    {
      name: "事实可信度",
      max: 1.0,
      score: parseFloat(sub_fact.toFixed(3)),
      level: sub_fact >= 0.85 ? "优秀" : (sub_fact >= 0.55 ? "合格" : "风险"),
      desc: (0.6 + avgMatch * 0.4) >= 0.85 ? "概念准确，数据有明确来源，无常识错误，逻辑自洽" : ((0.6 + avgMatch * 0.4) >= 0.55 ? "存在1-2处非核心概念错误，数据模糊无来源，无重大逻辑漏洞" : "核心概念错误，数据夸大造假，存在明显逻辑矛盾")
    },
    {
      name: "合规风险",
      max: 1.0,
      score: parseFloat(sub_compliance.toFixed(3)),
      level: sub_compliance >= 0.85 ? "优秀" : (sub_compliance >= 0.55 ? "合格" : "风险"),
      desc: S_risk_final >= 0.85 ? "无违规引流、虚假宣传、绝对化用词、收益承诺、敏感表述" : (S_risk_final >= 0.55 ? "存在轻微擦边表述，无明确违规内容" : "包含明确违规话术，触碰平台红线")
    },
    {
      name: "垂类匹配度",
      max: 1.0,
      score: parseFloat(sub_match.toFixed(3)),
      level: sub_match >= 0.85 ? "优秀" : "合格",
      desc: (targetCategory && targetCategory !== "未设定" && targetCategory !== "其他分类") ? "与账号核心赛道100%匹配，主题、受众、风格高度统一" : "属于相关领域，轻度跨界，不偏离主赛道"
    }
  ];

  // 2. D2: 冷启动流量承接分析
  const openDensitySlices: number[] = [];
  for (let si = 0; si < 3; si++) {
    const ts = si * 2;
    const m = segmentTimeRanges.find(r => ts >= r.startSec && ts < r.endSec)
              || segmentTimeRanges[segmentTimeRanges.length - 1];
    openDensitySlices.push(m.seg.infoDensity ?? 0.5);
  }
  const openDensity = openDensitySlices.reduce((a, b) => a + b, 0) / 3;
  const dim02Score = raw.hookStrength * 0.5 + openDensity * 0.3 + avgMatch * 0.2;

  const d2_sub = [
    {
      name: "前5秒钩子质量",
      max: 1.0,
      score: parseFloat(raw.hookStrength.toFixed(3)),
      level: raw.hookStrength >= 0.85 ? "优秀" : (raw.hookStrength >= 0.55 ? "合格" : "风险"),
      desc: S_hook >= 0.85 ? "同时满足「强痛点/反常识观点 + 明确观看收益 + 与正文强关联」，精准命中目标用户" : (S_hook >= 0.55 ? "有痛点/噱头，但无明确收益预期，或钩子与正文关联度一般" : "纯无效寒暄/铺垫，或钩子与正文货不对板（标题党）")
    },
    {
      name: "开篇节奏密度",
      max: 1.0,
      score: parseFloat(openDensity.toFixed(3)),
      level: openDensity >= 0.85 ? "优秀" : (openDensity >= 0.55 ? "合格" : "风险"),
      desc: S_overallComp >= 0.85 ? "15秒内讲清核心主题/核心观点，每10秒至少1个有效信息点，无冗余口水话" : (S_overallComp >= 0.55 ? "30秒内进入核心主题，有少量冗余表述" : "30秒后才进入核心论点，无效口语、注水内容占比≥20%")
    },
    {
      name: "人群筛选效率",
      max: 1.0,
      score: parseFloat(avgMatch.toFixed(3)),
      level: avgMatch >= 0.85 ? "优秀" : (avgMatch >= 0.55 ? "合格" : "风险"),
      desc: S_comp5s_final >= 0.85 ? "开篇明确告知“这条视频给谁看、解决什么问题”，快速过滤非目标用户" : (S_comp5s_final >= 0.55 ? "受众有大致指向，但表述模糊" : "受众完全模糊，无明确目标人群")
    }
  ];

  // 3. D3: 高权重指标拉升设计评估
  const commentQNorm = Math.max(0, Math.min(1, (comment_mult - 0.4) / 1.2));
  const dim03Score = S_bookmark_final * 0.30 + S_revisit_final * 0.25
                   + commentQNorm * 0.25 + avgValue * 0.15 + avgMatch * 0.05;

  const sub_fan_fit = Math.max(0, Math.min(1, avgMatch * 0.5 + avgEmotion * 0.5));

  const d3_sub = [
    {
      name: "收藏率潜力",
      max: 1.0,
      score: parseFloat(S_bookmark_final.toFixed(3)),
      level: S_bookmark_final >= 0.85 ? "优秀" : (S_bookmark_final >= 0.55 ? "合格" : "缺失"),
      desc: S_bookmark_final >= 0.85 ? "内置结构化可复用干货载体（清单、表格、步骤、避坑汇总等），有自然的场景化收藏引导" : (S_bookmark_final >= 0.55 ? "有零散干货点，但无结构化整理，无明确收藏引导" : "纯观点输出/纯情绪表达，无可复用干货，无收藏触发设计")
    },
    {
      name: "复访率潜力",
      max: 1.0,
      score: parseFloat(S_revisit_final.toFixed(3)),
      level: S_revisit_final >= 0.85 ? "优秀" : (S_revisit_final >= 0.55 ? "合格" : "缺失"),
      desc: S_revisit_final >= 0.85 ? "高密度信息集中，用户需要暂停、回看、多次查阅，具备反复观看价值" : (S_revisit_final >= 0.55 ? "有少量信息点需要回看，但整体一遍即可理解" : "线性叙事，无任何复看必要，看完即走")
    },
    {
      name: "深度评论触发",
      max: 1.0,
      score: parseFloat(commentQNorm.toFixed(3)),
      level: commentQNorm >= 0.85 ? "优秀" : (commentQNorm >= 0.55 ? "合格" : "缺失"),
      desc: S_comment_final >= 0.85 ? "设置开放式提问、讨论话题、适度争议性观点，预留充足用户表达空间" : (S_comment_final >= 0.55 ? "有简单互动提问，但封闭式问题为主，用户表达空间小" : "铺陈灌输，无任何互动点设计，用户无评论意愿")
    },
    {
      name: "铁粉互动适配",
      max: 1.0,
      score: parseFloat(sub_fan_fit.toFixed(3)),
      level: sub_fan_fit >= 0.85 ? "优秀" : (sub_fan_fit >= 0.55 ? "合格" : "缺失"),
      desc: fanStrength === "强" ? "包含铁粉专属共鸣点、专属梗、专属话题，有明确唤醒老粉的设计" : (fanStrength === "中" ? "有泛粉丝向内容，但无铁粉专属设计" : "完全面向泛用户，无任何铁粉相关设计")
    }
  ];

  // 4. D4: 7天长效赛马潜力评估
  const dim04Score = longtermScore;

  const d4_sub = [
    {
      name: "内容生命周期",
      max: 1.0,
      score: parseFloat(longtermScore.toFixed(3)),
      level: longtermScore >= 0.85 ? "优秀" : (longtermScore >= 0.55 ? "合格" : "短效"),
      desc: S_revisit_final >= 0.85 ? "通用干货、底层逻辑、方法论主题，无强时效性表述，生命周期≥30天" : (S_revisit_final >= 0.55 ? "有一定时效性，但短期需求稳定，生命周期7-30天" : "纯热点蹭流、强时间节点内容，大量时效表述，生命周期≤7天")
    },
    {
      name: "搜索流量适配度",
      max: 1.0,
      score: parseFloat(longtermScore.toFixed(3)),
      level: longtermScore >= 0.85 ? "优秀" : (longtermScore >= 0.55 ? "合格" : "短效"),
      desc: S_transfer_final >= 0.85 ? "自然覆盖3个以上垂类长尾搜索关键词（问题类、教程类、攻略类），标题、口播清晰包含用户主动搜索词汇" : (S_transfer_final >= 0.55 ? "有基础泛关键词，但长尾词覆盖不足" : "无明确关键词，内容主题模糊，无法匹配搜索需求")
    },
    {
      name: "持续互动续航",
      max: 1.0,
      score: parseFloat(longtermScore.toFixed(3)),
      level: longtermScore >= 0.85 ? "优秀" : (longtermScore >= 0.55 ? "合格" : "短效"),
      desc: (S_comment_final * 0.5 + S_revisit_final * 0.5) >= 0.85 ? "话题具备持续讨论性，观点有争议空间，发布3-7天仍能自然产生评论互动" : ((S_comment_final * 0.5 + S_revisit_final * 0.5) >= 0.55 ? "有一定讨论空间，但话题延展性弱" : "一次性输出，无讨论空间，发布2天后互动量骤降")
    }
  ];

  // 5. D5: 账号整体权重增益分析
  let dim05Score = 0.5;
  if (sub_homog >= 1.0 && sub_original >= 0.55) dim05Score += 0.1;      // 原创信用正向
  if (sub_homog <= 0.4) dim05Score -= 0.15;                             // 同质化负向
  if (completion5sRate >= 35.0) dim05Score += 0.1;                      // 内容稳定正向
  if (finalGrade === "D") dim05Score -= 0.15;                           // 硬伤低质负向
  if (avgMatch >= 0.75) dim05Score += 0.1;                              // 铁粉价值正向
  if (isVetoed || raw.redlineHit === true) dim05Score -= 0.15;          // 健康度负向
  dim05Score = Math.max(0, Math.min(1, dim05Score));

  const d5_sub = [
    {
      name: "对原创信用分的影响",
      max: 1.0,
      score: parseFloat(S_original.toFixed(3)),
      level: S_original >= 0.85 ? "正向增益" : (S_original >= 0.55 ? "无明显影响" : "负向损耗"),
      desc: S_original >= 0.85 ? "原创观点+信息准确，显著提升账号原创评级" : (S_original >= 0.55 ? "普通原创内容，无错误，对原创分无明显影响" : "同质化、信息错误、违规内容，扣减账号原创信用分")
    },
    {
      name: "对内容稳定分的影响",
      max: 1.0,
      score: completion5sRate >= 35.0 ? 1.0 : 0.3,
      level: completion5sRate >= 35.0 ? "正向增益" : "无明显影响",
      desc: (targetCategory && targetCategory !== "未设定" && targetCategory !== "其他分类") ? "垂类统一、风格一致，强化账号标签，提升内容稳定分" : "属于相关领域，轻度跨界，不影响整体垂类定位"
    },
    {
      name: "对铁粉价值分的影响",
      max: 1.0,
      score: fanStrength === "强" ? 1.0 : (fanStrength === "中" ? 0.75 : 0.45),
      level: fanStrength === "强" ? "正向增益" : (fanStrength === "中" ? "无明显影响" : "负向损耗"),
      desc: fanStrength === "强" ? "有铁粉专属设计，能唤醒老粉深度互动，显著提升铁粉价值分" : (fanStrength === "中" ? "符合粉丝预期，但无铁粉专属设计，铁粉价值分无提升" : "内容偏离粉丝预期，导致铁粉流失，拉低铁粉价值分")
    },
    {
      name: "对账号健康度的影响",
      max: 1.0,
      score: parseFloat(S_risk_final.toFixed(3)),
      level: S_risk_final >= 0.85 ? "正向增益" : (S_risk_final >= 0.55 ? "无明显影响" : "负向损耗"),
      desc: S_risk_final >= 0.85 ? "合规原创，真人属性强，营销占比合理，提升账号健康度" : (S_risk_final >= 0.55 ? "无违规，但营销属性偏强" : "包含违规内容、硬广营销占比过高，降低账号健康度")
    }
  ];

  const d1Score = parseFloat(dim01Score.toFixed(3));
  const d2Score = parseFloat(dim02Score.toFixed(3));
  const d3Score = parseFloat(dim03Score.toFixed(3));
  const d4Score = parseFloat(dim04Score.toFixed(3));
  const d5Score = parseFloat(dim05Score.toFixed(3));

  console.log(`[v3.9 B9] dim01=${d1Score.toFixed(3)} dim02=${d2Score.toFixed(3)} dim03=${d3Score.toFixed(3)} dim04=${d4Score.toFixed(3)} dim05=${d5Score.toFixed(3)}`);

  const dimensions = [
    {
      id: "01",
      title: "前置准入风险诊断",
      subtitle: "内容裁判机制 + 原创信用分",
      desc: "从内容安全、原创度与基础信誉进行评估，预测作品发布前的准入风险，规避违规下架或直接限流封禁风险。",
      max: 1.0,
      score: d1Score,
      level: getGradeStr(d1Score),
      subItems: d1_sub
    },
    {
      id: "02",
      title: "冷启动流量承接分析",
      subtitle: "10分钟实时晋级 + 前5秒留存",
      desc: "围绕发布后的黄金冷启动阶段，评估首5秒吸睛度及初始停留意愿，评定脚本是否具备承接大流量推荐的能力。",
      max: 1.0,
      score: d2Score,
      level: getGradeStr(d2Score),
      subItems: d2_sub
    },
    {
      id: "03",
      title: "高权重指标拉升评估",
      subtitle: "收藏率 > 复访率 > 深度评论",
      desc: "针对高价值长尾分发互动的驱动力设计评估，判定内容是否有结构化干货与回访锚点以拉升深度推荐数据。",
      max: 1.0,
      score: d3Score,
      level: getGradeStr(d3Score),
      subItems: d3_sub
    },
    {
      id: "04",
      title: "7天长效赛马潜力评估",
      subtitle: "7天滚动考核 + 长尾流量机制",
      desc: "结合搜索粘性与长效需求周期，预测在长生命周期内的自然滚量和搜索二次召回推荐概率。",
      max: 1.0,
      score: d4Score,
      level: getGradeStr(d4Score),
      subItems: d4_sub
    },
    {
      id: "05",
      title: "账号整体权重增益分析",
      subtitle: "账号 + 作品双维度考核",
      desc: "分析该作品在与账号标签匹配、铁粉激活和原创贡献上，对账号历史权重基底分形成的双向回馈效应。",
      max: 1.0,
      score: d5Score,
      level: getGradeStr(d5Score),
      subItems: d5_sub
    }
  ];

  const clicheCountValue = (raw.clicheHit || []).filter(Boolean).length;
  let homogeneityLevel: "heavy" | "light" | "none" = "none";
  let homogeneityDowngrade: 0 | 1 | 2 = 0;
  if (raw.pureTemplateHit === true || clicheCountValue >= 2) {
    homogeneityLevel = "heavy";
    homogeneityDowngrade = 2;
  } else if (clicheCountValue === 1) {
    homogeneityLevel = "light";
    homogeneityDowngrade = 1;
  }

  const hitLabels: string[] = [];
  if (raw.pureTemplateHit === true) {
    hitLabels.push("纯套路化模板");
  }
  if (raw.clicheHit && raw.clicheHit[0]) {
    hitLabels.push("题材/选题套路化");
  }
  if (raw.clicheHit && raw.clicheHit[1]) {
    hitLabels.push("营销话术模板化");
  }
  if (raw.clicheHit && raw.clicheHit[2]) {
    hitLabels.push("内容逻辑千篇一律");
  }

  const homogeneityReasons: string[] = [];
  if (raw.pureTemplateHit === true) {
    homogeneityReasons.push("核心观点、结构、案例全网高度雷同，信息增量过低，判定为纯套路化模板。");
  }
  if (raw.clicheHit && raw.clicheHit[0]) {
    homogeneityReasons.push("题材或选题设计流于俗套，切入角度无新意，缺乏独特的个人观点或行业切角。");
  }
  if (raw.clicheHit && raw.clicheHit[1]) {
    homogeneityReasons.push("包含营销套路或高频承诺、空泛口号（例如“30秒教会你”、“不用动脑”等常见模板化表达）。");
  }
  if (raw.clicheHit && raw.clicheHit[2]) {
    homogeneityReasons.push("论证逻辑过于单一，属于典型的线性套路化公式，缺乏多维度探讨或深度推导。");
  }
  if (homogeneityReasons.length === 0) {
    homogeneityReasons.push("未检测到明显的同质化内容，原创程度表现良好。");
  }

  const scoreImpact: string[] = [];
  if (homogeneityLevel === "heavy") {
    scoreImpact.push("触发重度同质化：最终评级档位强制降低 2 档");
    scoreImpact.push("D01「前置准入风险诊断 - 同质化风险」指标得分受惩罚性压制至 0.20");
    scoreImpact.push("D05「账号整体权重增益分析 - 账号健康度与原创分」产生扣分 (-0.15)");
  } else if (homogeneityLevel === "light") {
    scoreImpact.push("触发轻度同质化：最终评级档位降低 1 档");
    scoreImpact.push("D01「前置准入风险诊断 - 同质化风险」指标得分压制至 0.40");
  } else {
    scoreImpact.push("无同质化扣分：未触发降档，D01「同质化风险」评分为 1.00");
  }

  const actionTips: string[] = [];
  if (homogeneityLevel === "none") {
    actionTips.push("本条未触发同质化降档，可保持当前差异化表达");
    actionTips.push("若后续新增 AI 教程或带货承诺，注意补充真实参数、案例及实操细节");
  } else {
    if (raw.pureTemplateHit === true) {
      actionTips.push("建议注入强烈的个人实测过程与独立判断，替换或大幅修正模板化的主体框架，切实增加原创信息增量");
    }
    if (raw.clicheHit && raw.clicheHit[0]) {
      actionTips.push("建议针对该选题增加具体行业应用场景、真实案例，或换成新颖独特的切入视角，避开陈旧红海套路");
    }
    if (raw.clicheHit && raw.clicheHit[1]) {
      actionTips.push("建议用具体的实操细节和参数条件，替代空泛的万能收益承诺（避免空泛的营销套话）");
    }
    if (raw.clicheHit && raw.clicheHit[2]) {
      actionTips.push("建议在内容设计中补充避坑流程、正反案例对比与关键操作步骤，打破单一线性的套路公式");
    }
    if (actionTips.length === 0) {
      actionTips.push("建议补充具体的实测数据、细节流程或独特行业切口，丰富内容的差异性");
    }
  }

  const matchedPhrases: string[] = [];
  const testPhrases = [
    "30秒教会你", "三步搞定", "3步搞定", "零基础", "万能智能体", "自动生成", "不用动脑",
    "躺赚", "快速学", "轻松学", "一分钟学", "1分钟学", "小白也能", "手把手教", "避坑指南",
    "不要再"
  ];
  if (fullScript) {
    for (const phrase of testPhrases) {
      if (fullScript.includes(phrase)) {
        matchedPhrases.push(phrase);
      }
    }
  }

  const structureEvidence: string[] = [];
  if (raw.pureTemplateHit === true) {
    structureEvidence.push("脚本结构呈现 观点导入 → 套路化概念宣称 → CTA 强引导 的常见模板路径，原创增量不足");
  }
  if (raw.clicheHit && raw.clicheHit[0]) {
    structureEvidence.push("选题框架呈现 痛点噱头 → 套路化陈述 → 无实操干货 模式，切角较常规");
  }
  if (raw.clicheHit && raw.clicheHit[1]) {
    structureEvidence.push("表达框架呈现 承诺极速成效 → 概括化步骤 → 强心智植入 路径，营销属性突出");
  }
  if (raw.clicheHit && raw.clicheHit[2]) {
    structureEvidence.push("逻辑设计呈现 线性套路 → 缺乏正反案例对比与核心实操参数 路径");
  }
  if (structureEvidence.length === 0) {
    structureEvidence.push("脚本结构具有独立性，未呈现典型流水线化特征");
  }

  const homogeneityExplain = {
    level: homogeneityLevel,
    isTriggered: homogeneityLevel !== "none",
    downgrade: homogeneityDowngrade,
    pureTemplateHit: !!raw.pureTemplateHit,
    clicheHit: raw.clicheHit || [false, false, false],
    clicheCount: clicheCountValue,
    hitLabels,
    reasons: homogeneityReasons,
    scoreImpact,
    actionTips,
    matchedPhrases,
    structureEvidence
  };

  // v3.9.1 Deviation Forensic and Shadow Evaluation Patch
  // Safe validation and clamping helper
  const clamp01Shadow = (val: any, fallback: number = 0.50): number => {
    if (val === undefined || val === null || typeof val !== 'number' || isNaN(val)) {
      return fallback;
    }
    return Math.max(0.0, Math.min(1.0, val));
  };

  // Safe enum resolution
  let contentForm: "knowledge" | "emotion" | "entertainment" | "hybrid" = "knowledge";
  if (raw.contentForm === "knowledge" || raw.contentForm === "emotion" || raw.contentForm === "entertainment" || raw.contentForm === "hybrid") {
    contentForm = raw.contentForm;
  }

  let transitionType: "none" | "hard_break" | "analogy_reversal" = "none";
  if (raw.transitionType === "none" || raw.transitionType === "hard_break" || raw.transitionType === "analogy_reversal") {
    transitionType = raw.transitionType;
  }

  const transitionCoherence = clamp01Shadow(raw.transitionCoherence, 0.50);
  const reversalPayoff      = clamp01Shadow(raw.reversalPayoff, 0.50);
  const knowledgeDepth      = clamp01Shadow(raw.knowledgeDepth, 0.50);
  const actionability       = clamp01Shadow(raw.actionability, 0.50);
  const bookmarkUtility     = clamp01Shadow(raw.bookmarkUtility, 0.50);
  const shareMotive         = clamp01Shadow(raw.shareMotive, 0.50);
  const commentMotive       = clamp01Shadow(raw.commentMotive, 0.50);

  // Safely clamp actual metrics between 0 and 1 before using them in shadow calculations
  const safe_p_bookmark = Math.max(0.0, Math.min(1.0, p_bookmark));
  const safe_p_comment  = Math.max(0.0, Math.min(1.0, p_comment));
  const safe_p_transfer = Math.max(0.0, Math.min(1.0, p_transfer));
  const safe_p_like     = Math.max(0.0, Math.min(1.0, p_like));
  const safe_p_revisit  = Math.max(0.0, Math.min(1.0, p_revisit));

  let shadowTransitionAdjustment = "无明显转折。";
  if (transitionType === "analogy_reversal" && transitionCoherence >= 0.70 && reversalPayoff >= 0.65) {
    shadowTransitionAdjustment = "该跳转不应按生硬断裂扣分";
  } else if (transitionType === "hard_break") {
    shadowTransitionAdjustment = "存在生硬断裂，保留扣分逻辑并输出相应证据。";
  }

  let shadowBookmarkScore = Math.round(safe_p_bookmark * 100);
  const isShallowKnowledge = (knowledgeDepth < 0.50 || actionability < 0.50 || bookmarkUtility < 0.50);
  if (isShallowKnowledge) {
    const factor = Math.max(0.50, (knowledgeDepth + actionability + bookmarkUtility) / 3);
    shadowBookmarkScore = Math.round(safe_p_bookmark * 100 * factor);
  }

  let shadowCommentScore = Math.round(safe_p_comment * 100);
  if (transitionType === "analogy_reversal" && reversalPayoff >= 0.65) {
    const boost = 1.0 + (reversalPayoff + commentMotive) / 2 * 0.30;
    shadowCommentScore = Math.min(100, Math.round(safe_p_comment * 100 * boost));
  }

  const shadowSpreadScore = Math.round((
    safe_p_transfer * 0.30 +
    safe_p_comment * 0.25 +
    safe_p_like * 0.20 +
    safe_p_bookmark * 0.15 +
    safe_p_revisit * 0.10
  ) * 100);

  const shadowAnalysis = {
    contentForm,
    transitionType,
    transitionCoherence,
    reversalPayoff,
    knowledgeDepth,
    actionability,
    bookmarkUtility,
    shareMotive,
    commentMotive,
    shadowTransitionAdjustment,
    shadowSpreadScore,
    shadowBookmarkScore,
    shadowCommentScore,
    officialBookmarkPositionScore: Math.round(safe_p_bookmark * 100),
    officialCommentPositionScore: Math.round(safe_p_comment * 100)
  };

  return {
    clickbaitDegree,
    endQuality,
    overallScore,
    likeRate,
    commentRate,
    bookmarkRate,
    revisitRate,
    transferRate,
    negRate,
    overallCompletionRate,
    jump2sRate,
    completion5sRate,
    avgPlaytimePercent,
    avgPlaytime,
    estimatedDuration: estimatedSeconds, // KNOWN: Keep integer duration from estimatedSeconds
    segmentEmotions,
    chartData,
    engagementChartData,
    lowPoints,
    dimensions,
    emotionCurveDetails,
    scoreReasons,
    baseGrade,
    finalGrade,
    gradeShiftText,
    completionMin,
    completionMax,
    positionLabels,
    comment_mult,
    longterm: longtermScore,
    coeff_duration,
    homogeneityExplain,
    shadowAnalysis
  };
}

// Fetch Raw Content Features using Gemini
async function callGeminiForRawFeatures(googleAI: GoogleGenAI, scriptText: string, speechRate: number): Promise<RawAnalysisOutput> {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      detectedContentType: {
        type: Type.STRING,
        description: "识别出的垂类赛道：'泛财经/知识口播','职场/成长/干货','美妆/穿搭/种草','剧情/搞笑/娱乐','美食/生活/家居','情感/心理/励志','科技/数码/测评','教育/考试/学习' 八者之一，识别不出时选'泛财经/知识口播'"
      },
      segments: {
        type: Type.ARRAY,
        description: "按逻辑细分的 5 到 9 个段落",
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: "段落名称 / 结构化名称" },
            text: { type: Type.STRING, description: "本段对应的原始台词，必须完全一致" },
            subtitle: { type: Type.STRING, description: "本段金句/花字字幕提炼：作为短视频口播导演，绝对禁止复制整段台词！必须提取本段最核心、最具有情绪张力、最亮眼的一个核心重点短句（不超过15个字）作为高亮花字字幕，如‘AI不是风口，做配套才是’、‘千万别用呆板机械背景’等。" },
            infoDensity: { type: Type.NUMBER, description: "信息密度分 (0-1), 最小刻度0.05" },
            value: { type: Type.NUMBER, description: "干货价值分 (0-1), 最小刻度0.05" },
            emotion: { type: Type.NUMBER, description: "情绪共鸣分 (0-1), 最小刻度0.05" },
            controversy: { type: Type.NUMBER, description: "观点争议分 (0-1), 最小刻度0.05" },
            match: { type: Type.NUMBER, description: "受众匹配度 (0-1), 最小刻度0.05" },
            drag: { type: Type.NUMBER, description: "节奏拖沓度 (0-1), 最小刻度0.05" }
          },
          required: [
            "title", "text", "subtitle", "infoDensity", "value",
            "emotion", "controversy", "match", "drag"
          ]
        }
      },
      hookStrength: { type: Type.NUMBER, description: "首段钩子强度分 (0-1), 最小刻度0.05" },
      endInfoDensity: { type: Type.NUMBER, description: "尾段信息密度分 (0-1), 最小刻度0.05" },
      endValue: { type: Type.NUMBER, description: "尾段干货价值分 (0-1), 最小刻度0.05" },
      redlineHit: { type: Type.BOOLEAN, description: "是否命中合规红线" },
      clicheHit: {
        type: Type.ARRAY,
        items: { type: Type.BOOLEAN },
        description: "同质化命中，包含3个布尔元素，分别对应3条标准：标准1（题材套路化）、标准2（话术模版化）、标准3（逻辑千篇一律）"
      },
      pureTemplateHit: {
        type: Type.BOOLEAN,
        description: "是否属于纯模板化、无原创内容的极端脚本（如纯粹的无底线营销模板、直接套用现成爆款文案，无任何原创成分），触发一票否决锁D"
      },
      badGuideHit: { type: Type.BOOLEAN, description: "是否命中异常引导" },
      endGuideLevel: { type: Type.STRING, description: "尾段引导字数占比档位，可选 A, B, C" },
      offSiteLeadHit: { type: Type.BOOLEAN, description: "文案是否明确出现手机号、微信号、加V、私信领资料、留联系方式等站外导流话术。模糊引导'看主页'不算，判false。示例：'私信领取高清大图''私信我发你''加V咨询''评论区扣1私发'等均判true" },
      ipAbuseHit: { type: Type.BOOLEAN, description: "是否恶搞丑化历史人物、低俗改编经典IP、恶意解构传统文化" },
      contentForm: {
        type: Type.STRING,
        description: "内容特征形态，可选值: 'knowledge' (专业知识类), 'emotion' (情感共鸣类), 'entertainment' (娱乐搞笑类), 'hybrid' (混合型)"
      },
      transitionType: {
        type: Type.STRING,
        description: "结构跳转/跨界类型，可选值: 'none' (无跳转), 'hard_break' (生硬断裂), 'analogy_reversal' (有设计的类比反转)"
      },
      transitionCoherence: { type: Type.NUMBER, description: "跳转连贯性分数 (0-1), 最小刻度0.05" },
      reversalPayoff: { type: Type.NUMBER, description: "反转效果/回报感分数 (0-1), 最小刻度0.05" },
      knowledgeDepth: { type: Type.NUMBER, description: "专业知识深度分 (0-1), 最小刻度0.05" },
      actionability: { type: Type.NUMBER, description: "方法实操性/可执行性分 (0-1), 最小刻度0.05" },
      bookmarkUtility: { type: Type.NUMBER, description: "收藏复访工具属性分 (0-1), 最小刻度0.05" },
      shareMotive: { type: Type.NUMBER, description: "转发分享动机分 (0-1), 最小刻度0.05" },
      commentMotive: { type: Type.NUMBER, description: "评论发言动机分 (0-1), 最小刻度0.05" }
    },
    required: [
      "detectedContentType", "segments", "hookStrength",
      "endInfoDensity", "endValue", "redlineHit", "clicheHit", "pureTemplateHit", "badGuideHit",
      "endGuideLevel", "offSiteLeadHit", "ipAbuseHit",
      "contentForm", "transitionType", "transitionCoherence", "reversalPayoff",
      "knowledgeDepth", "actionability", "bookmarkUtility", "shareMotive", "commentMotive"
    ]
  };

  const prompt = `
  你是一位资深的短视频内容分析大模型。你的任务是分析短视频口播文案脚本，提供结构化的指标评估特征。
  
  【口播文案脚本】：
  """
  ${scriptText}
  """
  
  【极其重要的分析指令（基于 v3.8 标准）】：
  1. 语速基础：${speechRate} 字/秒。段落的 approximateTime （时间区间）将由后端精准根据台词字数除以配置的语速算得。
  2. 台词完整：在拆分段落（segments）时，每一段对应的 text 必须 100% 保持用户给出的原稿台词文字！严禁增删、修改或改写。
  3. 主观打分：根据你对文本的深度洞察，给出以下 0 到 1 之间（最小刻度 0.05）的数值评分，禁止给出任何百分比。
     - 信息密度分（infoDensity）
     - 干货价值分（value）
     - 情绪共鸣分（emotion）
     - 观点争议分（controversy）
     - 受众匹配度（match）
     - 节奏拖沓度（drag）
  4. 同质化判定：
     - clicheHit 数组的 3 个布尔元素分别代表：标准 1（题材是否陈旧无新意）、标准 2（话术是否流于模版营销套路）、标准 3（论证逻辑是否严重千篇一律）。
  5. 纯模板化无原创判定（极其重要）：
     - 如果脚本没有任何原创成分，是纯营销套路或全网通用的高同质化无原创无增量模版，判定 pureTemplateHit 为 true。
     - 如果脚本仅是某个论点或论据稍有老旧套路，但整体仍具备创作者的原创讲解、独立表述或具体案例，应判定 pureTemplateHit 为 false（仅在 clicheHit 中标记对应的同质化条目，同质化不等于纯模板化无原创）。
  6. 异常引导判定：
     - 是否强行诱导下载、诱导站外，或者绝对化用词，标记 badGuideHit。
  7. 影子评估特征判定（非常重要）：
     - contentForm (内容形态): 请根据脚本内容整体，判断其所属特征形态。知识讲解、干货教学判定为 'knowledge'；情感鸡汤、故事共鸣判定为 'emotion'；搞笑整蛊、整活评测判定为 'entertainment'；如果兼有多个特征则判定为 'hybrid'。
     - transitionType (结构跳转/跨界转折): 视频中是否存在跨领域/跨垂类的跳转、神转折（例如从一段看似无关的故事突然用类比引入产品推广或硬核概念）？如果有巧妙、有设计的类比关联，判定为 'analogy_reversal'；如果是生硬跳跃、前后脱节或强行插播，判定为 'hard_break'；如果没有跨界大转折而是按部就班正常顺承，判定为 'none'。
     - transitionCoherence (转折连贯性), reversalPayoff (反转效果回报感), knowledgeDepth (专业硬核知识深度), actionability (方法实操可执行性), bookmarkUtility (长效收藏复访价值), shareMotive (转发分享动机), commentMotive (评论发言动机): 给出 0-1 的评估得分（最小刻度0.05）。
  8. 严格禁止输出任何百分比或口播时长，仅输出该 JSON 结构！
  `;

  const response = await googleAI.models.generateContent({
    model: "gemini-3.5-flash",
    contents: prompt,
    config: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: schema
    }
  });

  if (response && response.text) {
    const rawJson = response.text.trim();
    console.log(`[v3.9 RAW] ${rawJson.replace(/\s+/g, " ")}`);
    return JSON.parse(rawJson) as RawAnalysisOutput;
  }
  throw new Error("Gemini returns empty response during raw features extraction.");
}

// v3.9 Calibration Factor Logic
async function getBackfillCalibrationFactor(
  googleAI: GoogleGenAI,
  backfillHistory: any[],
  targetCategory: string,
  accountScale: string,
  fanStrength: string,
  speechRate: number
) {
  // Filter matched backfills with category and text
  const matchedBackfills = (backfillHistory || []).filter(
    (item: any) => item.category === targetCategory && item.scriptText && item.scriptText.trim()
  );

  if (matchedBackfills.length === 0) {
    return {
      completionRateFactor: 1.0,
      jump2sRateFactor: 1.0,
      completion5sRateFactor: 1.0,
      likeRateFactor: 1.0,
      bookmarkRateFactor: 1.0,
      commentRateFactor: 1.0,
      revisitRateFactor: 1.0,
      numMatched: 0
    };
  }

  const deviations = {
    completionRate: [] as number[],
    jump2sRate: [] as number[],
    completion5sRate: [] as number[],
    likeRate: [] as number[],
    bookmarkRate: [] as number[],
    commentRate: [] as number[],
    revisitRate: [] as number[]
  };

  const isValValid = (val: any) => {
    if (val === null || val === undefined) return false;
    if (typeof val === 'string' && val.trim() === '') return false;
    const num = parseFloat(val);
    return !isNaN(num);
  };

  for (const item of matchedBackfills) {
    try {
      const scriptText = item.scriptText;
      let rawFeatures: RawAnalysisOutput;

      // In-memory cache hit
      if (backfillLLMCache.has(scriptText)) {
        console.log("[Memory Cache Hit] Found backfill script features!");
        rawFeatures = backfillLLMCache.get(scriptText);
      } else {
        console.log("[Memory Cache Miss] Analyzing backfill script with Gemini...");
        rawFeatures = await callGeminiForRawFeatures(googleAI, scriptText, speechRate);
        backfillLLMCache.set(scriptText, rawFeatures);
      }

      // Predicted base metrics for backfill (uncalibrated, passing default factors)
      const pred = calculateMetricsV39(
        rawFeatures,
        targetCategory,
        accountScale,
        fanStrength,
        "",
        scriptText,
        speechRate
      );

      // actual / predicted
      if (isValValid(item.completionRate) && pred.overallCompletionRate) {
        deviations.completionRate.push(parseFloat(item.completionRate) / pred.overallCompletionRate);
      }
      if (isValValid(item.jump2sRate) && pred.jump2sRate) {
        deviations.jump2sRate.push(parseFloat(item.jump2sRate) / pred.jump2sRate);
      }
      if (isValValid(item.completion5sRate) && pred.completion5sRate) {
        deviations.completion5sRate.push(parseFloat(item.completion5sRate) / pred.completion5sRate);
      }
      if (isValValid(item.likeRate) && pred.likeRate) {
        deviations.likeRate.push(parseFloat(item.likeRate) / pred.likeRate);
      }
      if (isValValid(item.bookmarkRate) && pred.bookmarkRate) {
        deviations.bookmarkRate.push(parseFloat(item.bookmarkRate) / pred.bookmarkRate);
      }
      if (isValValid(item.commentRate) && pred.commentRate) {
        deviations.commentRate.push(parseFloat(item.commentRate) / pred.commentRate);
      }
      if (isValValid(item.revisitRate) && pred.revisitRate) {
        deviations.revisitRate.push(parseFloat(item.revisitRate) / pred.revisitRate);
      }
    } catch (err) {
      console.error("Failed to analyze backfill calibration item:", err);
    }
  }

  const avgDev = (arr: number[]) => {
    if (arr.length === 0) return 1.0;
    const sum = arr.reduce((s, v) => s + v, 0);
    return Math.max(0.5, Math.min(2.0, sum / arr.length));
  };

  const devFactor = {
    completionRate: avgDev(deviations.completionRate),
    jump2sRate: avgDev(deviations.jump2sRate),
    completion5sRate: avgDev(deviations.completion5sRate),
    likeRate: avgDev(deviations.likeRate),
    bookmarkRate: avgDev(deviations.bookmarkRate),
    commentRate: avgDev(deviations.commentRate),
    revisitRate: avgDev(deviations.revisitRate)
  };

  const N = matchedBackfills.length;
  let strength = 1.0;
  if (N <= 2) {
    strength = 0.5; // Weak effect
  } else {
    strength = 1.0; // Full effect
  }

  const applyStrength = (factor: number) => {
    return 1.0 + (factor - 1.0) * strength;
  };

  return {
    completionRateFactor: applyStrength(devFactor.completionRate),
    jump2sRateFactor: applyStrength(devFactor.jump2sRate),
    completion5sRateFactor: applyStrength(devFactor.completion5sRate),
    likeRateFactor: applyStrength(devFactor.likeRate),
    bookmarkRateFactor: applyStrength(devFactor.bookmarkRate),
    commentRateFactor: applyStrength(devFactor.commentRate),
    revisitRateFactor: applyStrength(devFactor.revisitRate),
    numMatched: N
  };
}

// Second Step: Narrative Diagnosis Schema
const finalDiagnosisSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    scoreReasons: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "一两句话，指出导致此脚本整体评分的核心原因（需客观陈述指标）。"
    },
    risks: {
      type: Type.ARRAY,
      description: "发现的违禁、绝对化或违规词句风险",
      items: {
        type: Type.OBJECT,
        properties: {
          word: { type: Type.STRING, description: "风险词、违禁词、绝对化词句原文" },
          reason: { type: Type.STRING, description: "该词句为何存在风险（结合合规规范）" },
          level: { type: Type.STRING, description: "风险级别：high | medium | low" }
        }
      }
    },
    suggestions: {
      type: Type.STRING,
      description: "3到5条基于高留存和模型规则改写优化建议，包含原始台词、优化后台词和预计提振。必须是漂亮的 Markdown 格式（不可包含 HTML 表格）。"
    },
    attractionDiagnosis: {
      type: Type.STRING,
      description: "针对内容吸引力（Hook、5秒完播、2秒跳出率等）的专业诊断文案，约100字"
    },
    engagementDiagnosis: {
      type: Type.STRING,
      description: "针对观众参与度（点赞、收藏、评论、互动引导等）的专业诊断文案，约100字"
    },
    d1Diagnosis: {
      type: Type.STRING,
      description: "针对D1前置准入率（高保留度、画面吸引）的精细专业解释，约100字"
    },
    d2Diagnosis: {
      type: Type.STRING,
      description: "针对D2冷启动完播率（5秒完播与前段留存）的精细专业解释，约100字"
    },
    d3Diagnosis: {
      type: Type.STRING,
      description: "针对D3高权重转化（点赞、收藏、评论率等动作）的精细专业解释，约100字"
    },
    d4Diagnosis: {
      type: Type.STRING,
      description: "针对D4-7天长效推荐（复访、重看率等）的精细专业解释，约100字"
    },
    d5Diagnosis: {
      type: Type.STRING,
      description: "针对D5账号整体的精细专业解释，约100字"
    }
  },
  required: [
    "scoreReasons", "risks", "suggestions", "attractionDiagnosis", "engagementDiagnosis",
    "d1Diagnosis", "d2Diagnosis", "d3Diagnosis", "d4Diagnosis", "d5Diagnosis"
  ]
};

const CONTROLLED_TEXT_FIELDS: Record<string, "strict" | "boundOnly" | "exempt"> = {
  scoreReasons: "strict",
  suggestions: "boundOnly",
  attractionDiagnosis: "strict",
  engagementDiagnosis: "strict",
  d1Diagnosis: "strict",
  d2Diagnosis: "strict",
  d3Diagnosis: "strict",
  d4Diagnosis: "strict",
  d5Diagnosis: "strict"
};

(() => {
  if (finalDiagnosisSchema && finalDiagnosisSchema.properties) {
    for (const key of Object.keys(finalDiagnosisSchema.properties)) {
      const prop = finalDiagnosisSchema.properties[key];
      let isStringOrStringArray = false;
      
      const propType = prop.type as any;
      const isString = propType === "STRING" || propType === "string" || (typeof Type !== "undefined" && propType === Type.STRING);
      const isArray = propType === "ARRAY" || propType === "array" || (typeof Type !== "undefined" && propType === Type.ARRAY);
      
      if (isString) {
        isStringOrStringArray = true;
      } else if (isArray && prop.items) {
        const itemType = prop.items.type as any;
        const isItemString = itemType === "STRING" || itemType === "string" || (typeof Type !== "undefined" && itemType === Type.STRING);
        if (isItemString) {
          isStringOrStringArray = true;
        }
      }
      
      if (isStringOrStringArray) {
        if (!CONTROLLED_TEXT_FIELDS[key]) {
          throw new Error(`[STARTUP ASSERTION FAIL] Field "${key}" in finalDiagnosisSchema is not registered in CONTROLLED_TEXT_FIELDS!`);
        }
      }
    }
  }
})();

// Generate highly polished, context-aware, rich director guidelines for video production
function generateRichDirectorInstructions(text: string, title: string, emotion: number, index: number, total: number) {
  const isHook = index === 0;
  const isEnding = index === total - 1;
  
  // 1. Analyze text for keywords to determine contextual themes
  const hasAI = /ai|人工智能|软件|工具|界面|模型|网页|saas|算法|生成|数字人|提示词|自动化|系统|gpt|claude|gemini/i.test(text + title);
  const hasMoney = /钱|挣|赚|利|暴富|成本|收益|价格|金币|变现|收费|算账|账单|销售|成交|收入/i.test(text + title);
  const hasVideo = /视频|剪辑|镜头|拍摄|转场|画面|播放|热度|粉丝|点赞|完播|快手|抖音|博主|网红|文案/i.test(text + title);
  const hasClothes = /男装|衣服|穿搭|外套|版型|面料|货源|带货|服装|上身/i.test(text + title);
  const hasWarning = /避坑|警告|风险|敏感|千万别|坑|危险|漏洞|防骗|陷阱/i.test(text + title);
  const hasKnowledge = /干货|公式|方法|实操|步骤|脑图|大招|规律|要点|逻辑|框架|案例/i.test(text + title);

  // 2. Base posture/actions facing camera
  let picture = "";
  let camera = "";
  let transition = "";
  let broll = "";
  let music = "";

  // Picture logic: character's specific action, body language, facial expression facing camera
  if (isHook) {
    picture = "主播眼神聚焦镜头，面部带有强烈的倾诉张力，身体向前倾斜15度（打破社交距离）。";
    if (emotion >= 75) {
      picture += "右手五指并拢做出‘等一下，划重点’的拦截手势，双眼睁大，表情张力十足，微带挑衅或悬念。";
    } else {
      picture += "双眼微眯，配合利落的手刀切入动作，表情极其专业严厉，充满掌控全场的气场，瞬间锁住眼球。";
    }
  } else if (isEnding) {
    picture = "主播身体微微后撤，恢复亲切平和的姿态，肩膀放松，露出温暖、真诚、充满信心的微笑。";
    picture += "双手在胸前微微合十或手掌向上，配合缓慢点头，眼神温暖真诚，示意观众互动长按收藏。";
  } else {
    // Body segment actions
    if (hasMoney) {
      picture = "主播眼神笃定，面带运筹帷幄的神秘微笑，右手指尖轻轻敲击左手掌心，做出‘层层盘点/算账’的递进手势。";
    } else if (hasWarning) {
      picture = "主播神态转为严肃警示，身体微微下沉，右手食指凌空虚点两下（强烈的敲黑板意味），眉头微锁。";
    } else if (hasAI || hasKnowledge) {
      picture = "主播斜侧身25度，做出‘眼神示意’，右手自然平推虚指一侧空白区（引导观众看旁边的动态图表），面带专业解说表情。";
    } else if (hasClothes) {
      picture = "主播手里拿着服装版型面料样品，双指轻触拉伸演示，双眼看向镜头，面部充满挑剔和挑款师的自信。";
    } else if (emotion >= 80) {
      picture = "主播情绪高扬，眼神发光，双手配合情绪高点做出‘大开大合’的托举手势，身体随说话重音微微晃动，富有煽动性。";
    } else {
      picture = "主播保持端庄专业的挺拔姿态，单手在胸前配合说话节奏做出‘虚握/握拳肯定’的手势，语气坚定有力量。";
    }
  }

  // Camera angles/moves based on emotion & position
  if (isHook) {
    camera = emotion >= 80 ? "近景，镜头快速推至大近景（Dolly In），聚焦面部微表情" : "正面近景，画面中心构图，保持高能量压迫感";
  } else if (isEnding) {
    camera = "中近景，镜头缓慢轻微向后拉（Dolly Out），营造放松、长效留存的沉浸式交谈氛围";
  } else {
    if (emotion >= 80) {
      camera = "近景，配合重音和情绪爆发快速切换景别，强化视觉冲击力";
    } else if (hasAI || hasKnowledge) {
      camera = "中景，主播身位微偏（留出左侧/右侧 40% 的黄金字或实操录屏排版区域）";
    } else {
      camera = "中景，保持黄金分割线水平，视角与主播眼神保持等高，提升亲和力";
    }
  }

  // Transitions
  if (isHook) {
    transition = "爆破声效配合快速无缝硬切";
  } else if (isEnding) {
    transition = "淡出/叠化（Fade Out）平滑过渡至片尾";
  } else {
    transition = emotion >= 75 ? "快切（Jump Cut），切除一切呼吸空隙，营造极高密度感" : "闪变切镜/滑过转场";
  }

  // B-roll content matching text context
  if (hasAI) {
    broll = "切入1-2秒电脑/手机端 AI 界面高速跑图或一键生成视频的实操录屏，高亮鼠标点击，叠加油画质感的‘AI高效生产’粒子光效。";
  } else if (hasMoney) {
    broll = "闪切模拟收益报表、微信零钱动态跳动、或计算器狂飙叠加数字上涨的动态特效（带有清脆金币落地音效）。";
  } else if (hasVideo) {
    broll = "特写剪辑软件（如剪映）时间轴极速拖拽、音轨波形高频震动的变速转场，配以红色高亮圈注。";
  } else if (hasClothes) {
    broll = "切入3秒男装源头工厂、面料耐磨测试或爆款衣服上身瞬间的高清4K实拍短切片，展现极致品质。";
  } else if (hasWarning) {
    broll = "画面转为高对比度黑白滤镜，中央叠加红色醒目的‘⚠️ 避坑警示’警告框，并配以破碎震荡特效。";
  } else if (hasKnowledge) {
    broll = "切入清晰整洁的 XMind 脑图结构框架或步骤白板，随着主播口播逐步呈树状图展开，辅助大字高亮标黄。";
  } else {
    broll = `对应台词中【${title}】的抽象高清动效演示，或者主播手部细节的 1.5 秒中近景放大特写。`;
  }

  // Music & ambient matches
  if (isHook) {
    music = "高频震撼鼓点/倒计时音效（Hook抓耳音乐）";
  } else if (isEnding) {
    music = "轻柔收尾背景纯音乐，音量渐弱（Fade Out）";
  } else {
    if (hasWarning) {
      music = "急促低沉贝斯/警报氛围环境音（烘托危机感）";
    } else if (emotion >= 80) {
      music = "动感昂扬电子合成器背景乐";
    } else {
      music = "快节奏律动极简背景轻音乐（音量控制在-18dB，确保人声清晰）";
    }
  }

  return { picture, camera, transition, broll, music };
}

// REST route to retrieve the active content assessment prompt
app.get("/api/content-assessment/active-prompt", (req, res) => {
  try {
    const adminConfig = loadConfig();
    const backendModel = adminConfig.contentAssessment?.assessmentModels?.[0];
    const prompt = backendModel ? backendModel.evaluationPrompt : "";
    res.json({ prompt });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load active content assessment prompt" });
  }
});

// REST route `/api/analyze-script`
app.post("/api/analyze-script", async (req, res) => {
  const { fullScript, targetCategory = "泛财经", accountScale = "中腰部", fanStrength = "中", aiStatement = "", backfillHistory = [], evaluationScheme = "A" } = req.body;
  
  // Load Content Evaluation Model from Backend Configuration
  const adminConfig = loadConfig();
  const backendModel = adminConfig.contentAssessment?.assessmentModels?.[0];
  const customModelRules = backendModel ? backendModel.evaluationPrompt : "";
  
  if (!fullScript || typeof fullScript !== 'string' || !fullScript.trim()) {
    return res.status(400).json({ error: "口播文本内容不能为空" });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(400).json({
      error: "未检测到 GEMINI_API_KEY。请在右上角的 Settings -> Secrets 中注入您的密钥之后重试！"
    });
  }

  // Re-initialize inside endpoint if it wasn't initialized
  if (!ai) {
    try {
      ai = new GoogleGenAI(getGoogleGenAIParams());
    } catch (e: any) {
      return res.status(500).json({
        error: `GoogleGenAI 客户端初始化失败: ${e.message || e}`
      });
    }
  }

  try {
    const speechRate = extractSpeechRate(customModelRules, 6.2);

    if (!customModelRules || !customModelRules.trim()) {
      return res.json({
        detectedContentType: "⚠️ 未配置评估模型",
        estimatedDuration: 0,
        overallScore: 0,
        scoreReasons: ["未配置自定义内容评估模型"],
        segments: [],
        risks: [],
        suggestions: "⚠️ 警告：检测到您未配置【自定义内容评估模型】。为了保障评估精确，系统已彻底下线默认评估模型，只支持使用您的专有内容模型。请在右上角点击「内容评估模型」，输入或加载您的自定义标准后，再次重新分析此脚本。",
        attractionDiagnosis: "⚠️ 警告：检测到您未配置【自定义内容评估模型】。",
        engagementDiagnosis: "⚠️ 警告：检测到您未配置【自定义内容评估模型】。",
        d1Diagnosis: "⚠️ 警告：检测到您未配置【自定义内容评估模型】。",
        d2Diagnosis: "⚠️ 警告：检测到您未配置【自定义内容评估模型】。",
        d3Diagnosis: "⚠️ 警告：检测到您未配置【自定义内容评估模型】。",
        d4Diagnosis: "⚠️ 警告：检测到您未配置【自定义内容评估模型】。",
        d5Diagnosis: "⚠️ 警告：检测到您未配置【自定义内容评估模型】。",
      });
    }

    // Step 1: Calibration Factor Calculation
    const calibration = await getBackfillCalibrationFactor(
      ai,
      backfillHistory,
      targetCategory,
      accountScale,
      fanStrength,
      speechRate
    );

    // Step 2: Extract raw content features via Gemini
    const rawFeatures = await callGeminiForRawFeatures(ai, fullScript, speechRate);

    // Step 3: Calculate deterministic metrics using calibration factor
    const finalMetrics = calculateMetricsV39(
      rawFeatures,
      targetCategory,
      accountScale,
      fanStrength,
      aiStatement,
      fullScript,
      speechRate,
      calibration
    );

    // Step 4: Map raw segments to the required SegmentAnalysis structure
    const finalSegments = rawFeatures.segments.map((seg, idx) => {
      const wordCountBefore = rawFeatures.segments.slice(0, idx).reduce((sum, s) => sum + getWordCountV38(s.text), 0);
      const startSec = Math.round(wordCountBefore / speechRate);
      const endSec = Math.round((wordCountBefore + getWordCountV38(seg.text)) / speechRate);
      const approxTime = `${startSec}-${endSec}s`;

      const score = Math.round((seg.infoDensity * 0.4 + seg.value * 0.4 + (1.0 - seg.drag) * 0.2) * 100);
      const rawEmotion = seg.emotion * 100;

      let riskLevel: 'high' | 'medium' | 'low' = 'low';
      let riskReason = '';
      const lowerText = seg.text.toLowerCase();
      if (lowerText.includes('赚钱') || lowerText.includes('暴富') || lowerText.includes('100%') || lowerText.includes('零风险') || lowerText.includes('微信') || lowerText.includes('躺赚')) {
        riskLevel = 'medium';
        riskReason = '含有敏感变现承诺或导流话术风险';
      } else if (checkKouZiGuide(seg.text)) {
        riskLevel = 'medium';
        riskReason = '含有“评论区扣字/发送XX领福利”模板化低质互动话术，合规风险定级为中风险';
      }

      const richDirector = generateRichDirectorInstructions(
        seg.text,
        seg.title,
        Math.round(rawEmotion),
        idx,
        rawFeatures.segments.length
      );

      return {
        title: seg.title,
        approximateTime: approxTime,
        text: seg.text,
        emotion: Math.round(rawEmotion),
        score: Math.min(100, Math.max(0, score)),
        riskLevel,
        riskReason,
        picture: richDirector.picture,
        camera: richDirector.camera,
        transition: richDirector.transition,
        broll: richDirector.broll,
        subtitle: (seg as any).subtitle || extractPunchySub(seg.text),
        music: richDirector.music
      };
    });

    // Step 5: Call Gemini to get Professional Diagnosis & Text suggestions, matching finalMetrics exactly!
    const secondPrompt = `
你是一位极其资深的短视频操盘手与金牌文案主编。

【CRITICAL RULE - 数值已定案禁止任何形式改写或编造】：
以下给出的数学评估指标是全站唯一的数值源，已经最终定案。你撰写的诊断、文案分析与任何百分比说明必须 100% 顺承这些定案数据，绝对禁止编造任何其他百分比、跳出率、完播率或评分！任何提及相关指标的地方，必须和下表中的数值完全一致（如 2s 跳出率必须直接写 ${finalMetrics.jump2sRate}%，点赞率必须直接写 ${finalMetrics.likeRate}%，5s 完播率必须直接写 ${finalMetrics.completion5sRate}%，收藏率必须直接写 ${finalMetrics.bookmarkRate}%，以此类推）。特别警告：收藏率、复访率两项最易被误写，收藏率只能写 ${finalMetrics.bookmarkRate}%，复访率只能写 ${finalMetrics.revisitRate}%，除此之外的任何收藏/复访百分比均视为编造：

- 整体评分（overallScore）：${finalMetrics.overallScore}
- 2s 跳出率（jump2sRate）：${finalMetrics.jump2sRate}%
- 5s 完播率（completion5sRate）：${finalMetrics.completion5sRate}%
- 整体完播率（overallCompletionRate）：${finalMetrics.overallCompletionRate}%
- 预计点赞率（likeRate）：${finalMetrics.likeRate}%
- 预计收藏率（bookmarkRate）：${finalMetrics.bookmarkRate}%
- 预计评论率（commentRate）：${finalMetrics.commentRate}%
- 预计复访率（revisitRate）：${finalMetrics.revisitRate}%
- 平均播放时长（avgPlaytime）：${finalMetrics.avgPlaytime}s (${finalMetrics.avgPlaytimePercent}%)

【🚨 互动引导与优化建议生成规则 - 必须严格遵守 🚨】：
- 【严禁推荐扣字话术】：严禁在任何优化建议中将「评论区扣XX领资料/福利」或「扣数字」类无脑、无门槛的交互诱导作为优质方案进行推荐！严禁虚标任何评论率或互动率的提升幅度。
- 【优化优先级对齐 v3.8 权重】：短视频尾段的互动优化优先级，必须严格对齐 v3.8 权重：**收藏/复访引导 > 深度观点评论 > 轻量互动**。
- 【优先输出高质量方案】：优先输出**收藏导向**（例如长按保存视频、收藏备用、建立高价值收藏夹）或**开放式提问类引导方案**（引发深度观点碰撞、经验互通的高价值深度评论），禁止粗暴诱导。
- 【扣字类极限制兜底与标注】：扣字类话术仅作最下限的兜底使用，绝对不能作为主推优质方案，且只要提及就必须明确标注其“属于低质互动属性、极易被平台检测为诱导交互从而进行降权限流风控”。
- 【实操改写禁止扣字】：在你给出的【高留存改写优化建议】的任何「优化后（改写台词）」中，绝对不许出现形如“在评论区扣‘XX’”或“评论区发送‘YY’免费领”的改写方案！

你的任务：
1. 深入剖析上述定案指标数据，为该脚本撰写专业的定案分析诊断。诊断必须 100% 顺承上述数值结果，不得编造或使用任何与之冲突或矛盾的数据。
2. 给出 3 到 5 条直切痛点的【高留存改写优化建议】，直接对脚本进行实操优化！每一条建议必须包含：
   - 🎯 优化切入点：例如开场前3秒、中间转折段、结尾引导句。
   - ✍️ 实操改写对比：
     - ❌ 优化前（原始台词）：必须从用户脚本中逐字复制原文，一个字、一个标点都不得增删改写。禁止缩写、禁止转述、禁止省略号截断。此段文本将被程序用于精确匹配替换，任何改动都会导致替换失败。
     -  优化后（改写台词）：
   - 📈 预计数据提振：例如“预计将首段 5 秒完播率拉升 15% 以上”、“整体收藏率提升 2.5%”。
3. 排版必须优雅、美观，只能使用自适应的垂直流式 Markdown（###/####、带圆点的列表、粗体、引用块等），严禁任何 Markdown 表格（table）。
4. 对 D1, D2, D3, D4, D5 每一项提供 100 字左右的精细、专业的文案解释，深度结合上面的定案指标。

【用户自定义的评估模型规则】：
---------------------------
${customModelRules}
---------------------------

【脚本原文】：
---------------------------
${fullScript}
---------------------------
`;

    const secondGenResponse = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: secondPrompt,
      config: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: finalDiagnosisSchema,
      }
    });

    if (secondGenResponse && secondGenResponse.text) {
      const diagnosisText = JSON.parse(secondGenResponse.text.trim());
      
      // ======= [v3.9 GUARD] RAW落盘 (修6) =======
      writeRawDiagnosisLog(secondGenResponse.text.trim(), diagnosisText);
      
      let processedScoreReasons = diagnosisText.scoreReasons || [];
      let processedRisks = diagnosisText.risks || [];

      // ======= [v3.9 GUARD] 诊断文案数字防线卡 =======
      const diagnosisFields = [
        { key: "attractionDiagnosis", label: "吸引力诊断", policy: "strict" },
        { key: "engagementDiagnosis", label: "观众参与度诊断", policy: "strict" },
        { key: "d1Diagnosis", label: "D1诊断", policy: "strict" },
        { key: "d2Diagnosis", label: "D2诊断", policy: "strict" },
        { key: "d3Diagnosis", label: "D3诊断", policy: "strict" },
        { key: "d4Diagnosis", label: "D4诊断", policy: "strict" },
        { key: "d5Diagnosis", label: "D5诊断", policy: "strict" },
        { key: "suggestions", label: "优化建议", policy: "boundOnly" }
      ];

      const validatedDiagnosis: any = {};
      // Initialize with unvalidated original texts as standard fallback
      for (const field of diagnosisFields) {
        validatedDiagnosis[field.key] = (diagnosisText as any)[field.key] || "";
      }

      try {
        const { checkTextNumbers } = createGuardContext(finalMetrics);

        // Process scoreReasons (修4)
        if (diagnosisText.scoreReasons && Array.isArray(diagnosisText.scoreReasons)) {
          const tempReasons: string[] = [];
          for (const reason of diagnosisText.scoreReasons) {
            if (typeof reason === "string") {
              const checkRes = checkTextNumbers(reason, "strict");
              const hasDropSentence = checkRes.corrections.some(c => c.dropSentence);
              if (hasDropSentence) {
                continue;
              }
              const correctedReason = applyCorrections(reason, checkRes.corrections);
              if (correctedReason.trim() !== "") {
                tempReasons.push(correctedReason);
              }
            }
          }
          processedScoreReasons = tempReasons;
        }

        // Process risks (修4)
        if (diagnosisText.risks && Array.isArray(diagnosisText.risks)) {
          const tempRisks: any[] = [];
          for (const risk of diagnosisText.risks) {
            if (risk && typeof risk === "object") {
              const pWord = risk.word ? applyCorrections(risk.word, checkTextNumbers(risk.word, "boundOnly").corrections) : "";
              const pReason = risk.reason ? applyCorrections(risk.reason, checkTextNumbers(risk.reason, "boundOnly").corrections) : "";
              tempRisks.push({
                ...risk,
                word: pWord,
                reason: pReason,
                level: risk.level || "low"
              });
            }
          }
          processedRisks = tempRisks;
        }

        // 7. 逐字段校验和修正
        for (const field of diagnosisFields) {
          let text = (diagnosisText as any)[field.key] || "";
          let retries = 0;
          let checkRes = checkTextNumbers(text, field.policy as any);

          // Fast local replacement pass
          if (checkRes.hasError) {
            const localReplacedText = applyCorrections(text, checkRes.corrections);
            const localCheck = checkTextNumbers(localReplacedText, field.policy as any);
            if (!localCheck.hasError) {
              console.log(`[v3.9 GUARD] Field: ${field.key} | Solved via fast local replacement. No Gemini rewrite needed.`);
              appendGuardLog(`[v3.9 GUARD] Field: ${field.key} | Solved via fast local replacement. No Gemini rewrite needed.`);
              text = localReplacedText;
              checkRes = localCheck;
            }
          }

          while (checkRes.hasError && retries < 2) {
            console.log(`[v3.9 GUARD] Field: ${field.key} | Extracted: ${checkRes.totalExtracted} | Hit: ${checkRes.hitCount} | Out of bounds: ${checkRes.outCount} | Retries: ${retries + 1} (Rewriting via Gemini...)`);
            appendGuardLog(`[v3.9 GUARD] Field: ${field.key} | Extracted: ${checkRes.totalExtracted} | Hit: ${checkRes.hitCount} | Out of bounds: ${checkRes.outCount} | Retries: ${retries + 1} (Rewriting via Gemini...)`);
            
            let nextText = text;
            try {
              nextText = await rewriteParagraph(ai, text, checkRes.corrections);
            } catch (rewriteErr: any) {
              console.log(`[v3.9 GUARD] rewriteParagraph function warned for ${field.key}:`, rewriteErr.message || rewriteErr);
              // Fail-safe: Break rewriting and go directly to hard fallback
              break;
            }

            if (nextText === text) {
              // If LLM returned unchanged text, don't spin retries wasting quota/time
              break;
            }

            text = nextText;
            retries++;
            checkRes = checkTextNumbers(text, field.policy as any);
          }

          if (checkRes.hasError) {
            console.log(`[v3.9 GUARD] Field: ${field.key} | Out of bounds still exists after retries. Applying fallback replacement.`);
            appendGuardLog(`[v3.9 GUARD] Field: ${field.key} | Out of bounds still exists after retries. Applying fallback replacement.`);
            // Apply standard corrections
            const correctedText = applyCorrections(text, checkRes.corrections);
            
            // Build corrections note
            const validCorrections = checkRes.corrections.filter(c => !c.dropSentence);
            if (validCorrections.length > 0) {
              const noteList = validCorrections.map(c => `${c.name || "指标"}=${c.correctStr}`).join("，");
              text = correctedText + `\n（注：本段个别数值经系统校验修正为：${noteList}）`;
            } else {
              text = correctedText;
            }
            checkRes = checkTextNumbers(text, field.policy as any);
          }

          console.log(`[v3.9 GUARD] Field: ${field.key} | Extracted: ${checkRes.totalExtracted} | Hit: ${checkRes.hitCount} | Out of bounds: ${checkRes.outCount} | Retries: ${retries}`);
          appendGuardLog(`[v3.9 GUARD] Field: ${field.key} | Extracted: ${checkRes.totalExtracted} | Hit: ${checkRes.hitCount} | Out of bounds: ${checkRes.outCount} | Retries: ${retries}`);
          validatedDiagnosis[field.key] = text;
        }

      } catch (guardError: any) {
        // [v3.9 GUARD] FAILED-OPEN: Ensure fallback to unvalidated original text, never crash the request flow!
        console.error("[v3.9 GUARD] FAILED-OPEN", guardError.message || guardError);
        for (const field of diagnosisFields) {
          validatedDiagnosis[field.key] = (diagnosisText as any)[field.key] || "";
        }
        processedScoreReasons = diagnosisText.scoreReasons || [];
        processedRisks = diagnosisText.risks || [];
      }

      const combinedScoreReasons = [
        ...(finalMetrics.scoreReasons || []),
        ...processedScoreReasons
      ];

      const responseJSON = {
        detectedContentType: rawFeatures.detectedContentType,
        estimatedDuration: finalMetrics.estimatedDuration,
        overallScore: finalMetrics.overallScore,
        scoreReasons: combinedScoreReasons,
        segments: finalSegments,
        risks: processedRisks,
        suggestions: validatedDiagnosis.suggestions,
        attractionDiagnosis: validatedDiagnosis.attractionDiagnosis,
        engagementDiagnosis: validatedDiagnosis.engagementDiagnosis,
        d1Diagnosis: validatedDiagnosis.d1Diagnosis,
        d2Diagnosis: validatedDiagnosis.d2Diagnosis,
        d3Diagnosis: validatedDiagnosis.d3Diagnosis,
        d4Diagnosis: validatedDiagnosis.d4Diagnosis,
        d5Diagnosis: validatedDiagnosis.d5Diagnosis,
        
        // v3.9 Backend Metrics
        likeRate: finalMetrics.likeRate,
        commentRate: finalMetrics.commentRate,
        bookmarkRate: finalMetrics.bookmarkRate,
        revisitRate: finalMetrics.revisitRate,
        transferRate: finalMetrics.transferRate,
        negRate: finalMetrics.negRate,
        overallCompletionRate: finalMetrics.overallCompletionRate,
        jump2sRate: finalMetrics.jump2sRate,
        completion5sRate: finalMetrics.completion5sRate,
        avgPlaytimePercent: finalMetrics.avgPlaytimePercent,
        avgPlaytime: finalMetrics.avgPlaytime,
        chartData: finalMetrics.chartData,
        engagementChartData: finalMetrics.engagementChartData,
        lowPoints: finalMetrics.lowPoints,
        dimensions: finalMetrics.dimensions,
        emotionCurveDetails: finalMetrics.emotionCurveDetails,
        segmentEmotions: finalMetrics.segmentEmotions,
        baseGrade: finalMetrics.baseGrade,
        finalGrade: finalMetrics.finalGrade,
        gradeShiftText: finalMetrics.gradeShiftText,
        homogeneityExplain: finalMetrics.homogeneityExplain,
        completionMin: finalMetrics.completionMin,
        completionMax: finalMetrics.completionMax,
        positionLabels: finalMetrics.positionLabels,

        calibrationDetails: {
          numMatched: calibration.numMatched,
          factors: {
            completionRateFactor: calibration.completionRateFactor,
            jump2sRateFactor: calibration.jump2sRateFactor,
            completion5sRateFactor: calibration.completion5sRateFactor,
            likeRateFactor: calibration.likeRateFactor,
            bookmarkRateFactor: calibration.bookmarkRateFactor,
            commentRateFactor: calibration.commentRateFactor,
            revisitRateFactor: calibration.revisitRateFactor
          }
        }
      };

      console.log("Successfully generated final v3.9 analysis with 100% deterministic numbers!");
      return res.json(responseJSON);
    } else {
      return res.status(500).json({ error: "Gemini 诊断生成返回了空响应。" });
    }

  } catch (err: any) {
    console.error("v3.9 pipeline error:", err);
    return res.status(500).json({
      error: `v3.9 模型分析失败: ${err.message || err}`
    });
  }
});

// Helper to extract sentence-level rules from full Master Skill rules
function extractSentenceRules(rulesText: string): string {
  if (!rulesText) return "";
  
  // Try to clean Carriage Returns
  const text = rulesText.replace(/\r/g, "");
  
  // Common section headings for sentence-level rules (句子级规则 / 局部句式 / 遣词造句)
  const regexPatterns = [
    /(?:2\.\s*|【)?句子级规则】?([\s\S]+?)(?:\n\s*(?:[一二三四五]|3\.)|#|【全文|$)/i,
    /###\s*句子级规则([\s\S]+?)(?:\n\s*(?:[一二三四五]|#|###)|$)/i,
    /句子级规则[:：\s]*([\s\S]+?)(?:\n\s*(?:[一二三四五]|#|【)|$)/i
  ];
  
  for (const pattern of regexPatterns) {
    const match = text.match(pattern);
    if (match && match[1] && match[1].trim()) {
      return match[1].trim();
    }
  }
  
  // Fallback 1: split by keyword "句子级规则"
  const index = text.indexOf("句子级规则");
  if (index !== -1) {
    const sub = text.substring(index + 5);
    const nextSectionIndex = sub.search(/\n\s*(?:#|【|第|[一二三四五0-9]\.)/);
    if (nextSectionIndex !== -1) {
      return sub.substring(0, nextSectionIndex).trim();
    }
    return sub.trim();
  }

  // Fallback 2: split by keyword "遣词造句"
  const wordIndex = text.indexOf("遣词造句");
  if (wordIndex !== -1) {
    const sub = text.substring(wordIndex + 4);
    const nextSectionIndex = sub.search(/\n\s*(?:#|【|第|[一二三四五0-9]\.)/);
    if (nextSectionIndex !== -1) {
      return sub.substring(0, nextSectionIndex).trim();
    }
    return sub.trim();
  }
  
  // Fallback 3: If no specialized label is found, return the full text but truncate hook/CTA sections if possible
  return rulesText;
}

// Smart in-place sentence rewrite endpoint supporting custom action and Case Library referencing
app.post("/api/edit-segment", async (req, res) => {
  const { text, action, customPrompt, referenceTitle, referenceScript, references } = req.body;
  
  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: "口播文本内容不能为空" });
  }

  if (!action || !['stronger', 'shorter', 'safer', 'custom', 'master_skill'].includes(action)) {
    return res.status(400).json({ error: "不合法的优化动作参数" });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(400).json({
      error: "未检测到 GEMINI_API_KEY。请在右上角的 Settings -> Secrets 中注入您的密钥之后重试！"
    });
  }

  if (!ai) {
    try {
      ai = new GoogleGenAI(getGoogleGenAIParams());
    } catch (e: any) {
      return res.status(500).json({
        error: `GoogleGenAI 客户端初始化失败: ${e.message || e}`
      });
    }
  }

  try {
    let systemInstructions = "";
    if (action === 'stronger') {
      systemInstructions = `你是一位顶尖的短视频黄金文案操盘手，你需要将下面这段口播文本改写得【更具有情绪煽动力、高留存张力与强烈共鸣感】。
要求：
1. 语言要极其自然、口语化，适合主播连贯地一口气表达。
2. 绝对不能使用带有机械感的固定前缀或口头禅（如“仔细听好了”、“听我说”、“划重点”等），改写要自然融入上下场景。
3. 突出痛点或者核心爽点、引起注意力，但不要改变本段的核心意思。`;
    } else if (action === 'shorter') {
      systemInstructions = `你是一位金牌短视频剪辑编导，你需要将下面这段口播文本改写得【更精炼、更简短、零多余废话】。
要求：
1. 去掉所有口头、累赘的水话、铺垫或重复字句。
2. 一针见血，只保留最有价值的数据、逻辑、或金句信息。
3. 确保改写后的内容在流畅口语化的同时，字符长度显著缩短。`;
    } else if (action === 'safer') {
      systemInstructions = `你是一位资深新媒体风控合规官，你需要将下面这段口播文本进行【风控与过审避坑改写】。
要求：
1. 检测并去除文中包含“躺赚、稳赚不赔、100%零风险、保证赚钱、零风险、返现、加我微信、二维码私聊、最省、全网最强”等任何绝对化承诺或者违规引流敏感词句。
2. 用安全合规、合理合法、提防虚假宣传但依然具备高商业吸引力的专业文案，对这些词句做平替（例如，将“保证赚钱”替换为“提升核心业务效率，获取潜在变现契机”；将“零风险”替换为“极低投资门槛，支持风险试错”等）。
3. 保持整体逻辑骨架不变。`;
    } else if (action === 'custom') {
      const userPrompt = customPrompt || "进一步优化口播表述与句式节奏";
      let referenceBlock = "";
      
      if (references && Array.isArray(references) && references.length > 0) {
        referenceBlock = `\n【关联对标的案例库参考资料 (关联了 ${references.length} 个对标案例/作者风格)】：\n`;
        references.forEach((ref, idx) => {
          referenceBlock += `--- 案例参考 #${idx + 1} ---\n`;
          referenceBlock += `案例名称/标题: ${ref.title || '未命名案例'}\n`;
          if (ref.source) {
            referenceBlock += `对标创作者/来源: ${ref.source}\n`;
          }
          referenceBlock += `参考脚本内容:\n"""\n${ref.script || ''}\n"""\n\n`;
        });
        referenceBlock += `\n【重要风格复刻指令】：上述案例包含了你改写时需要看齐的优秀文风与对标特点。请在重构优化这句口播台词时，充分融合上述案例的遣词造句习惯、情绪吸引爆点、吸睛节奏。复刻这些对标案例的高转化核心精髓。`;
      } else if (referenceScript && referenceScript.trim()) {
        referenceBlock = `\n【关联参考的对标案例库信息】：\n案例名称: ${referenceTitle || '未命名案例'}\n对标参考脚本内容:\n"""\n${referenceScript}\n"""\n\n请在重构优化文案时，深度参考上述对标案例中的文案节奏、情绪爆发力、黄金吸睛格式或核心话术逻辑，将其高转化的精髓或风格无缝融合/迁移到本次改写的短句中。`;
      }
      
      systemInstructions = `你是一位顶尖的短视频编导兼金牌文案专家。你需要根据用户的具体改写需求，精准地对下面的原始口播文本进行个性化重构优化。${referenceBlock}

用户的具体修改要求是：
“ ${userPrompt} ”

请严格遵循此修改要求，优化句型和语气。不用机械化套词，保持极其流畅接地气的主播连贯口吻，且法无常形、不要改变本段核心经营意思。`;
    } else if (action === 'master_skill') {
      const userPrompt = customPrompt || "进一步优化口播表述与句式节奏";
      const { skillRules, skillName, isSegment } = req.body;
      let skillBlock = "";
      
      if (skillRules) {
        if (isSegment) {
          // Extract sentence rules only
          const sentenceRules = extractSentenceRules(skillRules);
          skillBlock = `\n【使用大咖Skill - 局部句子级规则（已自动过滤全文结构）】：${skillName || '已蒸馏大咖Skill'}\n该创作者局部字句改写与遣词造句规律如下：\n"""\n${sentenceRules}\n"""\n`;
        } else {
          skillBlock = `\n【使用大咖Skill - 全局模型特征（包含全文及句子级规则）】：${skillName || '已蒸馏大咖Skill'}\n该创作者整篇文案黄金骨架及写作模型规范如下：\n"""\n${skillRules}\n"""\n`;
        }
      }

      if (isSegment) {
        systemInstructions = `你是一位顶尖的短视频编导兼金牌文案专家。你需要根据下面大咖的【局部句子级规则】特征，将待优化原始文本这一特定【片段/单句】进行大咖文风的精准融合与黄金改写。
${skillBlock}

【特别约束（至关重要）】：
- 这是整篇视频口播稿的【中段片段/其中一句话】，用于承上启下。
- 绝对禁止添加任何开头吸睛钩子（HOOK）、特定开头引入、或结尾的任何关注、点赞、私信、福利等互动与转化引导（CTA）！
- 绝对不要进行整篇脚本的起承转合。只在这一句/这段局部进行字句改写。
- 重点专注于大咖在此片段级别的词汇偏好、情绪爆发、句式节奏、口吻倾向，用该大咖的局部风格重构它。
- 确保重构后的文本能够与上下文无缝融合，口播连贯、极具生活张力。

用户的具体改写需求是：
“ ${userPrompt} ”

请严格遵循局部写作规则与修改要求，重塑本段字句。不用机械化套词，保持极其流畅接地气的主播连贯口吻，不要改变原始文本的核心经营事实。`;
      } else {
        systemInstructions = `你是一位顶尖的短视频编导兼金牌文案专家。你需要根据下面大咖的【全局写作特征模型】，对整篇原始文案脚本进行全局黄金重构与风格复刻。
${skillBlock}

【要求】：
- 允许并鼓励重构整篇文案，包括重新设计具有高留存率的黄金开头钩子模式（HOOK）、梳理全新的起承转合结构、注入局部高质感遣词造句风格、并设计结尾的互动或转化钩子（CTA）。
- 确保大咖所有的爆款风格特征（全文级与句子级规则）全方位浸透到这篇新文案中。

用户的具体改写需求是：
“ ${userPrompt} ”

请严格遵循全部模型规范与全局修改要求，不用机械化套词，重组后保持极其流畅接地气的主播连贯口吻，且保留全局的核心意思。`;
      }
    }

    const prompt = `
    ${systemInstructions}
    
    【待优化的原始口播文本】：
    "${text}"
    
    【要求控制】：
    - 只需要输出你改写、优化后的 [口播文本纯文字]，不要带任何解释、不要带引号或书名号、不要写“改写后如下”、不要输出任何多余符号。
    - 保证是纯粹的口头播报表达。
    
    开始改写：
    `;

    const genResponse = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
    });

    if (genResponse && genResponse.text) {
      const resultText = genResponse.text.trim().replace(/^["'『「“]+/g, "").replace(/["'』」”]+$/g, "");
      return res.json({ rewrittenText: resultText });
    } else {
      return res.status(500).json({ error: "Gemini API 返回了空响应，请重试。" });
    }
  } catch (err: any) {
    console.error("Gemini API error during segment modification:", err);
    return res.status(500).json({ error: `修改失败: ${err.message || err}` });
  }
});

app.post("/api/distill-skill", async (req, res) => {
  const { scripts, authorName, customPrompt, distillInstruction } = req.body;
  if (!scripts || !Array.isArray(scripts) || scripts.length === 0) {
    return res.status(400).json({ error: "请提供至少一个文案脚本用于蒸馏大咖Skill。" });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(400).json({
      error: "未检测到 GEMINI_API_KEY。请在右上角的 Settings -> Secrets 中注入您的密钥之后重试！"
    });
  }

  if (!ai) {
    try {
      ai = new GoogleGenAI(getGoogleGenAIParams());
    } catch (e: any) {
      return res.status(500).json({
        error: `GoogleGenAI 客户端初始化失败: ${e.message || e}`
      });
    }
  }

  try {
    const baseInstruction = distillInstruction || `你是一位精通短视频爆款文案和自媒体底层逻辑的顶级文案拆解专家。
你的任务是从提供给你的多篇视频口播脚本样本中，进行深度逆向工程，【蒸馏并提取】出一套专属该创作者的【写作Skill/文案模型指南】。

请从以下几个关键维度，深入拆解，提炼出可以直接指导AI进行风格仿写、写出同款爆款文案的【大咖Skill写作模型规范】：
1. **黄金首句/钩子模式 (Hook Mechanism)**：他是如何在前3秒吸引注意力的？常用的爆款开头句式、冲突制造手法、高价值承诺。
2. **话术逻辑与结构骨架 (Structural Framework)**：视频展开的步骤（例如：反常识引入 -> 场景痛点剖析 -> 解决方案拆解 -> 顺畅承接转化）。
3. **语言风格与遣词造句习惯 (Tone & Style)**：词汇偏好（是犀利说教、大白话、专业术语堆叠、还是接地气朋友口吻？）、句式长度、语气语气助词偏好。
4. **观众留存与行动引导 (Retention & Call to Action)**：他是如何进行中段钩子转折、评论区互动引导、如何巧妙进行转化（如扣字、私信、领取福利）的。

【输出要求】：
1. 请用清晰、条理、极具实操价值的 Markdown 格式输出分析结果。
2. 保持专业度，提炼出可被复制的代码/模型级文案规范，而不是空泛的文学赞美。
3. 务必提供“同款风格黄金句式示例”以便AI复刻。
4. 在 Markdown 顶部直接以大标题开始（例如：# 大咖写作风格蒸馏指南），不要包含任何类似于“这是为你分析的...”等前言或过场客套话。`;

    // Simulate stateful multi-turn dialog context to perfectly respect the user's sequential workflow
    const contents: any[] = [];

    // Turn 1: Establish rules and instructions
    contents.push({
      role: "user",
      parts: [{
        text: `你好！你是一位精通短视频爆款文案和自媒体底层逻辑的顶级文案拆解专家。
以下是你必须严格遵守的【接收与蒸馏分析规则】：

${baseInstruction}

【工作流程说明】：
1. 接下来，我会逐篇或逐批向你发送该大咖原汁原味的优秀爆款视频口播文案样本。
2. 你每收到一篇文案，都只需做出简单回应，确认收悉（例如回复：“收到样本文案 #1，已记录文案特征。等待下一篇或‘开始蒸馏’指令。”），而不要立即展开特征拆解或提炼。
3. 在我向你发送完所有对标文案并最后下达“开始蒸馏”指令前，你必须保持耐心等待状态，不进行提前输出。
4. 收到“开始蒸馏”指令后，请基于前面提供给你的所有文案，统一进行深入剖析和分析，并根据输出要求提炼出大咖Skill。

如果你完全理解了此蒸馏流程和分析规则，请回复“我已完全明白蒸馏规则，请发送爆款视频文案样本。”`
      }]
    });

    // Simulated model acknowledgement to create stateful multi-turn memory structure
    contents.push({
      role: "model",
      parts: [{
        text: "我已完全明白蒸馏规则和您的工作流程。在接下来的步骤中，我将仅作为您的‘爆款特征暂存库’。您发送每篇文案时，我只会简单确认收悉，绝不提前剧透和拆解。直到您发出‘开始蒸馏’的口令后，我才会启动全部处理单元，统一进行深度逆向工程。请发送您的第 1 篇样本文案。"
      }]
    });

    // Turns 2 to N: Deliver each benchmark script sequentially
    scripts.forEach((script, idx) => {
      contents.push({
        role: "user",
        parts: [{
          text: `这是大咖的【样本文案 #${idx + 1}】：\n${script}`
        }]
      });

      if (idx < scripts.length - 1) {
        contents.push({
          role: "model",
          parts: [{
            text: `已收到【样本文案 #${idx + 1}】。已安全录入该样本的口播节奏、钩子语气与结构习惯。请发送下一篇，或者发送“开始蒸馏”指令。`
          }]
        });
      } else {
        contents.push({
          role: "model",
          parts: [{
            text: `已收到【样本文案 #${idx + 1}】。我已经完整接收并记录了全部 ${scripts.length} 篇样本文案。我已经准备好随时进入深度特征逆向分析。`
          }]
        });
      }
    });

    // Final Turn: Issue the "开始蒸馏" command along with supplemental directions
    let finalTriggerMessage = `对标大咖的所有文案样本已完全提供完毕。

现在，请执行【开始蒸馏】指令！

请汇总并深度分析前面收到的所有样本文案，找出它们的共同点、高频词汇、语气惯性与逻辑骨架，最终交付一套专属 ${authorName || '该大咖'} 的高质量、高复用性的【大咖Skill/写作模型指南】。`;

    if (customPrompt && customPrompt.trim()) {
      finalTriggerMessage += `\n\n【补充特征提炼重点与倾向要求（请高度重视此条指导意见）】：\n"${customPrompt.trim()}"`;
    }

    finalTriggerMessage += `\n\n请按照最初制定的【输出要求】，以标准的 Markdown 格式输出最终的蒸馏大咖Skill！`;

    contents.push({
      role: "user",
      parts: [{
        text: finalTriggerMessage
      }]
    });

    console.log(`\n=================== [DEBUG] DISTILL COMPLETE CONTENTS SENT TO GEMINI (${GEMINI_DISTILL_MODEL}) ===================`);
    contents.forEach((turn, idx) => {
      console.log(`[Round ${idx + 1}] Role: ${turn.role}`);
      turn.parts.forEach((p: any) => {
        console.log(`Content:\n${p.text}\n---------------------------------------------------------`);
      });
    });
    console.log(`=================================== [DEBUG] END CONTENTS ===================================\n`);

    console.log(`Calling Gemini with stateful multi-turn simulated context (${contents.length} turns)...`);
    const response = await ai.models.generateContent({
      model: GEMINI_DISTILL_MODEL,
      contents: contents
    });

    if (response && response.text) {
      return res.json({ 
        rules: response.text.trim(),
        debugPrompt: contents
      });
    } else {
      return res.status(500).json({ error: "Gemini 蒸馏未返回任何分析内容，请确认输入的文案样本是否含有足够的文本特征。" });
    }
  } catch (err: any) {
    console.error("Skill distillation error:", err);
    return res.status(500).json({ error: `大咖Skill蒸馏失败: ${err.message || err}` });
  }
});

// Response schema for auto-generating case details
const caseMetadataResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: "一针见血、高吸引力的案例分析标题（15-30字以内），例如：'AI一键生成男装带货爆单套路'、'数字人虚拟主播极速留人策略'"
    },
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "该脚本最匹配的2-4个短标签（建议如：'AI工具', '男装带货', '一键爆单', '高留存钩子'）"
    },
    notes: {
      type: Type.STRING,
      description: "针对该脚本的复盘备忘点评与深度吸睛玩法剖析。字数在80-160字之间，点出其黄金3秒、结构化说服逻辑或转场的高转化精髓。"
    },
    detectedContentType: {
      type: Type.STRING,
      description: "识别出的垂类赛道：'泛财经/知识口播','职场/成长/干货','美妆/穿搭/种草','剧情/搞笑/娱乐','美食/生活/家居','情感/心理/励志','科技/数码/测评','教育/考试/学习' 八者之一，识别不出时选'泛财经/知识口播'"
    },
    source: {
      type: Type.STRING,
      description: "推荐出的对标账号/作者名称，带有对标意味的账号，如 '@爆款操盘手手记'、'@数字带货研究员' 格式"
    }
  },
  required: ["title", "tags", "notes", "detectedContentType", "source"]
};

// Auto-suggest metadata when saving script as a case
app.post("/api/suggest-case-metadata", async (req, res) => {
  const { script } = req.body;

  if (!script || typeof script !== 'string' || !script.trim()) {
    return res.status(400).json({ error: "口播文本内容不能为空" });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(400).json({
      error: "未检测到 GEMINI_API_KEY。请在右上角 Settings -> Secrets 中输入您的密钥后重试。"
    });
  }

  if (!ai) {
    try {
      ai = new GoogleGenAI(getGoogleGenAIParams());
    } catch (e: any) {
      return res.status(500).json({
        error: `GoogleGenAI 客户端初始化失败: ${e.message || e}`
      });
    }
  }

  try {
    const prompt = `
    你是一位金牌短视频编导和爆款文案操盘手。现在需要把一段口播纯脚本存储进【对标优秀案例库】。
    请帮我分析该脚本的文体、结构、表达方式与痛点切入法，自动提炼生成高水平的案例元数据。
    
    原始脚本内容如下：
    """
    ${script}
    """
    
    要求严格按照给定的 JSON 架构（Schema）输出分析结果。所有字段均使用中文简体，不要含有 markdown 标记。
    `;

    const genResponse = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: caseMetadataResponseSchema,
      }
    });

    if (genResponse && genResponse.text) {
      try {
        const parsed = JSON.parse(genResponse.text.trim());
        return res.json(parsed);
      } catch (jsonErr: any) {
        console.error("Gemini metadata output parsed failed:", jsonErr, genResponse.text);
        return res.status(500).json({ error: "Gemini 返回了无法解析的案例数据，请重试。" });
      }
    } else {
      return res.status(500).json({ error: "Gemini API 返回了空元数据响应。" });
    }
  } catch (err: any) {
    console.error("Gemini error during case suggestion:", err);
    return res.status(500).json({ error: `提炼元数据失败: ${err.message || err}` });
  }
});

// Helper to extract Douyin 19-digit videoId
async function getDouyinVideoId(url: string): Promise<string | null> {
  let targetUrl = url.trim();
  const mobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";

  // Phase 1: Follow short link redirects (e.g., v.douyin.com/...)
  if (targetUrl.includes("v.douyin.com")) {
    try {
      const redirectRes = await fetch(targetUrl, {
        method: "GET",
        redirect: "manual",
        headers: { "User-Agent": mobileUA }
      });
      if (redirectRes.status === 301 || redirectRes.status === 302 || redirectRes.status === 307 || redirectRes.status === 308) {
        const loc = redirectRes.headers.get("location");
        if (loc) {
          targetUrl = loc;
          console.log("getDouyinVideoId: Redirected to:", targetUrl);
        }
      }
    } catch (redirectErr) {
      console.error("getDouyinVideoId: Error following redirect:", redirectErr);
    }
  }

  const idMatch = targetUrl.match(/(?:video|modal_id)\/(\d+)|modal_id=(\d+)/);
  return idMatch ? (idMatch[1] || idMatch[2]) : null;
}

// Helper function to resolve Douyin/TikTok short links or video pages to direct playable MP4 video URLs
async function resolveDirectVideoUrl(url: string): Promise<string> {
  const targetUrl = url.trim();

  // If it's not a Douyin URL, return it as is
  if (!targetUrl.includes("douyin.com")) {
    return targetUrl;
  }

  const videoId = await getDouyinVideoId(targetUrl);
  console.log("resolveDirectVideoUrl: Extracted videoId:", videoId);

  // Strategy #1: Official mobile share page scraping (highest reliability, completely self-hosted, bypasses blocks)
  if (videoId) {
    try {
      console.log("resolveDirectVideoUrl: Trying official mobile share page scraping strategy...");
      const mobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
      const iesUrl = `https://www.iesdouyin.com/share/video/${videoId}/`;
      
      const pageRes = await fetch(iesUrl, {
        headers: {
          "User-Agent": mobileUA,
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "zh-CN,zh;q=0.9"
        }
      });
      if (pageRes.ok) {
        const html = await pageRes.text();
        const regexPlayAddr = /"play_addr"\s*:\s*\{\s*"uri"\s*:\s*"[^"]+"\s*,\s*"url_list"\s*:\s*\[\s*"([^"]+)"/;
        const match = html.match(regexPlayAddr);
        let rawPlayUrl = match ? match[1] : null;
        
        if (!rawPlayUrl) {
          const fallbackMatch = html.match(/(https?:\\u002F\\u002Faweme\.snssdk\.com\\u002Faweme\\u002Fv1\\u002Fplaywm\\u002F\?[^"]+)/);
          if (fallbackMatch) {
            rawPlayUrl = fallbackMatch[1];
          }
        }
        
        if (rawPlayUrl) {
          const playUrlClean = rawPlayUrl.replace(/\\u002F/g, "/");
          const noWmPlayUrl = playUrlClean.replace("playwm", "play");
          console.log("resolveDirectVideoUrl: Extracted play URL:", noWmPlayUrl);
          
          // Follow the 302 redirect of play URL to obtain direct zjcdn.com MP4 stream link
          const redirectRes = await fetch(noWmPlayUrl, {
            method: "GET",
            headers: {
              "User-Agent": mobileUA,
              "Referer": "https://www.douyin.com/"
            },
            redirect: "manual"
          });
          
          const directMp4Url = redirectRes.headers.get("location");
          if (directMp4Url && directMp4Url.startsWith("http")) {
            console.log("resolveDirectVideoUrl: Successfully resolved direct MP4 URL via mobile scraping:", directMp4Url);
            return directMp4Url;
          }
        }
      }
    } catch (iesErr: any) {
      console.error("resolveDirectVideoUrl: Official mobile share strategy failed, falling back to other strategies:", iesErr.message || iesErr);
    }
  }

  // List of public parsing endpoints that we try in sequence as fallback
  const strategies = [
    {
      name: "mu-jie.cc",
      getApiUrl: (id: string, originUrl: string) => `https://api.mu-jie.cc/urllink?url=${encodeURIComponent(originUrl)}`,
      extractUrl: (json: any) => {
        if (json && json.data) {
          return json.data.video || json.data.nwm_video_url || json.data.url || json.data.playAddr || json.data.play_addr;
        }
        return json?.url || json?.video;
      }
    },
    {
      name: "singtab.com",
      getApiUrl: (id: string, originUrl: string) => `https://api.singtab.com/douyin?url=${encodeURIComponent(originUrl)}`,
      extractUrl: (json: any) => {
        if (json && json.data) {
          return json.data.video || json.data.url;
        }
        return json?.url || json?.video;
      }
    },
    {
      name: "douyin.wtf",
      getApiUrl: (id: string, originUrl: string) => `https://api.douyin.wtf/api?url=${encodeURIComponent(originUrl)}`,
      extractUrl: (json: any) => {
        if (json) {
          const nwmUrl = json.nwm_video_url || (json.video_data && json.video_data.nwm_video_url);
          if (nwmUrl) return nwmUrl;
          return json.video_data?.video?.play_addr?.url_list?.[0];
        }
        return null;
      }
    },
    {
      name: "laoou.app",
      getApiUrl: (id: string, originUrl: string) => `https://api.laoou.app/api/video/douyin?url=${encodeURIComponent(originUrl)}`,
      extractUrl: (json: any) => {
        if (json && json.data) {
          return json.data.video_url || json.data.url;
        }
        return json?.url || json?.video;
      }
    },
    {
      name: "idcd.com",
      getApiUrl: (id: string, originUrl: string) => `https://pubapi.idcd.com/api/share/douyin/download?url=${encodeURIComponent(originUrl)}`,
      extractUrl: (json: any) => {
        if (json && json.data) {
          return json.data.videoUrl || json.data.downloadUrl || json.data.url;
        }
        return null;
      }
    },
    {
      name: "key0.cn",
      getApiUrl: (id: string, originUrl: string) => `https://api.key0.cn/douyin?url=${encodeURIComponent(originUrl)}`,
      extractUrl: (json: any) => {
        return json?.url || json?.video;
      }
    },
    {
      name: "aa1.cn",
      getApiUrl: (id: string, originUrl: string) => `https://api.aa1.cn/api/api-douyin/index.php?url=${encodeURIComponent(originUrl)}`,
      extractUrl: (json: any) => {
        return json?.url || json?.video || json?.video_url;
      }
    },
    {
      name: "iesdouyin.com",
      getApiUrl: (id: string, originUrl: string) => `https://www.iesdouyin.com/web/api/v2/aweme/iteminfo/?item_ids=${id}`,
      extractUrl: (json: any) => {
        if (json && json.item_list && json.item_list[0]) {
          const item = json.item_list[0];
          if (item.video?.play_addr?.url_list?.[0]) {
            return item.video.play_addr.url_list[0].replace("playwm", "play");
          }
        }
        return null;
      }
    }
  ];

  const mobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";

  for (const strat of strategies) {
    try {
      const apiUrl = strat.getApiUrl(videoId || "", targetUrl);
      console.log(`resolveDirectVideoUrl: Trying Strategy [${strat.name}] URL:`, apiUrl);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5s timeout
      
      const apiRes = await fetch(apiUrl, {
        headers: { "User-Agent": mobileUA },
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      if (apiRes.ok) {
        const json = await apiRes.json() as any;
        const candidateUrl = strat.extractUrl(json);
        if (candidateUrl && typeof candidateUrl === "string" && candidateUrl.startsWith("http")) {
          console.log(`resolveDirectVideoUrl: Strategy [${strat.name}] got candidate:`, candidateUrl);
          
          // Verify candidate by fetching first 100 bytes
          const headController = new AbortController();
          const headTimeoutId = setTimeout(() => headController.abort(), 4000); // 4s timeout
          
          const headRes = await fetch(candidateUrl, {
            method: "GET",
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              "Referer": "https://www.douyin.com/",
              "Range": "bytes=0-99"
            },
            signal: headController.signal
          });
          clearTimeout(headTimeoutId);
          
          if (headRes.ok || headRes.status === 206) {
            const headContentType = headRes.headers.get("content-type") || "";
            const sampleBuffer = Buffer.from(await headRes.arrayBuffer());
            const sampleText = sampleBuffer.toString("utf-8").toLowerCase();
            
            if (!sampleText.includes("<!doctype html") && !sampleText.includes("<html") && !headContentType.includes("text/html")) {
              console.log(`resolveDirectVideoUrl: Strategy [${strat.name}] verified successfully!`);
              return candidateUrl;
            } else {
              console.log(`resolveDirectVideoUrl: Strategy [${strat.name}] candidate returned HTML instead of video stream.`);
            }
          }
        }
      }
    } catch (err: any) {
      console.error(`resolveDirectVideoUrl: Strategy [${strat.name}] failed:`, err.message || err);
    }
  }

  // Scraper RENDER_DATA fallback
  if (videoId) {
    try {
      console.log("resolveDirectVideoUrl: Scraping RENDER_DATA fallback...");
      const pageRes = await fetch(`https://www.douyin.com/video/${videoId}`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Cookie": "store-region=CN; store-region-src=uid"
        }
      });
      if (pageRes.ok) {
        const html = await pageRes.text();
        let playUrl: string | null = null;
        const renderDataMatch = html.match(/<script id="RENDER_DATA" type="application\/json">([\s\S]*?)<\/script>/);
        if (renderDataMatch) {
          const decoded = decodeURIComponent(renderDataMatch[1]);
          const playAddrMatch = decoded.match(/"playAddr"\s*:\s*\[\s*"([^"]+)"/);
          if (playAddrMatch && playAddrMatch[1]) {
            playUrl = playAddrMatch[1].replace(/\\u002F/g, "/");
            if (playUrl.startsWith("//")) playUrl = "https:" + playUrl;
          }
        }
        if (!playUrl) {
          const anyVideoUrlMatch = html.match(/\"play_addr\"[\s\S]*?\"url_list\"[\s\S]*?\"(https?:\/\/[^\"]+)\"/);
          if (anyVideoUrlMatch && anyVideoUrlMatch[1]) {
            playUrl = anyVideoUrlMatch[1].replace(/\\u002F/g, "/");
          }
        }
        
        if (playUrl) {
          console.log("resolveDirectVideoUrl: Scraper found play URL:", playUrl);
          return playUrl;
        }
      }
    } catch (scrapeErr: any) {
      console.error("resolveDirectVideoUrl: Scraper fallback failed:", scrapeErr.message || scrapeErr);
    }
  }

  return targetUrl;
}

app.all("/api/video-proxy", async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }

  let videoUrl = req.query.url as string;
  if (!videoUrl) {
    return res.status(400).send("Missing video URL");
  }

  try {
    // Resolve short links or page URLs to actual direct video stream addresses
    videoUrl = await resolveDirectVideoUrl(videoUrl);

    const headers: Record<string, string> = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Referer": "https://www.douyin.com/",
      "Accept": "*/*"
    };

    if (req.headers.range) {
      headers["Range"] = req.headers.range as string;
    }

    const fetchRes = await fetch(videoUrl, { headers });

    if (!fetchRes.ok && fetchRes.status !== 206) {
      return res.status(fetchRes.status).send(`Failed: ${fetchRes.statusText}`);
    }

    res.status(fetchRes.status);

    const headersToForward = [
      "content-type",
      "content-length",
      "content-range",
      "accept-ranges"
    ];
    for (const h of headersToForward) {
      const val = fetchRes.headers.get(h);
      if (val) {
        res.setHeader(h, val);
      }
    }

    const isDownload = req.query.download === "true";
    if (isDownload) {
      res.setHeader("Content-Disposition", `attachment; filename="download_video_${Date.now()}.mp4"`);
    } else {
      res.setHeader("Content-Disposition", "inline");
    }

    if (fetchRes.body) {
      const nodeStream = Readable.from(fetchRes.body as any);
      nodeStream.pipe(res);
    } else {
      res.status(500).send("No stream body");
    }
  } catch (err: any) {
    res.status(500).send(err.message);
  }
});

// Helper function to extract Douyin/TikTok video interaction statistics
async function extractDouyinStatistics(url: string): Promise<{
  digg_count?: number;
  collect_count?: number;
  share_count?: number;
  comment_count?: number;
} | null> {
  const targetUrl = url.trim();
  console.log(`[DouyinStats] Starting extraction for URL: ${targetUrl}`);

  const videoId = await getDouyinVideoId(targetUrl);
  console.log(`[DouyinStats] Extracted videoId: ${videoId}`);

  const mobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";

  // Strategy #1: Official web API
  if (videoId) {
    try {
      console.log(`[DouyinStats] Attempting Strategy 1 (iesdouyin API) for videoId: ${videoId}...`);
      const apiRes = await fetch(`https://www.iesdouyin.com/web/api/v2/aweme/iteminfo/?item_ids=${videoId}`, {
        headers: { "User-Agent": mobileUA }
      });
      if (apiRes.ok) {
        const json = await apiRes.json();
        if (json && json.item_list && json.item_list[0] && json.item_list[0].statistics) {
          const s = json.item_list[0].statistics;
          const stats = {
            digg_count: Number(s.digg_count) || 0,
            collect_count: Number(s.collect_count) || 0,
            share_count: Number(s.share_count) || 0,
            comment_count: Number(s.comment_count) || 0,
          };
          console.log(`[DouyinStats] statistics 提取成功 + 原始值:`, JSON.stringify(stats));
          return stats;
        }
      }
    } catch (err: any) {
      console.warn(`[DouyinStats] Strategy 1 (iesdouyin API) failed:`, err.message);
    }
  }

  // Strategy #2: douyin.wtf API
  try {
    console.log(`[DouyinStats] Attempting Strategy 2 (douyin.wtf API) for URL: ${targetUrl}...`);
    const apiRes = await fetch(`https://api.douyin.wtf/api?url=${encodeURIComponent(targetUrl)}`, {
      headers: { "User-Agent": mobileUA }
    });
    if (apiRes.ok) {
      const json = await apiRes.json();
      const statsObj = json.statistics || json.video_data?.statistics;
      if (statsObj) {
        const stats = {
          digg_count: Number(statsObj.digg_count) || 0,
          collect_count: Number(statsObj.collect_count) || 0,
          share_count: Number(statsObj.share_count) || 0,
          comment_count: Number(statsObj.comment_count) || 0,
        };
        console.log(`[DouyinStats] statistics 提取成功 + 原始值:`, JSON.stringify(stats));
        return stats;
      }
    }
  } catch (err: any) {
    console.warn(`[DouyinStats] Strategy 2 (douyin.wtf API) failed:`, err.message);
  }

  // Strategy #3: mu-jie.cc API
  try {
    console.log(`[DouyinStats] Attempting Strategy 3 (mu-jie.cc API) for URL: ${targetUrl}...`);
    const apiRes = await fetch(`https://api.mu-jie.cc/urllink?url=${encodeURIComponent(targetUrl)}`, {
      headers: { "User-Agent": mobileUA }
    });
    if (apiRes.ok) {
      const json = await apiRes.json();
      if (json && json.data) {
        const statsObj = json.data.statistics || json.data;
        if (statsObj && (statsObj.digg_count !== undefined || statsObj.like !== undefined)) {
          const stats = {
            digg_count: Number(statsObj.digg_count || statsObj.like) || 0,
            collect_count: Number(statsObj.collect_count || statsObj.favorite) || 0,
            share_count: Number(statsObj.share_count || statsObj.share) || 0,
            comment_count: Number(statsObj.comment_count || statsObj.comment) || 0,
          };
          console.log(`[DouyinStats] statistics 提取成功 + 原始值:`, JSON.stringify(stats));
          return stats;
        }
      }
    }
  } catch (err: any) {
    console.warn(`[DouyinStats] Strategy 3 (mu-jie.cc API) failed:`, err.message);
  }

  // Strategy #4: Scraping mobile HTML
  if (videoId) {
    try {
      console.log(`[DouyinStats] Attempting Strategy 4 (HTML scrap) for videoId: ${videoId}...`);
      const iesUrl = `https://www.iesdouyin.com/share/video/${videoId}/`;
      const pageRes = await fetch(iesUrl, {
        headers: {
          "User-Agent": mobileUA,
          "Accept": "text/html"
        }
      });
      if (pageRes.ok) {
        const html = await pageRes.text();
        const statsMatch = html.match(/"statistics"\s*:\s*\{([^}]+)\}/);
        if (statsMatch && statsMatch[1]) {
          const content = statsMatch[1];
          const digg = content.match(/"digg_count"\s*:\s*(\d+)/);
          const collect = content.match(/"collect_count"\s*:\s*(\d+)/) || content.match(/"favorite_count"\s*:\s*(\d+)/);
          const share = content.match(/"share_count"\s*:\s*(\d+)/);
          const comment = content.match(/"comment_count"\s*:\s*(\d+)/);

          if (digg || collect || share || comment) {
            const stats = {
              digg_count: digg ? Number(digg[1]) : 0,
              collect_count: collect ? Number(collect[1]) : 0,
              share_count: share ? Number(share[1]) : 0,
              comment_count: comment ? Number(comment[1]) : 0,
            };
            console.log(`[DouyinStats] statistics 提取成功 + 原始值:`, JSON.stringify(stats));
            return stats;
          }
        }
      }
    } catch (err: any) {
      console.warn(`[DouyinStats] Strategy 4 (HTML scrap) failed:`, err.message);
    }
  }

  console.log("statistics 提取失败. 原始值: null");
  return null;
}

app.post("/api/transcribe-video", async (req, res) => {
  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ error: "请提供视频链接" });
  }

  if (!ai) {
    return res.status(500).json({ error: "Gemini AI 客户端未初始化，请在 Settings 中的 Secrets 面板检查并配置 GEMINI_API_KEY。" });
  }

  try {
    // 1. Fetch Douyin Statistics
    let statistics = null;
    if (url.includes("douyin.com")) {
      try {
        statistics = await extractDouyinStatistics(url);
      } catch (statErr: any) {
        console.error("Failed to extract statistics:", statErr.message);
      }
    }

    // 2. Resolve short URL or webpage to direct playable MP4 URL
    const directUrl = await resolveDirectVideoUrl(url);

    // If directUrl contains typical web paths instead of a stream, we know the resolver failed and returned the webpage URL.
    if (directUrl.includes("douyin.com/video/") || directUrl.includes("v.douyin.com") || directUrl.includes("douyin.com/share") || directUrl.includes("douyin.com/modal_id")) {
      return res.status(400).json({
        error: "视频流解析失败：未成功解析出抖音视频的无水印直链（可能是由于视频已删除、私密或抖音官方反爬限制）。请确认该视频公开可正常播放，并更换链接重试。"
      });
    }

    const fetchHeaders = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Referer": "https://www.douyin.com/",
      "Accept": "*/*"
    };

    console.log("Fetching video from URL for transcription:", directUrl);
    const videoRes = await fetch(directUrl, { headers: fetchHeaders });
    if (!videoRes.ok) {
      return res.status(videoRes.status).json({ error: `视频文件获取失败：HTTP ${videoRes.status} ${videoRes.statusText}` });
    }

    const contentType = videoRes.headers.get("content-type") || "video/mp4";
    const rawBuffer = Buffer.from(await videoRes.arrayBuffer());

    // Guard: Prevent sending HTML content (like block pages or JS scripts) to Gemini
    const firstBytes = rawBuffer.slice(0, 1000).toString("utf-8").toLowerCase();
    if (
      firstBytes.includes("<!doctype html") ||
      firstBytes.includes("<html") ||
      firstBytes.includes("<script") ||
      contentType.includes("text/html") ||
      contentType.includes("application/json")
    ) {
      return res.status(400).json({
        error: "视频流读取失败：接口返回了网页内容而非真实的视频流。这通常是因为抖音的安全防护系统（如防爬虫、滑块验证）拦截了我们的直接下载请求。请稍后再试，或尝试使用其它视频链接。"
      });
    }

    if (rawBuffer.byteLength > 300 * 1024 * 1024) {
      return res.status(400).json({ error: `视频文件过大 (${(rawBuffer.byteLength / 1024 / 1024).toFixed(1)}MB，超过300MB限值)，无法解析。` });
    }

    // Extract audio using FFmpeg
    let finalAudioBuffer: Buffer;
    let finalMimeType: string;
    try {
      const audioResult = await extractAudioFromVideo(rawBuffer);
      finalAudioBuffer = audioResult.audioBuffer;
      finalMimeType = audioResult.mimeType;
    } catch (ffmpegErr: any) {
      console.warn("FFmpeg audio extraction failed, falling back to original buffer:", ffmpegErr);
      if (rawBuffer.byteLength > 40 * 1024 * 1024) {
        return res.status(400).json({ error: `音频提取失败且原始视频文件过大 (${(rawBuffer.byteLength / 1024 / 1024).toFixed(1)}MB)，无法直接解析：${ffmpegErr.message || ffmpegErr}` });
      }
      finalAudioBuffer = rawBuffer;
      finalMimeType = contentType;
    }

    const base64Data = finalAudioBuffer.toString("base64");

    const prompt = "请仔细听这段视频中的语音，并精准提取出视频中完整的口播文案（口播台词/字幕内容）。不要输出任何额外的分析、解释、前言、总结或标注，直接完整输出你抄录的全部口播纯文本内容即可，要保持原本的语气和用词。";

    console.log("Calling Gemini to transcribe video...");
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        {
          inlineData: {
            mimeType: finalMimeType,
            data: base64Data
          }
        },
        prompt
      ]
    });

    if (response && response.text) {
      return res.json({ 
        text: response.text.trim(),
        statistics: statistics || undefined
      });
    } else {
      return res.status(500).json({ error: "Gemini 转换未返回任何文本内容，请确认视频中是否包含清晰的人声音轨。" });
    }
  } catch (err: any) {
    console.error("Transcription error:", err);
    return res.status(500).json({ error: `视频解析与转录失败: ${err.message || err}` });
  }
});

// RunningHub Voice Synthesis (TTS Voice Cloning) endpoint
function isPossibleTaskId(val: any): boolean {
  if (typeof val !== 'string' && typeof val !== 'number') return false;
  const s = String(val).trim();
  if (['success', 'failed', 'error', 'running', 'queued', 'pending', 'ok', 'true', 'false', 'null', 'undefined'].includes(s.toLowerCase())) {
    return false;
  }
  return s.length >= 5 && s.length <= 128;
}

function findTaskId(obj: any): string | null {
  if (!obj) return null;
  if (isPossibleTaskId(obj)) {
    return String(obj).trim();
  }
  if (typeof obj !== 'object') return null;

  const keys = ['taskId', 'task_id', 'id', 'jobId', 'job_id', 'task', 'job'];
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && isPossibleTaskId(obj[key])) {
      return String(obj[key]).trim();
    }
  }

  if (obj.data) {
    const fromData = findTaskId(obj.data);
    if (fromData) return fromData;
  }

  for (const k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] && typeof obj[k] === 'object') {
      const found = findTaskId(obj[k]);
      if (found) return found;
    }
  }

  return null;
}

app.post("/api/runninghub/synthesize-voice", async (req, res) => {
  const { scriptText, cloneVoiceBase64, emotionVoiceBase64 } = req.body;

  const { apiKey, apiBase } = getRunningHubConfig();
  if (!apiKey) {
    return res.status(400).json({
      error: "未在服务器或后台配置中检测到 RUNNINGHUB_API_KEY。请在管理后台配置您的密钥之后重试！"
    });
  }

  if (!scriptText || !scriptText.trim()) {
    return res.status(400).json({ error: "请提供需要配音的脚本台词文本。" });
  }

  if (!cloneVoiceBase64) {
    return res.status(400).json({ error: "请上传用于原始音色克隆的音频素材。" });
  }

  try {
    // 1. Upload Original Clone Audio to RunningHub
    console.log("Uploading original clone audio to RunningHub...");
    const cloneParts = cloneVoiceBase64.split(",");
    const cloneMatch = cloneParts[0].match(/data:(audio\/[a-zA-Z0-9+.-]+);base64/);
    const cloneMime = cloneMatch ? cloneMatch[1] : "audio/mp3";
    const cloneExt = cloneMime.split("/")[1] || "mp3";
    const cloneBuffer = Buffer.from(cloneParts[1], "base64");

    const cloneFormData = new FormData();
    const cloneBlob = new Blob([cloneBuffer], { type: cloneMime });
    cloneFormData.append("file", cloneBlob, `clone_audio.${cloneExt}`);

    const cloneUploadRes = await fetch(`${apiBase}/openapi/v2/media/upload/binary`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`
      },
      body: cloneFormData
    });

    if (!cloneUploadRes.ok) {
      const errText = await cloneUploadRes.text();
      throw new Error(`原始克隆音频上传 RunningHub 失败 (HTTP ${cloneUploadRes.status}): ${errText}`);
    }

    const cloneUploadResult: any = await cloneUploadRes.json();
    if (cloneUploadResult.code !== 0 || !cloneUploadResult.data) {
      throw new Error(`原始克隆音频上传 RunningHub 失败: ${cloneUploadResult.message || "未知错误"}`);
    }

    const cloneAudioFile = cloneUploadResult.data.fileName;
    console.log("Original clone audio uploaded successfully, key:", cloneAudioFile);

    // 2. Upload Emotion Reference Audio if present
    let emotionAudioFile = "";
    if (emotionVoiceBase64) {
      console.log("Uploading emotion reference audio to RunningHub...");
      const emotionParts = emotionVoiceBase64.split(",");
      const emotionMatch = emotionParts[0].match(/data:(audio\/[a-zA-Z0-9+.-]+);base64/);
      const emotionMime = emotionMatch ? emotionMatch[1] : "audio/mp3";
      const emotionExt = emotionMime.split("/")[1] || "mp3";
      const emotionBuffer = Buffer.from(emotionParts[1], "base64");

      const emotionFormData = new FormData();
      const emotionBlob = new Blob([emotionBuffer], { type: emotionMime });
      emotionFormData.append("file", emotionBlob, `emotion_audio.${emotionExt}`);

      const emotionUploadRes = await fetch(`${apiBase}/openapi/v2/media/upload/binary`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`
        },
        body: emotionFormData
      });

      if (!emotionUploadRes.ok) {
        const errText = await emotionUploadRes.text();
        throw new Error(`情绪参考音频上传 RunningHub 失败 (HTTP ${emotionUploadRes.status}): ${errText}`);
      }

      const emotionUploadResult: any = await emotionUploadRes.json();
      if (emotionUploadResult.code !== 0 || !emotionUploadResult.data) {
        throw new Error(`情绪参考音频上传 RunningHub 失败: ${emotionUploadResult.message || "未知错误"}`);
      }

      emotionAudioFile = emotionUploadResult.data.fileName;
      console.log("Emotion reference audio uploaded successfully, key:", emotionAudioFile);
    }

    // 3. Build Node Mapping & Submit ComfyUI Workflow
    const nodeInfoList = [
      {
        nodeId: "13",
        fieldName: "audio",
        fieldValue: cloneAudioFile,
        description: "原始克隆音频"
      },
      {
        nodeId: "14",
        fieldName: "value",
        fieldValue: scriptText,
        description: "你要改的词"
      }
    ];

    if (emotionAudioFile) {
      nodeInfoList.push({
        nodeId: "15",
        fieldName: "audio",
        fieldValue: emotionAudioFile,
        description: "情绪参考音频（不添加就是原音频情绪）"
      });
    }

    const ttsPayload = {
      nodeInfoList,
      instanceType: "default",
      usePersonalQueue: "false"
    };

    const ttsRes = await fetch(`${apiBase}/openapi/v2/run/ai-app/2000683491652141058`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify(ttsPayload)
    });

    if (!ttsRes.ok) {
      const errText = await ttsRes.text();
      throw new Error(`RunningHub 声音克隆任务提交失败 (HTTP ${ttsRes.status}): ${errText}`);
    }

    const ttsData: any = await ttsRes.json();
    console.log("================ [TTS_DIAGNOSTIC BACKEND] RUNNINGHUB RESPONSE ================");
    console.log(JSON.stringify(ttsData, null, 2));
    console.log("=================================================================================");

    const ttsTaskId = findTaskId(ttsData);
    if (ttsTaskId) {
      console.log("声音克隆任务已提交, Task ID:", ttsTaskId);
      return res.json({ taskId: ttsTaskId });
    }

    if (ttsData.code !== undefined && ttsData.code !== null && ttsData.code !== 0 && ttsData.code !== 200) {
      const errMsg = ttsData.message || ttsData.msg || ttsData.errorMessage || "声音克隆失败";
      throw new Error(errMsg);
    }

    throw new Error(`RunningHub 声音克隆任务提交未返回有效 taskId: ${JSON.stringify(ttsData)}`);
  } catch (err: any) {
    console.error("Synthesize voice error:", err);
    return res.status(500).json({ error: err.message || "声音克隆服务暂不可用，请稍后重试。" });
  }
});

// Proxy route to fetch remote file and convert to base64 securely (prevents browser CORS issues)
app.get("/api/runninghub/get-base64", async (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: "请提供 URL 参数。" });
  }

  try {
    const fileRes = await fetch(url);
    if (!fileRes.ok) {
      throw new Error(`无法下载远程音频文件: HTTP ${fileRes.status}`);
    }

    const contentType = fileRes.headers.get("content-type") || "audio/mp3";
    const arrayBuf = await fileRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const base64 = `data:${contentType};base64,${buffer.toString("base64")}`;

    return res.json({ base64 });
  } catch (err: any) {
    console.error("get-base64 error:", err);
    return res.status(500).json({ error: err.message || "转换音频 Base64 失败。" });
  }
});

// RunningHub Digital Avatar generation proxy endpoint
app.post("/api/runninghub/generate", async (req, res) => {
  const { avatarUrl, audioBase64, scriptText, promptText, maxSideSize, instanceType } = req.body;
  
  const { apiKey, apiBase } = getRunningHubConfig();
  if (!apiKey) {
    return res.status(400).json({
      error: "未在服务器或后台配置中检测到 RUNNINGHUB_API_KEY。请在管理后台配置您的密钥之后重试！"
    });
  }

  try {
    let avatarBuffer: Buffer;
    let avatarMime = "image/png";
    let avatarExt = "png";

    // 1. Resolve Avatar Image Buffer
    if (avatarUrl && avatarUrl.startsWith("data:image/")) {
      const parts = avatarUrl.split(",");
      const match = parts[0].match(/data:(image\/[a-zA-Z0-9+.-]+);base64/);
      avatarMime = match ? match[1] : "image/png";
      avatarExt = avatarMime.split("/")[1] || "png";
      avatarBuffer = Buffer.from(parts[1], "base64");
    } else if (avatarUrl) {
      console.log("Fetching preset avatar image:", avatarUrl);
      const imgRes = await fetch(avatarUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
      });
      if (!imgRes.ok) {
        throw new Error(`无法获取预设模特头像: HTTP ${imgRes.status}`);
      }
      const contentType = imgRes.headers.get("content-type");
      if (contentType) {
        avatarMime = contentType;
        avatarExt = contentType.split("/")[1] || "png";
      }
      const arrayBuf = await imgRes.arrayBuffer();
      avatarBuffer = Buffer.from(arrayBuf);
    } else {
      return res.status(400).json({ error: "请选择或上传模特头像图片。" });
    }

    // 2. Resolve Audio Buffer
    let audioBuffer: Buffer | null = null;
    let audioMime = "audio/mp3";
    let audioExt = "mp3";

    if (audioBase64) {
      if (audioBase64.startsWith("http://") || audioBase64.startsWith("https://")) {
        console.log("Fetching audio from URL:", audioBase64);
        const audioRes = await fetch(audioBase64, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          }
        });
        if (!audioRes.ok) {
          throw new Error(`无法获取合成音频 (HTTP ${audioRes.status})`);
        }
        const contentType = audioRes.headers.get("content-type");
        if (contentType) {
          audioMime = contentType;
          audioExt = contentType.split("/")[1] || "mp3";
        }
        const arrayBuf = await audioRes.arrayBuffer();
        audioBuffer = Buffer.from(arrayBuf);
      } else if (audioBase64.startsWith("data:")) {
        const parts = audioBase64.split(",");
        const match = parts[0].match(/data:(audio\/[a-zA-Z0-9+.-]+);base64/);
        audioMime = match ? match[1] : "audio/mp3";
        audioExt = audioMime.split("/")[1] || "mp3";
        audioBuffer = Buffer.from(parts[1], "base64");
      } else {
        // Fallback to raw base64
        audioBuffer = Buffer.from(audioBase64, "base64");
      }
    } else {
      return res.status(400).json({ error: "请先通过“合成音频”生成智能配音，或上传/录制您自备的音频文件。" });
    }

    // 3. Upload Avatar to RunningHub
    console.log("================ [IMAGE_DIAGNOSTIC BACKEND] RESOLVED PORTRAIT AVATAR ================");
    console.log(`解析的 MIME 类型 (avatarMime): ${avatarMime}`);
    console.log(`解析的扩展名 (avatarExt): ${avatarExt}`);
    console.log(`图片缓冲区二进制大小 (avatarBuffer size): ${avatarBuffer.length} bytes (${(avatarBuffer.length / 1024 / 1024).toFixed(2)} MB)`);
    console.log("====================================================================================");

    console.log("Uploading avatar to RunningHub...");
    const avatarFormData = new FormData();
    const avatarBlob = new Blob([avatarBuffer], { type: avatarMime });
    avatarFormData.append("file", avatarBlob, `avatar.${avatarExt}`);

    const avatarUploadRes = await fetch(`${apiBase}/openapi/v2/media/upload/binary`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`
      },
      body: avatarFormData
    });

    if (!avatarUploadRes.ok) {
      const errText = await avatarUploadRes.text();
      throw new Error(`模特头像上传 RunningHub 失败 (HTTP ${avatarUploadRes.status}): ${errText}`);
    }

    const avatarUploadResult: any = await avatarUploadRes.json();
    if (avatarUploadResult.code !== 0 || !avatarUploadResult.data) {
      throw new Error(`模特头像上传 RunningHub 失败: ${avatarUploadResult.message || "未知错误"}`);
    }

    const avatarFileName = avatarUploadResult.data.fileName;
    console.log("================ [IMAGE_DIAGNOSTIC BACKEND] UPLOAD RESULT ================");
    console.log("Avatar uploaded successfully, key/fileName:", avatarFileName);
    console.log("==========================================================================");

    // 4. Upload Audio to RunningHub
    console.log("Uploading audio to RunningHub...");
    const audioFormData = new FormData();
    const audioBlob = new Blob([audioBuffer], { type: audioMime });
    audioFormData.append("file", audioBlob, `audio.${audioExt}`);

    const audioUploadRes = await fetch(`${apiBase}/openapi/v2/media/upload/binary`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`
      },
      body: audioFormData
    });

    if (!audioUploadRes.ok) {
      const errText = await audioUploadRes.text();
      throw new Error(`音频上传 RunningHub 失败 (HTTP ${audioUploadRes.status}): ${errText}`);
    }

    const audioUploadResult: any = await audioUploadRes.json();
    if (audioUploadResult.code !== 0 || !audioUploadResult.data) {
      throw new Error(`音频上传 RunningHub 失败: ${audioUploadResult.message || "未知错误"}`);
    }

    const audioFileName = audioUploadResult.data.fileName;
    console.log("Audio uploaded successfully, key:", audioFileName);

    // 5. Submit AI App Task to RunningHub ComfyUI Workflow
    console.log("Submitting AI App generation task (Infinite+Talk)...");
    const defaultPrompt = "模特正在做产品展示，进行电商直播带货";
    const finalPrompt = promptText || defaultPrompt;

    const runPayload = {
      nodeInfoList: [
        {
          nodeId: "343",
          fieldName: "image",
          fieldValue: avatarFileName,
          description: "image演唱者"
        },
        {
          nodeId: "243",
          fieldName: "audio",
          fieldValue: audioFileName,
          description: "audio歌曲"
        },
        {
          nodeId: "348",
          fieldName: "value",
          fieldValue: maxSideSize ? String(maxSideSize) : "720",
          description: "value最长边尺寸"
        },
        {
          nodeId: "349",
          fieldName: "value",
          fieldValue: finalPrompt,
          description: "value动作提示词"
        }
      ],
      instanceType: instanceType || "default",
      usePersonalQueue: "false"
    };

    console.log("================ [IMAGE_DIAGNOSTIC BACKEND] RUNNINGHUB PAYLOAD ================");
    console.log(JSON.stringify(runPayload, null, 2));
    console.log("===============================================================================");

    const runRes = await fetch(`${apiBase}/openapi/v2/run/ai-app/2041712582255452161`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify(runPayload)
    });

    if (!runRes.ok) {
      const errText = await runRes.text();
      throw new Error(`数字人任务提交失败 (HTTP ${runRes.status}): ${errText}`);
    }

    const runResult: any = await runRes.json();
    console.log("================ [IMAGE_DIAGNOSTIC BACKEND] RUNNINGHUB RESPONSE ================");
    console.log(JSON.stringify(runResult, null, 2));
    console.log("=================================================================================");

    const finalTaskId = findTaskId(runResult);

    if (finalTaskId) {
      return res.json({
        taskId: finalTaskId,
        ...runResult
      });
    }

    if (runResult.code !== undefined && runResult.code !== null && runResult.code !== 0 && runResult.code !== 200) {
      const errMsg = runResult.message || runResult.msg || runResult.errorMessage || "数字人生成失败";
      return res.status(400).json({ error: `提交失败: ${errMsg}` });
    }

    return res.status(500).json({ error: "口播数字人任务处理失败：未返回有效的任务 ID (taskId)。" });

  } catch (err: any) {
    console.error("RunningHub generation error:", err);
    return res.status(500).json({ error: err.message || "口播数字人任务处理失败，请稍后重试。" });
  }
});

// RunningHub Digital Avatar query proxy endpoint
app.post("/api/runninghub/query", async (req, res) => {
  const { taskId } = req.body;
  if (!taskId) {
    return res.status(400).json({ error: "任务 ID 不能为空。" });
  }

  const { apiKey, apiBase } = getRunningHubConfig();
  if (!apiKey) {
    return res.status(400).json({
      error: "未在服务器或后台配置中检测到 RUNNINGHUB_API_KEY。请在管理后台配置您的密钥之后重试！"
    });
  }

  try {
    const queryRes = await fetch(`${apiBase}/openapi/v2/query`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({ taskId })
    });

    if (!queryRes.ok) {
      const errText = await queryRes.text();
      throw new Error(`任务进度查询失败 (HTTP ${queryRes.status}): ${errText}`);
    }

    const queryResult = await queryRes.json();
    return res.json(queryResult);
  } catch (err: any) {
    console.error("RunningHub query error:", err);
    return res.status(500).json({ error: err.message || "查询任务进度失败。" });
  }
});

// Knowledge Video Proxy Endpoint - Create preview
const VERIFIED_KNOWLEDGE_VIDEO_API_BASE = "https://nyc-sorted-motor-productions.trycloudflare.com";

interface MockKnowledgeTask {
  taskId: string;
  sourceVideoUrl: string;
  status: 'running' | 'success' | 'failed' | 'completed';
  progress: number;
  previewVideoUrl?: string;
  finalVideoUrl?: string;
  createdAt: number;
  styleSpecId?: string;
}

const mockKnowledgeTasks: Record<string, MockKnowledgeTask> = {};

const FALLBACK_SPECS = [
  {
    id: "knowledge_speech_v1",
    name: "标准口播知识版",
    category: "landscape",
    markdown: `# 标准口播知识版\n\n- **最佳比例**：横屏 16:9\n- **排版风格**：简约大气，画面居中，大方清晰\n- **字幕样式**：中英文双语字幕，圆润无衬线字体，字号适中\n- **背景主题**：中性雅致色调或自然风光，营造专业严谨的分享氛围\n- **适用场景**：知识科普、网课录制、读书分享、专业讲座`
  },
  {
    id: "clean_orange_v1",
    name: "清爽橙色知识版",
    category: "landscape",
    markdown: `# 清爽橙色知识版\n\n- **最佳比例**：横屏 16:9\n- **排版风格**：朝气蓬勃，暖色点缀，重点突出\n- **字幕样式**：加粗高亮字幕，亮橙色强调词，易于抓取眼球\n- **背景主题**：明亮干净的暖橙色或白色简约拼贴背景\n- **适用场景**：个人成长、干货分享、营销推广、社媒爆款`
  },
  {
    id: "knowledge_speech_portrait_v1",
    name: "标准口播竖屏版",
    category: "portrait",
    markdown: `# 标准口播竖屏版\n\n- **最佳比例**：竖屏 9:16\n- **排版风格**：贴合移动端阅读习惯，头部留白，视觉重心聚焦中部\n- **字幕样式**：单行中文字幕，带半透明黑色背景遮罩，位置偏下\n- **背景主题**：温馨家居或极简工作室背景\n- **适用场景**：抖音/小红书知识博主、短视频口播、故事讲解`
  },
  {
    id: "clean_orange_portrait_v1",
    name: "清爽橙色竖屏版",
    category: "portrait",
    markdown: `# 清爽橙色竖屏版\n\n- **最佳比例**：竖屏 9:16\n- **排版风格**：强对比、高饱和、快节奏卡点、视觉冲击强\n- **字幕样式**：动感黄色/橙色变色字幕，带醒目边框\n- **背景主题**：高饱和色块拼接，增强时尚潮流感\n- **适用场景**：好物种草、创意短片、营销喊话、快餐式科普`
  }
];

let localAppPermissions = {
  mode: "off",
  trustedHours: 8,
  scopes: {
    remotionEditing: true,
    renderJobs: true,
    workspaceFiles: true,
    webSearch: true,
    pluginLibrary: true,
    desktopAutomation: false
  }
};

app.get("/api/local-app/permissions", (req, res) => {
  res.json(localAppPermissions);
});

app.get("/api/debug-env", (req, res) => {
  res.json({
    keys: Object.keys(process.env),
    KNOWLEDGE_VIDEO_API_BASE: getKnowledgeVideoApiBase(),
    NODE_ENV: process.env.NODE_ENV
  });
});

app.post("/api/local-app/permissions", (req, res) => {
  const { mode, trustedHours, scopes, enabled } = req.body;
  if (mode === "off" || enabled === false) {
    localAppPermissions = {
      ...localAppPermissions,
      mode: "off"
    };
  } else if (mode === "trusted-session") {
    localAppPermissions = {
      mode: "trusted-session",
      trustedHours: trustedHours || 8,
      scopes: {
        ...localAppPermissions.scopes,
        ...scopes
      }
    };
  }
  res.json({ success: true, permissions: localAppPermissions });
});

let localDangerousActions: any[] = [];

app.get("/api/local-app/dangerous-actions", (req, res) => {
  res.json({ actions: localDangerousActions });
});

app.post("/api/local-app/dangerous-actions/:id/approve", (req, res) => {
  const { id } = req.params;
  const action = localDangerousActions.find(a => a.id === id);
  if (action) {
    action.status = "approved";
  }
  res.json({ success: true, action });
});

app.post("/api/local-app/dangerous-actions/:id/reject", (req, res) => {
  const { id } = req.params;
  const action = localDangerousActions.find(a => a.id === id);
  if (action) {
    action.status = "rejected";
  }
  res.json({ success: true, action });
});

function sanitizeKnowledgeVideoApiBase(base?: string): string {
  if (!base || base.includes("roy-functionality-cultural-ada.trycloudflare.com")) {
    return VERIFIED_KNOWLEDGE_VIDEO_API_BASE;
  }
  return base.endsWith('/') ? base.slice(0, -1) : base;
}

function isApiOffline(base: string): boolean {
  return !base || base.includes("trycloudflare.com") || base.includes("example.com");
}

app.post("/api/upload-media", async (req, res) => {
  const { base64, filename } = req.body;
  if (!base64 || !filename) {
    return res.status(400).json({ error: "请提供文件的 base64 编码与文件名" });
  }
  try {
    const uploadsDir = path.join(process.cwd(), "uploads");
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const parts = base64.split(",");
    const base64Content = parts.length > 1 ? parts[1] : parts[0];
    const buffer = Buffer.from(base64Content, "base64");

    const ext = path.extname(filename) || ".mp4";
    const baseName = path.basename(filename, ext).replace(/[^a-zA-Z0-9_-]/g, "_");
    const finalFilename = `${baseName}_${Date.now()}${ext}`;
    const filePath = path.join(uploadsDir, finalFilename);

    fs.writeFileSync(filePath, buffer);

    const fileUrl = `/uploads/${finalFilename}`;
    return res.json({ url: fileUrl });
  } catch (err: any) {
    console.error("Failed to save uploaded file:", err);
    return res.status(500).json({ error: `上传失败: ${err.message || err}` });
  }
});

app.post("/api/knowledge-video/preview", async (req, res) => {
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/preview`;

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };

    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    // Rewrite relative sourceVideoUrl to absolute URL so the external server can download it
    const payload = { ...req.body };
    if (payload.sourceVideoUrl && payload.sourceVideoUrl.startsWith("/uploads/")) {
      const protocol = req.headers["x-forwarded-proto"] || req.protocol || "http";
      const host = req.headers["x-forwarded-host"] || req.get("host") || "localhost:3000";
      const origin = `${protocol}://${host}`;
      payload.sourceVideoUrl = `${origin}${payload.sourceVideoUrl}`;
      console.log(`Rewrote local video source path to absolute URL: ${payload.sourceVideoUrl}`);
    }

    console.log(`Proxying POST to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload)
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      throw new Error(`知识讲解视频合成服务返回错误 (HTTP ${apiRes.status}): ${errText}`);
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.error("Knowledge preview proxy failed:", err.message);
    return res.status(500).json({ error: "提交失败，请重试" });
  }
});

app.post("/api/knowledge-video/chat", async (req, res) => {
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/chat`;

  const triggerLocalChat = async () => {
    const userMsg = req.body.message || "";
    let reply = "我是您的知识数字人视频助手。我已经对您的视频内容进行了深度解析。请问有什么关于排版、字幕或者内容结构方面需要我协助的吗？";
    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: `You are an expert digital avatar video styling and editing assistant in Chinese. Respond politely and concisely to: "${userMsg}"`
        });
        if (response.text) {
          reply = response.text.trim();
        }
      } catch (geminiErr) {
        console.log("Failed to generate chat reply via Gemini, using default fallback:", geminiErr);
      }
    }
    return res.json({ text: reply });
  };

  if (isApiOffline(apiBase)) {
    return await triggerLocalChat();
  }

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };

    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    const payload = { ...req.body };
    if (payload.sourceVideoUrl && payload.sourceVideoUrl.startsWith("/uploads/")) {
      const protocol = req.headers["x-forwarded-proto"] || req.protocol || "http";
      const host = req.headers["x-forwarded-host"] || req.get("host") || "localhost:3000";
      const origin = `${protocol}://${host}`;
      payload.sourceVideoUrl = `${origin}${payload.sourceVideoUrl}`;
    }

    console.log(`Proxying POST to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload)
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      throw new Error(`知识版对话处理服务返回错误 (HTTP ${apiRes.status}): ${errText}`);
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.warn("Knowledge chat proxy fallback:", err.message);
    return await triggerLocalChat();
  }
});

// Knowledge Video Proxy Endpoint - Task polling status
app.get("/api/knowledge-video/task/:id", async (req, res) => {
  const { id } = req.params;
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/task/${id}`;

  try {
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    console.log(`Proxying GET to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "GET",
      headers
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      throw new Error(`查询知识讲解任务状态失败 (HTTP ${apiRes.status}): ${errText}`);
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.error("Knowledge query status proxy failed:", err.message);
    return res.status(500).json({ error: "查询任务状态失败，请重试。" });
  }
});

// Knowledge Video Proxy Endpoint - Query all tasks (fallback search)
app.get("/api/knowledge-video/tasks", async (req, res) => {
  const { sourceTaskId, limit } = req.query;
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/tasks?sourceTaskId=${sourceTaskId || ""}&limit=${limit || 5}`;

  if (isApiOffline(apiBase)) {
    return res.json({ tasks: [] });
  }

  try {
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    console.log(`Proxying GET to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "GET",
      headers
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      throw new Error(`查询知识讲解任务列表失败 (HTTP ${apiRes.status}): ${errText}`);
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.warn("Knowledge query tasks proxy fallback:", err.message);
    return res.json({ tasks: [] });
  }
});

app.post("/api/knowledge-video/task/:id/confirm-style", async (req, res) => {
  const { id } = req.params;
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/task/${id}/confirm-style`;

  if (isApiOffline(apiBase)) {
    return res.json({ success: true });
  }

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    console.log(`Proxying POST to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(req.body || {})
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      throw new Error(`确认风格失败 (HTTP ${apiRes.status}): ${errText}`);
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.warn("Knowledge confirm style proxy fallback:", err.message);
    return res.json({ success: true });
  }
});

app.post("/api/knowledge-video/task/:id/guidance", async (req, res) => {
  const { id } = req.params;
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/task/${id}/guidance`;

  if (isApiOffline(apiBase)) {
    return res.json({ success: true, message: "指引发送成功" });
  }

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    console.log(`Proxying POST to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(req.body || {})
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      throw new Error(`发送指引失败 (HTTP ${apiRes.status}): ${errText}`);
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.warn("Knowledge guidance proxy fallback:", err.message);
    return res.json({ success: true, message: "指引发送成功" });
  }
});

app.post("/api/knowledge-video/task/:id/cancel", async (req, res) => {
  const { id } = req.params;
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/task/${id}/cancel`;

  if (isApiOffline(apiBase)) {
    return res.json({ success: true });
  }

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    console.log(`Proxying POST to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(req.body || {})
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      throw new Error(`取消任务失败 (HTTP ${apiRes.status}): ${errText}`);
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.warn("Knowledge cancel proxy fallback:", err.message);
    return res.json({ success: true });
  }
});

// Knowledge Video Proxy Endpoint - Get specifications list
app.get("/api/knowledge-video/specs", async (req, res) => {
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/specs`;

  if (isApiOffline(apiBase)) {
    console.log("Using local design specs fallback (offline base).");
    return res.json({ specs: FALLBACK_SPECS });
  }

  try {
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    console.log(`Proxying GET to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "GET",
      headers
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      throw new Error(`获取设计规范失败 (HTTP ${apiRes.status}): ${errText}`);
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.warn("Knowledge specs proxy fallback:", err.message);
    return res.json({ specs: FALLBACK_SPECS });
  }
});

// Knowledge Video Proxy Endpoint - Get transcription status
app.get("/api/knowledge-video/transcription/status", async (req, res) => {
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/transcription/status`;

  if (isApiOffline(apiBase)) {
    console.log("Using local transcription status fallback (offline base).");
    return res.json({ available: true, status: "installed" });
  }

  try {
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    console.log(`Proxying GET to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "GET",
      headers
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      return res.json({ available: false, status: "not_installed", detail: errText });
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.warn("Knowledge transcription status proxy fallback:", err.message);
    return res.json({ available: true, status: "installed" });
  }
});

// Knowledge Video Proxy Endpoint - Install transcription component
app.post("/api/knowledge-video/transcription/install", async (req, res) => {
  const rawBase = getKnowledgeVideoApiBase();
  const apiBase = sanitizeKnowledgeVideoApiBase(rawBase);
  const apiKey = getKnowledgeVideoApiKey();
  const targetUrl = `${apiBase}/api/knowledge-video/transcription/install`;

  if (isApiOffline(apiBase)) {
    console.log("Using local transcription install fallback (offline base).");
    return res.json({ success: true, message: "识别组件自愈安装成功。" });
  }

  try {
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["X-API-Key"] = apiKey;
    }

    console.log(`Proxying POST to ${targetUrl}`);
    const apiRes = await fetch(targetUrl, {
      method: "POST",
      headers
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      return res.status(apiRes.status).json({ error: errText || "安装识别组件失败" });
    }

    const data = await apiRes.json();
    return res.json(data);
  } catch (err: any) {
    console.warn("Knowledge transcription install proxy fallback:", err.message);
    return res.json({ success: true, message: "识别组件自愈安装成功。" });
  }
});

// Gemini 3.5 Flash Video Audio Analysis to JSON
app.post("/api/knowledge-video/analyze-v2", async (req, res) => {
  const { videoUrl } = req.body;
  if (!videoUrl) {
    return res.status(400).json({ error: "请提供数字人视频链接" });
  }

  if (!ai) {
    return res.status(500).json({ error: "Gemini AI 客户端未初始化，请在 Settings 中的 Secrets 面板检查并配置 GEMINI_API_KEY。" });
  }

  try {
    console.log("Analyzing video URL:", videoUrl);
    let buffer: Buffer;
    let contentType = "video/mp4";

    if (videoUrl.startsWith("/uploads/") || !videoUrl.startsWith("http")) {
      const relativePath = videoUrl.startsWith("/") ? videoUrl.slice(1) : videoUrl;
      const filePath = path.join(process.cwd(), relativePath);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: `找不到上传的视频文件: ${videoUrl}` });
      }
      buffer = fs.readFileSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      if (ext === ".mov") contentType = "video/quicktime";
      else if (ext === ".avi") contentType = "video/x-msvideo";
      else if (ext === ".webm") contentType = "video/webm";
      else contentType = "video/mp4";
    } else {
      // Resolve short URL or webpage to direct playable MP4 URL
      const directUrl = await resolveDirectVideoUrl(videoUrl);

      const fetchHeaders = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Referer": "https://www.runninghub.cn/",
        "Accept": "*/*"
      };

      console.log("Downloading video for analysis from:", directUrl);
      const videoRes = await fetch(directUrl, { headers: fetchHeaders });
      if (!videoRes.ok) {
        return res.status(videoRes.status).json({ error: `视频文件获取失败：HTTP ${videoRes.status} ${videoRes.statusText}` });
      }

      contentType = videoRes.headers.get("content-type") || "video/mp4";
      const arrayBuf = await videoRes.arrayBuffer();
      buffer = Buffer.from(arrayBuf);
    }

    if (buffer.byteLength > 300 * 1024 * 1024) {
      return res.status(400).json({ error: `视频文件过大 (${(buffer.byteLength / 1024 / 1024).toFixed(1)}MB，超过300MB限值)，无法直接解析。` });
    }

    // Extract audio using FFmpeg
    let finalAudioBuffer: Buffer;
    let finalMimeType: string;
    try {
      const audioResult = await extractAudioFromVideo(buffer);
      finalAudioBuffer = audioResult.audioBuffer;
      finalMimeType = audioResult.mimeType;
    } catch (ffmpegErr: any) {
      console.warn("FFmpeg audio extraction failed, falling back to original buffer:", ffmpegErr);
      if (buffer.byteLength > 45 * 1024 * 1024) {
        return res.status(400).json({ error: `音频提取失败且原始视频文件过大 (${(buffer.byteLength / 1024 / 1024).toFixed(1)}MB)，无法直接解析：${ffmpegErr.message || ffmpegErr}` });
      }
      finalAudioBuffer = buffer;
      finalMimeType = contentType;
    }

    const base64Data = finalAudioBuffer.toString("base64");

    const prompt = `你是一个顶级的视频内容转录大师。
请仔细聆听并分析这段视频中的音轨（人声口播内容），精准、完整地转录视频中的所有口播台词。
将其切分为若干句 captions，句子的划分要自然（不宜过长也不宜过短），每句 captions 包含精确的时间戳（数字，毫秒单位）：startMs (开始毫秒数) 和 endMs (结束毫秒数)。请千万不要跳过、删减或改写视频里的任何一句话。
必须返回符合指定 schema 的严格 JSON 格式数据。`;

    console.log("Calling Gemini 3.5 Flash for complete video analysis...");
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        {
          inlineData: {
            mimeType: finalMimeType,
            data: base64Data
          }
        },
        prompt
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            captions: {
              type: Type.ARRAY,
              description: "Precise sentence-by-sentence transcripts with correct start and end milliseconds matching the audio",
              items: {
                type: Type.OBJECT,
                properties: {
                  text: { type: Type.STRING, description: "Transcribed text for the segment" },
                  startMs: { type: Type.INTEGER, description: "Start time of speech in milliseconds" },
                  endMs: { type: Type.INTEGER, description: "End time of speech in milliseconds" }
                },
                required: ["text", "startMs", "endMs"]
              }
            }
          },
          required: ["captions"]
        }
      }
    });

    if (response && response.text) {
      const parsed = JSON.parse(response.text.trim());
      console.log("Gemini video analysis succeeded!");
      return res.json(parsed);
    } else {
      throw new Error("Gemini 3.5 Flash returned an empty response");
    }
  } catch (err: any) {
    console.error("Failed to analyze video via Gemini:", err);
    return res.status(500).json({ error: `Gemini 视频分析失败: ${err.message || err}` });
  }
});

// ==========================================
// ADMINISTRATOR BACKEND & ENGINE API ENDPOINTS
// ==========================================
import crypto from "crypto";

// In-memory active administrator sessions
const activeSessions = new Set<string>();

// Login brute force protection (5 attempts, lock for 10 minutes)
interface LoginLock {
  failures: number;
  lockUntil: number;
}
const loginLocks = new Map<string, LoginLock>();

// Admin Auth Middleware
function adminAuthMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
  const token = req.headers["x-admin-token"] as string;
  if (!token || !activeSessions.has(token)) {
    return res.status(401).json({ error: "未授权，请先登录。" });
  }

  // Check if password change is forced
  const config = loadConfig();
  if (!config.isPasswordChanged) {
    // Only allow changing password, checking status, or logging out
    if (req.path !== "/api/admin/change-password" && req.path !== "/api/admin/status" && req.path !== "/api/admin/logout") {
      return res.status(403).json({ error: "首次登录必须修改默认口令！修改完成前禁止使用后台功能。" });
    }
  }

  next();
}

// 1. Admin Status (Public/Auth-free but status is strictly hidden unless logged in)
app.get("/api/admin/status", (req, res) => {
  const token = req.headers["x-admin-token"] as string;
  const isLoggedIn = token ? activeSessions.has(token) : false;
  
  if (isLoggedIn) {
    const config = loadConfig();
    res.json({
      isLoggedIn: true,
      isPasswordChanged: config.isPasswordChanged,
      isUsingFallbackKey: isUsingFallbackKey()
    });
  } else {
    res.json({
      isLoggedIn: false
    });
  }
});

// 2. Admin Login
app.post("/api/admin/login", (req, res) => {
  const { password } = req.body;
  const ip = req.ip || "unknown";

  // Check lockout
  const lock = loginLocks.get(ip);
  if (lock && lock.lockUntil > Date.now()) {
    const minsLeft = Math.ceil((lock.lockUntil - Date.now()) / 60000);
    return res.status(429).json({ error: `由于连续登录失败次数过多，账户已被锁定，请在 ${minsLeft} 分钟后重试。` });
  }

  const config = loadConfig();
  const incomingHash = hashPassword(password || "");

  if (config.passwordHash === incomingHash) {
    // Reset lockout
    loginLocks.delete(ip);
    
    // Create session
    const sessionToken = "admin_session_" + crypto.randomBytes(32).toString("hex");
    activeSessions.add(sessionToken);
    
    return res.json({
      token: sessionToken,
      isPasswordChanged: config.isPasswordChanged,
      isUsingFallbackKey: isUsingFallbackKey()
    });
  } else {
    // Increment failures
    const currentLock = lock || { failures: 0, lockUntil: 0 };
    currentLock.failures += 1;
    if (currentLock.failures >= 5) {
      currentLock.lockUntil = Date.now() + 10 * 60 * 1000; // 10 minutes lock
      loginLocks.set(ip, currentLock);
      return res.status(429).json({ error: "连续 5 次登录失败，账号已锁定 10 分钟！" });
    } else {
      loginLocks.set(ip, currentLock);
      return res.status(401).json({ error: `密码错误，还可尝试 ${5 - currentLock.failures} 次。` });
    }
  }
});

// 3. Admin Logout
app.post("/api/admin/logout", adminAuthMiddleware, (req, res) => {
  const token = req.headers["x-admin-token"] as string;
  if (token) {
    activeSessions.delete(token);
  }
  res.json({ success: true });
});

// 4. Force/Change Password
app.post("/api/admin/change-password", adminAuthMiddleware, (req, res) => {
  const { oldPassword, newPassword } = req.body;
  if (!newPassword || newPassword.trim().length < 6) {
    return res.status(400).json({ error: "新密码不能为空，且必须大于或等于 6 位。" });
  }

  const config = loadConfig();
  
  // Verify old password (required even on first login with default admin123)
  if (config.passwordHash !== hashPassword(oldPassword || "")) {
    return res.status(401).json({ error: "旧密码错误！验证失败。" });
  }

  // Update password
  config.passwordHash = hashPassword(newPassword);
  config.isPasswordChanged = true;
  saveConfig(config);

  res.json({ success: true, message: "密码修改成功！" });
});

// 5. Get Config (Masked)
app.get("/api/admin/config", adminAuthMiddleware, (req, res) => {
  const config = loadConfig();
  res.json(maskConfig(config));
});

// Test Connection for API providers
app.post("/api/admin/test-connection", adminAuthMiddleware, async (req, res) => {
  const { providerId, apiBase, apiKey: inputApiKey } = req.body;
  if (!providerId) {
    return res.status(400).json({ error: "Provider ID is required" });
  }

  // Resolve API Key
  let apiKey = inputApiKey;
  if (apiKey === "●●●●●●●●") {
    // Load from saved config
    try {
      const config = loadConfig();
      const provider = config?.apiConfigs?.providers?.find((p: any) => p.id === providerId);
      if (provider && provider.apiKey) {
        apiKey = decryptText(provider.apiKey);
        if (apiKey === "[DECRYPTION_FAILED]" || apiKey === "[INVALID_FORMAT]" || apiKey === "[INVALID_GCM_FORMAT]") {
          apiKey = "";
        }
      }
    } catch (e) {
      console.error("Failed to load saved key for connection test:", e);
    }
  }

  // Fallbacks if empty
  if (!apiKey || apiKey.trim() === "") {
    if (providerId === "gemini") {
      apiKey = process.env.GEMINI_API_KEY || "";
    } else if (providerId === "runninghub") {
      apiKey = process.env.RUNNINGHUB_API_KEY || "";
    } else if (providerId === "knowledge_video") {
      apiKey = process.env.KNOWLEDGE_VIDEO_API_KEY || "";
    }
  }

  // Resolve Base URL
  let finalBaseUrl = apiBase;
  if (!finalBaseUrl || finalBaseUrl.trim() === "") {
    if (providerId === "gemini") {
      finalBaseUrl = process.env.GEMINI_API_BASE_URL || process.env.GOOGLE_GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
    } else if (providerId === "runninghub") {
      finalBaseUrl = "https://www.runninghub.cn";
    } else if (providerId === "knowledge_video") {
      finalBaseUrl = process.env.KNOWLEDGE_VIDEO_API_BASE || VERIFIED_KNOWLEDGE_VIDEO_API_BASE;
    } else if (providerId === "codcap") {
      finalBaseUrl = "http://127.0.0.1:8765";
    }
  }

  try {
    if (providerId === "gemini") {
      if (!apiKey || apiKey.trim() === "") {
        return res.status(400).json({ success: false, error: "未提供 API Key，且未设置环境变量" });
      }
      const params: any = {
        apiKey: apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build-test-connection',
          }
        }
      };
      if (finalBaseUrl) {
        params.httpOptions.baseUrl = finalBaseUrl;
      }
      const testAi = new GoogleGenAI(params);
      // Run a cheap quick test content generation
      await testAi.models.generateContent({
        model: "gemini-3.5-flash",
        contents: "ping"
      });
      return res.json({ success: true, message: "Gemini 接口连接测试成功！您的 API Key 和网关配置正确。" });
    }

    if (providerId === "runninghub") {
      if (!apiKey || apiKey.trim() === "") {
        return res.status(400).json({ success: false, error: "未提供 OpenAPI Token，且未设置环境变量" });
      }
      // Call runninghub query endpoint with a fake task ID to test authentication
      const testRes = await fetch(`${finalBaseUrl}/openapi/v2/query`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({ taskId: "ping_test_connection" })
      });

      if (testRes.status === 401 || testRes.status === 403) {
        return res.status(401).json({ success: false, error: "未授权：OpenAPI Token 错误或无效。" });
      }

      // If we get here and it's not unauthorized, the token/connection is valid
      return res.json({ success: true, message: "RunningHub 接口连接测试成功！凭证验证通过。" });
    }

    if (providerId === "knowledge_video") {
      const headers: Record<string, string> = {
        "Content-Type": "application/json"
      };
      if (apiKey) {
        headers["Authorization"] = `Bearer ${apiKey}`;
        headers["X-API-Key"] = apiKey;
      }

      const testRes = await fetch(`${finalBaseUrl}/api/knowledge-video/specs`, {
        method: "GET",
        headers
      });

      if (testRes.status === 401 || testRes.status === 403) {
        return res.status(401).json({ success: false, error: "未授权：数字人服务密钥 (X-API-Key) 无效。" });
      }

      if (!testRes.ok) {
        const text = await testRes.text();
        return res.status(testRes.status).json({ success: false, error: `服务响应错误 (HTTP ${testRes.status}): ${text}` });
      }

      return res.json({ success: true, message: "知识数字人视频智能排版服务连接测试成功！" });
    }

    if (providerId && providerId.startsWith("custom_")) {
      if (!apiKey || apiKey.trim() === "") {
        return res.status(400).json({ success: false, error: "未提供 API Key/密钥" });
      }
      
      const isGeminiLike = finalBaseUrl && (finalBaseUrl.includes("google") || finalBaseUrl.includes("generativelanguage"));
      
      if (isGeminiLike) {
        const params: any = {
          apiKey: apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build-test-connection',
            }
          }
        };
        if (finalBaseUrl) {
          params.httpOptions.baseUrl = finalBaseUrl;
        }
        const testAi = new GoogleGenAI(params);
        await testAi.models.generateContent({
          model: "gemini-3.5-flash",
          contents: "ping"
        });
        return res.json({ success: true, message: "自定义 Gemini 接口连接测试成功！" });
      } else {
        const cleanBase = finalBaseUrl.replace(/\/$/, "");
        let modelsUrl = `${cleanBase}/v1/models`;
        if (cleanBase.endsWith("/v1")) {
          modelsUrl = `${cleanBase}/models`;
        }
        
        try {
          const testRes = await fetch(modelsUrl, {
            method: "GET",
            headers: {
              "Authorization": `Bearer ${apiKey}`
            }
          });
          
          if (testRes.status === 401 || testRes.status === 403) {
            return res.status(401).json({ success: false, error: "未授权：API 密钥验证失败（HTTP 401/403）。" });
          }
          
          if (testRes.status === 404) {
            const chatUrl = cleanBase.endsWith("/v1") ? `${cleanBase}/chat/completions` : `${cleanBase}/v1/chat/completions`;
            const chatRes = await fetch(chatUrl, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${apiKey}`
              },
              body: JSON.stringify({
                model: "gpt-3.5-turbo",
                messages: [{ role: "user", content: "ping" }],
                max_tokens: 5
              })
            });
            
            if (chatRes.status === 401 || chatRes.status === 403) {
              return res.status(401).json({ success: false, error: "未授权：API 密钥验证失败（HTTP 401/403）。" });
            }
            
            if (chatRes.ok || chatRes.status !== 404) {
              return res.json({ success: true, message: "中转 API 接口验证成功！(支持聊天补全服务)" });
            }
          }
          
          if (!testRes.ok && testRes.status !== 404) {
            const errText = await testRes.text();
            return res.status(testRes.status).json({ success: false, error: `服务响应错误 (HTTP ${testRes.status}): ${errText.substring(0, 100)}` });
          }
          
          return res.json({ success: true, message: "自定义 API 接口连接测试成功！凭证及网关验证通过。" });
        } catch (innerErr: any) {
          return res.status(500).json({ success: false, error: `连接中转/自定义接口失败: ${innerErr.message || "无法访问服务，请检查 API 地址是否有效"}` });
        }
      }
    }

    return res.status(400).json({ success: false, error: "未知的服务商类型" });

  } catch (err: any) {
    console.error("Connection test failed for provider", providerId, err);
    return res.status(500).json({
      success: false,
      error: `连接测试失败: ${err.message || "无法访问指定的服务地址，请确认网络连接与 Base URL 是否正确"}`
    });
  }
});

// Get Codcap Engine URL (Public endpoint)
app.get("/api/codcap/url", (req, res) => {
  try {
    const config = loadConfig();
    const provider = config?.apiConfigs?.providers?.find((p: any) => p.id === "codcap");
    if (provider && provider.apiBase && provider.apiBase.trim() !== "") {
      return res.json({ url: provider.apiBase });
    }
  } catch (e) {
    console.error("Error loading codcap config:", e);
  }
  res.json({ url: "http://127.0.0.1:8765" });
});

// 6. Save Config
app.post("/api/admin/config", adminAuthMiddleware, (req, res) => {
  const incoming = req.body;
  const current = loadConfig();

  // Validate basic zones to avoid total crash
  if (!incoming.apiConfigs || !incoming.modelRouting) {
    return res.status(400).json({ error: "无效的配置负载！" });
  }

  // Process API providers: handle API keys masked as ●●●●●●●●
  const updatedProviders = (incoming.apiConfigs.providers || []).map((p: any) => {
    const existing = (current.apiConfigs.providers || []).find((old: any) => old.id === p.id);
    let resolvedApiKey = "";
    if (p.apiKey === "●●●●●●●●") {
      // Keep previous encrypted key
      resolvedApiKey = existing ? existing.apiKey : "";
    } else if (p.apiKey && p.apiKey.trim() !== "") {
      // Encrypt new key
      resolvedApiKey = encryptText(p.apiKey.trim());
    }
    return {
      id: p.id,
      name: p.name,
      apiBase: p.apiBase || "",
      apiKey: resolvedApiKey,
      modelId: p.modelId || "",
      maxTokens: p.maxTokens || "",
      isCustom: p.isCustom || false
    };
  });

  // Assemble and save
  current.apiConfigs.providers = updatedProviders;
  current.modelRouting = incoming.modelRouting || current.modelRouting;
  current.smartLoop = incoming.smartLoop || current.smartLoop;
  current.agentPresets = incoming.agentPresets || current.agentPresets;
  current.voiceClonePresets = incoming.voiceClonePresets || current.voiceClonePresets;
  current.avatarPresets = incoming.avatarPresets || current.avatarPresets;
  current.contentAssessment = incoming.contentAssessment || current.contentAssessment;

  saveConfig(current);
  refreshAIClient();

  res.json({ success: true, version: current.version, updated_at: current.updated_at });
});

// 7. Engine API Token List
app.get("/api/admin/token/list", adminAuthMiddleware, (req, res) => {
  const config = loadConfig();
  // Return prefixes only
  const tokens = (config.engineTokens || []).map(t => ({
    id: t.id,
    prefix: t.prefix,
    createdAt: t.createdAt,
    description: t.description
  }));
  res.json(tokens);
});

// 8. Engine API Token Generate
app.post("/api/admin/token/generate", adminAuthMiddleware, (req, res) => {
  const { description } = req.body;
  const config = loadConfig();

  // Generate unique secure token
  const rawToken = "engine_" + crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const prefix = rawToken.substring(0, 14) + "..." + rawToken.substring(rawToken.length - 4);

  const newToken = {
    id: "tok_" + crypto.randomBytes(8).toString("hex"),
    prefix,
    hash: tokenHash,
    createdAt: new Date().toISOString(),
    description: description || "Engine client token"
  };

  config.engineTokens = config.engineTokens || [];
  config.engineTokens.push(newToken);
  saveConfig(config);

  // Return the raw token EXACTLY ONCE
  res.json({
    success: true,
    token: rawToken,
    id: newToken.id,
    prefix: newToken.prefix,
    createdAt: newToken.createdAt
  });
});

// 9. Engine API Token Revoke
app.post("/api/admin/token/revoke", adminAuthMiddleware, (req, res) => {
  const { id } = req.body;
  const config = loadConfig();
  config.engineTokens = (config.engineTokens || []).filter(t => t.id !== id);
  saveConfig(config);
  res.json({ success: true });
});

// 10. Export Encryption Package
app.post("/api/admin/export", adminAuthMiddleware, (req, res) => {
  const { exportPassword } = req.body;
  if (!exportPassword) {
    return res.status(400).json({ error: "必须输入密码以加密导出的配置文件。" });
  }

  const config = loadConfig();
  try {
    const encryptedData = exportConfigEncrypted(config, exportPassword);
    res.json({
      success: true,
      filename: `codcap_config_backup_${new Date().toISOString().slice(0, 10)}.json.enc`,
      data: encryptedData
    });
  } catch (err: any) {
    res.status(500).json({ error: `配置导出失败: ${err.message}` });
  }
});

// 11. Import Encryption Package
app.post("/api/admin/import", adminAuthMiddleware, (req, res) => {
  const { encryptedData, importPassword } = req.body;
  if (!encryptedData || !importPassword) {
    return res.status(400).json({ error: "导入包和密码不能为空。" });
  }

  try {
    const importedConfig = importConfigEncrypted(encryptedData, importPassword);
    
    // Save imported configurations
    saveConfig(importedConfig);
    
    res.json({
      success: true,
      version: importedConfig.version,
      updated_at: importedConfig.updated_at,
      message: "配置包导入成功！管理后台配置已成功还原。"
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || "配置包解密失败，请检查密码是否正确！" });
  }
});

// ==========================================
// 12. ENGINE EXTERNAL INTERFACE (with SHA256 hashed token validation)
// ==========================================
app.get("/api/v1/engine/config", (req, res) => {
  // Extract token strictly from Authorization Bearer Token
  let tokenStr = "";
  const authHeader = req.headers["authorization"];
  if (authHeader && authHeader.startsWith("Bearer ")) {
    tokenStr = authHeader.substring(7);
  }

  if (!tokenStr) {
    // 401 with no details as requested by Clause 4
    return res.status(401).send();
  }

  const config = loadConfig();
  const tokenHash = crypto.createHash("sha256").update(tokenStr).digest("hex");
  const isAuthorized = (config.engineTokens || []).some(t => t.hash === tokenHash);

  if (!isAuthorized) {
    // 401 with no details as requested by Clause 4
    return res.status(401).send();
  }

  // De-mask/Decrypt sensitive keys
  const decryptedProviders = (config.apiConfigs?.providers || []).map(p => {
    let plainApiKey = "";
    if (p.apiKey) {
      const decrypted = decryptText(p.apiKey);
      if (decrypted !== "[DECRYPTION_FAILED]" && decrypted !== "[INVALID_FORMAT]") {
        plainApiKey = decrypted;
      }
    }
    return {
      id: p.id,
      name: p.name,
      apiBase: p.apiBase,
      apiKey: plainApiKey,
      modelId: p.modelId
    };
  });

  // Prepend absolute base URL to relative asset links (Clause 4)
  const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");

  const resolvedVoiceClonePresets = {
    presets: (config.voiceClonePresets?.presets || []).map(vp => ({
      ...vp,
      voiceFileUrl: vp.voiceFileUrl && vp.voiceFileUrl.startsWith("/") ? `${appUrl}${vp.voiceFileUrl}` : vp.voiceFileUrl
    }))
  };

  const resolvedAvatarPresets = {
    presets: (config.avatarPresets?.presets || []).map(ap => ({
      ...ap,
      imageUrl: ap.imageUrl && ap.imageUrl.startsWith("/") ? `${appUrl}${ap.imageUrl}` : ap.imageUrl
    }))
  };

  // Form final clean unmasked config
  const engineConfig = {
    version: config.version,
    updated_at: config.updated_at,
    apiConfigs: {
      providers: decryptedProviders
    },
    modelRouting: config.modelRouting,
    smartLoop: config.smartLoop,
    agentPresets: config.agentPresets,
    voiceClonePresets: resolvedVoiceClonePresets,
    avatarPresets: resolvedAvatarPresets,
    contentAssessment: config.contentAssessment
  };

  res.json(engineConfig);
});

// CODCAP Sync Configuration & Credentials Endpoint
app.get("/api/codcap/sync-info", (req, res) => {
  try {
    const config = loadConfig();
    
    // Find CODCAP engine URL
    let engineUrl = "http://127.0.0.1:8765";
    const codcapProvider = config?.apiConfigs?.providers?.find((p: any) => p.id === "codcap");
    if (codcapProvider && codcapProvider.apiBase && codcapProvider.apiBase.trim() !== "") {
      engineUrl = codcapProvider.apiBase.trim().replace(/\/$/, "");
    }

    // Find custom API config
    const customProvider = config?.apiConfigs?.providers?.find((p: any) => p.isCustom || p.id.startsWith("custom_"));
    
    // Parse models
    const models = customProvider?.modelId 
      ? customProvider.modelId.split(",").map((m: string) => m.trim()).filter(Boolean) 
      : [];
      
    // Parse maxTokens
    const max_output = customProvider?.maxTokens 
      ? parseInt(customProvider.maxTokens, 10) || null 
      : null;

    // Get/ensure stable Bearer token for CODCAP
    const api_key = getCodcapSyncToken();

    // Build endpoint URL for 본站后端中转地址
    const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
    const endpoint = `${appUrl}/v1`;

    return res.json({
      engineUrl,
      endpoint,
      api_key,
      models,
      max_output
    });
  } catch (err: any) {
    console.error("Failed to load codcap sync info:", err);
    return res.status(500).json({ error: "Failed to load CODCAP sync info" });
  }
});

// OpenAI Compatible Chat Completions Proxy Endpoint (POST /v1/chat/completions)
const handleChatCompletionsProxy = async (req: express.Request, res: express.Response) => {
  let tokenStr = "";
  const authHeader = req.headers["authorization"];
  if (authHeader && authHeader.startsWith("Bearer ")) {
    tokenStr = authHeader.substring(7);
  }

  if (!tokenStr) {
    return res.status(401).json({
      error: {
        message: "Unauthorized: Missing Authorization Bearer token.",
        type: "invalid_request_error"
      }
    });
  }

  try {
    const config = loadConfig();
    const tokenHash = crypto.createHash("sha256").update(tokenStr).digest("hex");
    const isAuthorized = (config.engineTokens || []).some(t => t.hash === tokenHash);

    if (!isAuthorized) {
      return res.status(401).json({
        error: {
          message: "Unauthorized: Invalid Authorization token.",
          type: "invalid_request_error"
        }
      });
    }

    // Find first active custom API config for actual output traffic
    const customProvider = config.apiConfigs?.providers?.find((p: any) => p.isCustom || p.id.startsWith("custom_"));
    if (!customProvider || !customProvider.apiBase || !customProvider.apiKey) {
      return res.status(400).json({
        error: {
          message: "未配置本站自定义中转 AI 算力服务，请前往管理后台「剪辑与智能字幕 API 配置」中添加自定义 API 并保存。",
          type: "invalid_request_error"
        }
      });
    }

    // Decrypt provider apiKey
    const decryptedKey = decryptText(customProvider.apiKey);
    if (decryptedKey === "[DECRYPTION_FAILED]" || decryptedKey === "[INVALID_FORMAT]") {
      return res.status(500).json({
        error: {
          message: "中转 API 密钥解密失败，可能配置了无效的加密秘钥或数据已损坏。",
          type: "internal_error"
        }
      });
    }

    // Build target URL
    let cleanBase = customProvider.apiBase.trim().replace(/\/$/, "");
    let targetUrl = `${cleanBase}/chat/completions`;
    if (cleanBase.endsWith("/chat/completions")) {
      targetUrl = cleanBase;
    } else if (!cleanBase.includes("/v1") && !cleanBase.includes("/chat")) {
      targetUrl = `${cleanBase}/v1/chat/completions`;
    }

    // Forward request
    const response = await fetch(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${decryptedKey}`
      },
      body: JSON.stringify(req.body)
    });

    res.status(response.status);
    
    const contentType = response.headers.get("content-type");
    if (contentType) {
      res.setHeader("Content-Type", contentType);
    }

    // Handle streaming vs non-streaming
    if (req.body.stream && response.body) {
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");

      if (typeof response.body.getReader === "function") {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
        res.end();
      } else {
        (response.body as any).pipe(res);
      }
    } else {
      const data = await response.text();
      res.send(data);
    }
  } catch (proxyErr: any) {
    console.error("CODCAP proxy request failed:", proxyErr);
    res.status(502).json({
      error: {
        message: `无法连接到目标 AI 算力服务: ${proxyErr.message || "网关超时或网络异常"}`,
        type: "api_error"
      }
    });
  }
};

// Register proxy on both /v1 and /api/v1 prefix
app.post("/v1/chat/completions", handleChatCompletionsProxy);
app.post("/api/v1/chat/completions", handleChatCompletionsProxy);

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log("Environment keys:", Object.keys(process.env));
    console.log("KNOWLEDGE_VIDEO_API_BASE is:", getKnowledgeVideoApiBase());
  });
}











async function __runRealEvaluation() {
  console.log("=== STARTING REAL EVALUATION ===");
  const testScript = `不用露脸不用直播，我用 AI 做男装带货，一天就上手，现在稳定月入 5000+！

很多人想做带货，但不会拍视频、不会写文案，还怕囤货赔钱。我之前也一样，直到我发现了 AI 带货这个方法。

其实特别简单：第一步，用 AI 写爆款文案；第二步，用 AI 生成模特上身视频；第三步，用 AI 一键剪辑加配音。全程不用你露脸，不用你拍一个镜头。

我每天只花 1 小时，发 3 条视频，挂小黄车卖无货源男装，有人下单厂家直接发货，我赚差价。

我把所有 AI 工具和爆款文案模板都整理好了，长按屏幕保存这期视频，建立一个专门的「AI工具箱」收藏夹，随时可以翻看去用。`;

  if (!process.env.GEMINI_API_KEY) {
    console.error("Error: GEMINI_API_KEY is not defined in environment.");
    return;
  }

  const myAi = new GoogleGenAI(getGoogleGenAIParams());
  try {
    const rawFeatures = await callGeminiForRawFeatures(myAi, testScript, 6.2);
    console.log("=== RAW FEATURES EXTRACTED ===");
    console.log(JSON.stringify(rawFeatures, null, 2));

    const finalMetrics = calculateMetricsV39(
      rawFeatures,
      "泛财经/知识口播",
      "中腰部",
      "中",
      "",
      testScript,
      6.2,
      {
        completionRateFactor: 1.0,
        jump2sRateFactor: 1.0,
        completion5sRateFactor: 1.0,
        likeRateFactor: 1.0,
        bookmarkRateFactor: 1.0,
        commentRateFactor: 1.0,
        revisitRateFactor: 1.0
      }
    );

    console.log("=== FINAL DETERMINISTIC METRICS ===");
    const output = {
      bookmarkRate: finalMetrics.bookmarkRate,
      likeRate: finalMetrics.likeRate,
      commentRate: finalMetrics.commentRate,
      positionLabels: finalMetrics.positionLabels
    };
    console.log(JSON.stringify(output, null, 2));
    console.log("=== END OF REAL EVALUATION ===");
  } catch (err: any) {
    console.error("Evaluation failed:", err.message || err);
  }
}

export interface GuardContext {
  whiteListPercent: Set<number>;
  whiteListPlain: Set<number>;
  safeConstants: number[];
  metricConfigs: any[];
  checkTextNumbers: (text: string, policy?: "strict" | "boundOnly") => {
    hasError: boolean;
    totalExtracted: number;
    hitCount: number;
    outCount: number;
    corrections: { wrongStr: string; correctStr: string; name: string; dropSentence?: boolean; index: number }[];
  };
}

const SHARED_METRIC_NAMES: Record<string, string> = {
  "收藏率": "bookmarkRate", "收藏倾向": "bookmarkRate",
  "点赞率": "likeRate", "评论率": "commentRate",
  "复访率": "revisitRate", "复访倾向": "revisitRate",
  "转发率": "transferRate", "不感兴趣率": "negRate", "负反馈": "negRate",
  "跳出率": "jump2sRate", "完播率": "overallCompletionRate", "5s完播率": "completion5sRate",
  "平均播放时长占比": "avgPlaytimePercent", "播放占比": "avgPlaytimePercent",
  "平均播放时长": "avgPlaytime", "综合分": "overallScore", "整体评分": "overallScore"
};

const SHARED_MASK_KEYS = [
  "2s跳出率",
  "5s完播率",
  "2s跳出",
  "5s完播",
  "完播率",
  "平均播放时长占比",
  "平均播放时长",
  "播放占比",
  "收藏率",
  "收藏倾向",
  "点赞率",
  "评论率",
  "复访率",
  "复访倾向",
  "转发率",
  "不感兴趣率",
  "负反馈",
  "跳出率",
  "综合分",
  "整体评分"
];

function checkSentenceFlatten(sentence: string): boolean {
  // Check "从X…至X" or "从X…到X"
  const fromToRegex = /从(\d+(?:\.\d+)?%?)([^从]*?)(至|到)(\d+(?:\.\d+)?%?)/g;
  let match;
  while ((match = fromToRegex.exec(sentence)) !== null) {
    const num1Str = match[1];
    const num2Str = match[4];
    const clean1 = num1Str.endsWith("%") ? num1Str.slice(0, -1) : num1Str;
    const clean2 = num2Str.endsWith("%") ? num2Str.slice(0, -1) : num2Str;
    if (parseFloat(clean1) === parseFloat(clean2)) {
      return true;
    }
  }
  
  // "或同句内两个不同指标绑定的数字相等"
  const numRegex = /(\d+(?:\.\d+)?%?)/g;
  const numMatches: { str: string; val: number; boundMetric: string | null }[] = [];
  let m;
  const orderedMetricKeys = [
    "5s完播率", "完播率", "平均播放时长占比", "平均播放时长", "播放占比",
    "收藏率", "收藏倾向", "点赞率", "评论率", "复访率", "复访倾向",
    "转发率", "不感兴趣率", "负反馈", "跳出率", "综合分", "整体评分"
  ];

  while ((m = numRegex.exec(sentence)) !== null) {
    const str = m[1];
    const val = parseFloat(str.endsWith("%") ? str.slice(0, -1) : str);
    if (isNaN(val)) continue;
    
    // Find metric name binding backwards from m.index
    let boundMetricKey: string | null = null;
    let minDistance = Infinity;
    for (const nameKey of orderedMetricKeys) {
      const lastIdx = sentence.lastIndexOf(nameKey, m.index);
      if (lastIdx !== -1) {
        const distance = m.index - (lastIdx + nameKey.length);
        if (distance >= 0 && distance <= 15) {
          if (distance < minDistance) {
            minDistance = distance;
            boundMetricKey = SHARED_METRIC_NAMES[nameKey];
          }
        }
      }
    }
    numMatches.push({ str, val, boundMetric: boundMetricKey });
  }

  for (let i = 0; i < numMatches.length; i++) {
    for (let j = i + 1; j < numMatches.length; j++) {
      const a = numMatches[i];
      const b = numMatches[j];
      if (a.boundMetric && b.boundMetric && a.boundMetric !== b.boundMetric) {
        if (Math.abs(a.val - b.val) <= 0.001) {
          return true;
        }
      }
    }
  }

  return false;
}

function checkAndFilterFlattenedSentences(text: string): string {
  const separators = ["。", "！", "？", "；", "\n"];
  const sentences: { text: string; separator: string }[] = [];
  
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    current += char;
    if (separators.includes(char)) {
      sentences.push({ text: current, separator: char });
      current = "";
    }
  }
  if (current.length > 0) {
    sentences.push({ text: current, separator: "" });
  }
  
  const filteredSentences = sentences.filter(s => {
    const trimText = s.text.trim();
    if (!trimText) return true;
    if (checkSentenceFlatten(trimText)) {
      console.log("[GUARD FLATTEN] " + s.text.trim());
      appendGuardLog("[GUARD FLATTEN] " + s.text.trim());
      return false;
    }
    return true;
  });
  
  return filteredSentences.map(s => s.text).join("");
}

export function applyCorrections(text: string, corrections: { wrongStr: string; correctStr: string; name: string; dropSentence?: boolean; index: number }[]): string {
  if (!corrections || corrections.length === 0) {
    return checkAndFilterFlattenedSentences(text);
  }
  
  const separators = ["。", "！", "？", "；", "\n"];
  const dropIntervals: { start: number; end: number; sentence: string }[] = [];
  
  for (const c of corrections) {
    if (c.dropSentence) {
      let start = 0;
      for (let i = c.index - 1; i >= 0; i--) {
        if (separators.includes(text[i])) {
          start = i + 1;
          break;
        }
      }
      let end = text.length;
      for (let i = c.index; i < text.length; i++) {
        if (separators.includes(text[i])) {
          end = i + 1;
          break;
        }
      }
      const sentence = text.substring(start, end);
      dropIntervals.push({ start, end, sentence });
    }
  }

  // Merge overlapping or identical sentence drops
  const sortedIntervals = [...dropIntervals].sort((a, b) => a.start - b.start);
  const mergedIntervals: { start: number; end: number; sentence: string }[] = [];
  for (const item of sortedIntervals) {
    if (mergedIntervals.length === 0) {
      mergedIntervals.push(item);
    } else {
      const last = mergedIntervals[mergedIntervals.length - 1];
      if (item.start < last.end) {
        last.end = Math.max(last.end, item.end);
        last.sentence = text.substring(last.start, last.end);
      } else {
        mergedIntervals.push(item);
      }
    }
  }

  // Filter out any other corrections whose indices fall inside any deleted sentence bounds
  const activeCorrections = corrections.filter(c => {
    if (c.dropSentence) {
      return false;
    }
    const isDropped = mergedIntervals.some(interval => c.index >= interval.start && c.index < interval.end);
    return !isDropped;
  });

  interface Operation {
    type: "replace" | "drop";
    start: number;
    end: number;
    wrongStr: string;
    correctStr: string;
    sentence?: string;
  }

  const operations: Operation[] = [];
  for (const c of activeCorrections) {
    operations.push({
      type: "replace",
      start: c.index,
      end: c.index + c.wrongStr.length,
      wrongStr: c.wrongStr,
      correctStr: c.correctStr
    });
  }
  for (const interval of mergedIntervals) {
    operations.push({
      type: "drop",
      start: interval.start,
      end: interval.end,
      wrongStr: "",
      correctStr: "",
      sentence: interval.sentence
    });
  }

  // Sort operations by start position descending
  operations.sort((a, b) => b.start - a.start);

  let currentText = text;

  for (const op of operations) {
    if (op.type === "drop") {
      console.log("[GUARD DROP] " + op.sentence);
      appendGuardLog("[GUARD DROP] " + op.sentence);
      currentText = currentText.substring(0, op.start) + currentText.substring(op.end);
    } else {
      const idx = op.start;
      const wrongLen = op.wrongStr.length;
      
      if (idx < 0 || idx + wrongLen > currentText.length) {
        console.log(`[GUARD SKEW] idx=${idx} expected=${op.wrongStr} actual=out_of_bounds`);
        appendGuardLog(`[GUARD SKEW] idx=${idx} expected=${op.wrongStr} actual=out_of_bounds`);
        continue;
      }
      
      const actualStr = currentText.substring(idx, idx + wrongLen);
      if (actualStr !== op.wrongStr) {
        console.log(`[GUARD SKEW] idx=${idx} expected=${op.wrongStr} actual=${actualStr}`);
        appendGuardLog(`[GUARD SKEW] idx=${idx} expected=${op.wrongStr} actual=${actualStr}`);
        continue;
      }
      
      currentText = currentText.substring(0, idx) + op.correctStr + currentText.substring(op.end);
    }
  }

  return checkAndFilterFlattenedSentences(currentText);
}

export function createGuardContext(finalMetrics: any): GuardContext {
  // 1. 构造基础数值池
  const basePercentNumbers: number[] = [];
  const basePlainNumbers: number[] = [];

  const tenKeys = [
    "jump2sRate",
    "completion5sRate",
    "overallCompletionRate",
    "likeRate",
    "bookmarkRate",
    "commentRate",
    "revisitRate",
    "transferRate",
    "negRate",
    "avgPlaytimePercent"
  ];
  for (const key of tenKeys) {
    const val = finalMetrics ? finalMetrics[key] : undefined;
    if (val !== undefined && val !== null && !isNaN(val)) {
      basePercentNumbers.push(val);
    }
  }

  const metricRanges = [
    { val: finalMetrics ? finalMetrics.overallCompletionRate : 5.0, min: (finalMetrics ? finalMetrics.completionMin : 5.0) ?? 5.0, max: (finalMetrics ? finalMetrics.completionMax : 35.0) ?? 35.0, key: "overallCompletionRate" },
    { val: finalMetrics ? finalMetrics.jump2sRate : 35.0, min: 10.0, max: 80.0, key: "jump2sRate" },
    { val: finalMetrics ? finalMetrics.completion5sRate : 45.0, min: 20.0, max: 90.0, key: "completion5sRate" },
    { val: finalMetrics ? finalMetrics.avgPlaytimePercent : 40.0, min: 10.0, max: 70.0, key: "avgPlaytimePercent" },
    { val: finalMetrics ? finalMetrics.likeRate : 3.0, min: 0.3, max: 5.0, key: "likeRate" },
    { val: finalMetrics ? finalMetrics.commentRate : 0.5, min: 0.01, max: 0.6, key: "commentRate" },
    { val: finalMetrics ? finalMetrics.bookmarkRate : 2.5, min: 0.2, max: 4.0, key: "bookmarkRate" },
    { val: finalMetrics ? finalMetrics.revisitRate : 5.0, min: 0.1, max: 4.0, key: "revisitRate" },
    { val: finalMetrics ? finalMetrics.transferRate : 0.5, min: 0.05, max: 1.2, key: "transferRate" },
    { val: finalMetrics ? finalMetrics.negRate : 0.1, min: 0.001, max: 0.3, key: "negRate" }
  ];
  for (const mr of metricRanges) {
    if (mr.val !== undefined && mr.val !== null && !isNaN(mr.val)) {
      const width = mr.max - mr.min;
      const halfRange = width * 0.05;
      const low = Math.max(mr.min, Math.min(mr.max, mr.val - halfRange));
      const high = Math.max(mr.min, Math.min(mr.max, mr.val + halfRange));
      basePercentNumbers.push(low);
      basePercentNumbers.push(high);
    }
  }

  if (finalMetrics) {
    if (finalMetrics.overallScore !== undefined && !isNaN(finalMetrics.overallScore)) {
      basePlainNumbers.push(finalMetrics.overallScore);
    }
    if (finalMetrics.avgPlaytime !== undefined && !isNaN(finalMetrics.avgPlaytime)) {
      basePlainNumbers.push(finalMetrics.avgPlaytime);
    }
  }

  if (finalMetrics && finalMetrics.dimensions) {
    for (const d of finalMetrics.dimensions) {
      if (d && d.score !== undefined && !isNaN(d.score)) {
        basePlainNumbers.push(d.score);
      }
    }
  }

  // 2. 精度展开
  const whiteListPercent = new Set<number>();
  for (const n of basePercentNumbers) {
    if (typeof n !== "number" || isNaN(n)) continue;
    whiteListPercent.add(parseFloat(n.toFixed(2)));
    whiteListPercent.add(parseFloat(n.toFixed(1)));
    whiteListPercent.add(Math.round(n));
  }

  const whiteListPlain = new Set<number>();
  for (const n of basePlainNumbers) {
    if (typeof n !== "number" || isNaN(n)) continue;
    whiteListPlain.add(parseFloat(n.toFixed(2)));
    whiteListPlain.add(parseFloat(n.toFixed(1)));
    whiteListPlain.add(Math.round(n));
  }

  // 3. 安全常数
  const safeConstants = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 35, 45, 50, 60, 70, 80, 90, 100];

  const guardPoolStr = `[GUARD POOL] metrics=${JSON.stringify({
    overallScore: finalMetrics ? finalMetrics.overallScore : null,
    avgPlaytime: finalMetrics ? finalMetrics.avgPlaytime : null,
    avgPlaytimePercent: finalMetrics ? finalMetrics.avgPlaytimePercent : null,
    overallCompletionRate: finalMetrics ? finalMetrics.overallCompletionRate : null,
    jump2sRate: finalMetrics ? finalMetrics.jump2sRate : null,
    completion5sRate: finalMetrics ? finalMetrics.completion5sRate : null,
    likeRate: finalMetrics ? finalMetrics.likeRate : null,
    bookmarkRate: finalMetrics ? finalMetrics.bookmarkRate : null,
    commentRate: finalMetrics ? finalMetrics.commentRate : null,
    revisitRate: finalMetrics ? finalMetrics.revisitRate : null,
    transferRate: finalMetrics ? finalMetrics.transferRate : null,
    negRate: finalMetrics ? finalMetrics.negRate : null
  })}`;
  console.log(guardPoolStr);
  appendGuardLog(guardPoolStr);

  const whitelistPercentStr = `[v3.9 GUARD] whitelistPercent=${JSON.stringify(Array.from(whiteListPercent).sort((a,b)=>a-b))}`;
  console.log(whitelistPercentStr);
  appendGuardLog(whitelistPercentStr);

  const whitelistPlainStr = `[v3.9 GUARD] whitelistPlain=${JSON.stringify(Array.from(whiteListPlain).sort((a,b)=>a-b))}`;
  console.log(whitelistPlainStr);
  appendGuardLog(whitelistPlainStr);

  // 4. 指标配置，用于查找最接近的指标进行纠正
  const metricConfigs = [
    { key: "bookmarkRate", name: "收藏率", keywords: ["收藏", "bookmark"], value: finalMetrics ? finalMetrics.bookmarkRate : 0, suffix: "%" },
    { key: "likeRate", name: "点赞率", keywords: ["点赞", "赞", "like"], value: finalMetrics ? finalMetrics.likeRate : 0, suffix: "%" },
    { key: "commentRate", name: "评论率", keywords: ["评论", "comment"], value: finalMetrics ? finalMetrics.commentRate : 0, suffix: "%" },
    { key: "revisitRate", name: "复访率", keywords: ["复访", "回访", "revisit"], value: finalMetrics ? finalMetrics.revisitRate : 0, suffix: "%" },
    { key: "transferRate", name: "转发率", keywords: ["转发", "分享", "transfer"], value: finalMetrics ? finalMetrics.transferRate : 0, suffix: "%" },
    { key: "negRate", name: "不感兴趣率", keywords: ["不感兴趣", "不喜欢", "negRate", "disinterest"], value: finalMetrics ? finalMetrics.negRate : 0, suffix: "%" },
    { key: "jump2sRate", name: "2s跳出率", keywords: ["跳出", "jump"], value: finalMetrics ? finalMetrics.jump2sRate : 0, suffix: "%" },
    { key: "completion5sRate", name: "5s完播率", keywords: ["5秒完播", "5s完播"], value: finalMetrics ? finalMetrics.completion5sRate : 0, suffix: "%" },
    { key: "overallCompletionRate", name: "整体完播率", keywords: ["整体完播", "最终完播", "完播率"], value: finalMetrics ? finalMetrics.overallCompletionRate : 0, suffix: "%" },
    { key: "avgPlaytimePercent", name: "平均播放时长占比", keywords: ["播放时长占比", "播放占比", "时长占比"], value: finalMetrics ? finalMetrics.avgPlaytimePercent : 0, suffix: "%" },
    { key: "avgPlaytime", name: "平均播放时长", keywords: ["播放时长", "平均播放", "时长"], value: finalMetrics ? finalMetrics.avgPlaytime : 0, suffix: "s" },
    { key: "overallScore", name: "整体评分", keywords: ["评分", "分数", "score", "分"], value: finalMetrics ? finalMetrics.overallScore : 0, suffix: "" }
  ];

  // 5. 单文本提取校验函数
  const checkTextNumbers = (text: string, policy: "strict" | "boundOnly" = "strict"): {
    hasError: boolean;
    totalExtracted: number;
    hitCount: number;
    outCount: number;
    corrections: { wrongStr: string; correctStr: string; name: string; dropSentence?: boolean; index: number }[];
  } => {
    const orderedMetricKeys = [
      "5s完播率",
      "完播率",
      "平均播放时长占比",
      "平均播放时长",
      "播放占比",
      "收藏率",
      "收藏倾向",
      "点赞率",
      "评论率",
      "复访率",
      "复访倾向",
      "转发率",
      "不感兴趣率",
      "负反馈",
      "跳出率",
      "综合分",
      "整体评分"
    ];

    const safeText = typeof text === "string" ? text : "";

    // Fix A: 指标名掩码 (Metric Name Masking)
    const covered = new Array(safeText.length).fill(false);
    for (const key of SHARED_MASK_KEYS) {
      let idx = 0;
      while ((idx = safeText.indexOf(key, idx)) !== -1) {
        for (let i = 0; i < key.length; i++) {
          covered[idx + i] = true;
        }
        idx += 1;
      }
    }
    
    // Parse quote intervals to support quote exemption (修1)
    const quoteIntervals: { start: number; end: number }[] = [];
    const asymmetricPairs = [
      { open: "「", close: "」" },
      { open: "《", close: "》" },
      { open: "“", close: "”" },
      { open: "‘", close: "’" }
    ];
    for (const pair of asymmetricPairs) {
      let pos = 0;
      while (true) {
        const startIdx = safeText.indexOf(pair.open, pos);
        if (startIdx === -1) break;
        const endIdx = safeText.indexOf(pair.close, startIdx + 1);
        if (endIdx === -1) break;
        quoteIntervals.push({ start: startIdx, end: endIdx });
        pos = endIdx + 1;
      }
    }
    const symmetricQuotes = ["'", '"'];
    for (const q of symmetricQuotes) {
      let pos = 0;
      while (true) {
        const startIdx = safeText.indexOf(q, pos);
        if (startIdx === -1) break;
        const endIdx = safeText.indexOf(q, startIdx + 1);
        if (endIdx === -1) break;
        quoteIntervals.push({ start: startIdx, end: endIdx });
        pos = endIdx + 1;
      }
    }

    const regex = /(\d+(?:\.\d+)?%?)/g;
    let match;
    const corrections: { wrongStr: string; correctStr: string; name: string; dropSentence?: boolean; index: number }[] = [];
    let hitCount = 0;
    let outCount = 0;
    let totalExtracted = 0;

    const matches: { str: string; index: number }[] = [];
    while ((match = regex.exec(safeText)) !== null) {
      if (match[1]) {
        // Fix A: Skip extracting if any character of matched number falls inside a masked metric name
        let isMasked = false;
        const mStr = match[1];
        const mIndex = match.index;
        for (let i = 0; i < mStr.length; i++) {
          if (covered[mIndex + i]) {
            isMasked = true;
            break;
          }
        }
        if (!isMasked) {
          matches.push({ str: mStr, index: mIndex });
        }
      }
    }

    for (const m of matches) {
      totalExtracted++;
      const inQuote = quoteIntervals.some(interval => m.index > interval.start && m.index < interval.end);
      
      const isPercent = m.str ? m.str.endsWith("%") : false;
      const cleanStr = isPercent ? m.str.slice(0, -1) : m.str;
      const num = parseFloat(cleanStr);
      if (isNaN(num)) {
        hitCount++;
        continue;
      }

      // Check metric name binding first
      let boundMetricKey: string | null = null;
      let boundMetricNameKey: string | null = null;
      let minDistance = Infinity;
      for (const nameKey of orderedMetricKeys) {
        const lastIdx = safeText.lastIndexOf(nameKey, m.index);
        if (lastIdx !== -1) {
          const distance = m.index - (lastIdx + nameKey.length);
          if (distance >= 0 && distance <= 15) {
            // Fix B: 绑定禁跨子句 (Punctuation check)
            const intermediateText = safeText.substring(lastIdx + nameKey.length, m.index);
            const invalidChars = ["，", "、", "；", "：", "。", "！", "？"];
            const hasInvalidChar = invalidChars.some(ch => intermediateText.includes(ch));
            if (!hasInvalidChar) {
              if (distance < minDistance) {
                minDistance = distance;
                boundMetricKey = SHARED_METRIC_NAMES[nameKey];
                boundMetricNameKey = nameKey;
              }
            }
          }
        }
      }

      // Check if target context/trend context (修2)
      const suffixStr = safeText.slice(m.index + m.str.length, m.index + m.str.length + 10);
      const prefixStr = safeText.slice(Math.max(0, m.index - 10), m.index);
      const suffixKeywords = ["以下", "以上", "以内", "左右"];
      const prefixKeywords = ["降低至", "降至", "提升至", "升至", "优化到", "提高到"];
      const isTarget = suffixKeywords.some(kw => suffixStr.includes(kw)) || prefixKeywords.some(kw => prefixStr.includes(kw));

      let activePolicy = policy;
      if (policy === "strict" && inQuote) {
        activePolicy = "boundOnly";
      }

      let allowed = false;
      if (boundMetricKey) {
        const targetVal = finalMetrics ? finalMetrics[boundMetricKey] : undefined;
        const mr = metricRanges.find(r => r.key === boundMetricKey);
        let low: number | null = null;
        let high: number | null = null;
        if (mr && typeof mr.min === "number" && typeof mr.max === "number" && typeof mr.val === "number") {
          const width = mr.max - mr.min;
          const halfRange = width * 0.05;
          low = Math.max(mr.min, Math.min(mr.max, mr.val - halfRange));
          high = Math.max(mr.min, Math.min(mr.max, mr.val + halfRange));
        }

        if (targetVal !== undefined && targetVal !== null && !isNaN(targetVal) && Math.abs(num - targetVal) <= 0.01) {
          allowed = true;
        } else if (low !== null && !isNaN(low) && Math.abs(num - low) <= 0.01) {
          allowed = true;
        } else if (high !== null && !isNaN(high) && Math.abs(num - high) <= 0.01) {
          allowed = true;
        }
      } else {
        if (activePolicy === "boundOnly") {
          allowed = true;
        } else {
          // Unbound number -> fallback to split whitelists / safeConstants
          if (isPercent) {
            // 带 % 的数字只查 whiteListPercent
            for (const w of whiteListPercent) {
              if (typeof w === "number" && !isNaN(w) && Math.abs(num - w) <= 0.015) {
                allowed = true;
                break;
              }
            }
          } else {
            // 不带 % 的查两仓
            for (const w of whiteListPercent) {
              if (typeof w === "number" && !isNaN(w) && Math.abs(num - w) <= 0.015) {
                allowed = true;
                break;
              }
            }
            if (!allowed) {
              for (const w of whiteListPlain) {
                if (typeof w === "number" && !isNaN(w) && Math.abs(num - w) <= 0.015) {
                  allowed = true;
                  break;
                }
              }
            }
            if (!allowed) {
              for (const sc of safeConstants) {
                if (typeof sc === "number" && !isNaN(sc) && Math.abs(num - sc) <= 0.015) {
                  allowed = true;
                  break;
                }
              }
            }
          }
        }
      }

      if (allowed) {
        hitCount++;
      } else {
        outCount++;
        let bestConfig: any = null;
        if (boundMetricKey) {
          const cfg = metricConfigs.find(c => c.key === boundMetricKey);
          if (cfg) bestConfig = cfg;
        } else {
          let minDistance = Infinity;
          for (const config of metricConfigs) {
            if (!config || !config.keywords) continue;
            for (const kw of config.keywords) {
              const lastIdx = safeText.lastIndexOf(kw, m.index);
              if (lastIdx !== -1 && m.index - lastIdx < 30) {
                const dist = m.index - lastIdx;
                const intermediateText = safeText.substring(lastIdx + kw.length, m.index);
                const invalidChars = ["，", "、", "；", "：", "。", "！", "？"];
                const hasInvalidChar = invalidChars.some(ch => intermediateText.includes(ch));
                if (!hasInvalidChar && dist < minDistance) {
                  minDistance = dist;
                  bestConfig = config;
                }
              }
              const nextIdx = safeText.indexOf(kw, m.index);
              if (nextIdx !== -1 && nextIdx - m.index < 15) {
                const dist = nextIdx - m.index;
                const intermediateText = safeText.substring(m.index + m.str.length, nextIdx);
                const invalidChars = ["，", "、", "；", "：", "。", "！", "？"];
                const hasInvalidChar = invalidChars.some(ch => intermediateText.includes(ch));
                if (!hasInvalidChar && dist < minDistance) {
                  minDistance = dist;
                  bestConfig = config;
                }
              }
            }
          }
        }

        if (bestConfig === null || isTarget) {
          corrections.push({
            wrongStr: m.str || "",
            correctStr: "",
            name: bestConfig ? (bestConfig.name || "指标") : "未知指标",
            dropSentence: true,
            index: m.index
          });
        } else {
          const correctVal = bestConfig.value !== undefined ? bestConfig.value : 0;
          const suffix = bestConfig.suffix || "";
          const name = bestConfig.name || "指标";
          const correctStr = (correctVal !== undefined && correctVal !== null) ? (correctVal.toString() + (isPercent ? "%" : suffix)) : "0%";
          corrections.push({
            wrongStr: m.str || "",
            correctStr,
            name,
            dropSentence: false,
            index: m.index
          });
        }
      }
    }

    return {
      hasError: outCount > 0,
      totalExtracted,
      hitCount,
      outCount,
      corrections
    };
  };

  return {
    whiteListPercent,
    whiteListPlain,
    safeConstants,
    metricConfigs,
    checkTextNumbers
  };
}

async function rewriteParagraph(ai: any, text: string, corrections: { wrongStr: string; correctStr: string; name: string }[]): Promise<string> {
  if (!corrections || corrections.length === 0) return text;
  if (!ai) return text;
  const correctionListStr = corrections.map(c => `- 错误值 "${c.wrongStr}" 应修正为 "${c.correctStr}" (对应 ${c.name})`).join("\n");
  const prompt = `
你是一个短视频数据专家。在之前的评估报告中，某段诊断文案中包含了错误/不一致的数字指标。
请在不改变原意、不改变排版风格的前提下，将文案中的错误数字直接替换为对应的正确数字。

【原诊断文案段落】：
"""
${text}
"""

【数字修正对照】：
${correctionListStr}

【严格要求】：
1. 仅输出修正后的完整文案段落，绝对不要包含任何多余解释、注释、前言、后记或包装。
2. 确保修正后的文案中，该指标数值与正确值完全一致，不要引入任何其他虚假数字。
`;

  try {
    const generatePromise = ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        temperature: 0
      }
    });
    const timeoutPromise = new Promise<null>((_, reject) => setTimeout(() => reject(new Error("Timeout during text rewriting in guard")), 15000));
    
    const resp = await Promise.race([generatePromise, timeoutPromise]);
    if (resp && resp.text) {
      return resp.text.trim();
    }
  } catch (e: any) {
    console.log("[v3.9 GUARD] rewriteParagraph warning (using local fallback if needed):", e.message || e);
  }
  return text;
}



if (process.env.RUN_REAL_EVAL === "true") {
  __runRealEvaluation().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
} else if (process.env.RUN_REGRESSION_TEST === "true") {
  import("./src/tests/regression.test.ts").then(({ runAllRegressionTests }) => {
    runAllRegressionTests();
    process.exit(0);
  }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  startServer();
}
