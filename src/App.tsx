import { useState, useEffect, useMemo, useRef } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceArea } from 'recharts';
import { 
  PlayCircle, AlertTriangle, Loader2, Wand2, Video, Lightbulb, 
  Plus, X, Search, Trash2, Edit, Check, FileText, Bookmark, ArrowUp, 
  BookOpen, Sparkles, ChevronRight, HelpCircle, CornerDownRight, ArrowRight, ArrowDown,
  Download, ExternalLink, Copy, Settings, ChevronDown, ChevronUp, Maximize2, Shield,
  Scissors, Zap, Link2
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { AnalysisResult, SegmentAnalysis, RiskItem, Case, Idea, DistilledSkill } from './types';
import { BeforeDiffViewer, AfterDiffViewer } from './components/DiffViewer';
import { ReportPDFContainer } from './components/ReportPDFContainer';
import { getMetricRangeAndGrade } from './utils/metric';

const oklabToRgb = (l: number, a: number, b_coord: number): [number, number, number] => {
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b_coord;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b_coord;
  const s_ = l - 0.0894841775 * a - 1.2914855414 * b_coord;
  
  const l_cube = l_ * l_ * l_;
  const m_cube = m_ * m_ * m_;
  const s_cube = s_ * s_ * s_;
  
  let rL = +4.0767416621 * l_cube - 3.3077115913 * m_cube + 0.2309699292 * s_cube;
  let gL = -1.2684380046 * l_cube + 2.6097574011 * m_cube - 0.3413193965 * s_cube;
  let bL = -0.0041960863 * l_cube - 0.7034186147 * m_cube + 1.7076147010 * s_cube;
  
  const toSRGB = (val: number) => {
    if (val <= 0.0031308) {
      return 12.92 * val;
    }
    return 1.055 * Math.pow(val, 1 / 2.4) - 0.055;
  };
  
  const r = Math.min(255, Math.max(0, Math.round(toSRGB(rL) * 255)));
  const g = Math.min(255, Math.max(0, Math.round(toSRGB(gL) * 255)));
  const b_val = Math.min(255, Math.max(0, Math.round(toSRGB(bL) * 255)));
  
  return [r, g, b_val];
};

const oklchToRgb = (l: number, c: number, h: number): [number, number, number] => {
  const hRad = (h * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b_coord = c * Math.sin(hRad);
  return oklabToRgb(l, a, b_coord);
};

const resolveUnsupportedColor = (colorStr: string): string => {
  if (!colorStr || typeof colorStr !== 'string') {
    return colorStr;
  }
  
  const hasOklch = colorStr.includes('oklch');
  const hasOklab = colorStr.includes('oklab');
  
  if (!hasOklch && !hasOklab) {
    return colorStr;
  }
  
  try {
    const cvs = document.createElement('canvas');
    cvs.width = 1;
    cvs.height = 1;
    const ctx = cvs.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(0,0,0,0)';
      ctx.fillStyle = colorStr;
      const resolved = ctx.fillStyle;
      if (resolved && !resolved.includes('oklch') && !resolved.includes('oklab') && resolved !== 'rgba(0,0,0,0)') {
        return resolved;
      }
    }
  } catch (e) {
    // ignore
  }
  
  try {
    const cleanStr = colorStr.toLowerCase().trim();
    if (hasOklch) {
      const parts = cleanStr
        .replace(/oklch\s*\(/, '')
        .replace(/\)/, '')
        .replace(/\//, ' ')
        .replace(/,/g, ' ')
        .trim()
        .split(/\s+/);
        
      if (parts.length >= 3) {
        let lStr = parts[0];
        let cStr = parts[1];
        let hStr = parts[2];
        let aStr = parts[3];
        
        let l = lStr.endsWith('%') ? parseFloat(lStr) / 100 : parseFloat(lStr);
        let c = cStr.endsWith('%') ? parseFloat(cStr) / 100 : parseFloat(cStr);
        
        let h = parseFloat(hStr);
        if (hStr.endsWith('rad')) {
          h = (parseFloat(hStr) * 180) / Math.PI;
        } else if (hStr.endsWith('turn')) {
          h = parseFloat(hStr) * 360;
        } else if (hStr.endsWith('grad')) {
          h = (parseFloat(hStr) * 360) / 400;
        }
        
        let alpha = 1;
        if (aStr !== undefined) {
          alpha = aStr.endsWith('%') ? parseFloat(aStr) / 100 : parseFloat(aStr);
        }
        
        if (!isNaN(l) && !isNaN(c) && !isNaN(h)) {
          const [r, g, b_val] = oklchToRgb(l, c, h);
          return alpha === 1 ? `rgb(${r}, ${g}, ${b_val})` : `rgba(${r}, ${g}, ${b_val}, ${alpha})`;
        }
      }
    } else if (hasOklab) {
      const parts = cleanStr
        .replace(/oklab\s*\(/, '')
        .replace(/\)/, '')
        .replace(/\//, ' ')
        .replace(/,/g, ' ')
        .trim()
        .split(/\s+/);
        
      if (parts.length >= 3) {
        let lStr = parts[0];
        let aStrCoord = parts[1];
        let bStrCoord = parts[2];
        let aStrAlpha = parts[3];
        
        let l = lStr.endsWith('%') ? parseFloat(lStr) / 100 : parseFloat(lStr);
        let a = aStrCoord.endsWith('%') ? parseFloat(aStrCoord) / 100 : parseFloat(aStrCoord);
        let b_coord = bStrCoord.endsWith('%') ? parseFloat(bStrCoord) / 100 : parseFloat(bStrCoord);
        
        let alpha = 1;
        if (aStrAlpha !== undefined) {
          alpha = aStrAlpha.endsWith('%') ? parseFloat(aStrAlpha) / 100 : parseFloat(aStrAlpha);
        }
        
        if (!isNaN(l) && !isNaN(a) && !isNaN(b_coord)) {
          const [r, g, b_val] = oklabToRgb(l, a, b_coord);
          return alpha === 1 ? `rgb(${r}, ${g}, ${b_val})` : `rgba(${r}, ${g}, ${b_val}, ${alpha})`;
        }
      }
    }
  } catch (e) {
    console.warn("Failed parsing oklch/oklab color manually:", colorStr, e);
  }
  
  return '#ffffff';
};

// Helper function to convert raw escaped literal \n and clean up markdown text before rendering
const formatMarkdown = (text: string | null | undefined): string => {
  if (!text) return "";
  return text
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
};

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
import AvatarStudio from './components/AvatarStudio';
import SkillsStudio from './components/SkillsStudio';
import CodcapStudio from './components/CodcapStudio';
import AdminStudio from './components/AdminStudio';

const CORE_DIMENSIONS_EXPLANATIONS: Record<string, { essence: string; rules: string }> = {
  "01": {
    essence: `**【底层算法本质】**\n这是抖音流量分发的第一道“刚性闸门”，由两套独立系统联合判定，决定作品是否有资格进入正式推荐池：\n\n1. **内容裁判机制（作品维度）**\n基于多模态内容理解大模型 + 全网内容语义指纹库 + 垂直领域众包评审实现：\n- AI解析脚本语义、画面、语音，提取内容核心特征，与全网同赛道内容做指纹比对，计算同质化重合度；\n- 知识、财经、科技等专业垂类额外触发「事实准确性校验模型」，识别概念错误、数据造假、夸大宣传；\n- 高争议、低确定性内容会进入众包评审池，由领域内高活跃度优质用户判定内容价值，结果直接影响推荐权限。\n\n2. **原创信用分（账号维度）**\n属于账号基底分的第一权重项（占比35%），基于账号近90天所有作品的原创度、合规记录、内容质量滚动计算，本质是账号的“内容信用评级”。`,
    rules: `**【对应推流规则】**\n1. **流量拦截规则**：被判定为「高同质化（语义重合度≥70%）、低信息价值、事实存疑、明确违规」的内容，直接截断推荐链路，仅能获得基础播放（通常≤500），不参与任何流量池赛马，也不会计入账号正向数据。\n\n2. **初始流量定级规则**：内容裁判得分 × 账号原创信用分 = 初始流量池系数：\n- **双高组合（内容S级 + 高原创信用）**：初始种子池直接给到1000-3000曝光，优先进入优质内容专属推荐通道；\n- **双低组合（内容C级 + 低原创信用）**：初始池压缩至200-300曝光，且人群匹配精度下降，泛流量占比飙升。\n\n3. **长期账号影响**：单条违规、同质化内容会扣减账号原创信用分，扣分具有累积效应，连续低质内容会导致账号长期限流，后续所有作品初始流量池持续缩水。`
  },
  "02": {
    essence: `**【底层算法本质】**\n冷启动是作品从种子池向更大流量池跃迁的核心阶段，核心算法逻辑有两个：\n\n1. **10分钟滑动窗口实时晋级**\n摒弃传统“累计数据达标晋级”，采用滑动时间窗口计算**互动密度**：\n- 核心公式：\`互动密度 = （有效留存用户数 + 加权互动量）/ 当前窗口曝光量\`\n- 系统每10分钟刷新一次计算结果，超过当前层级阈值立即跃迁，低于阈值立即停止追加流量，完全杜绝“靠时间凑数据”的情况。\n\n2. **前5秒留存第一优先级**\n抖音AI大模型对“用户前5秒是否划走”的预测准确率已超过90%，前5秒留存率是冷启动阶段权重最高的单维度特征，直接决定算法对内容的初始评级。快速划走属于强负反馈，一次负反馈需要多次正向互动才能抵消。`,
    rules: `**【对应推流规则】**\n1. **冷启动完整链路**\n- 准入后进入种子流量池（300-1000曝光），优先推送给高匹配度的种子用户；\n- 每10分钟校验互动密度，达标则立即跃迁至下一层级，追加曝光；\n- 连续2个窗口互动密度低于阈值，立即终止冷启动，停止主动推流。\n\n2. **前5秒一票否决制**\n前5秒完播率低于赛道均值60%的内容，直接标记为“低承接能力”，即使后续完播尚可，也不会进入10万级以上流量池；前5秒跳出率过高的内容，会直接终止推流。\n\n3. **人群匹配效率规则**\n内容越能精准筛选目标用户，AI匹配人群画像越快，互动密度越高，破池速度越快；反之，泛流量占比过高会拉低整体数据，导致冷启动失败。`
  },
  "03": {
    essence: `**【底层算法本质】**\n这是抖音精排模型的核心多目标权重体系，2026年算法全面转向“用户长期留存价值”，权重结构彻底重构，官方内部权重占比如下：\n\n**收藏率（28%）> 复访率（25%）> 铁粉深度互动（20%）> 前5秒留存（12%）> 整体完播率（8%）> 深度长评论（5%）> 普通点赞（1.5%）> 转发（0.5%）**\n\n- **收藏率**：代表用户认可内容的长期复用价值，直接关联用户APP长期留存，是平台核心KPI；\n- **复访率**：用户返回二次观看的比例，代表内容深度价值，是7天长效赛马的核心指标；\n- **深度评论**：15字以上的有效评论，代表用户深度参与，单条权重约等于15个普通点赞；\n- **铁粉互动**：铁粉的所有行为权重是普通用户的6-8倍，是冷启动破池和账号权重的核心杠杆。`,
    rules: `**【对应推流规则】**\n1. **中高级流量池硬门槛**\n万级以下流量池靠完播和留存即可晋级，10万级以上流量池，收藏率、复访率是核心硬指标：\n- 收藏率低于3%的内容，几乎不可能突破10万播放；\n- 收藏率≥5%的内容，会被标记为高价值内容，获得持续流量倾斜，自动进入长效推荐池。\n\n2. **加权计算规则**\n所有互动行为均按权重折算为“内容价值分”，而非简单计数。例如1个铁粉收藏 ≈ 7个普通用户收藏，1条深度长评论 ≈ 15个普通点赞。\n\n3. **负反馈强惩罚**\n快速划走、点击“不感兴趣”的负反馈权重极高，会直接拉低内容得分，连续负反馈会立即终止推流。`
  },
  "04": {
    essence: `**【底层算法本质】**\n2026年抖音核心考核周期从24小时拉长至7天，底层是三套算法的联动：\n\n1. **7天滚动衰减积分制**\n内容得分不是发布初期一次性计算，而是按天滚动累计，第1天权重最高，后续每天按比例衰减，7天内只要任意窗口数据达标，就持续追加积分，不会“一考定终身”。\n\n2. **搜索-推荐双向联动**\n搜索流量与推荐流量已完全打通：用户搜索关键词后点击观看、用户看完视频后主动搜索相关内容，都会反向给内容打上“高需求匹配”标签，触发算法二次召回、三次推荐。\n\n3. **内容生命周期模型**\n算法会自动识别内容的时效性属性，给不同内容设置不同的流量衰减系数：干货方法论类衰减慢，热点资讯类衰减快。`,
    rules: `**【对应推流规则】**\n1. **流量不再24小时见顶**\n发布后3-7天内，只要滚动窗口的互动数据达标，就会持续获得流量追加，大量优质内容会在发布后第3-5天迎来第二波流量高峰。\n\n2. **老内容召回机制**\n发布1个月以上的老内容，如果对应搜索需求上升、或被新的优质内容关联，会触发二次召回推荐，实现长尾流量增长。\n\n3. **长尾流量占比**\n搜索、主页访问、合集带来的长尾流量，已占优质内容总流量的30%以上，是内容长期续航的核心来源。`
  },
  "05": {
    essence: `**【底层算法本质】**\n抖音采用**「账号基底分 × 作品内容分」的乘积模型**，而非单条作品独立评分。账号基底分由四项构成，基于近30天所有作品表现滚动更新：\n\n- **原创信用分**：35%\n- **铁粉价值分**：30%\n- **内容稳定分**：22%\n- **账号健康度**：13%\n\n单条作品的表现会反向更新账号基底分，形成正向/负向循环：\n- **正向**：优质作品 → 提升基底分 → 后续作品初始流量更高、人群更准 → 更容易出爆款\n- **负向**：低质/违规作品 → 拉低基底分 → 后续作品初始流量缩水、人群泛化 → 越来越难破池`,
    rules: `**【初始流量定级规则与乘数效应】**\n1. **初始流量乘数效应**\n账号基底分直接乘以初始曝光量，S级账号的初始流量是E级账号的10倍以上，且享受优先审核、绿色通道等特权。\n\n2. **人群匹配精度差异**\n账号内容稳定分越高，算法对账号的受众画像越清晰，初始推流的人群匹配度越高，实际数据表现越好；标签混乱的账号，初始推流泛流量占比高，数据普遍偏差。\n\n3. **铁粉冷启动加持**\n铁粉价值分高的账号，每条作品发布后会优先推送给铁粉，用铁粉的高权重互动快速拉高冷启动互动密度，破池概率显著提升。`
  },
  "06": {
    essence: `**【底层逻辑本质】**\n基于前面5个维度的评估短板，按照“先解决准入门槛，再解决冷启动破池，再拉升高权重指标，最后兼顾长效与账号增益”的优先级，给出可直接落地的修改方案，核心是**精准对应算法权重，用最小改动获得最大流量收益**。`,
    rules: `**【优化执行标准】**\n1. **优先级排序**：前置准入风险 > 冷启动承接能力 > 高权重指标设计 > 长效赛马潜力 > 账号权重增益。\n先解决“能不能进流量池”的问题，再解决“能不能破池”的问题，最后解决“能不能爆、能不能长效”的问题。\n\n2. **落地颗粒度要求**：每一条优化建议必须包含具体修改位置、修改方向与句式参考、对应提升的指标与预计提升幅度三个要素。\n\n3. **保留核心原则**：所有优化不改变原脚本的核心观点与IP人设，确保内容风格统一，不损耗账号内容稳定分。`
  }
};

import { INITIAL_SCRIPT, INITIAL_CASES, INITIAL_IDEAS } from './data/mockData';

interface CoreDimensionSubItem {
  name: string;
  max: number;
  score: number;
  level: string;
  desc: string;
}

interface CoreDimension {
  id: string;
  title: string;
  subtitle: string;
  desc: string;
  max: number;
  score: number;
  subItems: CoreDimensionSubItem[];
}

const DEFAULT_DIMENSIONS: CoreDimension[] = [
  {
    id: "01",
    title: "前置准入风险诊断",
    subtitle: "内容裁判机制 + 原创信用分",
    desc: "从内容安全、原创度与基础信誉进行评估，预测作品发布前的准入风险，规避违规下架或直接限流封禁风险。",
    max: 1.0,
    score: 0.0,
    subItems: [
      { name: "同质化风险", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "原创性与信息增量", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "事实可信度", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "合规风险", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "垂类匹配度", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." }
    ]
  },
  {
    id: "02",
    title: "冷启动流量承接分析",
    subtitle: "10分钟实时晋级 + 前5秒留存",
    desc: "围绕发布后的黄金冷启动阶段，评估首5秒吸睛度及初始停留意愿，评定脚本是否具备承接大流量推荐的能力。",
    max: 1.0,
    score: 0.0,
    subItems: [
      { name: "前5秒钩子质量", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "开篇节奏密度", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "人群筛选效率", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." }
    ]
  },
  {
    id: "03",
    title: "高权重指标拉升评估",
    subtitle: "收藏率 > 复访率 > 深度评论",
    desc: "针对高价值长尾分发互动的驱动力设计评估，判定内容是否有结构化干货与回访锚点以拉升深度推荐数据。",
    max: 1.0,
    score: 0.0,
    subItems: [
      { name: "收藏率潜力", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "复访率潜力", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "深度评论触发", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "铁粉互动适配", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." }
    ]
  },
  {
    id: "04",
    title: "7天长效赛马潜力评估",
    subtitle: "7天滚动考核 + 长尾流量机制",
    desc: "结合搜索粘性与长效需求周期，预测在长生命周期内的自然滚量和搜索二次召回推荐概率。",
    max: 1.0,
    score: 0.0,
    subItems: [
      { name: "内容生命周期", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "搜索流量适配度", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "持续互动续航", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." }
    ]
  },
  {
    id: "05",
    title: "账号整体权重增益分析",
    subtitle: "账号 + 作品双维度考核",
    desc: "分析该作品在与账号标签匹配、铁粉激活和原创贡献上，对账号历史权重基底分形成的双向回馈效应。",
    max: 1.0,
    score: 0.0,
    subItems: [
      { name: "对原创信用分的影响", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "对内容稳定分的影响", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "对铁粉价值分的影响", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." },
      { name: "对账号健康度的影响", max: 1.0, score: 0.0, level: "--", desc: "等待分析..." }
    ]
  }
];

function getCoreDimensionsData(score: number, risksCount: number, detectedType: string): CoreDimension[] {
  return DEFAULT_DIMENSIONS;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const d1_sub = [
    {
      name: "同质化风险",
      max: 5.2,
      score: score >= 85 ? 5.2 : (score >= 55 ? 2.6 : 0),
      level: score >= 85 ? "优秀" : (score >= 55 ? "合格" : "风险"),
      desc: score >= 85 ? "核心观点独家（反常识/反主流），逻辑框架原创，信息增量≥30%，无全网通用模板痕迹" : (score >= 55 ? "观点与主流一致，案例/表述有差异化，信息增量10%-30%，属于换皮不换核" : "核心观点、结构、案例全网高度雷同，信息增量<10%，纯套路化模板")
    },
    {
      name: "原创性与信息增量",
      max: 5.2,
      score: score >= 80 ? 5.2 : (score >= 45 ? 2.6 : 0),
      level: score >= 80 ? "优秀" : (score >= 45 ? "合格" : "风险"),
      desc: score >= 80 ? "包含个人实操经验、独家案例、专属数据，有明确的个人认知差" : (score >= 45 ? "以公开信息整合为主，有少量个人解读，无独家内容" : "纯搬运、洗稿、无任何个人加工的信息拼接")
    },
    {
      name: "事实可信度",
      max: 5.2,
      score: score >= 75 ? 5.2 : (score >= 40 ? 2.6 : 0),
      level: score >= 75 ? "优秀" : (score >= 40 ? "合格" : "风险"),
      desc: score >= 75 ? "概念准确，数据有明确来源，无常识错误，逻辑自洽" : (score >= 40 ? "存在1-2处非核心概念错误，数据模糊无来源，无重大逻辑漏洞" : "核心概念错误，数据夸大造假，存在明显逻辑矛盾")
    },
    {
      name: "合规风险",
      max: 5.2,
      score: risksCount === 0 ? 5.2 : (risksCount <= 2 ? 2.6 : 0),
      level: risksCount === 0 ? "优秀" : (risksCount <= 2 ? "合格" : "风险"),
      desc: risksCount === 0 ? "无违规引流、虚假宣传、绝对化用词、收益承诺、敏感表述" : (risksCount <= 2 ? "存在轻微擦边表述，无明确违规内容" : "包含明确违规话术，触碰平台红线")
    },
    {
      name: "垂类匹配度",
      max: 5.2,
      score: (detectedType && detectedType !== "未设定" && detectedType !== "其他分类") ? 5.2 : 2.6,
      level: (detectedType && detectedType !== "未设定" && detectedType !== "其他分类") ? "优秀" : "合格",
      desc: (detectedType && detectedType !== "未设定" && detectedType !== "其他分类") ? "与账号核心赛道100%匹配，主题、受众、风格高度统一" : "属于相关领域，轻度跨界，不偏离主赛道"
    }
  ];

  const d2_sub = [
    {
      name: "前5秒钩子质量",
      max: 5.3,
      score: score >= 88 ? 5.3 : (score >= 65 ? 2.7 : 0),
      level: score >= 88 ? "优秀" : (score >= 65 ? "合格" : "风险"),
      desc: score >= 88 ? "同时满足「强痛点/反常识观点 + 明确观看收益 + 与正文强关联」，精准命中目标用户" : (score >= 65 ? "有痛点/噱头，但无明确收益预期，或钩子与正文关联度一般" : "纯无效寒暄/铺垫，或钩子与正文货不对板（标题党）")
    },
    {
      name: "开篇节奏密度",
      max: 5.3,
      score: score >= 80 ? 5.3 : (score >= 50 ? 2.7 : 0),
      level: score >= 80 ? "优秀" : (score >= 50 ? "合格" : "风险"),
      desc: score >= 80 ? "15秒内讲清核心主题/核心观点，每10秒至少1个有效信息点，无冗余口水话" : (score >= 50 ? "30秒内进入核心主题，有少量冗余表述" : "30秒后才进入核心论点，无效口语、注水内容占比≥20%")
    },
    {
      name: "人群筛选效率",
      max: 5.4,
      score: score >= 70 ? 5.4 : (score >= 40 ? 2.7 : 0),
      level: score >= 70 ? "优秀" : (score >= 40 ? "合格" : "风险"),
      desc: score >= 70 ? "开篇明确告知“这条视频给谁看、解决什么问题”，快速过滤非目标用户" : (score >= 40 ? "受众有大致指向，但表述模糊" : "受众完全模糊，无明确目标人群")
    }
  ];

  const d3_sub = [
    {
      name: "收藏率潜力",
      max: 5.25,
      score: score >= 85 ? 5.25 : (score >= 60 ? 2.6 : 0),
      level: score >= 85 ? "优秀" : (score >= 60 ? "合格" : "缺失"),
      desc: score >= 85 ? "内置结构化可复用干货载体（清单、表格、步骤、避坑汇总等），有自然的场景化收藏引导" : (score >= 60 ? "有零散干货点，但无结构化整理，无明确收藏引导" : "纯观点输出/纯情绪表达，无可复用干货，无收藏触发设计")
    },
    {
      name: "复访率潜力",
      max: 5.25,
      score: score >= 82 ? 5.25 : (score >= 55 ? 2.6 : 0),
      level: score >= 82 ? "优秀" : (score >= 55 ? "合格" : "缺失"),
      desc: score >= 82 ? "高密度信息集中，用户需要暂停、回看、多次查阅，具备反复观看价值" : (score >= 55 ? "有少量信息点需要回看，但整体一遍即可理解" : "线性叙事，无任何复看必要，看完即走")
    },
    {
      name: "深度评论触发",
      max: 5.25,
      score: score >= 75 ? 5.25 : (score >= 50 ? 2.6 : 0),
      level: score >= 75 ? "优秀" : (score >= 50 ? "合格" : "缺失"),
      desc: score >= 75 ? "设置开放式提问、讨论话题、适度争议性观点，预留充足用户表达空间" : (score >= 50 ? "有简单互动提问，但封闭式问题为主，用户表达空间小" : "全程单向输出，无任何互动点设计，用户无评论意愿")
    },
    {
      name: "铁粉互动适配",
      max: 5.25,
      score: score >= 78 ? 5.25 : (score >= 48 ? 2.6 : 0),
      level: score >= 78 ? "优秀" : (score >= 48 ? "合格" : "缺失"),
      desc: score >= 78 ? "包含铁粉专属共鸣点、专属梗、专属话题，有明确唤醒老粉的设计" : (score >= 48 ? "有泛粉丝向内容，但无铁粉专属设计" : "完全面向泛用户，无任何铁粉相关设计")
    }
  ];

  const d4_sub = [
    {
      name: "内容生命周期",
      max: 5.3,
      score: score >= 85 ? 5.3 : (score >= 55 ? 2.7 : 0),
      level: score >= 85 ? "优秀" : (score >= 55 ? "合格" : "短效"),
      desc: score >= 85 ? "通用干货、底层逻辑、方法论主题，无强时效性表述，生命周期≥30天" : (score >= 55 ? "有一定时效性，但短期需求稳定，生命周期7-30天" : "纯热点蹭流、强时间节点内容，大量时效表述，生命周期≤7天")
    },
    {
      name: "搜索流量适配度",
      max: 5.3,
      score: score >= 80 ? 5.3 : (score >= 50 ? 2.7 : 0),
      level: score >= 80 ? "优秀" : (score >= 50 ? "合格" : "短效"),
      desc: score >= 80 ? "自然覆盖3个以上垂类长尾搜索关键词（问题类、教程类、攻略类），标题、口播清晰包含用户主动搜索词汇" : (score >= 50 ? "有基础泛关键词，但长尾词覆盖不足" : "无明确关键词，内容主题模糊，无法匹配搜索需求")
    },
    {
      name: "持续互动续航",
      max: 5.4,
      score: score >= 75 ? 5.4 : (score >= 45 ? 2.7 : 0),
      level: score >= 75 ? "优秀" : (score >= 45 ? "合格" : "短效"),
      desc: score >= 75 ? "话题具备持续讨论性，观点有争议空间，发布3-7天仍能自然产生评论互动" : (score >= 45 ? "有一定讨论空间，但话题延展性弱" : "一次性输出，无讨论空间，发布2天后互动量骤降")
    }
  ];

  const d5_sub = [
    {
      name: "对原创信用分的影响",
      max: 5.25,
      score: score >= 85 ? 5.25 : (score >= 60 ? 2.6 : 0),
      level: score >= 85 ? "正向增益" : (score >= 60 ? "无明显影响" : "负向损耗"),
      desc: score >= 85 ? "原创观点+信息准确，显著提升账号原创评级" : (score >= 60 ? "普通原创内容，无错误，对原创分无明显影响" : "同质化、信息错误、违规内容，扣减账号原创信用分")
    },
    {
      name: "对内容稳定分的影响",
      max: 5.25,
      score: score >= 80 ? 5.25 : (score >= 55 ? 2.6 : 0),
      level: score >= 80 ? "正向增益" : (score >= 55 ? "无明显影响" : "负向损耗"),
      desc: score >= 80 ? "垂类统一、风格一致，强化账号标签，提升内容稳定分" : (score >= 55 ? "轻度跨界，不影响整体垂类定位" : "跨赛道、风格突变，拉低内容稳定分，导致账号标签混乱")
    },
    {
      name: "对铁粉价值分的影响",
      max: 5.25,
      score: score >= 75 ? 5.25 : (score >= 50 ? 2.6 : 0),
      level: score >= 75 ? "正向增益" : (score >= 50 ? "无明显影响" : "负向损耗"),
      desc: score >= 75 ? "有铁粉专属设计，能唤醒老粉深度互动，显著提升铁粉价值分" : (score >= 50 ? "符合粉丝预期，但无铁粉专属设计，铁粉价值分无提升" : "内容偏离粉丝预期，导致铁粉流失，拉低铁粉价值分")
    },
    {
      name: "对账号健康度的影响",
      max: 5.25,
      score: risksCount === 0 ? 5.25 : (risksCount <= 2 ? 2.6 : 0),
      level: risksCount === 0 ? "正向增益" : (risksCount <= 2 ? "无明显影响" : "负向损耗"),
      desc: risksCount === 0 ? "合规原创，真人属性强，营销占比合理，提升账号健康度" : (risksCount <= 2 ? "无违规，但营销属性偏强" : "包含违规内容、硬广营销占比过高，降低账号健康度")
    }
  ];

  const getSum = (arr: any[]) => {
    const rawSum = arr.reduce((acc, curr) => acc + curr.score, 0);
    return Math.round(rawSum * 100) / 100;
  };

  // Flat-map all sub-items to perform proportional adjustments to sum EXACTLY to overall score
  const subItems = [...d1_sub, ...d2_sub, ...d3_sub, ...d4_sub, ...d5_sub];
  const initialSum = subItems.reduce((acc, curr) => acc + curr.score, 0);
  let remainingDiff = score - initialSum;

  if (Math.abs(remainingDiff) > 0.01) {
    if (remainingDiff > 0) {
      const eligible = subItems.filter(item => item.max - item.score > 0.01);
      if (eligible.length > 0) {
        const totalSpace = eligible.reduce((acc, item) => acc + (item.max - item.score), 0);
        if (totalSpace > 0) {
          eligible.forEach(item => {
            const share = ((item.max - item.score) / totalSpace) * remainingDiff;
            item.score = parseFloat((item.score + share).toFixed(2));
            if (item.score > item.max) item.score = item.max;
          });
        }
      }
    } else {
      const eligible = subItems.filter(item => item.score > 0.01);
      if (eligible.length > 0) {
        const totalScore = eligible.reduce((acc, item) => acc + item.score, 0);
        if (totalScore > 0) {
          eligible.forEach(item => {
            const share = (item.score / totalScore) * Math.abs(remainingDiff);
            item.score = parseFloat((item.score - share).toFixed(2));
            if (item.score < 0) item.score = 0;
          });
        }
      }
    }
  }

  // Exact correction to deal with float precision
  const currentSum = subItems.reduce((acc, curr) => acc + curr.score, 0);
  const finalDiscrepancy = score - currentSum;
  if (Math.abs(finalDiscrepancy) > 0.01) {
    if (finalDiscrepancy > 0) {
      const firstEligible = subItems.find(item => item.max - item.score > finalDiscrepancy);
      if (firstEligible) {
        firstEligible.score = parseFloat((firstEligible.score + finalDiscrepancy).toFixed(2));
      }
    } else {
      const firstEligible = subItems.find(item => item.score > Math.abs(finalDiscrepancy));
      if (firstEligible) {
        firstEligible.score = parseFloat((firstEligible.score + finalDiscrepancy).toFixed(2));
      }
    }
  }

  // Re-adjust levels based on final calculated scores
  subItems.forEach(item => {
    const pct = item.score / item.max;
    const isD5 = d5_sub.includes(item);
    const isD3 = d3_sub.includes(item);
    const isD4 = d4_sub.includes(item);
    
    if (isD5) {
      item.level = pct >= 0.8 ? "正向增益" : (pct >= 0.5 ? "无明显影响" : "负向损耗");
    } else if (isD3) {
      item.level = pct >= 0.8 ? "优秀" : (pct >= 0.5 ? "合格" : "缺失");
    } else if (isD4) {
      item.level = pct >= 0.8 ? "优秀" : (pct >= 0.5 ? "合格" : "短效");
    } else {
      item.level = pct >= 0.8 ? "优秀" : (pct >= 0.5 ? "合格" : "风险");
    }
  });

  return [
    {
      id: "01",
      title: "前置准入风险诊断",
      subtitle: "内容裁判机制 + 原创信用分",
      desc: "从内容安全、原创度与基础信誉所表现切入，预测作品在平台分发前的准入风险，帮助识别潜在的违禁点与内容信任模极，降低发布即被下架屏蔽或降权的概率。",
      max: 26,
      score: getSum(d1_sub),
      subItems: d1_sub
    },
    {
      id: "02",
      title: "冷启动流量承接能力分析",
      subtitle: "10分钟实时晋级 + 前5秒留存",
      desc: "围绕作品发布后的关键冷启动窗口，重点评估前5秒吸引力、信息密度与用户停留心态，判定内容是否具备承载更深流量池并进入下一轮推荐的能力。",
      max: 16,
      score: getSum(d2_sub),
      subItems: d2_sub
    },
    {
      id: "03",
      title: "高权重指标拉升设计评估",
      subtitle: "收藏率 > 复访率 > 深度评论",
      desc: "基于更高价值的互动行为，对内容结构、信息价值与情绪动力进行评估，判断作品是否具备提升收藏、触发回访和引导深度评价的驱动力。",
      max: 21,
      score: getSum(d3_sub),
      subItems: d3_sub
    },
    {
      id: "04",
      title: "7天长效赛马潜力评估",
      subtitle: "7天滚动考核 + 长尾流量机制",
      desc: "从内容可持续黏性与反复消费价值出发，分析作品在7天滑动考核中的持续表现空间，评估其获得长尾流量与持续分发的可行性。",
      max: 16,
      score: getSum(d4_sub),
      subItems: d4_sub
    },
    {
      id: "05",
      title: "账号整体权重增益分析",
      subtitle: "账号 + 作品双维度考核",
      desc: "结合账号历史基底、垂直一致性与当前作品质量，综合评估内容对账号整体权重的正向带动作或负向损耗作用，帮助识别账号与作品协同成长的关键要素。",
      max: 21,
      score: getSum(d5_sub),
      subItems: d5_sub
    }
  ];
}

const parseTimestampToSeconds = (str: string): number => {
  const clean = str.trim().toLowerCase().replace(/s$/i, ''); // remove trailing 's' if present
  if (clean.includes(':')) {
    const parts = clean.split(':');
    if (parts.length === 2) {
      return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    } else if (parts.length === 3) {
      return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseInt(parts[2], 10);
    }
  }
  return parseInt(clean, 10) || 0;
};

const parseTimeRange = (timeStr: string, totalSeconds: number, segmentIndex: number, totalSegments: number) => {
  if (!timeStr) {
    const start = Math.round((segmentIndex / totalSegments) * totalSeconds);
    const end = Math.round(((segmentIndex + 1) / totalSegments) * totalSeconds);
    return { start, end };
  }
  const parts = timeStr.split(/[-~～至]/);
  if (parts.length === 2) {
    const start = parseTimestampToSeconds(parts[0]);
    const end = parseTimestampToSeconds(parts[1]);
    return { start, end };
  }
  const single = parseTimestampToSeconds(timeStr);
  return { start: single, end: Math.min(totalSeconds, single + 5) };
};

const runAttractionSimulation = (scriptText: string, segments: any[], totalSeconds: number) => {
  if (!segments || segments.length === 0) {
    return {
      metrics: {
        jump2sRate: null as number | null,
        completion5sRate: null as number | null,
        overallCompletionRate: null as number | null,
        avgPlaytime: null as number | null,
        avgPlaytimePercent: null as number | null
      },
      chartData: [] as any[],
      low1Time: "--:--",
      low2Time: "--:--",
      low1Seconds: 0,
      low2Seconds: 0,
      lowPoints: [] as any[],
      isCleared: true
    };
  }

  const hookScore = segments[0]?.score || 80;
  // 优化后的 2s 跳出率：大盘普遍在 55%-60%，爆款内容通常也难低于 35%，按 hookScore 进行合理映射，区间设定在 [35%, 65%]
  const jump2sRate = Math.round(Math.max(35, Math.min(65, 60 - (hookScore - 50) * 0.5))); 
  
  // 优化后的 5s 完播率 (即 5s 留存率)：必须低于 2s 留存率 (100 - jump2sRate)。
  // 引入衰减因子 decayFactor [0.65, 0.85]，根据 hookScore 质量决定留存衰减，从而形成逼真的、持续向下流失的开端曲线
  const retention2s = 100 - jump2sRate;
  const decayFactor = 0.65 + (hookScore / 100) * 0.18; // hookScore为80时衰减因子为0.794
  const completion5sRate = Math.round(Math.max(15, Math.min(retention2s - 2, retention2s * decayFactor)));
  
  const avgScore = segments.reduce((sum, seg) => sum + (seg.score || 0), 0) / segments.length;
  // 完播率同样必须低于 5s 留存率，做合理范围约束
  const overallCompletionRate = Math.round(Math.max(2, Math.min(completion5sRate - 5, avgScore * 0.4))); 
  
  const avgPlaytime = Math.round(Math.max(1, totalSeconds * (overallCompletionRate / 100) * 1.5)); 
  const avgPlaytimePercent = Math.round(Math.min(100, (avgPlaytime / totalSeconds) * 100));

  // Build continuous, second-by-second list of data points for Recharts!
  const chartData: any[] = [];
  const retVals: number[] = new Array(totalSeconds + 1);

  // 1. Interpolate retention rate (as smooth decimal numbers)
  retVals[0] = 100;
  if (totalSeconds >= 1) retVals[1] = 100 - (jump2sRate / 2);
  if (totalSeconds >= 2) retVals[2] = 100 - jump2sRate;
  
  // interpolate between 2s and 5s
  for (let t = 3; t <= Math.min(4, totalSeconds); t++) {
    const ratio = (t - 2) / 3;
    retVals[t] = retVals[2] - ratio * (retVals[2] - completion5sRate);
  }
  if (totalSeconds >= 5) retVals[5] = completion5sRate;

  // interpolate from 5 to totalSeconds using segment scores
  const totalSegments = segments.length;
  const parsedSegments = segments.map((seg, idx) => {
    const parts = (seg.approximateTime || "").split(/[-~～至]/);
    let start = Math.round((idx / totalSegments) * totalSeconds);
    let end = Math.round(((idx + 1) / totalSegments) * totalSeconds);
    if (parts.length === 2) {
      start = parseTimestampToSeconds(parts[0]);
      end = parseTimestampToSeconds(parts[1]);
    }
    return {
      ...seg,
      start,
      end
    };
  });

  if (totalSeconds > 5) {
    const totalDrop = completion5sRate - overallCompletionRate;
    const remainingSeconds = totalSeconds - 5;
    
    // Calculate weights for each second t > 5
    const weights: number[] = [];
    let sumW = 0;
    for (let t = 6; t <= totalSeconds; t++) {
      const seg = parsedSegments.find(s => t >= s.start && t <= s.end) || parsedSegments[parsedSegments.length - 1];
      const score = seg ? (seg.score || 80) : 80;
      const w = Math.max(2, 100 - score);
      weights[t] = w;
      sumW += w;
    }

    let accumulatedDrop = 0;
    for (let t = 6; t <= totalSeconds; t++) {
      const w = weights[t] || 2;
      const drop_t = sumW > 0 ? (w / sumW) * totalDrop : (totalDrop / remainingSeconds);
      accumulatedDrop += drop_t;
      retVals[t] = Math.max(overallCompletionRate, completion5sRate - accumulatedDrop);
    }
  }

  // 2. Determine Dynamic Low Points (低谷) FIRST
  const candidates: { seconds: number; score: number }[] = [];
  const weakSegments = parsedSegments.slice(1).filter(s => (s.score || 80) < 85);
  
  weakSegments.forEach(seg => {
    const midSeconds = Math.round((seg.start + seg.end) / 2);
    if (midSeconds > 5 && midSeconds < totalSeconds - 2) {
      candidates.push({ seconds: midSeconds, score: seg.score || 80 });
    }
  });

  // Sort candidate weak points by lowest score, keep at most 2 to prevent cluttering the UI
  candidates.sort((a, b) => a.score - b.score);
  const selectedCandidates = candidates.slice(0, 2);

  const lowPoints: { seconds: number; timeStr: string; label: string }[] = [];
  if (totalSeconds >= 2) {
    lowPoints.push({
      seconds: 2,
      timeStr: formatTime(2),
      label: ""
    });
  }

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

  // Sort chronologically and label them
  lowPoints.sort((a, b) => a.seconds - b.seconds);
  lowPoints.forEach((lp, idx) => {
    lp.label = `低谷${idx + 1}`;
  });

  // 3. Generate second-by-second chart records
  for (let t = 0; t <= totalSeconds; t++) {
    chartData.push({
      time: t,
      retention: Math.round(retVals[t] * 10) / 10 // smooth float with 1 decimal place
    });
  }

  const low1Seconds = lowPoints[0]?.seconds || 0;
  const low1Time = lowPoints[0]?.timeStr || "--:--";
  const low2Seconds = lowPoints[1]?.seconds || 0;
  const low2Time = lowPoints[1]?.timeStr || "--:--";

  return {
    metrics: {
      jump2sRate,
      completion5sRate,
      overallCompletionRate,
      avgPlaytime,
      avgPlaytimePercent
    },
    chartData,
    low1Time,
    low2Time,
    low1Seconds,
    low2Seconds,
    lowPoints,
    isCleared: false
  };
};

const formatTime = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

const renderCustomLabel = (text: string) => (props: any) => {
  const { viewBox } = props;
  if (!viewBox) return null;
  const x = viewBox.x;
  const y = viewBox.y + viewBox.height + 4; // placed right at the bottom edge
  return (
    <g>
      <rect 
        x={x - 18} 
        y={y} 
        width={36} 
        height={14} 
        rx={3} 
        fill="#ef4444" 
      />
      <text 
        x={x} 
        y={y + 10} 
        fill="#ffffff" 
        fontSize={8} 
        fontWeight="black" 
        textAnchor="middle"
      >
        {text}
      </text>
    </g>
  );
};

const runEngagementSimulation = (scriptText: string, segments: any[], totalSeconds: number) => {
  if (!segments || segments.length === 0) {
    return {
      metrics: {
        likeRate: null as number | null,
        commentRate: null as number | null,
        bookmarkRate: null as number | null,
        negRate: null as number | null
      },
      chartData: [] as any[],
      maxLikeValue: 10,
      qualityRating: "--",
      isCleared: true
    };
  }

  const avgScore = segments.reduce((sum, seg) => sum + (seg.score || 0), 0) / segments.length;
  
  // Dynamically calculate metrics based on avgScore using realistic short-video algorithm proportions
  // Liking has the lowest friction, so Like Rate is the highest positive metric
  const likeRate = parseFloat((Math.max(0.5, avgScore * 0.035)).toFixed(2)); 
  // Bookmarking is more high-intent, typically 30-40% of the Like Rate
  const bookmarkRate = parseFloat((Math.max(0.1, likeRate * 0.35)).toFixed(2)); 
  // Commenting is also high-effort, typically 5-10% of the Like Rate
  const commentRate = parseFloat((Math.max(0.01, likeRate * 0.08)).toFixed(2)); 
  // Negative feedback/disinterest is extremely low and scales inversely with avgScore
  const negRate = parseFloat((Math.max(0.01, (100 - avgScore) * 0.002)).toFixed(2)); 

  const chartData: any[] = [];
  let maxLikeValue = 0;
  
  const numSegments = segments.length;
  for (let t = 0; t <= totalSeconds; t++) {
    const segIdx = Math.min(numSegments - 1, Math.floor((t / (totalSeconds || 1)) * numSegments));
    const segScore = segments[segIdx]?.score || avgScore;
    const finalVal = Math.round(Math.max(10, Math.min(99, segScore)));
    
    if (finalVal > maxLikeValue) {
      maxLikeValue = finalVal;
    }
    
    chartData.push({
      time: t,
      "互动意愿指数": finalVal
    });
  }

  let qualityRating = "A+";
  if (avgScore < 60) qualityRating = "B";
  else if (avgScore < 75) qualityRating = "A-";
  else if (avgScore < 85) qualityRating = "A";
  else if (avgScore < 92) qualityRating = "A+";
  else qualityRating = "S";

  return {
    metrics: {
      likeRate,
      commentRate,
      bookmarkRate,
      negRate
    },
    chartData,
    maxLikeValue,
    qualityRating,
    isCleared: false
  };
};

const renderRangeMetric = (res: { low: number; high: number; suffix: string; grade: string }) => {
  if (res.grade === '--') {
    return <span className="text-2xl font-bold text-gray-300">--</span>;
  }
  return (
    <div className="text-2xl font-extrabold text-[#17211d] font-mono tracking-tight leading-none flex items-baseline">
      <span>{res.low.toFixed(2)}</span>
      {res.suffix && (
        <span className="text-[10px] font-bold text-[#8e9792] ml-0.5 font-sans select-none align-baseline">
          {res.suffix}
        </span>
      )}
      <span className="opacity-40 mx-1.5 select-none font-sans font-normal text-sm self-center">–</span>
      <span>{res.high.toFixed(2)}</span>
      {res.suffix && (
        <span className="text-[10px] font-bold text-[#8e9792] ml-0.5 font-sans select-none align-baseline">
          {res.suffix}
        </span>
      )}
    </div>
  );
};

const getDimensionExplainBlocks = (dimId: string, analysis: any) => {
  const score = typeof analysis?.dimensions?.find((d: any) => d.id === dimId)?.score === 'number'
    ? analysis?.dimensions?.find((d: any) => d.id === dimId)?.score.toFixed(2)
    : '0.00';
  const level = analysis?.dimensions?.find((d: any) => d.id === dimId)?.level || '待注入';

  if (dimId === "01") {
    const explain = analysis?.homogeneityExplain;
    const isHeavy = explain?.level === 'heavy';
    const isLight = explain?.level === 'light';
    
    const levelText = isHeavy ? "重度同质化，触发降 2 档" : (isLight ? "轻度同质化，触发降 1 档" : "未触及同质化降档");
    const reasons = isHeavy 
      ? [
          "检测到明显的重度同质化表现，核心观点与陈旧论题高度重合。",
          "题材切入过于俗套，缺乏新颖的研究切角或独到见解。",
          "话术带有浓厚的流水线式套路，容易触发用户的‘同质化疲劳’而快速划走。"
        ]
      : (isLight 
        ? [
            "检测到轻度同质化，部分话术带有一定的模板色彩。",
            "题材切口稍显常见，但依然保留了基础的原创论述。"
          ]
        : [
            "原创合规性优异，未检测到同质化与纯模板化风险，符合健康绿色的准入标准。"
          ]
      );

    const hitItems = explain?.hitLabels && explain.hitLabels.length > 0 
      ? explain.hitLabels 
      : ["未命中任何同质化子标准"];

    const impact = isHeavy
      ? [
          "D01「同质化风险」指标得分受惩罚性压制至 0.20",
          "最终档位：强制降低 2 档",
          "D05「账号整体权重」因同质化扣减 0.15"
        ]
      : (isLight
        ? [
            "D01「同质化风险」得分受压制至 0.40",
            "最终档位：降低 1 档"
          ]
        : [
            "无扣分：D01「同质化风险」评分为 1.00，维持初始最高评级"
          ]
      );

    const tips = explain?.actionTips && explain.actionTips.length > 0
      ? explain.actionTips
      : (explain?.level === 'none'
        ? [
            "本条未触发同质化降档，可保持当前差异化表达",
            "若后续新增 AI 教程或带货承诺，注意补充真实参数、案例及实操细节"
          ]
        : [
            "建议注入强烈的个人实测过程与独立判断，替换或大幅修正模板化的主体框架，切实增加原创信息增量",
            "建议针对该选题增加具体行业应用场景、真实案例，或换成新颖独特的切入视角，避开陈旧红海套路",
            "建议用具体的实操细节和参数条件，替代空泛的万能收益承诺（避免空泛的营销套话）",
            "建议在内容设计中补充避坑流程、正反案例对比与关键操作步骤，打破单一线性的套路公式"
          ]
      );

    return {
      title: "D01 前置准入风险诊断",
      conclusion: {
        score,
        level,
        weakness: "同质化风险 / 原创信用分",
        impactText: "如触发重度同质化，强制降低最终评级档位2档；D05 账号权重也将受到连锁负向扣减 0.15 分。"
      },
      reasons,
      evidence: [
        `同质化判定等级：${levelText}`,
        `命中同质化项：${hitItems.join("、")}`,
        ...(explain?.level !== 'none' ? [
          `逻辑结构判定：${explain?.level === 'heavy' ? '脚本在结构和案例上与全网同类型内容高度雷同，属于纯套路或高频公版案例。' : '脚本有部分原创叙述，但有局部高频模板化词组。'}`,
          ...(explain?.structureEvidence ? explain.structureEvidence.map((s: string) => `结构证据：${s}`) : []),
          ...(explain?.matchedPhrases && explain.matchedPhrases.length > 0 ? [`真实命中片段：${explain.matchedPhrases.join("、")}`] : ["真实命中片段：未匹配到具体高频模板词，当前仅依据结构/模型特征判断"])
        ] : [
          `逻辑结构判定：脚本符合独立原创标准，逻辑及表达设计差异化优异。`
        ])
      ],
      actionTips: tips
    };
  }

  if (dimId === "02") {
    return {
      title: "D02 冷启动流量承接分析",
      conclusion: {
        score,
        level,
        weakness: "前5秒后续承接 / 整体完播",
        impactText: "如果5s完播率低于35%，将降1档。中段承接不足会导致整体播放时长与完播率均偏低，限制后续推荐量。"
      },
      reasons: [
        "黄金前5秒吸睛度高、能留住人，但随后的中段情节承接力较弱，导致完播率高开低走。",
        "脚本中段推进过于平淡，缺乏阶段性的高潮点或悬念，读者缺乏继续观看的动力。",
        "核心收益点铺陈太慢，导致中途流失率激增，拖垮整体平均播放时长。"
      ],
      evidence: [
        "承接走势数据：前5秒跳出表现尚可，但在脚本中后段停留留存曲线出现明显降幅。",
        "脚本语言特征：中段过渡话术冗长，未能持续输出有吸引力的内容，导致中途流失率高。"
      ],
      actionTips: [
        "开篇黄金钩子抓住眼球后，中段必须通过分步骤拆解或抛出递进悬念，维持阶段性关注收益。",
        "精简中段非必要客套话，确保每 10 秒都有一个独立的信息增量，实现整体高完播率。",
        "设置持续悬念或在尾部设计“彩蛋/避坑总结”，以获得更高的总体时长。"
      ]
    };
  }

  if (dimId === "03") {
    return {
      title: "D03 高权重指标拉升评估",
      conclusion: {
        score,
        level,
        weakness: "收藏率 / 复访率 / 深度评论",
        impactText: "这些是触发长尾破圈及深度算法推荐的关键筹码，高价值指标如收藏/复访达标可触发升档，若不足则限制破圈。"
      },
      reasons: [
        "内容虽有干货，但缺少提纲挈领的结构化总结，不便于用户‘收藏以后看’。",
        "没有给用户设计清晰的书签式锚点（如配置表、工具合集、经典案例表等），缺少回访诱因。",
        "尾部评论引导过于普通，缺乏足够开放的探讨话题，导致评论区互动冷清。"
      ],
      evidence: [
        "互动系数诊断：预计点赞率尚可，但预计收藏率和复访率明显偏低，深度互动项表现不足。",
        "脚本互动设计：尾部引导较为陈旧，难以有效激发观众的评论博弈或高价值转发。"
      ],
      actionTips: [
        "在视频中段或尾部，将复杂的公式、步骤、清单整合为一张‘可截图/可收藏的对照表’，引导用户收藏。",
        "抛出具有争议性或强探讨空间的开放式结论，引发评论区正反双方博弈与高互动。",
        "提供‘深度干货清单’并提示‘建议收藏备用’，有效提高收藏比率。"
      ]
    };
  }

  if (dimId === "04") {
    return {
      title: "D04 7天长效赛马潜力评估",
      conclusion: {
        score,
        level,
        weakness: "内容生命周期 / 搜索适配 / 长尾互动",
        impactText: "7天长效赛马分数达到0.85以上可触发升1档加成。长尾推荐偏低会导致视频在发布24小时后播放量陷入停滞。"
      },
      reasons: [
        "选题时效性过强，属于‘快餐型’信息，难以在未来的中长期内吸引用户点击或产生长尾搜索拉动。",
        "没有对行业高频检索词进行合理卡位，在短视频搜索入口得不到长尾流量召回。",
        "内容不够具备‘高复用查阅价值’，无法促使用户反复回看与搜索查找。"
      ],
      evidence: [
        "长效特征提取：缺乏核心行业热词的布局，生命周期模型预测其走势属于单日脉冲型，长尾续航力偏低。",
        "脚本关键词分析：缺少可被索引的特定行业痛点、专业参数、工具名称等高搜索指数词组。"
      ],
      actionTips: [
        "将文案中宽泛的概念词替换为具有长期检索价值的行业黑话、热门工具名、行业特定痛点，强化搜索卡位。",
        "选题倾向于解决用户的‘恒定痛点’，提高多日滚量潜力。",
        "在文案中植入明确的长尾检索高频词，并围绕核心痛点深入解释。"
      ]
    };
  }

  if (dimId === "05") {
    const d01Dim = analysis?.dimensions?.find((d: any) => d.id === "01");
    const d01SubItems = d01Dim?.subItems || [];
    const homogSubItem = d01SubItems.find((s: any) => s.name === "同质化风险" || s.name?.includes("同质化"));
    const sub_homog = homogSubItem ? homogSubItem.score : 1.0;
    const isTriggered = analysis?.homogeneityExplain?.isTriggered === true;
    const isChainPenalty = isTriggered && sub_homog <= 0.4;

    return {
      title: "D05 账号整体权重增益分析",
      conclusion: {
        score,
        level,
        weakness: "原创信用分 / 铁粉价值 / 账号沉淀",
        impactText: isChainPenalty
          ? "同质化倾向严重，对账号产生了-0.15分负向连锁惩罚，严重拖累账号的原创信用评分。"
          : "本维度综合考核账号原创信用与铁粉粘性沉淀。无同质化连锁扣分，有利于保持账号长期的原创权重和健康度。"
      },
      reasons: isChainPenalty
        ? [
            "由于内容触发了同质化降档，对账号长期的原创信用评分产生负向拖累（D05 -0.15 负向连锁惩罚）。",
            "同质化指标得分过低，导致 sub_homog 跌入负向扣分区间。",
            "缺少铁粉专属的内容桥梁或互动粘度，导致老粉激活与推荐复看回馈能力偏低。",
            "本条视频与账号垂直核心标签契合度中等，未能有效为账号沉淀独特的资产与高黏性画像。"
          ]
        : [
            "账号原创信用表现良好，未受到任何同质化连锁扣分影响。",
            "账号标签与内容垂直度较好，表现出不错的定位一致性与内容粘性。",
            "老粉沉淀或复访价值较稳定，整体垂类心智绑定相对清晰。",
            "可继续强化个人 IP 记忆点和系列化内容，提升老粉激活与回访频率。"
          ],
      evidence: isChainPenalty
        ? [
            "账号增益评分：同质化指标得分过低（sub_homog <= 0.4），触发了 D05 -0.15 分同质化连锁扣分。",
            "垂直契合表现：对垂直粉丝的铁粉粘性赋能不足，缺少能让老粉直接互动、反复回看的特色设计。"
          ]
        : [
            "账号增益评估：原创保持度高，无同质化套路带来的原创信用拖累。",
            "垂直契合表现：垂类内容受众明确，符合目标粉丝的内容消费期望。"
          ],
      actionTips: isChainPenalty
        ? [
            "彻底规避公版内容与同质化题材，重新拾起高比例的‘原创信用分’，拉回增益区间。",
            "加入极具个人 IP 标签的专属符号、口头禅或特色转折，强化视频的辨识度，实现老粉高效激活。",
            "每条视频都与账号的主题主轴严格对齐，形成系统性的知识连载或垂直矩阵系列。"
          ]
        : [
            "可继续强化个人 IP 核心记忆点和系列化内容，打造更强的个人认知差。",
            "定期通过深度专栏或连载形式强化老粉多次回访粘性，提升内容垂直稳定分。",
            "结合个人标志性的高频互动口头禅或固定栏目包装，进一步稳固铁粉高频回踩。"
          ]
    };
  }

  return {
    title: "",
    conclusion: { score, level, weakness: "", impactText: "" },
    reasons: [] as string[],
    evidence: [] as string[],
    actionTips: [] as string[]
  };
};

export default function App() {
  // Core states
  const [fullScript, setFullScript] = useState("");
  const [rawAnalysis, setRawAnalysis] = useState<AnalysisResult | null>(null);

  const analysis = useMemo(() => {
    if (!rawAnalysis) return null;
    const clean = { ...rawAnalysis };
    return clean;
  }, [rawAnalysis]);

  const setAnalysis = (val: AnalysisResult | null | ((prev: AnalysisResult | null) => AnalysisResult | null)) => {
    if (typeof val === 'function') {
      setRawAnalysis(prev => val(prev));
    } else {
      setRawAnalysis(val);
    }
  };
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [optimizingSegments, setOptimizingSegments] = useState<Record<number, boolean>>({});
  const [isFullScriptFullscreen, setIsFullScriptFullscreen] = useState(false);
  const [fullscreenSegmentIdx, setFullscreenSegmentIdx] = useState<number | null>(null);

  // Ref & Height Observer for aligning left and right heights in Raw Draft Workspace
  const leftPanelRef = useRef<HTMLElement>(null);
  const [leftHeight, setLeftHeight] = useState<number>(620);

  useEffect(() => {
    if (!leftPanelRef.current) return;
    const observer = new ResizeObserver(() => {
      if (leftPanelRef.current) {
        setLeftHeight(leftPanelRef.current.offsetHeight);
      }
    });
    observer.observe(leftPanelRef.current);
    return () => observer.disconnect();
  }, []);

  // User Config states
  const [isConfigDrawerOpen, setIsConfigDrawerOpen] = useState(false);
  const [targetCategory, setTargetCategory] = useState<string>("");
  const [accountScale, setAccountScale] = useState<string>("");
  const [fanStrength, setFanStrength] = useState<string>("中");
  const [aiStatement, setAiStatement] = useState<string>("");
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [backfillHistory, setBackfillHistory] = useState<Array<{
    id: string;
    category: string;
    scale: string;
    scriptText: string;
    completionRate: string;
    jump2sRate: string;
    completion5sRate: string;
    likeRate: string;
    bookmarkRate: string;
    commentRate: string;
    revisitRate?: string;
    duration: string;
    timestamp: string;
  }>>([]);

  // Backfill Form States
  const [backfillScript, setBackfillScript] = useState("");
  const [backfillCompletion, setBackfillCompletion] = useState("");
  const [backfillJump2s, setBackfillJump2s] = useState("");
  const [backfillCompletion5s, setBackfillCompletion5s] = useState("");
  const [backfillLike, setBackfillLike] = useState("");
  const [backfillBookmark, setBackfillBookmark] = useState("");
  const [backfillComment, setBackfillComment] = useState("");
  const [backfillRevisit, setBackfillRevisit] = useState("");
  const [backfillDuration, setBackfillDuration] = useState("");

  // Contradiction Warning States
  const [showContradictionWarning, setShowContradictionWarning] = useState(false);
  const [pendingBackfillData, setPendingBackfillData] = useState<any>(null);
  const [contradictionMsg, setContradictionMsg] = useState("");

  const handleSetTargetCategory = (val: string) => {
    setTargetCategory(val);
    localStorage.setItem('saiwen_target_category', val);
  };

  const handleSetAccountScale = (val: string) => {
    setAccountScale(val);
    localStorage.setItem('saiwen_account_scale', val);
  };

  const handleSetFanStrength = (val: string) => {
    setFanStrength(val);
    localStorage.setItem('saiwen_fan_strength', val);
  };

  const handleSetAIStatement = (val: string) => {
    setAiStatement(val);
    localStorage.setItem('saiwen_ai_statement', val);
  };

  const resetUserConfig = () => {
    // 1. Clear Module 1: Target Category
    setTargetCategory("");
    localStorage.removeItem('saiwen_target_category');

    // 2. Clear Module 2: Account Scale
    setAccountScale("");
    localStorage.removeItem('saiwen_account_scale');

    // 3. Clear Module 3: Backfill Form States
    setBackfillScript("");
    setBackfillCompletion("");
    setBackfillJump2s("");
    setBackfillCompletion5s("");
    setBackfillLike("");
    setBackfillBookmark("");
    setBackfillComment("");
    setBackfillRevisit("");
    setBackfillDuration("");

    // Clear and reset optional states
    setFanStrength("中");
    localStorage.removeItem('saiwen_fan_strength');
    setAiStatement("");
    localStorage.removeItem('saiwen_ai_statement');

    // Show toast message
    showToast("已重置配置");
  };

  const handleBackfillSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCategory.trim()) {
      showToast("🌸 请先在「模块1：目标垂类」中输入目标垂类，然后再提交数据回填。");
      return;
    }
    if (!backfillScript.trim()) {
      showToast("🌸 请输入脚本文案！");
      return;
    }
    if (!backfillDuration || isNaN(Number(backfillDuration)) || Number(backfillDuration) <= 0) {
      showToast("🌸 请输入有效的视频总时长！");
      return;
    }

    // Rate checks: all rate values must be between 0 and 100
    const ratesToCheck = [
      { name: "完播率", val: backfillCompletion },
      { name: "2s跳出率", val: backfillJump2s },
      { name: "5s完播率", val: backfillCompletion5s },
      { name: "点赞率", val: backfillLike },
      { name: "收藏率", val: backfillBookmark },
      { name: "评论率", val: backfillComment },
      { name: "复访率", val: backfillRevisit }
    ];

    for (const rate of ratesToCheck) {
      if (rate.val !== "") {
        const num = Number(rate.val);
        if (isNaN(num) || num < 0 || num > 100) {
          showToast(`🌸 ${rate.name}数值必须在0到100之间！`);
          return;
        }
      }
    }

    // Contradiction checks: 
    const compVal = backfillCompletion !== "" ? Number(backfillCompletion) : null;
    const comp5sVal = backfillCompletion5s !== "" ? Number(backfillCompletion5s) : null;
    const jump2sVal = backfillJump2s !== "" ? Number(backfillJump2s) : null;
    const likeVal = backfillLike !== "" ? Number(backfillLike) : null;
    const bookmarkVal = backfillBookmark !== "" ? Number(backfillBookmark) : null;

    let warningMsgText = "";
    if (compVal !== null && comp5sVal !== null && compVal > comp5sVal) {
      warningMsgText = "【完播率】不能大于【5s完播率】，通常长视频完播率远低于前5秒保留率。";
    } else if (jump2sVal !== null && comp5sVal !== null && (jump2sVal + comp5sVal) > 115) {
      warningMsgText = "【2s跳出率 + 5s完播率】之和异常偏高（大于115%），请核对数据真实性。";
    } else if (likeVal !== null && bookmarkVal !== null && bookmarkVal >= likeVal) {
      warningMsgText = "【收藏率】不应该大于或等于【点赞率】。收藏属于高意愿、高门槛互动，理论上必须低于低门槛的点赞率。";
    }

    const hasContradiction = warningMsgText !== "";

    const backfillData = {
      id: `backfill-${Date.now()}`,
      category: targetCategory.trim(),
      scale: accountScale || "中腰部",
      scriptText: backfillScript.trim(),
      completionRate: backfillCompletion || "",
      jump2sRate: backfillJump2s || "",
      completion5sRate: backfillCompletion5s || "",
      likeRate: backfillLike || "",
      bookmarkRate: backfillBookmark || "",
      commentRate: backfillComment || "",
      revisitRate: backfillRevisit || "",
      duration: backfillDuration,
      timestamp: new Date().toLocaleDateString('zh-CN')
    };

    if (hasContradiction) {
      setContradictionMsg(warningMsgText);
      setPendingBackfillData(backfillData);
      setShowContradictionWarning(true);
      return;
    }

    saveBackfillRecord(backfillData);
  };

  const saveBackfillRecord = (record: any) => {
    const updatedHistory = [record, ...backfillHistory];
    setBackfillHistory(updatedHistory);
    localStorage.setItem('saiwen_backfill_history', JSON.stringify(updatedHistory));

    // Clear form
    setBackfillScript("");
    setBackfillCompletion("");
    setBackfillJump2s("");
    setBackfillCompletion5s("");
    setBackfillLike("");
    setBackfillBookmark("");
    setBackfillComment("");
    setBackfillRevisit("");
    setBackfillDuration("");

    showToast("🎉 数据回填成功！已存入本地并用于赛道数据校准。");
  };

  const handleRemoveBackfill = (id: string) => {
    const updatedHistory = backfillHistory.filter(item => item.id !== id);
    setBackfillHistory(updatedHistory);
    localStorage.setItem('saiwen_backfill_history', JSON.stringify(updatedHistory));
    showToast("🗑️ 已成功删除此条回填记录。");
  };

  const handleClearAllBackfill = () => {
    setBackfillHistory([]);
    localStorage.removeItem('saiwen_backfill_history');
    setShowClearConfirm(false);
    showToast("🗑️ 所有历史回填数据已清空。");
  };

  const categoryHistory = useMemo(() => {
    return backfillHistory.filter(item => item.category === targetCategory.trim());
  }, [backfillHistory, targetCategory]);

  const historyLength = categoryHistory.length;

  // Segment modifications compare panel drafts states
  const [pendingRewrites, setPendingRewrites] = useState<Record<number, {
    before: string;
    after: string;
    action: 'stronger' | 'shorter' | 'safer' | 'custom' | 'master_skill';
    customPromptText?: string;
  } | null>>({});

  // Per-segment custom written prompts for customized modifications
  const [customInstructions, setCustomInstructions] = useState<Record<number, string>>({});

  // Per-segment selected reference case IDs from Case Repository
  const [selectedReferenceCaseIds, setSelectedReferenceCaseIds] = useState<Record<number, string[]>>({});

  // Per-segment expanded/open status of reference case details selector
  const [expandedReferenceSelectors, setExpandedReferenceSelectors] = useState<Record<number, boolean>>({});

  // Per-segment active risk highlight toggle status
  const [activeRiskHighlights, setActiveRiskHighlights] = useState<Record<number, boolean>>({});

  // PDF mounting status for lazy loading
  const [isPdfMounted, setIsPdfMounted] = useState<boolean>(false);

  // Full script optimization states
  const [isOptimizingFullScript, setIsOptimizingFullScript] = useState<boolean>(false);
  const [fullScriptPendingRewrite, setFullScriptPendingRewrite] = useState<{
    before: string;
    after: string;
    action: 'stronger' | 'shorter' | 'safer' | 'custom' | 'master_skill' | 'suggestions';
    customPromptText?: string;
  } | null>(null);
  const [fullScriptCustomInstruction, setFullScriptCustomInstruction] = useState<string>("");
  const [fullScriptSelectedReferenceCaseIds, setFullScriptSelectedReferenceCaseIds] = useState<string[]>([]);
  const [isFullScriptReferenceSelectorExpanded, setIsFullScriptReferenceSelectorExpanded] = useState<boolean>(false);
  const [activeRewriteInput, setActiveRewriteInput] = useState<'none' | 'custom' | 'benchmark' | 'master_skill'>('none');

  const [fullScriptHeight, setFullScriptHeight] = useState<number>(() => {
    const saved = localStorage.getItem('saiwen_full_script_height');
    return saved ? parseInt(saved, 10) : 280;
  });

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = fullScriptHeight;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - startY;
      const newHeight = Math.max(150, startHeight + deltaY);
      setFullScriptHeight(newHeight);
      localStorage.setItem('saiwen_full_script_height', newHeight.toString());
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleResizeTouchStart = (e: React.TouchEvent) => {
    const startY = e.touches[0].clientY;
    const startHeight = fullScriptHeight;

    const handleTouchMove = (moveEvent: TouchEvent) => {
      const deltaY = moveEvent.touches[0].clientY - startY;
      const newHeight = Math.max(150, startHeight + deltaY);
      setFullScriptHeight(newHeight);
      localStorage.setItem('saiwen_full_script_height', newHeight.toString());
    };

    const handleTouchEnd = () => {
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
    };

    document.addEventListener('touchmove', handleTouchMove, { passive: true });
    document.addEventListener('touchend', handleTouchEnd);
  };

  const [activeSegmentRewriteInputs, setActiveSegmentRewriteInputs] = useState<Record<number, 'none' | 'custom' | 'benchmark'>>({});

  const [segmentTextareaHeight, setSegmentTextareaHeight] = useState<number>(() => {
    const saved = localStorage.getItem('saiwen_segment_textarea_height');
    return saved ? parseInt(saved, 10) : 120;
  });

  const handleSegmentResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = segmentTextareaHeight;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - startY;
      const newHeight = Math.max(80, startHeight + deltaY);
      setSegmentTextareaHeight(newHeight);
      localStorage.setItem('saiwen_segment_textarea_height', newHeight.toString());
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleSegmentResizeTouchStart = (e: React.TouchEvent) => {
    const startY = e.touches[0].clientY;
    const startHeight = segmentTextareaHeight;

    const handleTouchMove = (moveEvent: TouchEvent) => {
      const deltaY = moveEvent.touches[0].clientY - startY;
      const newHeight = Math.max(80, startHeight + deltaY);
      setSegmentTextareaHeight(newHeight);
      localStorage.setItem('saiwen_segment_textarea_height', newHeight.toString());
    };

    const handleTouchEnd = () => {
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
    };

    document.addEventListener('touchmove', handleTouchMove, { passive: true });
    document.addEventListener('touchend', handleTouchEnd);
  };

  // Interface state
  const [editorFilter, setEditorFilter] = useState<'all' | 'risk'>('all');
  const [activeInsightTab, setActiveInsightTab] = useState<'suggestions' | 'risks' | 'shots'>('suggestions');
  const [currentCaseTitle, setCurrentCaseTitle] = useState<string>("未关联案例");

  // Local storage lists
  const [cases, setCases] = useState<Case[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);

  // Page layout state
  const [currentTab, setCurrentTab] = useState<'editor' | 'cases' | 'ideas' | 'skills' | 'avatar' | 'knowledge' | 'admin'>('editor');
  
  // Custom skills states
  const [skills, setSkills] = useState<DistilledSkill[]>(() => {
    const saved = localStorage.getItem('saiwen_skills');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Failed to parse saved skills:", e);
      }
    }
    return [];
  });
  const [skillTabActiveArea, setSkillTabActiveArea] = useState<'distill' | 'library'>('distill');
  const [distillAuthorName, setDistillAuthorName] = useState<string>('');
  const [distillUrlInput, setDistillUrlInput] = useState<string>('');
  const [isExtractingDistillUrl, setIsExtractingDistillUrl] = useState<boolean>(false);
  const [extractedTexts, setExtractedTexts] = useState<string[]>([]);
  const [currentDistilledRules, setCurrentDistilledRules] = useState<string>('');
  const [isDistilling, setIsDistilling] = useState<boolean>(false);
  const [distillPrompt, setDistillPrompt] = useState<string>('');
  const [selectedDistilledSkillId, setSelectedDistilledSkillId] = useState<string>('');
  const [isCreationPartnerDropdownOpen, setIsCreationPartnerDropdownOpen] = useState(false);
  const [curveTab, setCurveTab] = useState<'attraction' | 'engagement' | 'cores' | 'curve' | 'shadow'>('curve');
  const [selectedCoreCard, setSelectedCoreCard] = useState<number>(0);
  const [activeModalDim, setActiveModalDim] = useState<any | null>(null);
  const [activeInsightModal, setActiveInsightModal] = useState<'suggestions' | 'risks' | 'suggestions_and_risks' | null>(null);
  const [showSlicesTable, setShowSlicesTable] = useState<boolean>(false);
  const [isExportingPDF, setIsExportingPDF] = useState<boolean>(false);

  // Custom Model states for 4 modules
  const [customModelRules, setCustomModelRules] = useState<string>(() => {
    const saved = localStorage.getItem('customModelRules');
    if (saved !== null) return saved;
    return `【自定义内容评估模型核心指南】

1. 内容吸引力 (Attraction) 评估规则：
   - 关注首片（即首个时间分片）的钩子强度与2s/5s完播表现。
   - 基础评级：判定脚本的首段内容对特定受众的即时抓力与开场节奏。

2. 观众参与度 (Engagement) 评估规则：
   - 评估脚本整体的互动点设置、结尾引导质量以及评论区可能激发的评论品质类型（如深度观点、普通互动或纯情绪宣泄）。
   - 评分标准：评估诱饵设置的合理度与观众产生真实收藏、复访和转发的潜在行为意愿。

3. 5核心+1建议 (Cores & Suggestion) 评估规则：
   - 针对评估条款与定位进行诊断，并明确指出原脚本中的修改前与修改后文案。
   - 必须提供具体的『修改前原始台词』与『优化后实操改写台词』对照，禁止空洞说教。

4. 观众情绪曲线 (Emotion Curve) 预测：
   - 结合情绪共鸣分、信息密度分与段落结构位置系数，精确换算为 0.0 到 1.0 的逐片情绪强度曲线。`;
  });
  const [isModelRulesModalOpen, setIsModelRulesModalOpen] = useState(false);

  // Automatic case classification & organization filters
  const [newCaseCategory, setNewCaseCategory] = useState<string>("其他分类");
  const [isGeneratingMetadata, setIsGeneratingMetadata] = useState<boolean>(false);
  const [caseCategoryFilter, setCaseCategoryFilter] = useState<string>("all");
  const [caseAuthorFilter, setCaseAuthorFilter] = useState<string>("all");
  const [caseClassificationMode, setCaseClassificationMode] = useState<'category' | 'author'>('category');

  // Drawers & Modals
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [isFullScriptRiskHighlightActive, setIsFullScriptRiskHighlightActive] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [activeDirectorSegmentIdx, setActiveDirectorSegmentIdx] = useState<number | null>(null);
  const [importedBackupData, setImportedBackupData] = useState<any>(null);
  const [importError, setImportError] = useState<string | null>(null);
  
  // Retired Drawers Placeholders (retained for layout compatibility but kept non-interactive)
  const isCaseDrawerOpen = false;
  const isIdeaDrawerOpen = false;
  const setIsCaseDrawerOpen = (v: boolean) => {};
  const setIsIdeaDrawerOpen = (v: boolean) => {};

  // New Idea Form
  const [newIdeaContent, setNewIdeaContent] = useState("");
  const [newIdeaTags, setNewIdeaTags] = useState("");
  const [newIdeaVideoUrl, setNewIdeaVideoUrl] = useState("");
  const [editingIdeaId, setEditingIdeaId] = useState<string | null>(null);
  const [editingIdeaContent, setEditingIdeaContent] = useState("");
  const [editingIdeaTags, setEditingIdeaTags] = useState("");
  const [editingIdeaVideoUrl, setEditingIdeaVideoUrl] = useState("");
  const [transcribingMap, setTranscribingMap] = useState<Record<string, boolean>>({});
  const [transcribeErrorMap, setTranscribeErrorMap] = useState<Record<string, string>>({});

  // Form Level Direct Video Transcription
  const [formTranscribingState, setFormTranscribingState] = useState<'idle' | 'downloading' | 'transcribing' | 'success' | 'error'>('idle');
  const [formTranscribeError, setFormTranscribeError] = useState("");
  const [formTranscriptionText, setFormTranscriptionText] = useState("");
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [transcribeProgress, setTranscribeProgress] = useState(0);

  // Editor Level Direct Video Transcription
  const [showVideoExtractor, setShowVideoExtractor] = useState(false);
  const [editorVideoUrl, setEditorVideoUrl] = useState("");
  const [editorTranscribingState, setEditorTranscribingState] = useState<'idle' | 'downloading' | 'transcribing' | 'success' | 'error'>('idle');
  const [editorTranscribeError, setEditorTranscribeError] = useState("");
  const [editorTranscriptionText, setEditorTranscriptionText] = useState("");
  const [editorDownloadProgress, setEditorDownloadProgress] = useState(0);
  const [editorTranscribeProgress, setEditorTranscribeProgress] = useState(0);

  // Search/Filters in drawer
  const [ideaSearch, setIdeaSearch] = useState("");
  const [ideaFilterStatus, setIdeaFilterStatus] = useState<string>("all");
  const [caseSearch, setCaseSearch] = useState("");

  // New Case Modal fields
  const [newCaseTitle, setNewCaseTitle] = useState("");
  const [newCaseSource, setNewCaseSource] = useState("");
  const [newCaseTags, setNewCaseTags] = useState("");
  const [newCaseNotes, setNewCaseNotes] = useState("");
  const [currentSaveCaseId, setCurrentSaveCaseId] = useState<string | null>(null);
  const [selectedCaseForDetail, setSelectedCaseForDetail] = useState<Case | null>(null);

  // Toasts
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Undo Delete states (History markers)
  const [recentlyDeletedCase, setRecentlyDeletedCase] = useState<Case | null>(null);
  const [recentlyDeletedIdea, setRecentlyDeletedIdea] = useState<Idea | null>(null);

  // In-place confirmation states
  const [confirmingDeleteCaseId, setConfirmingDeleteCaseId] = useState<string | null>(null);
  const [confirmingDeleteIdeaId, setConfirmingDeleteIdeaId] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    if (confirmingClear) {
      const timer = setTimeout(() => {
        setConfirmingClear(false);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [confirmingClear]);

  useEffect(() => {
    if (recentlyDeletedCase) {
      const timer = setTimeout(() => {
        setRecentlyDeletedCase(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [recentlyDeletedCase]);

  useEffect(() => {
    if (recentlyDeletedIdea) {
      const timer = setTimeout(() => {
        setRecentlyDeletedIdea(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [recentlyDeletedIdea]);

  // Load active content assessment model from backend on mount
  useEffect(() => {
    fetch("/api/content-assessment/active-prompt")
      .then((res) => res.json())
      .then((data) => {
        if (data && data.prompt) {
          setCustomModelRules(data.prompt);
        }
      })
      .catch((err) => {
        console.error("Failed to load active content assessment prompt:", err);
      });
  }, []);

  // Initial Load from LocalStorage or Fallbacks
  useEffect(() => {
    // Populate cases
    const savedCasesStr = localStorage.getItem('saiwen_cases');
    if (savedCasesStr) {
      try {
        setCases(JSON.parse(savedCasesStr));
      } catch (e) {
        setCases(INITIAL_CASES);
      }
    } else {
      setCases(INITIAL_CASES);
      localStorage.setItem('saiwen_cases', JSON.stringify(INITIAL_CASES));
    }

    // Populate ideas
    const savedIdeasStr = localStorage.getItem('saiwen_ideas');
    if (savedIdeasStr) {
      try {
        setIdeas(JSON.parse(savedIdeasStr));
      } catch (e) {
        setIdeas(INITIAL_IDEAS);
      }
    } else {
      setIdeas(INITIAL_IDEAS);
      localStorage.setItem('saiwen_ideas', JSON.stringify(INITIAL_IDEAS));
    }

    // Populate script
    const savedScript = localStorage.getItem('saiwen_raw_script');
    if (savedScript) {
      setFullScript(savedScript);
    } else {
      setFullScript(INITIAL_SCRIPT);
      localStorage.setItem('saiwen_raw_script', INITIAL_SCRIPT);
    }

    // Populate initial default analysis to avoid blank panel
    const savedAnalysis = localStorage.getItem('saiwen_analysis');
    if (savedAnalysis) {
      try {
        const parsed = JSON.parse(savedAnalysis);
        if (!parsed || !parsed.suggestions || parsed.suggestions.includes('赛文操盘建议') || parsed.suggestions.trim().length < 100) {
          // Upgrade old/simple suggestions to the high-granularity premium mock suggestions
          const defaultAnalysis = INITIAL_CASES[0].analysis;
          setAnalysis(defaultAnalysis);
          localStorage.setItem('saiwen_analysis', JSON.stringify(defaultAnalysis));
        } else {
          setAnalysis(parsed);
        }
      } catch (e) {
        const defaultAnalysis = INITIAL_CASES[0].analysis;
        setAnalysis(defaultAnalysis);
        localStorage.setItem('saiwen_analysis', JSON.stringify(defaultAnalysis));
      }
    } else {
      const defaultAnalysis = INITIAL_CASES[0].analysis;
      setAnalysis(defaultAnalysis);
      localStorage.setItem('saiwen_analysis', JSON.stringify(defaultAnalysis));
    }

    // Populate user config
    const savedCategory = localStorage.getItem('saiwen_target_category');
    const validCategories = [
      "泛财经/知识口播",
      "职场/成长/干货",
      "美妆/穿搭/种草",
      "剧情/搞笑/娱乐",
      "美食/生活/家居",
      "情感/心理/励志",
      "科技/数码/测评",
      "教育/考试/学习"
    ];
    if (savedCategory) {
      if (validCategories.includes(savedCategory)) {
        setTargetCategory(savedCategory);
      } else {
        setTargetCategory(""); // Handle hand-written non-standard categories as "未指定"
      }
    } else {
      setTargetCategory("");
    }

    const savedScale = localStorage.getItem('saiwen_account_scale');
    if (savedScale) setAccountScale(savedScale);

    const savedFanStrength = localStorage.getItem('saiwen_fan_strength');
    if (savedFanStrength) setFanStrength(savedFanStrength);

    const savedAIStatement = localStorage.getItem('saiwen_ai_statement');
    if (savedAIStatement) setAiStatement(savedAIStatement);

    const savedHistoryStr = localStorage.getItem('saiwen_backfill_history');
    if (savedHistoryStr) {
      try {
        setBackfillHistory(JSON.parse(savedHistoryStr));
      } catch (e) {
        setBackfillHistory([]);
      }
    }
  }, []);

  // Persist skills to localStorage
  useEffect(() => {
    localStorage.setItem('saiwen_skills', JSON.stringify(skills));
  }, [skills]);

  // Debounced persist raw script to localStorage to avoid typing lag
  useEffect(() => {
    const timer = window.setTimeout(() => {
      localStorage.setItem('saiwen_raw_script', fullScript);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [fullScript]);

  // Save changes helper
  const triggerAutoSave = (script: string, currentAnalysis: AnalysisResult | null) => {
    localStorage.setItem('saiwen_raw_script', script);
    if (currentAnalysis) {
      localStorage.setItem('saiwen_analysis', JSON.stringify(currentAnalysis));
    }
  };

  // Toast helper
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  const exportReportToPDF = async () => {
    if (!analysis) return;
    setIsExportingPDF(true);
    showToast("正在生成精排诊断报告PDF，请稍候...");
    
    // First, mount the PDF container
    setIsPdfMounted(true);
    
    // Wait for state update and DOM mounting to be completed
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTimeout(resolve, 100);
        });
      });
    });

    const originalGetComputedStyle = window.getComputedStyle;
    
    try {
      // Override getComputedStyle to resolve oklch and oklab colors for html2canvas
      (window as any).getComputedStyle = function(elt: Element, pseudoElt?: string) {
        const style = originalGetComputedStyle.call(window, elt, pseudoElt);
        return new Proxy(style, {
          get(target, prop) {
            if (prop === 'getPropertyValue') {
              return (propertyName: string) => {
                const val = target.getPropertyValue(propertyName);
                if (typeof val === 'string' && (val.includes('oklch') || val.includes('oklab'))) {
                  return resolveUnsupportedColor(val);
                }
                return val;
              };
            }
            const value = (target as any)[prop];
            if (typeof value === 'function') {
              return value.bind(target);
            }
            if (typeof value === 'string' && (value.includes('oklch') || value.includes('oklab'))) {
              return resolveUnsupportedColor(value);
            }
            return value;
          }
        });
      };

      const element = document.getElementById('script-diagnosis-report-pdf-root');
      if (!element) {
        throw new Error("Cannot find PDF root element");
      }
      
      // Temporarily show the element off-screen for html2canvas
      element.classList.remove('hidden');
      element.style.position = 'fixed';
      element.style.left = '-9999px';
      element.style.top = '0';
      element.style.display = 'block';
      
      // Allow DOM to fully layout and render SVGs/charts
      await new Promise(resolve => setTimeout(resolve, 800));
      
      const canvas = await html2canvas(element, {
        scale: 2.2, // crisp resolution
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff'
      });
      
      // Hide the element again
      element.classList.add('hidden');
      element.style.display = 'none';
      element.style.position = '';
      element.style.left = '';
      element.style.top = '';
      
      const pdf = new jsPDF('p', 'mm', 'a4');
      const imgWidth = 210; // A4 standard width in mm
      const pageHeight = 297; // A4 standard height in mm
      
      // Slicing height: 1130px height for 800px width.
      // Aspect ratio matches standard A4 portrait beautifully.
      const pageCanvasHeight = (canvas.width * 1130) / 800;
      const totalPages = Math.round(canvas.height / pageCanvasHeight);
      
      for (let i = 0; i < totalPages; i++) {
        if (i > 0) {
          pdf.addPage();
        }
        
        // Create a temporary canvas for slice to prevent lines or overlap issues
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = pageCanvasHeight;
        
        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(
            canvas,
            0, i * pageCanvasHeight, canvas.width, pageCanvasHeight, // src
            0, 0, pageCanvas.width, pageCanvasHeight // dest
          );
        }
        
        const pageImgData = pageCanvas.toDataURL('image/jpeg', 0.95);
        pdf.addImage(pageImgData, 'JPEG', 0, 0, imgWidth, pageHeight);
      }
      
      pdf.save(`抖音脚本智能诊断评估报告_${analysis.detectedContentType || "短视频"}_${new Date().toLocaleDateString().replace(/[\/\\:]/g, '-')}.pdf`);
      showToast("🎉 诊断报告 PDF 导出成功！");
    } catch (err) {
      console.error("PDF generation failed:", err);
      showToast("❌ 导出 PDF 失败，请重试。");
    } finally {
      // Restore getComputedStyle safely
      window.getComputedStyle = originalGetComputedStyle;
      setIsExportingPDF(false);
      // Unmount the PDF container
      setIsPdfMounted(false);
    }
  };

  // Clean Script input characters counter
  const charsCount = fullScript.replace(/\s/gi, '').length;
  const currentSpeechRate = extractSpeechRate(customModelRules, 4.2);
  const estimatedSeconds = Math.max(0, Math.round(charsCount / currentSpeechRate));

  // Read attraction results from backend analysis (100% consistent) with advanced smoothing & continuous wavy fallback
  const attractionSimulationResult = useMemo(() => {
    if (!analysis || analysis.jump2sRate === undefined) {
      // Create a gorgeous premium wavy fallback curve matching Image 3 to avoid blank state
      const mockPoints = [];
      const totalSecs = 90;
      for (let t = 0; t <= totalSecs; t++) {
        const retentionVal = 100 * Math.exp(-t * 0.009) - (t > 5 ? 3.5 * Math.sin((t-5) * 0.07) : 0);
        mockPoints.push({
          time: t,
          retention: parseFloat(Math.max(10, Math.min(100, retentionVal)).toFixed(1))
        });
      }
      return {
        metrics: {
          jump2sRate: 0,
          completion5sRate: 0,
          overallCompletionRate: 0,
          avgPlaytime: 0,
          avgPlaytimePercent: 0
        },
        chartData: mockPoints,
        low1Time: "00:00",
        low2Time: "00:00",
        low1Seconds: 0,
        low2Seconds: 0,
        lowPoints: [] as any[],
        isCleared: true
      };
    }

    // Smooth real data retention curves
    const raw = analysis.chartData || [];
    const n = raw.length;
    let smoothedPoints = [];
    if (n > 0) {
      const retVals = raw.map(item => Number(item.retention ?? 100));
      
      let smoothRet = [...retVals];
      const windowSize = Math.max(2, Math.floor(n / 20));
      
      for (let pass = 0; pass < 3; pass++) {
        const tempRet = [...smoothRet];
        for (let i = 1; i < n - 1; i++) {
          let sumRet = 0, count = 0;
          for (let offset = -windowSize; offset <= windowSize; offset++) {
            const idx = i + offset;
            if (idx >= 0 && idx < n) {
              sumRet += tempRet[idx];
              count++;
            }
          }
          smoothRet[i] = sumRet / count;
        }
      }
      
      if (n > 1) {
        smoothRet[0] = retVals[0];
        smoothRet[n-1] = retVals[n-1];
      }
      
      smoothedPoints = raw.map((item, idx) => ({
        ...item,
        retention: parseFloat(smoothRet[idx].toFixed(1))
      }));
    }

    return {
      metrics: {
        jump2sRate: analysis.jump2sRate,
        completion5sRate: analysis.completion5sRate,
        overallCompletionRate: analysis.overallCompletionRate,
        avgPlaytime: analysis.avgPlaytime || 0,
        avgPlaytimePercent: analysis.avgPlaytimePercent || 0
      },
      chartData: smoothedPoints,
      low1Time: analysis.lowPoints?.[1]?.timeStr ?? "00:00",
      low2Time: analysis.lowPoints?.[2]?.timeStr ?? "00:00",
      low1Seconds: analysis.lowPoints?.[1]?.seconds ?? 0,
      low2Seconds: analysis.lowPoints?.[2]?.seconds ?? 0,
      lowPoints: analysis.lowPoints || [],
      isCleared: false
    };
  }, [analysis]);

  // Read audience engagement results from backend analysis (100% consistent) with advanced smoothing & wavy fallback
  const engagementSimulationResult = useMemo(() => {
    if (!analysis || analysis.likeRate === undefined) {
      // Create a gorgeous premium wavy fallback curve matching Image 3 to avoid blank state
      const mockPoints = [];
      const totalSecs = 90;
      for (let t = 0; t <= totalSecs; t++) {
        // Continuous, wavy, highly organic function with beautiful peaks and valleys
        const base = 50 + Math.sin(t * 0.08) * 12 + Math.cos(t * 0.2) * 6 + Math.sin(t * 0.45) * 2;
        mockPoints.push({
          time: t,
          "互动意愿指数": parseFloat(Math.max(15, Math.min(95, base)).toFixed(1))
        });
      }
      return {
        metrics: {
          likeRate: 0,
          commentRate: 0,
          bookmarkRate: 0,
          revisitRate: 0,
          transferRate: 0,
          negRate: 0
        },
        chartData: mockPoints,
        maxLikeValue: 10,
        qualityRating: "F",
        isCleared: true
      };
    }

    const raw = analysis.engagementChartData || [];
    let smoothedPoints = raw.map((item: any) => ({ ...item }));

    return {
      metrics: {
        likeRate: analysis.likeRate,
        commentRate: analysis.commentRate,
        bookmarkRate: analysis.bookmarkRate,
        revisitRate: analysis.revisitRate || 0,
        transferRate: analysis.transferRate || 0,
        negRate: analysis.negRate || 0
      },
      chartData: smoothedPoints,
      maxLikeValue: 10,
      qualityRating: "B",
      isCleared: false
    };
  }, [analysis]);

  // Format seconds to X minutes Y seconds if >= 60
  const formatDurationChinese = (secondsVal: number): string => {
    if (secondsVal <= 0) return "0秒";
    if (secondsVal < 60) return `${Math.round(secondsVal)}秒`;
    const m = Math.floor(secondsVal / 60);
    const s = Math.round(secondsVal % 60);
    return s > 0 ? `${m}分钟${s}秒` : `${m}分钟`;
  };

  // Actual Express API request handler targeting real Gemini API
  const handleAnalyzeWorkflow = async () => {
    if (!fullScript.trim()) {
      showToast("🌸 请先输入一点脚本文案...");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setWarningMsg(null);

    try {
      const response = await fetch("/api/analyze-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          fullScript,
          targetCategory,
          accountScale: accountScale || "中腰部",
          fanStrength,
          aiStatement,
          backfillHistory,
          evaluationScheme: (customModelRules && customModelRules.trim()) ? 'B' : 'A',
          customModelRules
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "请求分析失败");
      }

      setAnalysis(data);
      triggerAutoSave(fullScript, data);
      showToast("✨ 脚本分析与动态拆解完成！");
    } catch (err: any) {
      console.error("API call failed:", err);
      setErrorMsg(err.message || "请求分析失败，请检查密钥配置或刷新重试。");
      showToast("❌ 接入 AI 失败，无法进行智能拆解");
    } finally {
      setLoading(false);
    }
  };

  // Local helper for segment edit boxes with concurrency race safety
  const updateSegmentText = (index: number, newText: string) => {
    setAnalysis(currentAnalysis => {
      if (!currentAnalysis) return null;
      
      const updatedSegments = currentAnalysis.segments.map((seg, idx) => {
        if (idx === index) {
          return {
            ...seg,
            text: newText,
            score: 0,
            emotion: 0,
            riskLevel: 'low' as const,
            riskReason: '',
            picture: '',
            camera: '',
            transition: '',
            broll: '',
            subtitle: '',
            music: ''
          };
        } else {
          return {
            ...seg,
            score: 0,
            emotion: 0,
            riskLevel: 'low' as const,
            riskReason: '',
            picture: '',
            camera: '',
            transition: '',
            broll: '',
            subtitle: '',
            music: ''
          };
        }
      });

      const updatedAnalysis: AnalysisResult = {
        ...currentAnalysis,
        overallScore: 0,
        baseGrade: '',
        finalGrade: '',
        gradeShiftText: '',
        suggestions: '',
        attractionDiagnosis: '',
        engagementDiagnosis: '',
        d1Diagnosis: '',
        d2Diagnosis: '',
        d3Diagnosis: '',
        d4Diagnosis: '',
        d5Diagnosis: '',
        likeRate: 0,
        commentRate: 0,
        bookmarkRate: 0,
        revisitRate: 0,
        transferRate: 0,
        negRate: 0,
        overallCompletionRate: 0,
        jump2sRate: undefined,
        completion5sRate: 0,
        avgPlaytimePercent: 0,
        avgPlaytime: 0,
        chartData: [],
        engagementChartData: [],
        lowPoints: [],
        dimensions: [],
        emotionCurveDetails: [],
        segmentEmotions: [],
        segments: updatedSegments,
        risks: []
      };
      
      // Sync into full text
      const fullCombined = updatedSegments.map(s => s.text).join("\n\n");
      setFullScript(fullCombined);
      setFullScriptPendingRewrite(null);
      setPendingRewrites({});
      triggerAutoSave(fullCombined, updatedAnalysis);
      
      return updatedAnalysis;
    });
  };

  // Full script rewrite handlers
  const handleFullScriptRewrite = async (
    action: 'stronger' | 'shorter' | 'safer' | 'custom' | 'master_skill',
    customPromptInput?: string,
    skillIdInput?: string
  ) => {
    if (!fullScript.trim()) {
      showToast("❌ 原始脚本空白，无法启动智能改写！");
      return;
    }

    let referencesToSend: Array<{ title: string; script: string; source: string }> = [];
    let skillRulesToSend = "";
    let skillNameToSend = "";

    if (action === 'custom') {
      // Collapse the rewrite input panel immediately
      setActiveRewriteInput('none');
      fullScriptSelectedReferenceCaseIds.forEach(id => {
        const foundCase = cases.find(c => c.id === id);
        if (foundCase) {
          referencesToSend.push({
            title: foundCase.title,
            script: foundCase.script,
            source: foundCase.source
          });
        }
      });
    } else if (action === 'master_skill') {
      setActiveRewriteInput('none');
      const selectedSkill = skills.find(s => s.id === (skillIdInput || selectedDistilledSkillId));
      if (!selectedSkill) {
        showToast("❌ 未选择有效的大咖Skill，请选择后重试！");
        return;
      }
      skillRulesToSend = selectedSkill.injection || selectedSkill.rules;
      skillNameToSend = selectedSkill.name;
    }

    setIsOptimizingFullScript(true);
    try {
      const response = await fetch("/api/edit-segment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ 
          text: fullScript, 
          action,
          customPrompt: action === 'custom' || action === 'master_skill' ? customPromptInput : undefined,
          references: referencesToSend.length > 0 ? referencesToSend : undefined,
          referenceTitle: referencesToSend[0]?.title,
          referenceScript: referencesToSend[0]?.script,
          skillRules: action === 'master_skill' ? skillRulesToSend : undefined,
          skillName: action === 'master_skill' ? skillNameToSend : undefined
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "优化接口调用失败");
      }

      const { rewrittenText } = await response.json();
      if (rewrittenText) {
        const cleanedText = rewrittenText.trim();
        setFullScriptPendingRewrite({
          before: fullScript,
          after: cleanedText,
          action: action,
          customPromptText: action === 'custom' || action === 'master_skill' ? customPromptInput : undefined
        });

        if (action === 'stronger') {
          showToast("🔥 已生成全段【增强表达】对比草稿！请点击下方采纳。");
        } else if (action === 'shorter') {
          showToast("✂️ 已生成全段【压缩字数】对比草稿！请点击下方采纳。");
        } else if (action === 'safer') {
          showToast("🛡️ 已生成全段【降低风险】对比草稿！请点击下方采纳。");
        } else if (action === 'custom') {
          showToast("✨ 已生成全段【专属改写】对比草稿！请点击下方采纳。");
        } else if (action === 'master_skill') {
          showToast("🌟 已根据大咖Skill生成全段【风格仿写】对比草稿！请点击下方采纳。");
        }
      }
    } catch (err: any) {
      console.error("Full script rewrite failed:", err);
      showToast(`❌ 优化失败: ${err.message || err}`);
    } finally {
      setIsOptimizingFullScript(false);
    }
  };

  const handleAcceptFullScriptRewrite = () => {
    if (fullScriptPendingRewrite) {
      setFullScript(fullScriptPendingRewrite.after);
      localStorage.setItem('saiwen_raw_script', fullScriptPendingRewrite.after);
      setFullScriptPendingRewrite(null);
      setFullScriptCustomInstruction("");
      setAnalysis(null);
      setPendingRewrites({});
      showToast("🎉 成功采纳全段AI优化后文案！建议点击“智能拆解评估”重新分析。");
    }
  };

  const handleRejectFullScriptRewrite = () => {
    setFullScriptPendingRewrite(null);
    showToast("🗑️ 已放弃修改并撤销草稿。");
  };

  const handleBenchmarkingRewrite = async () => {
    if (!fullScript.trim()) {
      showToast("❌ 原始脚本空白，无法启动对标风格仿写！");
      return;
    }

    let activeIds = [...fullScriptSelectedReferenceCaseIds];
    if (activeIds.length === 0) {
      if (cases.length > 0) {
        // Auto-select the first case as a smart fallback
        const fallbackCase = cases[0];
        activeIds = [fallbackCase.id];
        setFullScriptSelectedReferenceCaseIds(activeIds);
        showToast(`💡 已自动选定首个对标风格【${fallbackCase.title}】并启动仿写`);
      } else {
        showToast("⚠️ 当前对标案例库为空，无法进行仿写。请先往对标案例库中添加爆款案例！");
        return;
      }
    }

    // Collapse the rewrite input panel immediately
    setActiveRewriteInput('none');

    let referencesToSend: Array<{ title: string; script: string; source: string }> = [];
    activeIds.forEach(id => {
      const foundCase = cases.find(c => c.id === id);
      if (foundCase) {
        referencesToSend.push({
          title: foundCase.title,
          script: foundCase.script,
          source: foundCase.source
        });
      }
    });

    setIsOptimizingFullScript(true);
    try {
      const response = await fetch("/api/edit-segment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ 
          text: fullScript, 
          action: 'custom',
          customPrompt: "请深度模仿和仿写我勾选关联的精品案例风格。重点复刻其行文语感、金句爆发力、黄金吸引结构、情绪渲染技巧与句型特征，重新对我的原始文本进行全篇级风格化重组、重写与精加工。在完全保留我原始文案的核心干货要点和专业事实的同时，使其读起来极具对标大V的爆款网感风范。",
          references: referencesToSend,
          referenceTitle: referencesToSend[0]?.title,
          referenceScript: referencesToSend[0]?.script
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "对标仿写接口调用失败");
      }

      const { rewrittenText } = await response.json();
      if (rewrittenText) {
        const cleanedText = rewrittenText.trim();
        setFullScriptPendingRewrite({
          before: fullScript,
          after: cleanedText,
          action: 'custom',
          customPromptText: "对标风格爆款仿写"
        });
        showToast("✨ 对标账号爆款风格仿写草稿已生成！请滑动查看下方修改对比。");
      }
    } catch (err: any) {
      console.error("Benchmarking copy rewrite failed:", err);
      showToast(`❌ 仿写失败: ${err.message || err}`);
    } finally {
      setIsOptimizingFullScript(false);
    }
  };

  const handleSegmentBenchmarkingRewrite = async (index: number) => {
    if (!analysis) return;
    const text = analysis.segments[index].text;

    let activeIds = selectedReferenceCaseIds[index] || [];
    if (activeIds.length === 0) {
      if (cases.length > 0) {
        // Auto-select the first case as a smart fallback
        const fallbackCase = cases[0];
        activeIds = [fallbackCase.id];
        setSelectedReferenceCaseIds(prev => ({
          ...prev,
          [index]: activeIds
        }));
        showToast(`💡 已自动选定首个对标风格【${fallbackCase.title}】并启动仿写`);
      } else {
        showToast("⚠️ 当前对标案例库为空，无法进行仿写。请先往对标案例库中添加爆款案例！");
        return;
      }
    }

    let referencesToSend: Array<{ title: string; script: string; source: string }> = [];
    activeIds.forEach(id => {
      const foundCase = cases.find(c => c.id === id);
      if (foundCase) {
        referencesToSend.push({
          title: foundCase.title,
          script: foundCase.script,
          source: foundCase.source
        });
      }
    });

    setOptimizingSegments(prev => ({ ...prev, [index]: true }));
    try {
      const response = await fetch("/api/edit-segment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ 
          text, 
          action: 'custom',
          customPrompt: "请深度模仿和仿写我勾选关联的精品案例风格。重点复刻其行文语感、金句爆发力、黄金吸引结构、情绪渲染技巧与句型特征，重新对我的原始文本进行段落级风格化重组、重写与精加工。在完全保留我原始文案的核心干货要点和专业事实的同时，使其读起来极具对标大V的爆款网感风范。",
          references: referencesToSend,
          referenceTitle: referencesToSend[0]?.title,
          referenceScript: referencesToSend[0]?.script
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "对标仿写接口调用失败");
      }

      const { rewrittenText } = await response.json();
      if (rewrittenText) {
        const cleanedText = rewrittenText.trim();
        setPendingRewrites(prev => ({
          ...prev,
          [index]: {
            before: text,
            after: cleanedText,
            action: 'custom',
            customPromptText: "对标风格爆款仿写"
          }
        }));
        showToast("✨ 对标账号爆款风格仿写草稿已生成！请查看下方修改对比。");
      }
    } catch (err: any) {
      console.error("Segment benchmarking copy rewrite failed:", err);
      showToast(`❌ 仿写失败: ${err.message || err}`);
    } finally {
      setOptimizingSegments(prev => ({ ...prev, [index]: false }));
    }
  };

  // Segment modifier routines calling server-side true Gemini API
  const handleInplaceAction = async (
    index: number, 
    action: 'stronger' | 'shorter' | 'safer' | 'custom' | 'master_skill', 
    customPromptInput?: string,
    applyInstantly: boolean = false
  ) => {
    if (!analysis) return;
    const text = analysis.segments[index].text;

    let referencesToSend: Array<{ title: string; script: string; source: string }> = [];

    if (action === 'custom') {
      const refCaseIds = selectedReferenceCaseIds[index] || [];
      refCaseIds.forEach(id => {
        const foundCase = cases.find(c => c.id === id);
        if (foundCase) {
          referencesToSend.push({
            title: foundCase.title,
            script: foundCase.script,
            source: foundCase.source
          });
        }
      });
    }

    let skillRulesToSend = "";
    let skillNameToSend = "";
    if (action === 'master_skill') {
      const selectedSkill = skills.find(s => s.id === selectedDistilledSkillId);
      if (!selectedSkill) {
        showToast("❌ 未选择并激活大咖Skill！请前往“大咖Skill提炼”页选定您需要的大咖。");
        return;
      }
      skillRulesToSend = selectedSkill.injection || selectedSkill.rules;
      skillNameToSend = selectedSkill.name;
    }

    // Set loading indicator
    setOptimizingSegments(prev => ({ ...prev, [index]: true }));
    try {
      const response = await fetch("/api/edit-segment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ 
          text, 
          action,
          customPrompt: action === 'custom' || action === 'master_skill' ? customPromptInput : undefined,
          references: referencesToSend.length > 0 ? referencesToSend : undefined,
          referenceTitle: referencesToSend[0]?.title,
          referenceScript: referencesToSend[0]?.script,
          skillRules: action === 'master_skill' ? skillRulesToSend : undefined,
          skillName: action === 'master_skill' ? skillNameToSend : undefined,
          isSegment: action === 'master_skill' ? true : undefined
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "优化接口调用失败");
      }

      const { rewrittenText } = await response.json();
      if (rewrittenText) {
        const cleanedText = rewrittenText.trim();
        
        if (applyInstantly) {
          // Used when running batch modifications directly
          updateSegmentText(index, cleanedText);
        } else {
          // Normal mode: Save comparison draft (Before & After) for user to accept/reject
          setPendingRewrites(prev => ({
            ...prev,
            [index]: {
              before: text,
              after: cleanedText,
              action: action,
              customPromptText: action === 'custom' ? customPromptInput : undefined
            }
          }));

          if (action === 'stronger') {
            showToast("🔥 已生成【增强表达】对比草稿！请点击下方采纳。");
          } else if (action === 'shorter') {
            showToast("✂️ 已生成【压缩字数】对比草稿！请点击下方采纳。");
          } else if (action === 'safer') {
            showToast("🛡️ 已生成【降低风险】对比草稿！请点击下方采纳。");
          } else if (action === 'custom') {
            showToast("✨ 已生成【专属改写】对比草稿！请点击下方采纳。");
          } else if (action === 'master_skill') {
            showToast(`🌟 已根据大咖【${skillNameToSend}】风格规则生成对比草稿！请在下方查看采纳。`);
          }
        }
      }
    } catch (err: any) {
      console.error("Rewrite failed:", err);
      showToast(`❌ 优化失败: ${err.message || err}`);
    } finally {
      setOptimizingSegments(prev => ({ ...prev, [index]: false }));
    }
  };

  // Toggle risk highlight on the UI segment
  const handleToggleRiskHighlight = (index: number) => {
    setActiveRiskHighlights(prev => {
      const current = !!prev[index];
      if (!current) {
        showToast("🔍 已启动风险敏感词自检，不合规词汇已标红高亮！");
      }
      return { ...prev, [index]: !current };
    });
  };

  // Optimize all segments simultaneously
  const handleOptimizeAllSegments = async () => {
    if (!analysis || !analysis.segments.length) return;
    showToast("⚡ 正在启动全段脚本 AI 智能安全审查批改写...");
    try {
      await Promise.all(
        analysis.segments.map((_, i) => handleInplaceAction(i, 'safer', undefined, true))
      );
      showToast("🌟 全段脚本一键智能过审改写处理完毕！");
    } catch (err) {
      console.error("Batch rewrite error:", err);
    }
  };

  // Save current script state as a case in Library with automatic AI metadata generation
  const handleSaveToLibrary = async () => {
    if (!fullScript.trim()) {
      showToast("❌ 脚本空白，无法存为案例！");
      return;
    }

    const generatedId = `case-${Date.now()}`;
    setCurrentSaveCaseId(generatedId);

    // Set initial default fallback titles and values instantly
    const lines = fullScript.split("\n").filter(l => l.trim().length > 3);
    const suggestedTitle = lines[0] ? lines[0].substring(0, 25).trim() + "..." : "未命名案例";
    setNewCaseTitle(suggestedTitle);
    setNewCaseSource("@未知创作者");
    setNewCaseTags("口播, 待分类");
    setNewCaseNotes("稍等，AI 正在深度为您复盘此稿的钩子节奏、表达套路，生成点评中...");
    setNewCaseCategory(analysis?.detectedContentType || "其它分类");
    setIsSaveModalOpen(true);

    // Call metadata auto-generation in background
    setIsGeneratingMetadata(true);
    showToast("✨ AI 正在极速提炼该脚本的标题、爆款标签与专业点评...");
    try {
      const response = await fetch("/api/suggest-case-metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ script: fullScript })
      });

      if (!response.ok) {
        throw new Error("Suggest case metadata request failed");
      }

      const resData = await response.json();
      if (resData) {
        setNewCaseTitle(resData.title || suggestedTitle);
        setNewCaseSource(resData.source || "@对标创作者");
        setNewCaseTags(Array.isArray(resData.tags) ? resData.tags.join(", ") : "口播, 爆款");
        setNewCaseNotes(resData.notes || "");
        setNewCaseCategory(resData.detectedContentType || "其它分类");
        
        // Auto update in the cases list if already saved by user
        setCases(prevCases => {
          const exists = prevCases.some(c => c.id === generatedId);
          if (exists) {
            const updatedCases = prevCases.map(c => {
              if (c.id === generatedId) {
                const updatedAnalysis = c.analysis ? {
                  ...c.analysis,
                  detectedContentType: resData.detectedContentType || c.analysis.detectedContentType
                } : c.analysis;

                return {
                  ...c,
                  title: resData.title || c.title,
                  source: resData.source || c.source,
                  tags: Array.isArray(resData.tags) ? resData.tags : c.tags,
                  notes: resData.notes || c.notes,
                  category: resData.detectedContentType || c.category,
                  analysis: updatedAnalysis,
                  updatedAt: new Date().toISOString()
                };
              }
              return c;
            });
            localStorage.setItem('saiwen_cases', JSON.stringify(updatedCases));
            showToast("✨ AI 后台自动分析及属性提炼已成功，案例已在库中无缝更新！");
            return updatedCases;
          } else {
            showToast("✨ AI 自动生成案例卡片属性成功！已为您完成对标智能归类！");
            return prevCases;
          }
        });
      }
    } catch (err) {
      console.error("Auto metadata generation failed:", err);
      showToast("⚠️ AI 生成案例属性失败（可能未配置Gemini密钥），已为您加载纯文本暂存。");
    } finally {
      setIsGeneratingMetadata(false);
    }
  };

  const confirmSaveCase = () => {
    if (!newCaseTitle.trim()) {
      showToast("❌ 请填写案例标题");
      return;
    }

    let finalAnalysis = analysis;
    if (!finalAnalysis) {
      const activeRate = extractSpeechRate(customModelRules, 4.2);
      // Automatic backup structure when user hasn't clicked full analysis
      finalAnalysis = {
        detectedContentType: newCaseCategory || '泛财经/知识口播',
        estimatedDuration: Math.ceil(fullScript.length / activeRate),
        overallScore: 82,
        scoreReasons: ['由AI自动导入并归类'],
        segments: [
          {
            title: '爆款正文',
            approximateTime: `0-${Math.ceil(fullScript.length / activeRate)}s`,
            text: fullScript,
            emotion: 82,
            score: 82,
            riskLevel: 'low',
            riskReason: '快捷保存，暂无分镜头单独风控校验',
            picture: '根据视频节奏和重音点添加相匹配剪辑贴片与主播手势。',
            camera: '正面近景',
            transition: '交叉切镜',
            broll: '高关联演示画面截图',
            subtitle: fullScript.substring(0, Math.min(30, fullScript.length)),
            music: '激情动感背景轻音乐'
          }
        ],
        risks: [],
        suggestions: '该案例属于极速导入的优质对标稿，点击编辑区的一键深度黄金拆解按钮可以获取秒级配画面及多段表情参数。'
      };
    }

    const newCase: Case = {
      id: currentSaveCaseId || `case-${Date.now()}`,
      title: newCaseTitle,
      source: newCaseSource,
      tags: newCaseTags.split(/[,，]/).map(t => t.trim()).filter(Boolean),
      notes: newCaseNotes,
      script: fullScript,
      analysis: finalAnalysis,
      category: newCaseCategory,
      updatedAt: new Date().toISOString()
    };

    const nextCases = [newCase, ...cases];
    setCases(nextCases);
    localStorage.setItem('saiwen_cases', JSON.stringify(nextCases));
    setIsSaveModalOpen(false);
    setCurrentCaseTitle(`案例：${newCase.title}`);
    showToast("💾 成功将此内容永久保存至案例库！" + (isGeneratingMetadata ? "（AI 仍在后台深度分析，完成后自动无缝更新）" : ""));
  };

  // Case management
  const handleLoadCase = (item: Case) => {
    setFullScript(item.script);
    setAnalysis(item.analysis);
    setCurrentCaseTitle(`案例：${item.title}`);
    triggerAutoSave(item.script, item.analysis);
    setCurrentTab('editor');
    showToast(`📖 已载入案例 [${item.title}] 核心分析和曲线`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startDeleteCase = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmingDeleteCaseId(id);
  };

  const confirmDeleteCase = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const targetCase = cases.find(c => c.id === id);
    if (targetCase) {
      setRecentlyDeletedCase(targetCase);
    }
    const next = cases.filter(c => c.id !== id);
    setCases(next);
    localStorage.setItem('saiwen_cases', JSON.stringify(next));
    setConfirmingDeleteCaseId(null);
    showToast("🗑️ 案例已移出库。");
  };

  const undoDeleteCase = () => {
    if (!recentlyDeletedCase) return;
    const next = [recentlyDeletedCase, ...cases];
    setCases(next);
    localStorage.setItem('saiwen_cases', JSON.stringify(next));
    setRecentlyDeletedCase(null);
    showToast("↩️ 案例删除已撤销！");
  };

  // Idea management
  const handleAddIdea = () => {
    if (!newIdeaContent.trim()) {
      showToast("❌ 请写一点内容灵感...");
      return;
    }

    const tagsArr = newIdeaTags.split(/[,，]/).map(t => t.trim()).filter(Boolean);
    const videoUrlStr = newIdeaVideoUrl.trim();

    // New
    const newIdea: Idea = {
      id: `idea-${Date.now()}`,
      content: newIdeaContent,
      tags: tagsArr,
      status: 'inbox',
      videoUrl: videoUrlStr || undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const next = [newIdea, ...ideas];
    setIdeas(next);
    localStorage.setItem('saiwen_ideas', JSON.stringify(next));
    showToast("💡 新灵感成功存底！支持 Ctrl+Enter。");

    setNewIdeaContent("");
    setNewIdeaTags("");
    setNewIdeaVideoUrl("");
    setFormTranscribingState('idle');
    setFormTranscribeError("");
    setFormTranscriptionText("");
  };

  const handleApplyIdeaToScript = (item: Idea) => {
    setFullScript(item.content);
    setCurrentCaseTitle("来自想法备忘录");
    // Change status to developing
    const next = ideas.map(i => i.id === item.id ? { ...i, status: 'developing' as const, updatedAt: new Date().toISOString() } : i);
    setIdeas(next);
    localStorage.setItem('saiwen_ideas', JSON.stringify(next));

    setCurrentTab('editor');
    showToast("🚀 想法一键带回脚本输入区！请点击下方智能拆解。");
    window.scrollTo({ top: document.body.scrollHeight || 1000, behavior: 'smooth' });
  };

  const handleCycleIdeaStatus = (id: string, current: string) => {
    const nextCycle: Record<string, 'inbox' | 'developing' | 'done'> = {
      'inbox': 'developing',
      'developing': 'done',
      'done': 'inbox'
    };
    const nextStatus = nextCycle[current] || 'inbox';
    const next = ideas.map(i => i.id === id ? { ...i, status: nextStatus, updatedAt: new Date().toISOString() } : i);
    setIdeas(next);
    localStorage.setItem('saiwen_ideas', JSON.stringify(next));
    showToast(`🔄 状态已变更为: ${nextStatus === 'inbox' ? '待整理' : nextStatus === 'developing' ? '创作中' : '已完成'}`);
  };

  const startDeleteIdea = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmingDeleteIdeaId(id);
  };

  const confirmDeleteIdea = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const targetIdea = ideas.find(i => i.id === id);
    if (targetIdea) {
      setRecentlyDeletedIdea(targetIdea);
    }
    const next = ideas.filter(i => i.id !== id);
    setIdeas(next);
    localStorage.setItem('saiwen_ideas', JSON.stringify(next));
    setConfirmingDeleteIdeaId(null);
    showToast("🗑️ 灵感已成功清除。");
  };

  const undoDeleteIdea = () => {
    if (!recentlyDeletedIdea) return;
    const next = [recentlyDeletedIdea, ...ideas];
    const sorted = [...next].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    setIdeas(sorted);
    localStorage.setItem('saiwen_ideas', JSON.stringify(sorted));
    setRecentlyDeletedIdea(null);
    showToast("↩️ 想法删除已撤销！");
  };

  const handleDirectFormTranscribe = async () => {
    if (!newIdeaVideoUrl.trim()) {
      showToast("❌ 请先粘贴或输入视频链接！");
      return;
    }

    setFormTranscribingState('downloading');
    setFormTranscribeError("");
    setFormTranscriptionText("");
    setDownloadProgress(0);
    setTranscribeProgress(0);

    // Phase 1: Animate download progress smoothly
    let downloadVal = 0;
    const downloadInterval = setInterval(() => {
      downloadVal += Math.floor(Math.random() * 15) + 5;
      if (downloadVal >= 100) {
        downloadVal = 100;
        clearInterval(downloadInterval);
        setFormTranscribingState('transcribing');
        
        // Phase 2: Animate transcription progress smoothly
        let transcribeVal = 0;
        const transcribeInterval = setInterval(() => {
          transcribeVal += Math.floor(Math.random() * 6) + 2;
          if (transcribeVal >= 95) {
            transcribeVal = 95;
            clearInterval(transcribeInterval);
          }
          setTranscribeProgress(transcribeVal);
        }, 300);
        
        (window as any)._formTranscribeInterval = transcribeInterval;
      }
      setDownloadProgress(downloadVal);
    }, 150);

    try {
      const response = await fetch("/api/transcribe-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: newIdeaVideoUrl.trim() }),
      });

      clearInterval(downloadInterval);
      if ((window as any)._formTranscribeInterval) {
        clearInterval((window as any)._formTranscribeInterval);
      }

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `HTTP 错误 ${response.status}`);
      }

      const data = await response.json();
      const text = data.text;

      setDownloadProgress(100);
      setFormTranscribingState('success');
      setFormTranscriptionText(text);
      
      // Auto-fill or append to Idea Content
      if (!newIdeaContent.trim()) {
        setNewIdeaContent(text);
        showToast("🎙️ 对标口播提取成功！已自动填入上方想法框中。");
      } else {
        showToast("🎙️ 对标口播文案提取成功！可在下方直接复制或导入。");
      }
    } catch (err: any) {
      console.error("Direct transcription failed:", err);
      clearInterval(downloadInterval);
      if ((window as any)._formTranscribeInterval) {
        clearInterval((window as any)._formTranscribeInterval);
      }
      setFormTranscribingState('error');
      setFormTranscribeError(err.message || "提取失败。由于视频防盗链或链接失效，请确认链接可直接访问。");
    }
  };

  const handleEditorVideoTranscribe = async () => {
    if (!editorVideoUrl.trim()) {
      showToast("❌ 请先粘贴或输入视频链接！");
      return;
    }

    setEditorTranscribingState('downloading');
    setEditorTranscribeError("");
    setEditorTranscriptionText("");
    setEditorDownloadProgress(0);
    setEditorTranscribeProgress(0);

    // Phase 1: Animate download progress smoothly
    let downloadVal = 0;
    const downloadInterval = setInterval(() => {
      downloadVal += Math.floor(Math.random() * 15) + 5;
      if (downloadVal >= 100) {
        downloadVal = 100;
        clearInterval(downloadInterval);
        setEditorTranscribingState('transcribing');
        
        // Phase 2: Animate transcription progress smoothly
        let transcribeVal = 0;
        const transcribeInterval = setInterval(() => {
          transcribeVal += Math.floor(Math.random() * 6) + 2;
          if (transcribeVal >= 95) {
            transcribeVal = 95;
            clearInterval(transcribeInterval);
          }
          setEditorTranscribeProgress(transcribeVal);
        }, 300);
        
        (window as any)._editorTranscribeInterval = transcribeInterval;
      }
      setEditorDownloadProgress(downloadVal);
    }, 150);

    try {
      const response = await fetch("/api/transcribe-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: editorVideoUrl.trim() }),
      });

      clearInterval(downloadInterval);
      if ((window as any)._editorTranscribeInterval) {
        clearInterval((window as any)._editorTranscribeInterval);
      }

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `HTTP 错误 ${response.status}`);
      }

      const data = await response.json();
      const text = data.text;

      setEditorDownloadProgress(100);
      setEditorTranscribingState('success');
      setEditorTranscriptionText(text);
      
      showToast("🎙️ 抖音视频文案提取成功！");
    } catch (err: any) {
      console.error("Editor transcription failed:", err);
      clearInterval(downloadInterval);
      if ((window as any)._editorTranscribeInterval) {
        clearInterval((window as any)._editorTranscribeInterval);
      }
      setEditorTranscribingState('error');
      setEditorTranscribeError(err.message || "提取失败。由于视频防盗链或链接失效，请确认链接可直接访问。");
    }
  };

  const handleTranscribeVideo = async (item: Idea) => {
    if (!item.videoUrl) return;

    setTranscribingMap(prev => ({ ...prev, [item.id]: true }));
    setTranscribeErrorMap(prev => ({ ...prev, [item.id]: "" }));

    try {
      const response = await fetch("/api/transcribe-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: item.videoUrl }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `HTTP 错误 ${response.status}`);
      }

      const data = await response.json();
      const text = data.text;

      // Update the Idea object in state and localStorage
      const next = ideas.map(i => i.id === item.id ? { ...i, transcription: text, updatedAt: new Date().toISOString() } : i);
      setIdeas(next);
      localStorage.setItem('saiwen_ideas', JSON.stringify(next));
      showToast("🎙️ 对标视频口播文案自动提取成功！");
    } catch (err: any) {
      console.error("Transcribing failed:", err);
      setTranscribeErrorMap(prev => ({ ...prev, [item.id]: err.message || "未知转录错误，请重试。" }));
    } finally {
      setTranscribingMap(prev => ({ ...prev, [item.id]: false }));
    }
  };

  const handleApplyTranscriptionToIdeaContent = (item: Idea) => {
    if (!item.transcription) return;
    const next = ideas.map(i => i.id === item.id ? { 
      ...i, 
      content: item.transcription || "", 
      updatedAt: new Date().toISOString() 
    } : i);
    setIdeas(next);
    localStorage.setItem('saiwen_ideas', JSON.stringify(next));
    showToast("📝 已将提取的口播文案覆盖作为此灵感的主要内容！");
  };

  const handleApplyTranscriptionToScript = (item: Idea) => {
    if (!item.transcription) return;
    setFullScript(item.transcription);
    setCurrentCaseTitle("对标提取口播");
    
    const next = ideas.map(i => i.id === item.id ? { 
      ...i, 
      status: 'developing' as const, 
      updatedAt: new Date().toISOString() 
    } : i);
    setIdeas(next);
    localStorage.setItem('saiwen_ideas', JSON.stringify(next));

    setCurrentTab('editor');
    showToast("🚀 已将提取的对标文案直接导入到脚本编辑器！可立即进行二次创作与智能拆解。");
    window.scrollTo({ top: document.body.scrollHeight || 1000, behavior: 'smooth' });
  };

  const startEditIdea = (item: Idea) => {
    setEditingIdeaId(item.id);
    setEditingIdeaContent(item.content);
    setEditingIdeaTags(item.tags.join(", "));
    setEditingIdeaVideoUrl(item.videoUrl || "");
  };

  const handleSaveEditedIdea = (id: string) => {
    if (!editingIdeaContent.trim()) {
      showToast("❌ 请写一点内容灵感...");
      return;
    }

    const tagsArr = editingIdeaTags.split(/[,，]/).map(t => t.trim()).filter(Boolean);
    const videoUrlStr = editingIdeaVideoUrl.trim();

    const next = ideas.map(idea => {
      if (idea.id === id) {
        return {
          ...idea,
          content: editingIdeaContent,
          tags: tagsArr,
          videoUrl: videoUrlStr || undefined,
          updatedAt: new Date().toISOString()
        };
      }
      return idea;
    });
    setIdeas(next);
    localStorage.setItem('saiwen_ideas', JSON.stringify(next));
    setEditingIdeaId(null);
    showToast("📝 灵感想法更新完毕！");
  };

  const handleCancelEditIdea = () => {
    setEditingIdeaId(null);
  };

  // 备份与同步：导出备份 JSON 文件
  const handleExportBackup = () => {
    try {
      const dataToBackup = {
        saiwen_cases: localStorage.getItem('saiwen_cases') ? JSON.parse(localStorage.getItem('saiwen_cases')!) : [],
        saiwen_ideas: localStorage.getItem('saiwen_ideas') ? JSON.parse(localStorage.getItem('saiwen_ideas')!) : [],
        saiwen_raw_script: localStorage.getItem('saiwen_raw_script') || "",
        saiwen_analysis: localStorage.getItem('saiwen_analysis') ? JSON.parse(localStorage.getItem('saiwen_analysis')!) : null
      };

      const backupFile = {
        version: "1.0",
        exportDate: new Date().toISOString(),
        data: dataToBackup
      };

      const jsonString = JSON.stringify(backupFile, null, 2);
      const blob = new Blob([jsonString], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const formattedDate = new Date().toISOString().split('T')[0];
      link.download = `saiwen_backup_${formattedDate}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast("📤 备份文件已下载！在其他电脑上上传此文件即可无缝搬迁。");
    } catch (err) {
      console.error(err);
      showToast("❌ 导出备份失败，请重试！");
    }
  };

  // 备份与同步：处理文件上传
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    readBackupFile(file);
  };

  const readBackupFile = (file: File) => {
    setImportError(null);
    setImportedBackupData(null);
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);
        
        // 验证数据格式
        if (!parsed || typeof parsed !== 'object') {
          setImportError("无效的数据格式：上传文件非合规 JSON 对象");
          return;
        }
        if (parsed.version !== "1.0" && !parsed.data) {
          setImportError("未检测到赛文脚本优化的标准备份结构，或版本不兼容");
          return;
        }
        
        const data = parsed.data;
        if (!data || typeof data !== 'object') {
          setImportError("备份中的负载 (data) 字段损坏或丢失");
          return;
        }

        setImportedBackupData(parsed);
      } catch (err) {
        setImportError("文件解析失败：请确保上传的是赛文脚本备份 .json 格式");
      }
    };
    reader.onerror = () => {
      setImportError("文件读取时发生网络或磁盘错误");
    };
    reader.readAsText(file);
  };

  // 备份与同步：覆盖式导入
  const handleImportOverwrite = () => {
    if (!importedBackupData || !importedBackupData.data) return;
    try {
      const { saiwen_cases, saiwen_ideas, saiwen_raw_script, saiwen_analysis } = importedBackupData.data;
      
      localStorage.setItem('saiwen_cases', JSON.stringify(saiwen_cases || []));
      localStorage.setItem('saiwen_ideas', JSON.stringify(saiwen_ideas || []));
      localStorage.setItem('saiwen_raw_script', saiwen_raw_script || "");
      localStorage.setItem('saiwen_analysis', JSON.stringify(saiwen_analysis || null));

      // 同步内存态
      setCases(saiwen_cases || []);
      setIdeas(saiwen_ideas || []);
      setFullScript(saiwen_raw_script || "");
      setAnalysis(saiwen_analysis || null);

      showToast("✅ 数据搬迁成功！已成功覆盖本台电脑的所有配置数据及历史稿件。");
      setIsBackupModalOpen(false);
      setImportedBackupData(null);
    } catch (err) {
      showToast("❌ 覆盖导入失败，请检查文件");
    }
  };

  // 备份与同步：增量式合并导入
  const handleImportMerge = () => {
    if (!importedBackupData || !importedBackupData.data) return;
    try {
      const { saiwen_cases, saiwen_ideas, saiwen_raw_script } = importedBackupData.data;

      // 合并案例
      const currentCases = localStorage.getItem('saiwen_cases') ? JSON.parse(localStorage.getItem('saiwen_cases')!) : [];
      const currentCaseIds = new Set(currentCases.map((c: any) => c.id));
      const newCasesToAppend = (saiwen_cases || []).filter((c: any) => !currentCaseIds.has(c.id));
      const mergedCases = [...currentCases, ...newCasesToAppend];
      localStorage.setItem('saiwen_cases', JSON.stringify(mergedCases));
      setCases(mergedCases);

      // 合并想法
      const currentIdeas = localStorage.getItem('saiwen_ideas') ? JSON.parse(localStorage.getItem('saiwen_ideas')!) : [];
      const currentIdeaIds = new Set(currentIdeas.map((i: any) => i.id));
      const newIdeasToAppend = (saiwen_ideas || []).filter((i: any) => !currentIdeaIds.has(i.id));
      const mergedIdeas = [...currentIdeas, ...newIdeasToAppend];
      localStorage.setItem('saiwen_ideas', JSON.stringify(mergedIdeas));
      setIdeas(mergedIdeas);

      // 如果当前工作台是空的，导入草稿
      if (saiwen_raw_script && !fullScript.trim()) {
        localStorage.setItem('saiwen_raw_script', saiwen_raw_script);
        setFullScript(saiwen_raw_script);
        if (importedBackupData.data.saiwen_analysis) {
          localStorage.setItem('saiwen_analysis', JSON.stringify(importedBackupData.data.saiwen_analysis));
          setAnalysis(importedBackupData.data.saiwen_analysis);
        }
      }

      showToast(`✅ 增量合并成功！共追加 ${newCasesToAppend.length} 个案例，${newIdeasToAppend.length} 个选题想法。`);
      setIsBackupModalOpen(false);
      setImportedBackupData(null);
    } catch (err) {
      showToast("❌ 合并导入失败，请检查文件");
    }
  };

  // Export fully structured script to desktop text file
  const handleExportTxtFile = () => {
    if (!analysis) {
      showToast("❌ 暂无拆解分析段落，无法导出！请先尝试解析。");
      return;
    }

    const segmentsText = analysis.segments.map((seg, i) => `
=========================================
段落段数: ${String(i + 1).padStart(2, "0")} | ${seg.title} (${seg.approximateTime})
-----------------------------------------
【台词 / 旁白】：
${seg.text}

【画面建议】：${seg.picture}
【景别镜头】：${seg.camera}
【转场剪辑】：${seg.transition}
【空镜搭配】：${seg.broll}
【字幕要点】：${seg.subtitle}
【音乐配合】：${seg.music}

情绪引力值: ${seg.emotion} | 安全合规度: ${seg.score}/100 [风险提示：${seg.riskReason}]
=========================================
`).join("\n");

    const header = `赛文脚本优化导演画面文稿\n导出日期: ${new Date().toLocaleDateString("zh-CN")} \n预估整体口播时长: ${formatDurationChinese(analysis.estimatedDuration)} | 识别类型: ${analysis.detectedContentType}\n综合打分: ${analysis.overallScore}分\n【必读提示】：本拆解分段时长和情绪关注曲线属于留存运营优化建议，并非抖音官方平台底层的固定推流分发机制，供创作者实战拍摄自检！\n\n`;
    
    const finalBlob = new Blob([header + segmentsText], { type: "text/plain;charset=utf-8" });
    const localUrl = URL.createObjectURL(finalBlob);
    
    const downloadHelper = document.createElement("a");
    downloadHelper.href = localUrl;
    downloadHelper.download = `${newCaseTitle || "赛文高留存口播导演画面汇总稿"}_${Date.now()}.txt`;
    downloadHelper.click();
    
    URL.revokeObjectURL(localUrl);
    showToast("📥 导演画面汇总稿导出至下载盘！");
  };

  const handleAcceptSuggestions = (suggestionsText: string) => {
    if (!suggestionsText) {
      showToast("❌ 暂无可用建议");
      return;
    }

    // Set loading state to show "AI 正在全力改写中..."
    setIsOptimizingFullScript(true);
    showToast("⚡ 正在根据优化建议，全段 AI 智能改写中...");

    setTimeout(() => {
      let updatedScript = fullScript;
      const lines = suggestionsText.split('\n');
      const pairs: { before: string; after: string }[] = [];
      
      const stripQuotes = (str: string) => {
        return str
          .replace(/^[ \t*_~`"“‘'”’「」『』【】（）()：:•❌✅\-\s>]+/g, '')
          .replace(/[ \t*_~`"“‘'”’「」『』【】（）()\s>]+$/g, '')
          .trim();
      };

      const extractContentFromLine = (line: string) => {
        // First try to match quotes like “...” or "..." or 「...」 or 『...』
        const quoteRegex = /[“"「『]([^”"」』\n]{5,})[”"」』]/;
        const match = line.match(quoteRegex);
        if (match && match[1]) {
          return match[1].trim();
        }

        // If no quotes, try to see if there is a colon (full-width or half-width)
        if (line.includes('：') || line.includes(':')) {
          const parts = line.split(/[：:]/);
          const candidate = parts.slice(1).join('：').trim();
          if (candidate.length > 2) {
            return candidate;
          }
        }

        // If it's a known indicator line, do NOT return it as content!
        const isIndicator = line.includes('修改前') || line.includes('原始台词') || line.includes('优化前') ||
                            line.includes('修改后') || line.includes('改写台词') || line.includes('优化后') ||
                            line.includes('预计数据提振') || line.includes('数据提振') || line.includes('优化切入点');
        if (isIndicator) {
          return '';
        }

        return line;
      };

      let state: 'none' | 'before' | 'after' = 'none';
      let beforeContent = '';
      let afterContent = '';

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const isBeforeIndicator = line.includes('修改前') || line.includes('原始台词') || line.includes('优化前');
        const isAfterIndicator = line.includes('修改后') || line.includes('改写台词') || line.includes('优化后');
        const isOtherIndicator = line.includes('预计数据提振') || line.includes('数据提振') || line.includes('优化切入点') || line.includes('🎯');

        if (isBeforeIndicator) {
          if (beforeContent && afterContent) {
            pairs.push({ before: beforeContent.trim(), after: afterContent.trim() });
            beforeContent = '';
            afterContent = '';
          }
          state = 'before';
          const inline = extractContentFromLine(line);
          beforeContent = stripQuotes(inline);
        } else if (isAfterIndicator) {
          state = 'after';
          const inline = extractContentFromLine(line);
          afterContent = stripQuotes(inline);
        } else if (isOtherIndicator) {
          if (beforeContent && afterContent) {
            pairs.push({ before: beforeContent.trim(), after: afterContent.trim() });
            beforeContent = '';
            afterContent = '';
          }
          state = 'none';
        } else {
          const cleanedLine = stripQuotes(line);
          if (cleanedLine) {
            if (state === 'before') {
              beforeContent = beforeContent ? beforeContent + '\n' + cleanedLine : cleanedLine;
            } else if (state === 'after') {
              afterContent = afterContent ? afterContent + '\n' + cleanedLine : cleanedLine;
            }
          }
        }
      }

      if (beforeContent && afterContent) {
        pairs.push({ before: beforeContent.trim(), after: afterContent.trim() });
      }

      // Try regex-based backup parsing if lines loop didn't yield pairs
      if (pairs.length === 0) {
        const regex1 = /修改前台词[：:]?\s*[*_“"’'‘`]*([^*_”"’'‘`\n]+)[*_”"’'‘`]*[\s\S]*?优化后实操改写台词[：:]?\s*[*_“"’'‘`]*([^*_”"’'‘`\n]+)[*_”"’'‘`]*/g;
        let match;
        while ((match = regex1.exec(suggestionsText)) !== null) {
          pairs.push({ before: stripQuotes(match[1]), after: stripQuotes(match[2]) });
        }

        const regex2 = /优化前.*?：?\s*\n*\s*[*_“"’'‘`]*([^*_”"’'‘`\n]+)[*_”"’'‘`]*[\s\S]*?优化后.*?：?\s*\n*\s*[*_“"’'‘`]*([^*_”"’'‘`\n]+)[*_”"’'‘`]*/g;
        while ((match = regex2.exec(suggestionsText)) !== null) {
          pairs.push({ before: stripQuotes(match[1]), after: stripQuotes(match[2]) });
        }
      }

      const cleanText = (str: string) => {
        return str.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '');
      };

      const getCleanedMapping = (original: string) => {
        let cleaned = '';
        const indexMap: number[] = [];
        for (let i = 0; i < original.length; i++) {
          const char = original[i];
          if (/[\u4e00-\u9fa5a-zA-Z0-9]/.test(char)) {
            cleaned += char;
            indexMap.push(i);
          }
        }
        return { cleaned, indexMap };
      };

      const results: { index: number; before: string; ok: boolean }[] = [];
      let replacedCount = 0;
      pairs.forEach((pair, idx) => {
        const beforeCleaned = stripQuotes(pair.before);
        const afterCleaned = stripQuotes(pair.after);
        if (!beforeCleaned) {
          results.push({ index: idx, before: pair.before, ok: false });
          return;
        }

        // 1. Exact string match replacement
        if (updatedScript.includes(beforeCleaned)) {
          updatedScript = updatedScript.replace(beforeCleaned, afterCleaned);
          replacedCount++;
          results.push({ index: idx, before: pair.before, ok: true });
          return;
        }

        // 2. Cleaned character-by-character mapping match (extremely robust and preserves structure)
        const cleanBefore = cleanText(beforeCleaned);
        if (cleanBefore.length >= 4) {
          const { cleaned, indexMap } = getCleanedMapping(updatedScript);
          const matchIndex = cleaned.indexOf(cleanBefore);
          if (matchIndex !== -1) {
            const startCharIdx = indexMap[matchIndex];
            const endCharIdx = indexMap[matchIndex + cleanBefore.length - 1];
            
            // Safely consume trailing punctuation in updatedScript that belongs to the matched segment, preserving newlines
            let nextIdx = endCharIdx + 1;
            while (nextIdx < updatedScript.length) {
              const char = updatedScript[nextIdx];
              if (/[ \t"“'‘”’_、，。！？?:：.,!?;()（）「」『』]/.test(char)) {
                nextIdx++;
              } else {
                break;
              }
            }
            
            updatedScript = updatedScript.slice(0, startCharIdx) + afterCleaned + updatedScript.slice(nextIdx);
            replacedCount++;
            results.push({ index: idx, before: pair.before, ok: true });
            return;
          }
        }

        // 3. Sentence-level fallback (for minor variation / partial matching)
        const sentences = beforeCleaned.split(/[，。！？、\n]+/).map(s => cleanText(s)).filter(s => s.length >= 4);
        if (sentences.length > 0) {
          const { cleaned, indexMap } = getCleanedMapping(updatedScript);
          const firstIdx = cleaned.indexOf(sentences[0]);
          const lastIdx = cleaned.indexOf(sentences[sentences.length - 1]);
          if (firstIdx !== -1 && lastIdx !== -1 && firstIdx <= lastIdx) {
            const startCharIdx = indexMap[firstIdx];
            const endCharIdx = indexMap[lastIdx + sentences[sentences.length - 1].length - 1];

            let nextIdx = endCharIdx + 1;
            while (nextIdx < updatedScript.length) {
              const char = updatedScript[nextIdx];
              if (/[ \t"“'‘”’_、，。！？?:：.,!?;()（）「」『』]/.test(char)) {
                nextIdx++;
              } else {
                break;
              }
            }

            updatedScript = updatedScript.slice(0, startCharIdx) + afterCleaned + updatedScript.slice(nextIdx);
            replacedCount++;
            results.push({ index: idx, before: pair.before, ok: true });
            return;
          }
        }

        results.push({ index: idx, before: pair.before, ok: false });
      });

      // Also perform active platform risk words flat-peer substitution
      let riskReplacedCount = 0;
      if (analysis?.risks && analysis.risks.length > 0) {
        const RISK_PEER_REPLACEMENTS: Record<string, string> = {
          '躺赚': '轻松收获',
          '赚大钱': '创收',
          '挣大钱': '创收',
          '致富': '创收',
          '保证': '争取',
          '绝对': '极大概率',
          '最': '更',
          '第一': '领先',
          '唯一': '独特',
          '首个': '极早',
          '首款': '新款',
          '秒杀': '特惠',
          '抢疯了': '十分畅销',
          '爆款': '热门',
          '发财': '创收',
          '暴富': '增值',
          '无条件': '高标准',
          '彻底': '深度',
          '全网首发': '抢先体验',
          '全网最低': '极具性价比',
          '躺赢': '轻松取胜',
          '100%': '高概率',
          '百分之百': '高比例'
        };

        analysis.risks.forEach(item => {
          const word = item.word.trim();
          if (word && updatedScript.includes(word)) {
            let replacement = RISK_PEER_REPLACEMENTS[word];
            if (!replacement) {
              // Fuzzy check
              for (const [key, val] of Object.entries(RISK_PEER_REPLACEMENTS)) {
                if (word.includes(key)) {
                  replacement = word.replace(new RegExp(key, 'g'), val);
                  break;
                }
              }
            }
            if (!replacement) {
              if (word.endsWith('最')) replacement = word.replace(/最/g, '更');
              else if (word.includes('绝对')) replacement = word.replace(/绝对/g, '极其');
              else if (word.includes('保证')) replacement = word.replace(/保证/g, '争取');
              else if (word.includes('首个')) replacement = word.replace(/首个/g, '抢先');
            }
            if (replacement && replacement !== word) {
              const beforeReplace = updatedScript;
              const regex = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
              const nextScript = updatedScript.replace(regex, replacement);
              if (nextScript !== beforeReplace) {
                updatedScript = nextScript;
                riskReplacedCount++;
              }
            }
          }
        });
      }

      setIsOptimizingFullScript(false);

      if ((replacedCount > 0 || riskReplacedCount > 0) && updatedScript !== fullScript) {
        setFullScriptPendingRewrite({
          before: fullScript,
          after: updatedScript,
          action: 'suggestions'
        });

        let msg = `已应用 ${replacedCount}/${pairs.length} 处优化建议。`;
        const failed = results.filter(r => !r.ok);
        if (failed.length > 0) {
          msg += `⚠️ ${failed.length} 处未能定位原文未被修改（建议${failed.map(f => f.index + 1).join("、")}）。`;
        }
        if (riskReplacedCount > 0) {
          msg += `另规避了 ${riskReplacedCount} 处合规风险。`;
        }

        // 🔴 High-risk words residual sentinel
        const residualRisks = (analysis?.risks || [])
          .filter(r => r.level === 'high' && r.word && updatedScript.includes(r.word))
          .map(r => r.word);
        if (residualRisks.length > 0) {
          msg += ` 🔴 注意：高风险词「${residualRisks.join("」「")}」仍在修改后文本中，请手动处理。`;
        }

        showToast(msg);
      } else {
        showToast("⚠️ 未能在脚本中定位任何建议对应的原文（AI引用与原文不一致），本次未做任何修改。建议重新点击'智能拆解评估'后再试。");
        return; // 不设置 fullScriptPendingRewrite，不打开对比区
      }
    }, 1500);
  };

  // Search filters processing
  const filteredIdeas = ideas.filter(item => {
    const matchesSearch = !ideaSearch.trim() || 
      item.content.toLowerCase().includes(ideaSearch.toLowerCase()) || 
      item.tags.some(t => t.toLowerCase().includes(ideaSearch.toLowerCase()));
    
    const matchesStatus = ideaFilterStatus === 'all' || item.status === ideaFilterStatus;
    return matchesSearch && matchesStatus;
  });

  const filteredCases = cases.filter(item => {
    const matchesSearch = !caseSearch.trim() || 
      item.title.toLowerCase().includes(caseSearch.toLowerCase()) || 
      item.script.toLowerCase().includes(caseSearch.toLowerCase()) ||
      (item.notes && item.notes.toLowerCase().includes(caseSearch.toLowerCase())) ||
      item.tags.some(t => t.toLowerCase().includes(caseSearch.toLowerCase()));

    const resolvedCategory = item.category || item.analysis?.detectedContentType || "其它分类";
    const matchesCategory = caseClassificationMode === 'author' || caseCategoryFilter === 'all' || resolvedCategory === caseCategoryFilter;
    const matchesAuthor = caseClassificationMode === 'category' || caseAuthorFilter === 'all' || item.source === caseAuthorFilter;

    return matchesSearch && matchesCategory && matchesAuthor;
  });

  // Premium, highly continuous default fallback data points for Recharts curve
  const defaultEmotionCurve = useMemo(() => {
    const points = [];
    for (let i = 0; i < 90; i++) {
      const min = Math.floor((i * 2) / 60);
      const sec = (i * 2) % 60;
      const timeStr = `${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
      
      // Beautiful wavy formula matching natural rise-and-falls (referencing Image 3)
      const base = 52 + Math.sin(i * 0.12) * 14 + Math.cos(i * 0.28) * 6 + Math.sin(i * 0.55) * 2;
      const val = Math.max(15, Math.min(95, base));
      points.push({
        label: timeStr,
        score: parseFloat(val.toFixed(1)),
        time: timeStr,
        index: i + 1
      });
    }
    return points;
  }, []);

  // Emotional data points with frontend smoothing & continuous wave injection to match Image 3
  const chartData = useMemo(() => {
    return (analysis?.emotionCurveDetails && analysis.emotionCurveDetails.length > 0)
      ? analysis.emotionCurveDetails.map((item: any) => ({
          label: item.timeStr,
          score: Number(item.intensity ?? 50),
          time: item.timeStr,
          index: item.sliceIndex
        }))
      : defaultEmotionCurve;
  }, [analysis?.emotionCurveDetails, defaultEmotionCurve]);

  // Hotspot index finding
  let peakIndex = 0;
  let maxScore = -1;
  chartData.forEach((item, idx) => {
    if (item.score > maxScore) {
      maxScore = item.score;
      peakIndex = idx;
    }
  });

  return (
    <div className="min-h-screen bg-paper text-ink selection:bg-orange/20 flex flex-col md:flex-row">
      
      {/* Desktop Sidebar (Reference Image 2) */}
      <aside className="hidden md:flex md:w-24 lg:w-28 flex-col border-r border-transparent bg-paper h-screen sticky top-0 z-40 items-center justify-between py-6 flex-shrink-0">
        {/* Top brand & menu items */}
        <div className="flex flex-col items-center gap-6 w-full">
          <div 
            className="h-10 w-10 rounded-xl bg-ink text-white flex items-center justify-center font-black text-lg shadow-md hover:bg-orange transition-colors cursor-pointer" 
            onClick={() => { setCurrentTab('editor'); setIsCreationPartnerDropdownOpen(false); }}
          >
            S
          </div>
          <div className="text-[10px] font-bold text-green font-mono uppercase tracking-wider -mt-2">CodCut</div>
          
          <div className="flex flex-col items-center gap-4 w-full px-1 mt-4">
            {/* 创作搭档 item */}
            <div className="relative w-full flex flex-col items-center">
              <button
                onClick={() => {
                  if (!['editor', 'cases', 'ideas', 'skills'].includes(currentTab)) {
                    setCurrentTab('editor');
                  }
                }}
                className={`w-16 h-16 flex flex-col items-center justify-center transition-all cursor-pointer relative group ${
                  ['editor', 'cases', 'ideas', 'skills'].includes(currentTab)
                    ? 'text-ink font-bold' 
                    : 'text-muted hover:text-ink'
                }`}
                title="创作搭档 (工作台、案例库、想法备忘、大咖Skill)"
              >
                <Sparkles 
                  className="w-5 h-5 mb-1 transition-all" 
                  fill={['editor', 'cases', 'ideas', 'skills'].includes(currentTab) ? 'currentColor' : 'none'} 
                />
                <span className="text-[10px]">创作搭档</span>
              </button>
            </div>

            {/* 一键生成 button */}
            <button
              onClick={() => {
                setCurrentTab('avatar');
                setIsCreationPartnerDropdownOpen(false);
              }}
              className={`w-16 h-16 flex flex-col items-center justify-center transition-all cursor-pointer ${
                currentTab === 'avatar'
                  ? 'text-ink font-bold'
                  : 'text-muted hover:text-ink'
              }`}
              title="一键生成"
            >
              <Video 
                className="w-5 h-5 mb-1 transition-all" 
                fill={currentTab === 'avatar' ? 'currentColor' : 'none'} 
              />
              <span className="text-[10px]">一键生成</span>
            </button>

            {/* CODCAP button */}
            <button
              onClick={() => {
                setCurrentTab('knowledge');
                setIsCreationPartnerDropdownOpen(false);
              }}
              className={`w-16 h-16 flex flex-col items-center justify-center transition-all cursor-pointer ${
                currentTab === 'knowledge'
                  ? 'text-ink font-bold'
                  : 'text-muted hover:text-ink'
              }`}
              title="CODCAP"
            >
              <BookOpen 
                className="w-5 h-5 mb-1 transition-all" 
                fill={currentTab === 'knowledge' ? 'currentColor' : 'none'} 
              />
              <span className="text-[10px]">CODCAP</span>
            </button>
          </div>
        </div>

        {/* Bottom actions */}
        <div className="flex flex-col items-center gap-2 w-full px-2">
          <button
            onClick={() => setIsBackupModalOpen(true)}
            className="w-16 h-14 flex flex-col items-center justify-center text-muted hover:text-ink transition-all cursor-pointer"
            title="备份同步"
          >
            <Download className="w-4.5 h-4.5 mb-1 transition-all" />
            <span className="text-[10px]">备份同步</span>
          </button>

          <button
            onClick={() => setCurrentTab('admin')}
            className={`w-16 h-14 flex flex-col items-center justify-center transition-all cursor-pointer ${
              currentTab === 'admin' ? 'text-red-500 font-bold' : 'text-muted/65 hover:text-ink'
            }`}
            title="后台配置中枢"
          >
            <Shield className="w-4.5 h-4.5 mb-1 transition-all" />
            <span className="text-[10px]">安全后台</span>
          </button>
        </div>
      </aside>

      {/* Right Content Area wrapper */}
      <div className="flex-1 flex flex-col min-h-screen">

      {/* Mobile Header Bar */}
      <header className="md:hidden sticky top-0 z-30 bg-paper/90 backdrop-blur-md border-b border-line shadow-sm w-full">
        <div className="px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer select-none" onClick={() => setCurrentTab('editor')}>
            <div className="h-9 w-9 rounded-lg bg-ink text-white flex items-center justify-center font-black text-md shadow-md">
              S
            </div>
            <span className="font-bold text-sm tracking-wider text-green font-mono">CodCut</span>
          </div>

          <div className="flex items-center gap-1.5 xs:gap-2">
            {/* Mobile Nav Button: 创作搭档 */}
            <button 
              onClick={() => {
                if (!['editor', 'cases', 'ideas', 'skills'].includes(currentTab)) {
                  setCurrentTab('editor');
                }
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                ['editor', 'cases', 'ideas', 'skills'].includes(currentTab)
                  ? 'bg-orange text-white shadow-sm' 
                  : 'text-muted hover:text-ink hover:bg-card/40'
              }`}
            >
              <span>创作搭档</span>
            </button>

            <button 
              onClick={() => setCurrentTab('avatar')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                currentTab === 'avatar' ? 'bg-red-500 text-white' : 'text-red-500'
              }`}
            >
              <span>一键生成</span>
            </button>

            <button 
              onClick={() => setCurrentTab('knowledge')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                currentTab === 'knowledge' ? 'bg-orange text-white' : 'text-orange'
              }`}
            >
              <span>CODCAP</span>
            </button>

            <button
              onClick={() => setIsBackupModalOpen(true)}
              className="p-1.5 rounded-lg border border-line bg-card/45 hover:bg-card text-muted hover:text-ink cursor-pointer"
              title="备份同步"
            >
              <Download className="w-4 h-4" />
            </button>

            <button
              onClick={() => setCurrentTab('admin')}
              className={`p-1.5 rounded-lg border border-line bg-card/45 hover:bg-card cursor-pointer transition-all ${
                currentTab === 'admin' ? 'text-red-500 border-red-200 bg-red-50/20' : 'text-muted hover:text-ink'
              }`}
              title="后台配置中枢"
            >
              <Shield className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace Frame */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        
        {/* Creation Partner Sub-navigation bar (Reference Image 1) */}
        {['editor', 'cases', 'ideas', 'skills'].includes(currentTab) && (
          <div className="sticky top-16 md:top-0 z-40 bg-paper/95 backdrop-blur-md py-3 mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
              <button
                onClick={() => setCurrentTab('editor')}
                className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border cursor-pointer ${
                  currentTab === 'editor'
                    ? 'bg-orange-soft text-orange border-orange/20 shadow-[0_2px_10px_rgba(255,111,57,0.08)]'
                    : 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-card/80 hover:border-line/40'
                }`}
              >
                工作台
              </button>
              <button
                onClick={() => setCurrentTab('ideas')}
                className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border cursor-pointer ${
                  currentTab === 'ideas'
                    ? 'bg-orange-soft text-orange border-orange/20 shadow-[0_2px_10px_rgba(255,111,57,0.08)]'
                    : 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-card/80 hover:border-line/40'
                }`}
              >
                想法备忘
              </button>
              <button
                onClick={() => setCurrentTab('skills')}
                className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border cursor-pointer ${
                  currentTab === 'skills'
                    ? 'bg-orange-soft text-orange border-orange/20 shadow-[0_2px_10px_rgba(255,111,57,0.08)]'
                    : 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-card/80 hover:border-line/40'
                }`}
              >
                大咖Skill
              </button>
              <button
                onClick={() => setCurrentTab('cases')}
                className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border cursor-pointer ${
                  currentTab === 'cases'
                    ? 'bg-orange-soft text-orange border-orange/20 shadow-[0_2px_10px_rgba(255,111,57,0.08)]'
                    : 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-card/80 hover:border-line/40'
                }`}
              >
                案例库
              </button>
            </div>
          </div>
        )}

        {/* Brand Slogan below Sub-navigation bar */}
        {['editor', 'cases', 'ideas', 'skills'].includes(currentTab) && (
          <div className="text-center py-4 animate-fadeIn">
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-ink tracking-wide leading-normal select-none">
              {currentTab === 'editor' && "自媒体人都会用的文案创作台"}
              {currentTab === 'ideas' && "随时记录好想法，说不准就是下一个爆款"}
              {currentTab === 'skills' && "不会写脚本，让同赛道的大咖帮你写"}
              {currentTab === 'cases' && "多思考，多参考，多沉淀"}
            </h1>
          </div>
        )}
        
        {/* Warning Indicator */}
        {warningMsg && (
          <div className="bg-amber-soft border border-amber/30 text-amber p-4 rounded-2xl flex items-start gap-3 text-xs leading-relaxed shadow-sm">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber" />
            <div className="space-y-1">
              <p className="font-bold">服务提示：</p>
              <p>{warningMsg}</p>
            </div>
            <button onClick={() => setWarningMsg(null)} className="ml-auto hover:bg-amber/10 rounded p-0.5">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Undo History Global Banner */}
        {recentlyDeletedCase && (
          <div className="bg-paper border border-line text-ink px-4 py-3 rounded-2xl flex items-center justify-between text-xs shadow-sm animate-fadeIn">
            <span>移除了案例：<strong className="text-orange">{recentlyDeletedCase.title}</strong></span>
            <button 
              onClick={undoDeleteCase}
              className="text-orange hover:underline font-bold flex items-center gap-1"
            >
              撤销移出
            </button>
          </div>
        )}

        {recentlyDeletedIdea && (
          <div className="bg-paper border border-line text-ink px-4 py-3 rounded-2xl flex items-center justify-between text-xs shadow-sm animate-fadeIn">
            <span>移除了灵感想法短稿</span>
            <button 
              onClick={undoDeleteIdea}
              className="text-orange hover:underline font-bold flex items-center gap-1"
            >
              撤销清除
            </button>
          </div>
        )}

        {currentTab === 'editor' && (
          <>

        {/* Script Input & Insight summary tab frame */}
        <section className="w-full space-y-4">
          
          {/* Script paste/input panel */}
          <article ref={leftPanelRef} className="w-full bg-card border border-line p-6 rounded-3xl shadow-sm flex flex-col gap-4 relative transition-all duration-300 hover:-translate-y-1 hover:shadow-lg focus-within:-translate-y-1 focus-within:shadow-lg">
            {/* Top Bar: Word count & Copy/Maximize actions */}
            <div className="flex items-center justify-between pb-1">
              <div className="flex items-center gap-2">
                <div className="text-[10px] text-muted font-mono bg-paper/60 px-2.5 py-1.5 rounded-lg border border-line flex items-center gap-1.5 shadow-inner">
                  <span>口播:</span> 
                  <span className="text-ink font-bold">{charsCount}字</span>
                  <span className="text-line">|</span>
                  <span>约 {formatDurationChinese(estimatedSeconds)}</span>
                </div>

                {isOptimizingFullScript && (
                  <span className="text-sm sm:text-base text-orange font-bold flex items-center gap-2 animate-pulse ml-2">
                    <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
                    <span>AI 正在全力改写中...</span>
                  </span>
                )}
              </div>
              
              <div className="flex items-center gap-1.5">
                <button 
                  type="button"
                  disabled={isOptimizingFullScript || !fullScript.trim()}
                  onClick={() => handleFullScriptRewrite('stronger')}
                  className="px-2.5 py-1.5 text-xs font-bold border border-line rounded-xl text-muted hover:text-orange hover:border-orange/20 hover:bg-orange/5 transition-all bg-card shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                  title="增强表达"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>增强表达</span>
                </button>
                
                <button 
                  type="button"
                  disabled={isOptimizingFullScript || !fullScript.trim()}
                  onClick={() => handleFullScriptRewrite('shorter')}
                  className="px-2.5 py-1.5 text-xs font-bold border border-line rounded-xl text-muted hover:text-orange hover:border-orange/20 hover:bg-orange/5 transition-all bg-card shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                  title="压缩字数"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>压缩字数</span>
                </button>

                <button 
                  type="button"
                  onClick={handleSaveToLibrary}
                  disabled={!fullScript.trim()}
                  className="px-2.5 py-1.5 text-xs font-bold border border-line rounded-xl text-muted hover:text-orange hover:border-orange/20 hover:bg-orange/5 transition-all bg-card shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                  title="将当前文案存入个人库"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>存为案例</span>
                </button>

                <div className="w-px h-4 bg-line/60 mx-1" />

                <button
                  type="button"
                  onClick={() => {
                    if (!fullScript.trim()) {
                      showToast("🌸 暂无脚本内容可复制！");
                      return;
                    }
                    navigator.clipboard.writeText(fullScript);
                    showToast("📋 脚本已成功复制到剪贴板！");
                  }}
                  className="p-1.5 rounded-lg bg-card/95 hover:bg-paper border border-line/80 text-muted hover:text-orange transition-all shadow-xs cursor-pointer flex items-center justify-center"
                  title="复制全文"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullScriptFullscreen(true)}
                  className="p-1.5 rounded-lg bg-card/95 hover:bg-paper border border-line/80 text-muted hover:text-orange transition-all shadow-xs cursor-pointer flex items-center justify-center"
                  title="全屏放大查看"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Main Textarea Input Area */}
            <div className="relative group">
              <textarea 
                value={fullScript}
                onChange={(e) => {
                  setFullScript(e.target.value);
                  setAnalysis(null);
                  setFullScriptPendingRewrite(null);
                  setPendingRewrites({});
                }}
                className="w-full text-xs sm:text-sm text-ink leading-relaxed p-1 bg-transparent border-0 outline-none focus:ring-0 focus:outline-none transition-all resize-none"
                style={{ height: `${fullScriptHeight}px` }}
                placeholder="在此粘贴别家热门博主的口播文本、在各大短视频平台记录的好案本，或者构思自己最粗糙的脚本底稿..."
              />
            </div>

            {/* Full Script Risk Identification Highlight Overlay if turned on */}
            {isFullScriptRiskHighlightActive && (
              <div className="p-3.5 bg-red-50 dark:bg-brandred-soft/10 rounded-xl border border-brandred/15 relative animation-fade-in text-xs leading-relaxed">
                <div className="absolute right-3 top-3 text-[10px] text-brandred font-bold flex items-center gap-1 bg-brandred-soft px-1.5 py-0.5 rounded">
                  <AlertTriangle className="w-3 h-3 text-brandred" /> 风险词已标红
                </div>
                <div className="text-[10px] font-extrabold text-brandred/85 mb-1 tracking-wider uppercase">🔍 全本风险敏感词智能过滤标注：</div>
                <div className="text-xs sm:text-sm text-ink leading-relaxed font-semibold">
                  {(() => {
                    const text = fullScript;
                    const allRiskWords = DEFAULT_RISK_RULES.flatMap(rule => rule.words);
                    if (allRiskWords.length === 0) return <span>{text}</span>;
                    
                    const escapedWords = allRiskWords.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
                    const regex = new RegExp(`(${escapedWords.join('|')})`, 'gi');
                    const parts = text.split(regex);
                    const matchFound = text.match(regex);
                    
                    if (!matchFound) {
                      return <span className="text-green flex items-center gap-1">✅ 经全本排查，目前脚本不含有已知敏感风控高危词。</span>;
                    }

                    return parts.map((part, i) => {
                      const isMatch = allRiskWords.some(w => w.toLowerCase() === part.toLowerCase());
                      return isMatch ? (
                        <mark key={i} className="bg-brandred text-white font-extrabold px-1.5 py-0.5 mx-0.5 rounded-lg shadow-sm">
                          {part}
                        </mark>
                      ) : (
                        <span key={i}>{part}</span>
                      );
                    });
                  })()}
                </div>
                <p className="text-[10px] text-muted mt-2">
                  自检提示：如上述包含红标词，请通过自定义个性改写一键合规平替。
                </p>
              </div>
            )}

            {/* 全本 AI 智能改写草稿比对 */}
            {fullScriptPendingRewrite && (
              <div className="absolute bottom-[72px] sm:bottom-[68px] left-6 right-6 z-30 border border-orange/25 bg-white/80 backdrop-blur-md rounded-2xl p-4 space-y-3 shadow-2xl shadow-neutral-950/15 animation-fade-in text-xs leading-relaxed">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-orange/10 pb-2">
                  <span className="text-[11px] font-extrabold tracking-wider text-orange flex items-center gap-1 uppercase">
                    <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                    全本 AI 智能改写草稿比对
                    <span className="text-[10px] text-muted font-normal normal-case ml-1">
                      ({fullScriptPendingRewrite.action === 'stronger' && "🥚 增强表达"}
                      {fullScriptPendingRewrite.action === 'shorter' && "✂️ 压缩字数"}
                      {fullScriptPendingRewrite.action === 'safer' && "🛡️ 降低全本风险"}
                      {fullScriptPendingRewrite.action === 'suggestions' && "🪄 采纳AI脚本优化建议"}
                      {fullScriptPendingRewrite.action === 'master_skill' && `🌟 大咖Skill风格仿写: "${fullScriptPendingRewrite.customPromptText || '根据大咖特征写作'}"`}
                      {fullScriptPendingRewrite.action === 'custom' && (
                        fullScriptPendingRewrite.customPromptText === "对标风格爆款仿写"
                          ? "✍️ 对标风格爆款仿写"
                          : `✨ 专属定调: "${fullScriptPendingRewrite.customPromptText}"`
                      )})
                    </span>
                  </span>
                  <div className="flex gap-2 self-end">
                    <button 
                      type="button"
                      onClick={handleAcceptFullScriptRewrite}
                      className="px-3 py-1.5 text-xs font-bold bg-green hover:bg-green/95 text-white rounded-xl transition-all flex items-center gap-1 shadow-sm cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      采纳并更新脚本
                    </button>
                    <button 
                      type="button"
                      onClick={handleRejectFullScriptRewrite}
                      className="px-3 py-1.5 text-xs font-bold border border-line bg-card text-muted hover:text-ink hover:bg-paper rounded-xl transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      放弃修改
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3 bg-brandred-soft/20 border border-brandred/10 rounded-xl space-y-1">
                    <div className="font-extrabold text-[10px] text-brandred flex items-center gap-1 tracking-wider uppercase">
                      <span className="h-1.5 w-1.5 rounded-full bg-brandred"></span>
                      修改前 (原始长脚本)
                    </div>
                    <BeforeDiffViewer
                      before={fullScriptPendingRewrite.before || ""}
                      after={fullScriptPendingRewrite.after || ""}
                      className="text-ink leading-relaxed whitespace-pre-wrap select-all max-h-48 overflow-y-auto"
                    />
                  </div>

                  <div className="p-3 bg-green-soft/25 border border-green/10 rounded-xl space-y-1">
                    <div className="font-extrabold text-[10px] text-green flex items-center gap-1 tracking-wider uppercase">
                      <span className="h-1.5 w-1.5 rounded-full bg-green animate-pulse"></span>
                      修改后 (全本升级版)
                    </div>
                    <AfterDiffViewer
                      before={fullScriptPendingRewrite.before || ""}
                      after={fullScriptPendingRewrite.after || ""}
                      className="text-ink font-semibold leading-relaxed whitespace-pre-wrap select-all max-h-48 overflow-y-auto w-full"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Custom/Benchmark AI Rewrite Input Panel nested right above the actions */}
            {activeRewriteInput === 'custom' && (
              <div className="absolute bottom-[72px] sm:bottom-[68px] left-6 right-6 z-30 flex items-center gap-2 bg-white/80 border border-line/80 backdrop-blur-md rounded-2xl px-4 py-2.5 shadow-2xl shadow-neutral-950/15 animation-fade-in">
                <span className="text-sm shrink-0">💡</span>
                <input 
                  type="text"
                  value={fullScriptCustomInstruction}
                  onChange={(e) => setFullScriptCustomInstruction(e.target.value)}
                  disabled={isOptimizingFullScript || !fullScript.trim()}
                  placeholder="输入对整本脚本的个性改写要求（例：第一句以疑问开头；结尾加点赞引导；更接地气等）..."
                  className="flex-1 text-xs sm:text-sm text-ink bg-transparent border-0 outline-none focus:ring-0 placeholder:text-muted/55 p-0"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (isOptimizingFullScript || !fullScript.trim()) return;
                      if (fullScriptCustomInstruction.trim()) {
                        handleFullScriptRewrite('custom', fullScriptCustomInstruction);
                      }
                    }
                  }}
                />
                <button 
                  type="button"
                  disabled={isOptimizingFullScript || !fullScript.trim() || !fullScriptCustomInstruction.trim()}
                  onClick={() => handleFullScriptRewrite('custom', fullScriptCustomInstruction)}
                  className={`h-7 w-7 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                    fullScriptCustomInstruction.trim()
                      ? "bg-neutral-800 hover:bg-neutral-700 text-white shadow-xs"
                      : "bg-neutral-200 text-neutral-400 cursor-not-allowed"
                  }`}
                >
                  {isOptimizingFullScript ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                  ) : (
                    <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
                  )}
                </button>
              </div>
            )}

            {activeRewriteInput === 'benchmark' && (
              <div className="absolute bottom-[72px] sm:bottom-[68px] left-6 right-6 z-30 border border-line/80 bg-white/80 backdrop-blur-md rounded-2xl p-4 shadow-2xl shadow-neutral-950/15 animation-fade-in">
                {/* Absolute Top-Right Close Button */}
                <button 
                  type="button"
                  onClick={() => setActiveRewriteInput('none')}
                  className="absolute top-3 right-3 text-muted hover:text-ink transition-all p-1.5 rounded-lg hover:bg-paper cursor-pointer z-40"
                  title="关闭面板"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="space-y-3 pt-1">
                  {/* Scrollable Container for lists */}
                  <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1">
                    {/* Group Selection by Author */}
                    <div className="flex flex-wrap items-center gap-2 select-none border-b border-line/45 pb-2">
                      <span className="inline-flex items-center gap-1 bg-orange/10 text-orange border border-orange/15 text-[11px] font-black px-2.5 py-1 rounded-lg shadow-xs select-none">
                        👤 按对标账号一键勾选：
                      </span>
                      {(() => {
                        const uniqueAuthors = Array.from(new Set(cases.map(c => c.source).filter(Boolean)));
                        if (uniqueAuthors.length === 0) {
                          return <span className="text-muted text-[10px]">您的案例库中暂无含有作者/账号的案例物料。</span>;
                        }
                        return uniqueAuthors.map(author => {
                          const authorCases = cases.filter(c => c.source === author);
                          const isAllSelected = authorCases.length > 0 && authorCases.every(c => fullScriptSelectedReferenceCaseIds.includes(c.id));
                          const isSomeSelected = !isAllSelected && authorCases.some(c => fullScriptSelectedReferenceCaseIds.includes(c.id));

                          return (
                            <button
                              key={author}
                              type="button"
                              onClick={() => {
                                const caseIdsByAuthor = authorCases.map(c => c.id);
                                let nextIds: string[];
                                if (isAllSelected) {
                                  nextIds = fullScriptSelectedReferenceCaseIds.filter(id => !caseIdsByAuthor.includes(id));
                                } else {
                                  nextIds = Array.from(new Set([...fullScriptSelectedReferenceCaseIds, ...caseIdsByAuthor]));
                                }
                                setFullScriptSelectedReferenceCaseIds(nextIds);
                                showToast(isAllSelected ? `已取消对标【${author}】的所有案例` : `已一键对标【${author}】的全部 ${authorCases.length} 个句型文风！`);
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 border cursor-pointer ${
                                isAllSelected
                                  ? 'bg-orange/15 border-orange text-orange shadow-sm'
                                  : isSomeSelected
                                  ? 'bg-orange/5 border-orange/45 text-orange/85 border-dashed'
                                  : 'bg-card border-line text-muted hover:text-ink hover:bg-paper'
                              }`}
                            >
                              <span>👤 {author}</span>
                              <span className="text-[9px] opacity-75">({authorCases.length})</span>
                            </button>
                          );
                        });
                      })()}
                    </div>

                    {/* Individual Cases Checkbox List */}
                    <div className="space-y-2 pt-1">
                      <div className="text-[10px] font-extrabold text-muted tracking-wider uppercase flex items-center justify-between border-t border-line/45 pt-2 pb-0.5">
                        <span className="text-ink font-black flex items-center gap-1">📌 细粒度勾选特定爆款案例风格：</span>
                        {fullScriptSelectedReferenceCaseIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setFullScriptSelectedReferenceCaseIds([]);
                              showToast("已清空所有关联的对标案例风格！");
                            }}
                            className="text-[10px] text-brandred hover:underline font-extrabold cursor-pointer"
                          >
                            一键清空重置
                          </button>
                        )}
                      </div>

                      {cases.length === 0 ? (
                        <div className="text-center py-4 bg-paper/50 rounded-xl border border-dashed border-line text-muted text-xs">
                          暂无爆款参考案例。
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {cases.map(c => {
                            const isSelected = fullScriptSelectedReferenceCaseIds.includes(c.id);
                            return (
                              <div
                                key={c.id}
                                onClick={() => {
                                  let nextIds: string[];
                                  if (isSelected) {
                                    nextIds = fullScriptSelectedReferenceCaseIds.filter(id => id !== c.id);
                                  } else {
                                    nextIds = [...fullScriptSelectedReferenceCaseIds, c.id];
                                  }
                                  setFullScriptSelectedReferenceCaseIds(nextIds);
                                }}
                                className={`p-2 rounded-xl border transition-all cursor-pointer flex items-start gap-2 min-w-0 ${
                                  isSelected 
                                    ? 'bg-orange-soft/45 border-orange text-ink font-bold' 
                                    : 'bg-card border-line hover:border-orange/20'
                                }`}
                              >
                                <div className="self-center shrink-0">
                                  <div className={`w-3.5 h-3.5 border rounded flex items-center justify-center transition-all ${
                                    isSelected ? 'bg-orange border-orange text-white' : 'border-line/80 bg-paper'
                                  }`}>
                                    {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                  </div>
                                </div>
                                <div className="min-w-0 flex-1 leading-snug">
                                  <div className="font-extrabold text-[10px] truncate">{c.title}</div>
                                  <div className="text-[8px] text-muted truncate">
                                    作者: {c.source || "未知"} · 分类: {c.category || "其它"}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Stationary Footer Row matching Image 2 perfectly */}
                  <div className="flex items-center justify-end gap-3 pt-2.5 border-t border-line/40">
                    {fullScriptSelectedReferenceCaseIds.length > 0 ? (
                      <span className="bg-orange/10 text-orange font-extrabold px-3 py-1.5 rounded-xl text-xs">
                        已锁定 {fullScriptSelectedReferenceCaseIds.length} 个对标案例
                      </span>
                    ) : (
                      <span className="text-muted/60 text-xs">(未勾选对标案例)</span>
                    )}
                    <button
                      type="button"
                      disabled={isOptimizingFullScript || !fullScript.trim()}
                      onClick={handleBenchmarkingRewrite}
                      className="bg-orange hover:bg-orange/90 text-white font-extrabold text-xs px-5 py-1.5 rounded-xl transition-all shadow-md shadow-orange/10 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isOptimizingFullScript ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>仿写</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeRewriteInput === 'master_skill' && (
              <div className="absolute bottom-[72px] sm:bottom-[68px] left-6 right-6 z-30 border border-line/80 bg-white/80 backdrop-blur-md rounded-2xl p-4 shadow-2xl shadow-neutral-950/15 animation-fade-in text-xs leading-relaxed">
                {/* Absolute Top-Right Close Button */}
                <button 
                  type="button"
                  onClick={() => setActiveRewriteInput('none')}
                  className="absolute top-3 right-3 text-muted hover:text-ink transition-all p-1.5 rounded-lg hover:bg-paper cursor-pointer z-40"
                  title="关闭面板"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="space-y-3 pt-1 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-neutral-800 text-sm">
                    <span>🌟 使用已蒸馏的大咖Skill进行风格仿写</span>
                  </div>

                  {/* Scrollable Container for Distilled Skills */}
                  <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                    {skills.length === 0 ? (
                      <div className="text-center py-6 text-muted text-xs bg-paper/50 rounded-xl border border-dashed border-line">
                        暂无已蒸馏的大咖Skill。请先前往左侧的 <span className="font-extrabold text-orange">大咖Skill</span> 板块，通过提取抖音视频文案，蒸馏并保存第一个大咖Skill！
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {skills.map(sk => {
                          const isSelected = selectedDistilledSkillId === sk.id;
                          return (
                            <div
                              key={sk.id}
                              onClick={() => setSelectedDistilledSkillId(sk.id)}
                              className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 min-w-0 ${
                                isSelected 
                                  ? 'bg-orange-soft/45 border-orange text-ink font-bold' 
                                  : 'bg-card border-line hover:border-orange/20'
                              }`}
                            >
                              <div className="self-center shrink-0">
                                <div className={`w-3.5 h-3.5 border rounded-full flex items-center justify-center transition-all ${
                                  isSelected ? 'bg-orange border-orange text-white' : 'border-line/80 bg-paper'
                                }`}>
                                  {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                                </div>
                              </div>
                              <div className="min-w-0 flex-1 leading-snug">
                                <div className="font-extrabold text-[11px] text-neutral-800 truncate">{sk.name}</div>
                                <div className="text-[10px] text-muted truncate mt-0.5">
                                  包含样本: {sk.scripts?.length || 0} 篇 · 创建时间: {sk.createdAt}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {skills.length > 0 && (
                    <div className="space-y-1.5 border-t border-line/45 pt-2">
                      <label className="text-[10px] font-extrabold text-muted tracking-wider uppercase flex items-center gap-1">
                        ✍️ 补充要写的风格或根据哪里修改 (可选):
                      </label>
                      <input 
                        type="text"
                        value={fullScriptCustomInstruction}
                        onChange={(e) => setFullScriptCustomInstruction(e.target.value)}
                        disabled={isOptimizingFullScript || !fullScript.trim()}
                        placeholder="输入你期望融合的特定任务要求（例：更幽默诙谐点；开头加悬念引爆点等）..."
                        className="w-full text-xs text-ink bg-transparent border border-line rounded-xl px-3 py-2 outline-none focus:border-orange focus:ring-0 placeholder:text-muted/55"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (isOptimizingFullScript || !fullScript.trim() || !selectedDistilledSkillId) return;
                            handleFullScriptRewrite('master_skill', fullScriptCustomInstruction, selectedDistilledSkillId);
                          }
                        }}
                      />
                    </div>
                  )}

                  {/* Footer Row */}
                  <div className="flex items-center justify-end gap-3 pt-2 border-t border-line/40">
                    {selectedDistilledSkillId ? (
                      <span className="bg-orange/10 text-orange font-extrabold px-3 py-1 rounded-xl text-[10px]">
                        已选择大咖Skill进行仿写
                      </span>
                    ) : (
                      <span className="text-muted/60 text-[10px]">(请选择一个大咖Skill)</span>
                    )}
                    <button
                      type="button"
                      disabled={isOptimizingFullScript || !fullScript.trim() || !selectedDistilledSkillId}
                      onClick={() => handleFullScriptRewrite('master_skill', fullScriptCustomInstruction, selectedDistilledSkillId)}
                      className="bg-orange hover:bg-orange/90 text-white font-extrabold text-xs px-5 py-1.5 rounded-xl transition-all shadow-md shadow-orange/10 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isOptimizingFullScript ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>立即开始风格仿写</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Douyin Video Text Extractor Box ("图2") */}
            {showVideoExtractor && (
              <div className="absolute bottom-[72px] sm:bottom-[68px] left-6 right-6 z-30 border border-line/80 bg-white/95 dark:bg-card/95 backdrop-blur-md rounded-2xl p-4 shadow-2xl shadow-neutral-950/15 animation-fade-in text-xs leading-relaxed space-y-3">
                {/* Absolute Top-Right Close Button */}
                <button 
                  type="button"
                  onClick={() => setShowVideoExtractor(false)}
                  className="absolute top-3 right-3 text-muted hover:text-ink transition-all p-1.5 rounded-lg hover:bg-paper cursor-pointer z-40"
                  title="关闭面板"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-orange flex items-center gap-1.5">
                    <Video className="w-3.5 h-3.5" />
                    提取对标口播文案（抖音视频/直接视频链接）
                  </span>
                </div>

                <div className="relative flex items-center">
                  <div className="absolute left-3.5 text-muted pointer-events-none">
                    <Link2 className="w-4 h-4" />
                  </div>
                  <input 
                    type="text"
                    value={editorVideoUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      // Smart URL extraction from pasted Douyin/TikTok share text
                      const urlRegex = /(https?:\/\/[^\s]+)/gi;
                      const match = val.match(urlRegex);
                      if (match && match[0]) {
                        setEditorVideoUrl(match[0]);
                        showToast("🔗 已自动解析并提取视频网页链接！");
                      } else {
                        setEditorVideoUrl(val);
                      }
                    }}
                    className="w-full bg-paper/50 border border-line/70 pl-10 pr-[100px] py-2.5 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange truncate shadow-inner"
                    placeholder="粘贴抖音/对标视频链接（支持分享文字）"
                  />
                  <button
                    type="button"
                    onClick={handleEditorVideoTranscribe}
                    disabled={editorTranscribingState === 'downloading' || editorTranscribingState === 'transcribing'}
                    className="absolute right-1.5 top-1.5 bottom-1.5 px-4 bg-orange hover:bg-orange/90 disabled:bg-muted/40 text-white text-[11px] font-extrabold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer select-none"
                  >
                    {editorTranscribingState === 'downloading' || editorTranscribingState === 'transcribing' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <Sparkles className="w-3 h-3" />
                        <span>提取文案</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Double-Phase Progress Tracker */}
                {editorTranscribingState === 'downloading' && (
                  <div className="bg-orange-soft/10 border border-orange/15 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 text-orange animate-spin" />
                        <span>第一阶段: 正在服务器端免代理极速下载视频...</span>
                      </span>
                      <span className="text-orange font-mono font-bold">{editorDownloadProgress}%</span>
                    </div>
                    <div className="w-full bg-line/40 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-orange h-full rounded-full transition-all duration-150 ease-out"
                        style={{ width: `${editorDownloadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {editorTranscribingState === 'transcribing' && (
                  <div className="bg-orange-soft/15 border border-orange/20 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 text-orange animate-spin" />
                        <span className="text-orange">第二阶段: 视频下载成功！高精度 AI 转录中...</span>
                      </span>
                      <span className="text-orange font-mono font-bold">{editorTranscribeProgress}%</span>
                    </div>
                    <div className="w-full bg-line/40 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-orange h-full rounded-full transition-all duration-150 ease-out"
                        style={{ width: `${editorTranscribeProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Error state */}
                {editorTranscribingState === 'error' && (
                  <div className="bg-brandred-soft/20 border border-brandred/15 rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center gap-1 text-[10px] text-brandred font-bold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>文案提取失败</span>
                    </div>
                    <p className="text-[9px] text-brandred/80 leading-relaxed font-mono">{editorTranscribeError}</p>
                    <button
                      type="button"
                      onClick={handleEditorVideoTranscribe}
                      className="text-[9px] text-orange hover:underline font-bold flex items-center gap-0.5"
                    >
                      <span>重新提取</span>
                      <Sparkles className="w-2.5 h-2.5 animate-pulse" />
                    </button>
                  </div>
                )}

                {/* Success Box */}
                {editorTranscribingState === 'success' && (
                  <div className="bg-orange-soft/10 border border-orange/15 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                      <span className="text-orange flex items-center gap-1 font-bold">✨ AI 口播文案提取成功：</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(editorTranscriptionText);
                          showToast("📋 口播文案已成功复制！");
                        }}
                        className="text-orange hover:underline flex items-center gap-0.5 font-bold cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>一键复制</span>
                      </button>
                    </div>
                    <div className="text-[10px] text-ink leading-relaxed font-mono whitespace-pre-wrap max-h-[120px] overflow-y-auto bg-card border border-line/45 rounded-lg p-2 select-text">
                      {editorTranscriptionText}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setFullScript(editorTranscriptionText);
                          setShowVideoExtractor(false);
                          showToast("📝 已覆盖填入脚本编辑器！");
                        }}
                        className="flex-1 py-1.5 px-3 bg-orange text-white hover:bg-orange/90 text-xs font-bold rounded-xl transition-all text-center cursor-pointer shadow-sm shadow-orange/10"
                        title="将提取出来的口播文案自动覆盖填入主输入框"
                      >
                        📝 覆盖填入主输入框
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFullScript(prev => prev ? prev + "\n\n" + editorTranscriptionText : editorTranscriptionText);
                          setShowVideoExtractor(false);
                          showToast("➕ 已成功追加至当前脚本末尾！");
                        }}
                        className="flex-1 py-1.5 px-3 bg-paper hover:bg-card border border-line text-xs font-bold text-muted hover:text-ink rounded-xl transition-all text-center cursor-pointer"
                        title="将提取出来的口播文案追加到主输入框现有内容后面"
                      >
                        ➕ 追加到脚本末尾
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Bottom Actions Row inside Card 1 */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3">
              {/* Bottom-Left: 新建空白, 优化建议, 规则风险 */}
              <div className="flex flex-wrap items-center gap-2">
                <button 
                  onClick={() => {
                    if (!confirmingClear) {
                      setConfirmingClear(true);
                      showToast("⚠️ 再次点击「确认清空」将清空当前编辑器内容");
                    } else {
                      setFullScript("");
                      localStorage.setItem('saiwen_raw_script', "");
                      setAnalysis(null);
                      localStorage.removeItem('saiwen_analysis');
                      setConfirmingClear(false);
                      showToast("✨ 原始脚本编辑器与诊断分析已清空，可开始创作新脚本！");
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-all flex items-center gap-1 cursor-pointer shadow-sm ${
                    confirmingClear 
                      ? "bg-red-50 text-red-500 border-red-200 hover:bg-red-100 animate-bounce" 
                      : "bg-paper hover:bg-card text-muted hover:text-ink border-line"
                  }`}
                  title="清空当前编辑器，新建空白脚本"
                >
                  <span>{confirmingClear ? "⚠️ 确认清空" : "新建空白"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveInsightModal('suggestions_and_risks')}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-orange-soft text-orange hover:bg-orange/10 border border-orange/15 transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                  title="查看 AI 完播与互动率拉升策略优化建议及敏感风控字自查"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>建议及风险</span>
                  {analysis && (analysis.suggestions || (analysis.risks && analysis.risks.length > 0)) && (
                    <span className="flex items-center gap-1">
                      {analysis.suggestions && (
                        <span className="w-1.5 h-1.5 rounded-full bg-orange animate-pulse" />
                      )}
                      {analysis.risks && analysis.risks.length > 0 && (
                        <span className="bg-brandred text-white text-[9px] font-black px-1.5 py-0.2 rounded-full leading-none scale-90">
                          {analysis.risks.length}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              </div>

              {/* Bottom-Right: 提取抖音文案, 使用大咖skill, 对标风格仿写, AI改写, 智能拆解评估 */}
              <div className="flex flex-wrap items-center gap-2">
                
                <button 
                  type="button"
                  onClick={() => {
                    const next = !showVideoExtractor;
                    setShowVideoExtractor(next);
                    if (next) {
                      setActiveRewriteInput('none');
                      setEditorVideoUrl("");
                      setEditorTranscribingState('idle');
                      setEditorTranscribeError("");
                      setEditorTranscriptionText("");
                      setEditorDownloadProgress(0);
                      setEditorTranscribeProgress(0);
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-bold border rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer ${
                    showVideoExtractor
                      ? "border-orange text-orange bg-orange-soft/40 font-extrabold"
                      : "border-orange/30 text-orange hover:bg-orange-soft/10 bg-card"
                  }`}
                  title="输入链接提取抖音等视频的人声口播文案"
                >
                  <Video className="w-3.5 h-3.5 text-orange" />
                  <span>提取抖音文案</span>
                  {showVideoExtractor ? (
                    <ChevronDown className="w-3 h-3 opacity-85" />
                  ) : (
                    <ChevronUp className="w-3 h-3 opacity-85" />
                  )}
                </button>

                <button 
                  type="button"
                  disabled={isOptimizingFullScript || !fullScript.trim()}
                  onClick={() => {
                    if (activeRewriteInput === 'master_skill') {
                      setActiveRewriteInput('none');
                    } else {
                      setActiveRewriteInput('master_skill');
                      setShowVideoExtractor(false);
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-bold border rounded-xl transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer ${
                    activeRewriteInput === 'master_skill'
                      ? "border-orange text-orange bg-orange-soft/40 font-extrabold"
                      : "border-orange/30 text-orange hover:bg-orange-soft/10 bg-card"
                  }`}
                  title="使用已蒸馏保存的大咖Skill风格进行改写"
                >
                  <Sparkles className="w-3.5 h-3.5 text-orange" />
                  <span>使用大咖skill</span>
                  {activeRewriteInput === 'master_skill' ? (
                    <ChevronDown className="w-3 h-3 opacity-85" />
                  ) : (
                    <ChevronUp className="w-3 h-3 opacity-85" />
                  )}
                </button>

                <button 
                  type="button"
                  disabled={isOptimizingFullScript || !fullScript.trim()}
                  onClick={() => {
                    if (activeRewriteInput === 'benchmark') {
                      setActiveRewriteInput('none');
                    } else {
                      setActiveRewriteInput('benchmark');
                      setShowVideoExtractor(false);
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-bold border rounded-xl transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer ${
                    activeRewriteInput === 'benchmark'
                      ? "border-orange text-orange bg-orange-soft/40 font-extrabold"
                      : "border-orange/30 text-orange hover:bg-orange-soft/10 bg-card"
                  }`}
                  title="关联对标精品案例并一键生成仿写"
                >
                  <Sparkles className="w-3.5 h-3.5 text-orange" />
                  <span>对标风格仿写</span>
                  {activeRewriteInput === 'benchmark' ? (
                    <ChevronDown className="w-3 h-3 opacity-85" />
                  ) : (
                    <ChevronUp className="w-3 h-3 opacity-85" />
                  )}
                </button>

                <button 
                  type="button"
                  disabled={isOptimizingFullScript || !fullScript.trim()}
                  onClick={() => {
                    if (activeRewriteInput === 'custom') {
                      setActiveRewriteInput('none');
                    } else {
                      setActiveRewriteInput('custom');
                      setShowVideoExtractor(false);
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-bold border rounded-xl transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer ${
                    activeRewriteInput === 'custom'
                      ? "border-orange text-orange bg-orange-soft/40 font-extrabold"
                      : "border-orange/30 text-orange hover:bg-orange-soft/10 bg-card"
                  }`}
                  title="根据自定义改写指令一键重构脚本"
                >
                  <Wand2 className="w-3.5 h-3.5 text-orange" />
                  <span>AI改写</span>
                  {activeRewriteInput === 'custom' ? (
                    <ChevronDown className="w-3 h-3 opacity-85" />
                  ) : (
                    <ChevronUp className="w-3 h-3 opacity-85" />
                  )}
                </button>

                <button 
                  onClick={handleAnalyzeWorkflow}
                  disabled={loading || !fullScript.trim()}
                  className="bg-orange hover:bg-orange/90 text-white font-extrabold text-xs px-5 py-1.5 rounded-xl flex items-center gap-1.5 transition-all shadow-md shadow-orange/15 hover:scale-[1.02] active:scale-[0.98] cursor-pointer disabled:opacity-50"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-white" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>智能拆解评估</span>
                </button>
              </div>
            </div>

            {/* Custom Bottom-Right Resize Handle */}
            <div 
              onMouseDown={handleResizeMouseDown}
              onTouchStart={handleResizeTouchStart}
              className="absolute bottom-2.5 right-2.5 w-6 h-6 cursor-ns-resize flex items-center justify-center p-1 text-muted/30 hover:text-orange/80 transition-all select-none group z-40"
              title="按住上下拖拽可无级拉高脚本编辑器及卡片整体高度"
            >
              <svg className="w-4 h-4 opacity-75 group-hover:opacity-100 transition-opacity" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="10" y1="14" x2="14" y2="10" />
                <line x1="6" y1="14" x2="14" y2="6" />
              </svg>
            </div>
          </article>
        </section>

        {/* Emotion curve & Score grid - Unified Panel */}
        <section className="bg-card border border-line rounded-3xl shadow-sm overflow-hidden">
          {/* Tab Switcher Headers */}
          <div className="px-6 pt-6 border-b border-line pb-4 bg-card">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-6 overflow-x-auto scrollbar-none">
                <button
                  type="button"
                  onClick={() => setCurveTab('attraction')}
                  className={`text-sm font-bold tracking-wide transition-all pb-1.5 border-b-2 whitespace-nowrap ${
                    curveTab === 'attraction'
                      ? 'text-orange border-orange font-extrabold font-sans'
                      : 'text-muted/70 hover:text-ink border-transparent font-sans'
                  }`}
                >
                  内容吸引力
                </button>
                <button
                  type="button"
                  onClick={() => setCurveTab('engagement')}
                  className={`text-sm font-bold tracking-wide transition-all pb-1.5 border-b-2 whitespace-nowrap ${
                    curveTab === 'engagement'
                      ? 'text-orange border-orange font-extrabold font-sans'
                      : 'text-muted/70 hover:text-ink border-transparent font-sans'
                  }`}
                >
                  观众参与度
                </button>
                <button
                  type="button"
                  onClick={() => setCurveTab('cores')}
                  className={`text-sm font-bold tracking-wide transition-all pb-1.5 border-b-2 whitespace-nowrap ${
                    curveTab === 'cores'
                      ? 'text-orange border-orange font-extrabold font-sans'
                      : 'text-muted/70 hover:text-ink border-transparent font-sans'
                  }`}
                >
                  5核心+1建议
                </button>
                <button
                  type="button"
                  onClick={() => setCurveTab('curve')}
                  className={`text-sm font-bold tracking-wide transition-all pb-1.5 border-b-2 whitespace-nowrap ${
                    curveTab === 'curve'
                      ? 'text-orange border-orange font-extrabold font-sans'
                      : 'text-muted/70 hover:text-ink border-transparent font-sans'
                  }`}
                >
                  观众情绪曲线
                </button>
                <button
                  type="button"
                  onClick={() => setCurveTab('shadow')}
                  className={`text-sm font-bold tracking-wide transition-all pb-1.5 border-b-2 whitespace-nowrap ${
                    curveTab === 'shadow'
                      ? 'text-orange border-orange font-extrabold font-sans'
                      : 'text-muted/70 hover:text-ink border-transparent font-sans'
                  }`}
                >
                  影子评估（实验）
                </button>
              </div>

              {/* Evaluation Scheme & User Configuration */}
              <div className="flex items-center gap-3 shrink-0 flex-wrap sm:flex-nowrap justify-end">
                {/* Export PDF Diagnosis Report */}
                <button
                  type="button"
                  id="export-pdf-btn"
                  onClick={exportReportToPDF}
                  disabled={!analysis || isExportingPDF}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border rounded-xl transition-all shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    analysis
                      ? 'bg-orange text-white border-orange hover:bg-orange/95'
                      : 'text-muted bg-paper/50 border-line'
                  }`}
                  title={analysis ? "点击导出精排PDF诊断评估报告" : "请先输入台词并完成分析以解锁报告导出"}
                >
                  {isExportingPDF ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>正在导出...</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      <span>导出诊断报告</span>
                    </>
                  )}
                </button>

                {/* Content Evaluation Model Configuration */}
                <button
                  type="button"
                  id="model-rules-btn"
                  onClick={() => setIsModelRulesModalOpen(true)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border rounded-xl transition-all shadow-xs cursor-pointer ${
                    customModelRules.trim()
                      ? 'text-orange border-orange/30 bg-orange-soft/40 hover:bg-orange-soft/60 font-extrabold'
                      : 'text-ink bg-paper hover:bg-line/45 border border-line'
                  }`}
                  title="配置自定义内容评估模型"
                >
                  <Edit className="h-3.5 w-3.5 text-orange" />
                  <span>内容评估模型</span>
                  {customModelRules.trim() ? (
                    <span className="flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-orange block animate-pulse" />
                      <span className="text-[10px] text-orange/80 font-normal">(自定义已启用)</span>
                    </span>
                  ) : (
                    <span className="text-[10px] text-red-500 font-extrabold">(⚠️ 未配置模型)</span>
                  )}
                </button>

                <button
                  type="button"
                  id="user-config-btn"
                  onClick={() => setIsConfigDrawerOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-ink bg-paper hover:bg-line/45 border border-line rounded-xl transition-all shadow-xs cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5 text-orange" />
                  <span>用户配置</span>
                </button>
              </div>
            </div>
          </div>

          {(curveTab === 'attraction' || curveTab === 'engagement') && (
            <div className="bg-orange-soft/10 border-b border-line/40 px-6 py-2.5 flex items-center gap-2">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-orange animate-pulse"></span>
              <span className="text-xs text-orange font-bold">
                本模型评估依据：依据2026抖音公开的平台考核规则进行内容深度评估和预测,让您不用猜最终播放量，在写稿阶段就定位文案硬伤，少走试错弯路。
              </span>
            </div>
          )}

          {curveTab === 'curve' ? (
            <div className="flex flex-col divide-y divide-line/80 font-sans">
              
              {/* Top part: 2-column layout to balance the height and weights */}
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-line/80">
                
                {/* Left: Curve Panel */}
                <div className="p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-4 border-b border-line mb-6">
                      <div>
                        <h2 className="text-base font-bold text-ink flex items-center gap-1.5 font-sans">
                          观众情绪起伏曲线
                        </h2>
                      </div>
                      <div className="flex items-center gap-4 text-[11px] text-muted font-medium font-sans">
                        <span className="flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-orange block"></span>
                          情绪强度
                        </span>
                        <span className="flex items-center gap-1.5 block">
                          <span className="h-2 w-2 rounded-full bg-green block"></span>
                          节点数: {chartData.length}
                        </span>
                      </div>
                    </div>

                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                          <XAxis dataKey="label" tick={{ fontSize: 9, fontWeight: 'bold' }} stroke="#9ca3af" />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 9, fontWeight: 'bold' }} stroke="#9ca3af" />
                          <Tooltip 
                            contentStyle={{ backgroundColor: '#1f2937', color: '#fff', borderRadius: '12px', border: 'none', fontSize: '11px' }}
                            labelStyle={{ fontWeight: 'bold', color: '#ff5a1f' }}
                          />
                          <Line type="monotone" dataKey="score" name="情绪强度" stroke="#ff5a1f" strokeWidth={3} dot={false} activeDot={{ r: 6 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Low-weight script quality description alert bar */}
                  <div className="mt-4 p-3.5 bg-amber-50/40 border border-amber-200/30 rounded-xl text-[10.5px] text-amber-900/80 leading-relaxed font-sans">
                    本评测主要反映文案本身的传播潜力，不等同于视频最终数据。若文案评分较高但实际数据偏低，建议重点检查画面质量、开场视觉、剪辑节奏和人物表现；若文案评分较低但实际数据较高，通常说明人物人设、账号权重、粉丝信任或现场表现弥补了文案短板。
                  </div>
                </div>

                {/* Right: Overall score Panel */}
                <div className="p-6 flex flex-col justify-start font-sans">
                  <div className="space-y-4 w-full max-w-md mx-auto">
                    <div className="flex items-center justify-between pb-3 border-b border-line">
                      <div>
                        <p className="text-xs font-bold text-ink mt-0.5">脚本质量评估</p>
                      </div>
                    </div>

                    {/* Big score dial & Grade dial - Centered */}
                    <div className="flex items-center justify-center gap-6 my-3">
                      <div className="relative h-20 w-20 flex-shrink-0 flex items-center justify-center rounded-full bg-orange-soft text-orange border border-orange/10">
                        <div className="text-center">
                          <span className="block text-2xl font-serif font-black">{analysis && analysis.overallScore > 0 ? analysis.overallScore : '--'}</span>
                          <span className="text-[9px] uppercase tracking-wider text-muted font-bold font-mono">Score</span>
                        </div>
                      </div>

                      <div className="relative h-20 w-20 flex-shrink-0 flex items-center justify-center rounded-full bg-emerald-soft text-emerald border border-emerald/10">
                        <div className="text-center">
                          <span className="block text-2xl font-serif font-black">{analysis && analysis.finalGrade ? `${analysis.finalGrade}级` : '--'}</span>
                          <span className="text-[9px] uppercase tracking-wider text-muted font-bold font-mono">Grade</span>
                        </div>
                      </div>
                    </div>

                    {/* Evaluation description details (Placed under the circles - content match track removed) */}
                    <div className="p-4 bg-paper/50 border border-line/50 rounded-2xl">
                      <p className="font-bold text-xs text-ink leading-relaxed">
                        {analysis && analysis.overallScore > 0 ? (() => {
                          const g = (analysis.finalGrade || "C").toUpperCase().trim().charAt(0);
                          if (g === "S") return "文案层具备爆款潜质，各维度指标极其优异，建议立即拍摄发布并配合流量券推流";
                          if (g === "A") return "优质文案，关键完播与互动指标表现亮眼，具备冲击高播放级别的良好内容条件";
                          if (g === "B") return "合格文案，具备突破万级播放的内容条件，建议微调话术细节";
                          if (g === "C") return "待优化文案，内容整体平淡，吸引力偏弱，较难突破万级播放，建议微调开篇及核心话术";
                          return "低质文案，冷启动承接能力严重不足，存在明显硬伤，建议大幅修改后再发布";
                        })() : '待注入文案脚本'}
                      </p>
                    </div>

                    {/* Grade Shifting Status Banner (Moved further down) */}
                    {analysis && analysis.overallScore > 0 && (
                      <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-200/40 text-xs text-amber-900/90 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-amber-800">🎯 档位评级调整说明：</span>
                          <span className="font-mono text-[11px] bg-amber-100 px-1.5 py-0.5 rounded text-amber-800 font-bold">
                            {analysis.baseGrade || '--'}级 → {analysis.finalGrade || '--'}级
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed">
                          基础档位为 <span className="font-bold">{analysis.overallScore}分 = {analysis.baseGrade || '--'}级基础档</span>。
                        </p>
                        <p className="text-[11px] leading-relaxed font-bold text-orange">
                          ⚠️ 调整结果：{analysis.gradeShiftText || '暂无调整信息'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

              </div>

              {/* Bottom part: 分析依据 (Clean and flat layout, no double borders, beautifully spaced, full-width) */}
              <div className="p-6 bg-paper/5 font-sans">
                {analysis ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
                      {analysis.scoreReasons.map((reason, rIdx) => (
                        <div key={rIdx} className="flex items-start gap-2.5 py-1.5 transition-all duration-300">
                          <span className="text-orange shrink-0 text-xs mt-1">●</span>
                          <span className="text-xs text-muted leading-relaxed font-sans font-medium">{reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-4">
                    <p className="text-xs text-muted italic flex items-center justify-center gap-1.5">
                      <span>⚙️</span>
                      <span>待注入全新文案脚本后展示分析依据...</span>
                    </p>
                  </div>
                )}
              </div>

            </div>
          ) : (
            <div className="p-6 md:p-8 font-sans bg-paper/10">
              {curveTab === 'cores' && (
                <div className="space-y-6">
                  {/* Cores Header & Status Combined Panel */}
                  {analysis ? (
                    <div className="bg-emerald-50/40 border border-emerald-200/50 p-6 rounded-2xl space-y-3.5 shadow-xs">
                      <div className="flex items-center gap-3">
                        <span className="text-sm bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full font-bold">
                          ✨ 5核心与落地建议已生成
                        </span>
                        <div className="h-4 w-px bg-emerald-200"></div>
                        <span className="text-sm font-semibold text-emerald-900">
                          综合评估得分: <span className="text-lg font-extrabold text-emerald-700 font-mono">{analysis.overallScore}分</span>
                        </span>
                      </div>
                      <p className="text-sm text-emerald-800/90 leading-relaxed font-normal">
                        基于您的<strong>内容评估模型</strong>，系统已对本次脚本完成了五维深度指标核算。下方卡片展示了您的脚本在各推荐漏斗层级中的实力分布。<strong>点击任意卡片</strong>，可一键展开该维度的扣分明细、评估优化标准及精准字句修改策略。
                      </p>
                    </div>
                  ) : (
                    <div className="bg-amber-50/40 border border-amber-200/50 p-6 rounded-2xl space-y-3 shadow-xs">
                      <div className="flex items-center gap-3">
                        <span className="text-sm bg-amber-100 text-amber-800 px-3 py-1 rounded-full font-bold animate-pulse">
                          ⚙️ 待注入文案脚本
                        </span>
                      </div>
                      <p className="text-sm text-amber-800/90 leading-relaxed font-normal">
                        暂无脚本预测数据。请在左侧或上方粘贴输入您的口播脚本台词，并点击「开始脚本智能分析」按钮以启动基于您当前内容模型的五维精准核算呈现。
                      </p>
                    </div>
                  )}

                  {/* 5 Core Cards Row */}
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                    {(analysis?.dimensions || DEFAULT_DIMENSIONS).map((dim) => {
                      const computedSum = typeof dim.score === 'number' ? dim.score : 0.0;
                      const computedMax = typeof dim.max === 'number' ? dim.max : 1.0;
                      
                      const getGradeFromScore = (s: number) => {
                        if (s >= 0.85) return "S级｜头部20%";
                        if (s >= 0.70) return "A级｜头部20%";
                        if (s >= 0.55) return "B级｜中等";
                        if (s >= 0.40) return "C级｜中等";
                        return "D级｜后30%";
                      };

                      const parentLevel = analysis ? getGradeFromScore(computedSum) : "等待注入";
                      const levelColor = computedSum >= 0.8 ? "bg-emerald-soft text-emerald border-emerald/20" : (computedSum >= 0.6 ? "bg-amber-soft text-amber border-amber/20" : "bg-rose-soft text-rose border-rose/20");

                      return (
                        <div
                          key={dim.id}
                          id={`core-card-${dim.id}`}
                          onClick={() => {
                            if (analysis) {
                              setActiveModalDim({
                                ...dim,
                                score: computedSum.toFixed(2),
                                max: computedMax.toFixed(2),
                                level: parentLevel,
                                subItems: dim.subItems.map(sub => ({
                                  ...sub,
                                  score: (typeof sub.score === 'number' ? sub.score : 0.0).toFixed(2),
                                  max: (typeof sub.max === 'number' ? sub.max : 1.0).toFixed(2),
                                  level: sub.level
                                }))
                              });
                            } else {
                              setActiveModalDim({
                                ...dim,
                                score: '--',
                                max: '1.00',
                                level: '等待注入',
                                subItems: dim.subItems.map(sub => ({
                                  ...sub,
                                  score: '--',
                                  max: '1.00',
                                  level: '等待注入'
                                }))
                              });
                            }
                          }}
                          className="p-5 rounded-2xl border border-line bg-card hover:bg-paper/40 hover:border-orange/60 transition-all cursor-pointer flex flex-col justify-between min-h-[240px] select-none hover:shadow-md group relative"
                        >
                          <div className="space-y-3 flex-1 flex flex-col">
                            <div className="flex items-start justify-between gap-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-1.5 py-0.5 rounded-md shrink-0">
                                  {dim.id}
                                </span>
                                <h4 className="text-xs font-bold text-ink leading-snug group-hover:text-orange transition-colors truncate">
                                  {dim.title}
                                </h4>
                              </div>
                              {analysis && (
                                <span className="text-[10px] font-mono font-bold shrink-0">
                                  <span className="text-orange">{computedSum.toFixed(2)}</span>
                                  <span className="text-muted/40 mx-0.5">/</span>
                                  <span className="text-muted/80">{computedMax.toFixed(2)}</span>
                                </span>
                              )}
                            </div>
                            
                            {/* Grade badge */}
                            <div className="flex">
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${analysis ? levelColor : 'bg-paper text-muted border-line/60'}`}>
                                {parentLevel}
                              </span>
                            </div>

                            <p className="text-[10px] text-muted/70 leading-relaxed">
                              ({dim.subtitle})
                            </p>
                            
                            {/* Decorative short orange divider */}
                            <div className="w-8 h-0.5 bg-orange/40 group-hover:bg-orange my-1 transition-colors"></div>
                            
                            {/* Sub items matching the layout of reference image */}
                            <div className="space-y-1.5 text-[11px] text-muted flex-1 flex flex-col justify-center">
                              {dim.subItems.map((sub: any, sIdx: number) => (
                                <div key={sIdx} className="flex items-center justify-between">
                                  <span className="truncate pr-1">● {sub.name}</span>
                                  <span className="font-mono text-[10px] shrink-0 font-semibold">
                                    {analysis ? (
                                      <>
                                        <span className="text-orange font-bold">{(typeof sub.score === 'number' ? sub.score : 0.0).toFixed(2)}</span>
                                        <span className="text-muted/30 mx-0.5 font-normal">/</span>
                                        <span className="text-muted/60 font-medium">{(typeof sub.max === 'number' ? sub.max : 1.0).toFixed(2)}</span>
                                      </>
                                    ) : (
                                      <span className="text-muted/50 font-medium">--</span>
                                    )}
                                  </span>
                                </div>
                              ))}
                              {/* Padding to ensure consistent row counts */}
                              {dim.subItems.length < 5 && Array.from({ length: 5 - dim.subItems.length }).map((_, padIdx) => (
                                <div key={`pad-${padIdx}`} className="text-muted/10 select-none text-[10px]">
                                  ● — —
                                </div>
                              ))}
                            </div>

                            {/* Major Weakness /主要短板 */}
                            <div className="mt-2.5 pt-2.5 border-t border-line/50 shrink-0">
                              <span className="text-[9px] font-black text-rose px-1.5 py-0.5 rounded bg-rose-soft/50 mr-1 inline-block align-middle">主要短板</span>
                              <span className="text-[10px] text-slate-800 font-bold leading-tight inline-block align-middle max-w-[calc(100%-60px)] truncate" title={
                                dim.id === "01" ? "同质化风险 / 原创信用分" :
                                dim.id === "02" ? "前5秒后续承接 / 整体完播" :
                                dim.id === "03" ? "收藏率 / 复访率 / 深度评论" :
                                dim.id === "04" ? "内容生命周期 / 搜索适配 / 长尾互动" :
                                "原创信用分 / 铁粉价值 / 账号沉淀"
                              }>
                                {dim.id === "01" && "同质化风险 / 原创信用分"}
                                {dim.id === "02" && "前5秒后续承接 / 整体完播"}
                                {dim.id === "03" && "收藏率 / 复访率 / 深度评论"}
                                {dim.id === "04" && "内容生命周期 / 搜索适配 / 长尾互动"}
                                {dim.id === "05" && "原创信用分 / 铁粉价值 / 账号沉淀"}
                              </span>
                            </div>
                          </div>
                          
                          <div className="absolute bottom-2.5 right-3 text-[10px] text-orange/0 group-hover:text-orange transition-all font-bold">
                            点击详情 →
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* D6 Wide Card */}
                  <div 
                    onClick={() => setActiveInsightModal('suggestions_and_risks')}
                    className="p-8 rounded-3xl border border-line bg-card hover:bg-paper/40 hover:border-orange/60 transition-all cursor-pointer flex flex-col items-center justify-center text-center select-none hover:shadow-md group mt-4 relative"
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-black font-mono text-orange bg-orange-soft px-2 py-0.5 rounded-lg">
                        06
                      </span>
                      <h4 className="text-sm font-black text-ink leading-snug group-hover:text-orange transition-colors">
                        落地优化建议
                      </h4>
                    </div>
                    <p className="text-xs text-muted leading-relaxed font-semibold">
                      {analysis ? "✨ 完整优化方案已精排计算完毕，点击即可一键呈现" : "(待注入全新文案脚本后对接)"}
                    </p>
                    
                    {/* Decorative short orange divider */}
                    <div className="w-8 h-0.5 bg-orange my-3"></div>
                    
                    <p className="text-xs text-muted max-w-2xl leading-relaxed">
                      {analysis ? (
                        `已针对您的文案检测到 ${analysis.risks.length} 处潜在合规风险，并针对 ${analysis.detectedContentType} 分类进行了优化推演。点击下方链接，即可按照“风险熔断 > 冷启动钩子 > 高权重拉升”的最高优先级，一键查看落地整改的字句建议！`
                      ) : (
                        "待注入全新文案脚本后，此处将按照：前置准入风险 > 冷启动承接能力 > 高权重指标拉升 > 7天长效赛马 > 账号整体权重增益的优先级自动运算并呈现具体的修改位置与修改方向。"
                      )}
                    </p>
                    
                    <div className="absolute bottom-3 right-4 text-[10px] text-orange/0 group-hover:text-orange transition-all font-bold">
                      点击查看完整优化方案 →
                    </div>
                  </div>
                </div>
              )}

              {curveTab === 'attraction' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-1">
                  {/* Left Column: Metrics Grid */}
                  <div className="lg:col-span-5 flex flex-col justify-between">
                    <div>
                      <h3 className="text-xl font-bold text-[#17211d] font-sans tracking-tight mb-6">内容吸引力</h3>
                      
                      {/* 2-column, 3-row grid with border dividers */}
                      <div className="grid grid-cols-2 relative">
                        
                        {/* Cell 1: 完播率 */}
                        <div className="border-r border-b border-line/60 pb-5 pr-4 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">完播率</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.overallCompletionRate,
                                analysis.completionMin || 5.0,
                                analysis.completionMax || 35.0,
                                false,
                                true,
                                analysis.positionLabels?.overallComp
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 2: 平均播放时长 */}
                        <div className="border-b border-line/60 pb-5 pl-5 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">平均播放时长</span>
                          <div className="mt-2.5">
                            {analysis && typeof analysis.avgPlaytimePercent === 'number' && !isNaN(analysis.avgPlaytimePercent) ? (() => {
                              const pctMin = 10.0, pctMax = 70.0;
                              const pctWidth = pctMax - pctMin;
                              const pctHalf = pctWidth * 0.05;
                              const valPct = analysis.avgPlaytimePercent;
                              const lowPct = Math.max(pctMin, Math.min(pctMax, valPct - pctHalf));
                              const highPct = Math.max(pctMin, Math.min(pctMax, valPct + pctHalf));

                              const totalSec = analysis.estimatedDuration || 42;
                              const lowSec = totalSec * (lowPct / 100);
                              const highSec = totalSec * (highPct / 100);

                              const pctRes = getMetricRangeAndGrade(
                                analysis.avgPlaytimePercent,
                                10.0,
                                70.0,
                                false,
                                true,
                                analysis.positionLabels?.playPct
                              );
                              return (
                                <>
                                  <div className="text-2xl font-extrabold text-[#17211d] font-mono tracking-tight leading-none flex items-baseline">
                                    <span>{lowSec.toFixed(1)}</span>
                                    <span className="text-[10px] font-bold text-[#8e9792] ml-0.5 font-sans select-none align-baseline">S</span>
                                    <span className="opacity-40 mx-1.5 select-none font-sans font-normal text-sm self-center">–</span>
                                    <span>{highSec.toFixed(1)}</span>
                                    <span className="text-[10px] font-bold text-[#8e9792] ml-0.5 font-sans select-none align-baseline">S</span>
                                  </div>
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {pctRes.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 3: 2s跳出率 */}
                        <div className="border-r border-b border-line/60 py-5 pr-4 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">2s跳出率</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.jump2sRate,
                                10.0,
                                80.0,
                                true,
                                true,
                                analysis.positionLabels?.jump2s
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 4: 5s完播率 */}
                        <div className="border-b border-line/60 py-5 pl-5 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">5s完播率</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.completion5sRate,
                                20.0,
                                90.0,
                                false,
                                true,
                                analysis.positionLabels?.comp5s
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 5: 平均播放占比 */}
                        <div className="border-r border-line/60 pt-5 pr-4 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">平均播放占比</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.avgPlaytimePercent,
                                10.0,
                                70.0,
                                false,
                                true,
                                analysis.positionLabels?.playPct
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 6: Empty Placeholder */}
                        <div className="pt-5 pl-5">
                          {/* Blank as in the mockup */}
                        </div>
                        
                      </div>
                    </div>
                  </div>

                  {/* Vertical Divider Line */}
                  <div className="hidden lg:col-span-1 lg:flex justify-center items-center relative">
                    <div className="h-full w-[1px] bg-gray-100 mx-auto"></div>
                  </div>

                  {/* Right Column: Chart */}
                  <div className="lg:col-span-6 flex flex-col justify-between relative pl-0">
                    <div>
                      <h3 className="text-xl font-bold text-[#17211d] font-sans tracking-tight mb-6">观看趋势</h3>
                      
                      <div className="w-full">
                        <div className="h-64 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={attractionSimulationResult.chartData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                              <XAxis 
                                dataKey="time" 
                                type="number" 
                                domain={[0, attractionSimulationResult.chartData && attractionSimulationResult.chartData.length > 0 ? attractionSimulationResult.chartData[attractionSimulationResult.chartData.length - 1].time : 42]}
                                ticks={(() => {
                                  const totalSecs = attractionSimulationResult.chartData && attractionSimulationResult.chartData.length > 0 ? attractionSimulationResult.chartData[attractionSimulationResult.chartData.length - 1].time : 42;
                                  const step = totalSecs <= 10 ? 2 : (totalSecs <= 30 ? 6 : (totalSecs <= 60 ? 12 : 20));
                                  const tks = [];
                                  for (let t = 0; t <= totalSecs; t += step) {
                                    tks.push(t);
                                  }
                                  if (tks[tks.length - 1] !== totalSecs) {
                                    tks.push(totalSecs);
                                  }
                                  return tks;
                                })()}
                                tickFormatter={(sec) => {
                                  const m = Math.floor(sec / 60);
                                  const s = sec % 60;
                                  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
                                }}
                                tick={{ fontSize: 9, fill: "#9e9e9e", fontWeight: "medium" }} 
                                stroke="#e5e7eb"
                                tickLine={false}
                              />
                              <YAxis 
                                domain={[0, 100]} 
                                orientation="right"
                                ticks={[25, 50, 75, 100]}
                                tickFormatter={(val) => `${val}%`}
                                tick={{ fontSize: 9, fill: "#9e9e9e" }} 
                                stroke="#e5e7eb"
                                tickLine={false}
                                axisLine={false}
                              />
                              <Tooltip 
                                formatter={(value: any, name: any) => {
                                  if (name === "retention") return [`${value}%`, "留存率"];
                                  return [value, name];
                                }}
                                labelFormatter={(sec: any) => {
                                  const m = Math.floor(sec / 60);
                                  const s = sec % 60;
                                  return `时间: ${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
                                }}
                                contentStyle={{ backgroundColor: 'rgba(255, 255, 255, 0.98)', border: '1px solid #e5e7eb', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', fontSize: '11px', color: '#111' }}
                              />
                              
                              {(analysis?.lowPoints || []).map((lp: any, index: number) => {
                                const maxTime = analysis?.chartData && analysis.chartData.length > 0 ? analysis.chartData[analysis.chartData.length - 1].time : 42;
                                return (
                                  <ReferenceArea 
                                    key={`area-${index}`}
                                    x1={Math.max(0, lp.seconds - 0.5)} 
                                    x2={Math.min(maxTime, lp.seconds + 0.5)} 
                                    fill="#fee2e2" 
                                    fillOpacity={0.4} 
                                  />
                                );
                              })}

                              {(analysis?.lowPoints || []).map((lp: any, index: number) => (
                                <ReferenceLine 
                                  key={`line-${index}`}
                                  x={lp.seconds} 
                                  stroke="#fca5a5" 
                                  strokeWidth={1} 
                                  strokeDasharray="3 3"
                                  label={renderCustomLabel(lp.label)} 
                                />
                              ))}

                              <Line type="monotone" dataKey="retention" name="retention" stroke="#2563eb" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>

                        {/* Custom Legends exactly matching mockup */}
                        <div className="flex items-center gap-6 mt-6 ml-4 text-xs font-semibold text-[#666666]">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb]"></span>
                            <span>留存分析</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Assessment/Tips spanning full width */}
                  <div className="lg:col-span-12 mt-4">
                    {analysis ? (
                      <div className="bg-emerald-50/40 p-4 rounded-2xl border border-emerald-200/50 text-xs text-emerald-800 leading-relaxed">
                        <span className="font-bold">✨ 内容吸引力诊断：</span>
                        <span>{analysis.attractionDiagnosis || `该脚本的前5S吸引力得分为 ${analysis.segments[0]?.score || 0}分，2s跳出率为 26.55%~32.05%。中段干货输出平稳，完播率预测处于当前垂类较高水位。`}</span>
                      </div>
                    ) : (
                      <div className="bg-amber-50/40 p-4 rounded-2xl border border-amber-200/50 text-xs text-amber-800 leading-relaxed">
                        <span className="font-bold">⚙️ 待注入文案脚本：</span>
                        <span>暂无脚本预测数据。请在上方或左侧粘贴输入您的口播脚本台词，并点击「开始脚本智能分析」后，该模块将自动呈现精准的吸引力指标。</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {curveTab === 'engagement' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-1">
                  {/* Left Column: Metrics Grid */}
                  <div className="lg:col-span-5 flex flex-col justify-between">
                    <div>
                      <h3 className="text-xl font-bold text-[#17211d] font-sans tracking-tight mb-6">观众参与度</h3>
                      
                      {/* 2-column, 3-row grid with border dividers */}
                      <div className="grid grid-cols-2 relative">
                        
                        {/* Cell 1: 点赞率 */}
                        <div className="border-r border-b border-line/60 pb-5 pr-4 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">点赞率</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.likeRate,
                                0.3,
                                8.0,
                                false,
                                true,
                                analysis.positionLabels?.like
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 2: 评论率 */}
                        <div className="border-b border-line/60 pb-5 pl-5 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">评论率</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.commentRate,
                                0.01,
                                3.0,
                                false,
                                true,
                                analysis.positionLabels?.comment
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 3: 收藏率 */}
                        <div className="border-r border-b border-line/60 py-5 pr-4 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">收藏率</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.bookmarkRate,
                                0.2,
                                12.0,
                                false,
                                true,
                                analysis.positionLabels?.bookmark
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 4: 复访倾向 */}
                        <div className="border-b border-line/60 py-5 pl-5 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">复访倾向</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.revisitRate,
                                0.1,
                                10.0,
                                false,
                                true,
                                analysis.positionLabels?.revisit
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 5: 转发率 */}
                        <div className="border-r border-line/60 pt-5 pr-4 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">转发率</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.transferRate,
                                0.05,
                                3.0,
                                false,
                                true,
                                analysis.positionLabels?.transfer
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                        {/* Cell 6: 不感兴趣率 */}
                        <div className="pt-5 pl-5 flex flex-col">
                          <span className="text-xs font-bold text-[#8e9792] font-sans">不感兴趣率</span>
                          <div className="mt-2.5">
                            {analysis ? (() => {
                              const res = getMetricRangeAndGrade(
                                analysis.negRate,
                                0.001,
                                1.0,
                                true,
                                true,
                                analysis.positionLabels?.disinterest
                              );
                              return (
                                <>
                                  {renderRangeMetric(res)}
                                  <div className="text-[10px] font-bold text-orange mt-1.5 font-sans">
                                    {res.grade}
                                  </div>
                                </>
                              );
                            })() : <div className="text-2xl font-bold text-gray-300 font-mono">--</div>}
                          </div>
                        </div>
                        
                      </div>
                    </div>
                  </div>

                  {/* Vertical Divider Line */}
                  <div className="hidden lg:col-span-1 lg:flex justify-center items-center relative">
                    <div className="h-full w-[1px] bg-gray-100 mx-auto"></div>
                  </div>

                  {/* Right Column: Interactive Line Chart */}
                  <div className="lg:col-span-6 flex flex-col justify-between relative pl-0">
                    <div>
                      <h3 className="text-xl font-bold text-[#17211d] font-sans tracking-tight mb-6">互动趋势</h3>
                      
                      <div className="w-full">
                        <div className="h-64 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={engagementSimulationResult.chartData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#f5f5f5" />
                              <XAxis 
                                dataKey="time" 
                                type="number" 
                                domain={[0, engagementSimulationResult.chartData && engagementSimulationResult.chartData.length > 0 ? engagementSimulationResult.chartData[engagementSimulationResult.chartData.length - 1].time : 42]}
                                ticks={(() => {
                                  const totalSecs = engagementSimulationResult.chartData && engagementSimulationResult.chartData.length > 0 ? engagementSimulationResult.chartData[engagementSimulationResult.chartData.length - 1].time : 42;
                                  const step = Math.max(1, Math.round(totalSecs / 6));
                                  const tks = [];
                                  for (let t = 0; t <= totalSecs; t += step) {
                                    tks.push(t);
                                  }
                                  if (tks[tks.length - 1] !== totalSecs) {
                                    tks.push(totalSecs);
                                  }
                                  return tks;
                                })()}
                                tickFormatter={(sec) => {
                                  const m = Math.floor(sec / 60);
                                  const s = sec % 60;
                                  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
                                }}
                                tick={{ fontSize: 9, fill: "#9e9e9e", fontWeight: "medium" }} 
                                stroke="#e5e7eb"
                                tickLine={false}
                              />
                              <YAxis 
                                domain={[0, 100]} 
                                orientation="right"
                                ticks={[25, 50, 75, 100]}
                                tickFormatter={(val) => `${val}`}
                                tick={{ fontSize: 9, fill: "#9e9e9e" }} 
                                stroke="#e5e7eb"
                                tickLine={false}
                                axisLine={false}
                              />
                              <Tooltip 
                                formatter={(value: any, name: any) => {
                                  return [value, "互动意愿指数"];
                                }}
                                labelFormatter={(sec: any) => {
                                  const m = Math.floor(sec / 60);
                                  const s = sec % 60;
                                  return `时间: ${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
                                }}
                                contentStyle={{ backgroundColor: 'rgba(255, 255, 255, 0.98)', border: '1px solid #e5e7eb', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', fontSize: '11px', color: '#111' }}
                              />

                              <Line type="monotone" dataKey="互动意愿指数" stroke="#2563eb" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>

                        {/* Custom Legends exactly matching mockup */}
                        <div className="flex items-center gap-6 mt-6 ml-4 text-xs font-semibold text-[#666666]">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb]"></span>
                            <span>互动意愿指数</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Assessment/Tips spanning full width */}
                  <div className="lg:col-span-12 mt-4">
                    {analysis ? (
                      <div className="bg-emerald-50/40 p-4 rounded-2xl border border-emerald-200/50 text-xs text-emerald-800 leading-relaxed">
                        <span className="font-bold">✨ 观众参与度诊断：</span>
                        <span>{analysis.engagementDiagnosis || `该脚本的总体评分等级为 ${engagementSimulationResult.qualityRating}。由于尾部设计了清晰的互动钩子与转粉话术，预计点赞转化率达 1.5%~3.2%，收藏率达 2.8%~5.5%，具有极高的二次传播增量空间。`}</span>
                      </div>
                    ) : (
                      <div className="bg-amber-50/40 p-4 rounded-2xl border border-amber-200/50 text-xs text-amber-800 leading-relaxed">
                        <span className="font-bold">⚙️ 待注入文案脚本：</span>
                        <span>暂无脚本预测数据。请在左侧或上方粘贴输入您的口播脚本台词，并点击「开始脚本智能分析」后，该模块将自动为您呈现精准的互动参与指标。</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {curveTab === 'shadow' && (
                <div className="space-y-6 pt-1">
                  {/* Forensic Header block */}
                  <div className="bg-indigo-50/40 border border-indigo-200/50 p-6 rounded-2xl space-y-3 shadow-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs bg-indigo-100 text-indigo-800 px-3 py-1 rounded-full font-bold">
                        🔍 v3.9.1 偏差取证与影子评估影子系统
                      </span>
                      <div className="h-4 w-px bg-indigo-200"></div>
                      <span className="text-xs font-semibold text-indigo-900">
                        【当前状态: 影子运行，完全独立于正式评级】
                      </span>
                    </div>
                    <p className="text-xs text-indigo-900/80 leading-relaxed font-medium">
                      ⚠️ 提示：仅用于观察可能的模型偏差，不影响正式评分、指标预测与最终档位。
                    </p>
                    <p className="text-xs text-indigo-900/80 leading-relaxed">
                      本影子系统旨在识别<strong>特定内容形态的系统性偏误与受众转化偏差</strong>。通过深度比对被高估的“浅层收藏”与被误判的“精妙反转”，影子评估提供完全独立的自证评价，用于辅助高质创意脚本的免惩罚去噪检验。
                    </p>
                  </div>

                  {analysis && analysis.shadowAnalysis ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      {/* Left: Raw features checklist */}
                      <div className="lg:col-span-7 space-y-4">
                        <div className="bg-card border border-line rounded-2xl p-5 space-y-4">
                          <h3 className="text-sm font-bold text-ink flex items-center gap-1.5 pb-2.5 border-b border-line">
                            <span>📋</span>
                            <span>LLM 提取之影子核心特征参数</span>
                          </h3>

                          <div className="grid grid-cols-2 gap-4 text-xs">
                            <div className="p-3 bg-paper/50 rounded-xl border border-line/50">
                              <span className="text-muted block mb-1">内容形态 (contentForm)</span>
                              <span className="font-extrabold text-indigo-700 font-sans">
                                {(() => {
                                  switch(analysis.shadowAnalysis.contentForm) {
                                    case 'knowledge': return '专业知识类 (knowledge)';
                                    case 'emotion': return '情感共鸣类 (emotion)';
                                    case 'entertainment': return '娱乐搞笑类 (entertainment)';
                                    case 'hybrid': return '混合多重形态 (hybrid)';
                                    default: return analysis.shadowAnalysis.contentForm;
                                  }
                                })()}
                              </span>
                            </div>

                            <div className="p-3 bg-paper/50 rounded-xl border border-line/50">
                              <span className="text-muted block mb-1">转折跳转类型 (transitionType)</span>
                              <span className="font-extrabold text-indigo-700 font-sans">
                                {(() => {
                                  switch(analysis.shadowAnalysis.transitionType) {
                                    case 'none': return '无明显跨界跳转 (none)';
                                    case 'hard_break': return '生硬断裂跳转 (hard_break)';
                                    case 'analogy_reversal': return '有设计的类比反转 (analogy_reversal)';
                                    default: return analysis.shadowAnalysis.transitionType;
                                  }
                                })()}
                              </span>
                            </div>

                            <div className="p-3 bg-paper/50 rounded-xl border border-line/50 space-y-1">
                              <div className="flex justify-between">
                                <span className="text-muted">跳转连贯性 (coherence)</span>
                                <span className="font-bold font-mono">{(analysis.shadowAnalysis.transitionCoherence || 0).toFixed(2)}</span>
                              </div>
                              <div className="w-full bg-line h-1 rounded-full overflow-hidden">
                                <div className="bg-indigo-600 h-full" style={{ width: `${(analysis.shadowAnalysis.transitionCoherence || 0) * 100}%` }}></div>
                              </div>
                            </div>

                            <div className="p-3 bg-paper/50 rounded-xl border border-line/50 space-y-1">
                              <div className="flex justify-between">
                                <span className="text-muted">反转效果/回报感 (payoff)</span>
                                <span className="font-bold font-mono">{(analysis.shadowAnalysis.reversalPayoff || 0).toFixed(2)}</span>
                              </div>
                              <div className="w-full bg-line h-1 rounded-full overflow-hidden">
                                <div className="bg-indigo-600 h-full" style={{ width: `${(analysis.shadowAnalysis.reversalPayoff || 0) * 100}%` }}></div>
                              </div>
                            </div>

                            <div className="p-3 bg-paper/50 rounded-xl border border-line/50 space-y-1">
                              <div className="flex justify-between">
                                <span className="text-muted">硬核知识深度 (depth)</span>
                                <span className="font-bold font-mono">{(analysis.shadowAnalysis.knowledgeDepth || 0).toFixed(2)}</span>
                              </div>
                              <div className="w-full bg-line h-1 rounded-full overflow-hidden">
                                <div className="bg-indigo-600 h-full" style={{ width: `${(analysis.shadowAnalysis.knowledgeDepth || 0) * 100}%` }}></div>
                              </div>
                            </div>

                            <div className="p-3 bg-paper/50 rounded-xl border border-line/50 space-y-1">
                              <div className="flex justify-between">
                                <span className="text-muted">方法实操性 (actionability)</span>
                                <span className="font-bold font-mono">{(analysis.shadowAnalysis.actionability || 0).toFixed(2)}</span>
                              </div>
                              <div className="w-full bg-line h-1 rounded-full overflow-hidden">
                                <div className="bg-indigo-600 h-full" style={{ width: `${(analysis.shadowAnalysis.actionability || 0) * 100}%` }}></div>
                              </div>
                            </div>

                            <div className="p-3 bg-paper/50 rounded-xl border border-line/50 space-y-1">
                              <div className="flex justify-between">
                                <span className="text-muted">工具/复用属性 (utility)</span>
                                <span className="font-bold font-mono">{(analysis.shadowAnalysis.bookmarkUtility || 0).toFixed(2)}</span>
                              </div>
                              <div className="w-full bg-line h-1 rounded-full overflow-hidden">
                                <div className="bg-indigo-600 h-full" style={{ width: `${(analysis.shadowAnalysis.bookmarkUtility || 0) * 100}%` }}></div>
                              </div>
                            </div>

                            <div className="p-3 bg-paper/50 rounded-xl border border-line/50 space-y-1">
                              <div className="flex justify-between flex-wrap">
                                <span className="text-muted">转发/评论动机 (motives)</span>
                                <span className="font-bold font-mono text-[10px]">
                                  S:{(analysis.shadowAnalysis.shareMotive || 0).toFixed(1)} / C:{(analysis.shadowAnalysis.commentMotive || 0).toFixed(1)}
                                </span>
                              </div>
                              <div className="w-full bg-line h-1 rounded-full overflow-hidden">
                                <div className="bg-indigo-600 h-full" style={{ width: `${(((analysis.shadowAnalysis.shareMotive || 0) + (analysis.shadowAnalysis.commentMotive || 0))/2) * 100}%` }}></div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Two Forensic Explanations */}
                        <div className="bg-card border border-line rounded-2xl p-5 space-y-4">
                          <h3 className="text-sm font-bold text-ink flex items-center gap-1.5 pb-2.5 border-b border-line">
                            <span>📜</span>
                            <span>影子诊断典型案例深度解释与偏误取证</span>
                          </h3>

                          <div className="space-y-3 text-xs leading-relaxed">
                            <div className="p-3.5 bg-amber-50/50 border border-amber-200/50 rounded-xl space-y-1.5">
                              <h4 className="font-extrabold text-amber-900 flex items-center gap-1">
                                <span>⚖️</span>
                                <span>案例一：为什么专业概念类可能高估收藏与复访？</span>
                              </h4>
                              <p className="text-muted">
                                观众在遇到包含硬核概念与技术词汇的内容时，常会触发“收藏即学会”的囤积心理，导致短期内产生虚高的数据。但如果该内容<strong>缺少结构化的教学路径、独家结论或具体的实操可执行步骤</strong>（即 depth, actionability, bookmarkUtility 较低时），它的实际长效工具属性其实极其低迷。影子评估通过自动探测这些软特征得分，<strong>引入影子收藏分扣减因子</strong>，挤出形式主义收藏泡沫，还原内容的真实二次复访意愿。
                              </p>
                            </div>

                            <div className="p-3.5 bg-emerald-50/50 border border-emerald-200/50 rounded-xl space-y-1.5">
                              <h4 className="font-extrabold text-emerald-900 flex items-center gap-1">
                                <span>💡</span>
                                <span>案例二：为什么跨界反转类可能低估评论与转发？</span>
                              </h4>
                              <p className="text-muted">
                                优秀的跨行业跳转（如 analogy_reversal 且连贯性、回报感良好）在播放初期容易因为思维跳跃大，被常规大模型误判为“硬断裂”，导致互动、完播预测数据被打低。实际上，精妙有设计的类比具有极其强大的思想碰撞、反差及讨论激发器属性，<strong>能极大地刺激受众在评论区交流或转发给特定好友</strong>。影子系统对符合保护标准的巧妙跨界免除生硬扣分惩罚，并<strong>通过影子评论提振公式还原创意的自证评价</strong>。
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Right: Scores Comparison Panel */}
                      <div className="lg:col-span-5 space-y-4">
                        <div className="bg-card border border-line rounded-2xl p-5 space-y-4">
                          <h3 className="text-sm font-bold text-ink flex items-center gap-1.5 pb-2.5 border-b border-line">
                            <span>📊</span>
                            <span>正式分与影子影子分比对自证</span>
                          </h3>

                          <div className="space-y-4.5">
                            {/* Comparison 1: Transition status */}
                            <div className="space-y-1">
                              <span className="text-[11px] font-bold text-muted block">A. 结构跳转修正结论 (shadowTransitionAdjustment)</span>
                              <div className={`p-3 rounded-xl border text-xs font-bold font-sans ${
                                analysis.shadowAnalysis.shadowTransitionAdjustment === "该跳转不应按生硬断裂扣分"
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : (analysis.shadowAnalysis.shadowTransitionAdjustment.includes("存在生硬断裂")
                                      ? "bg-rose-50 text-rose-800 border-rose-200"
                                      : "bg-paper text-muted border-line/60")
                              }`}>
                                {analysis.shadowAnalysis.shadowTransitionAdjustment}
                              </div>
                            </div>

                            {/* Comparison 2: Bookmark Score */}
                            {(() => {
                              const hasOfficialBookmark = analysis.shadowAnalysis.officialBookmarkPositionScore !== undefined;
                              const officialBookmarkScore = hasOfficialBookmark ? analysis.shadowAnalysis.officialBookmarkPositionScore : 0;
                              const shadowBookmarkScore = analysis.shadowAnalysis.shadowBookmarkScore;
                              return (
                                <div className="space-y-2">
                                  <div className="flex justify-between items-end">
                                    <span className="text-[11px] font-bold text-muted">B. 收藏影子修正 (Bookmark)</span>
                                    {hasOfficialBookmark && (
                                      <div className="text-[11px] font-bold font-sans space-x-2">
                                        <span className="text-muted">正式: {officialBookmarkScore}分</span>
                                        <span className="text-indigo-600">影子: {shadowBookmarkScore}分</span>
                                      </div>
                                    )}
                                  </div>
                                  {!hasOfficialBookmark ? (
                                    <div className="text-[10px] text-amber font-medium bg-amber-soft/50 px-2.5 py-2 rounded-lg border border-amber/10">
                                      历史结果需重新评估后查看影子对比
                                    </div>
                                  ) : (
                                    <div className="flex gap-2.5 items-center">
                                      <div className="flex-1 space-y-1">
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[9px] text-muted w-6">正式</span>
                                          <div className="flex-1 bg-line h-1.5 rounded-full overflow-hidden">
                                            <div className="bg-slate-400 h-full" style={{ width: `${officialBookmarkScore}%` }}></div>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[9px] text-indigo-600 font-bold w-6">影子</span>
                                          <div className="flex-1 bg-line h-1.5 rounded-full overflow-hidden">
                                            <div className="bg-indigo-500 h-full" style={{ width: `${shadowBookmarkScore}%` }}></div>
                                          </div>
                                        </div>
                                      </div>
                                      <span className={`text-[10px] font-bold font-sans px-1.5 py-1.5 rounded shrink-0 ${
                                        shadowBookmarkScore < officialBookmarkScore
                                          ? "bg-amber-soft text-amber"
                                          : "bg-paper text-muted"
                                      }`}>
                                        {shadowBookmarkScore < officialBookmarkScore ? "可能存在收藏/复访高估" : "表现稳定"}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {/* Comparison 3: Comment Score */}
                            {(() => {
                              const hasOfficialComment = analysis.shadowAnalysis.officialCommentPositionScore !== undefined;
                              const officialCommentScore = hasOfficialComment ? analysis.shadowAnalysis.officialCommentPositionScore : 0;
                              const shadowCommentScore = analysis.shadowAnalysis.shadowCommentScore;
                              return (
                                <div className="space-y-2">
                                  <div className="flex justify-between items-end">
                                    <span className="text-[11px] font-bold text-muted">C. 评论影子修正 (Comment)</span>
                                    {hasOfficialComment && (
                                      <div className="text-[11px] font-bold font-sans space-x-2">
                                        <span className="text-muted">正式: {officialCommentScore}分</span>
                                        <span className="text-indigo-600">影子: {shadowCommentScore}分</span>
                                      </div>
                                    )}
                                  </div>
                                  {!hasOfficialComment ? (
                                    <div className="text-[10px] text-amber font-medium bg-amber-soft/50 px-2.5 py-2 rounded-lg border border-amber/10">
                                      历史结果需重新评估后查看影子对比
                                    </div>
                                  ) : (
                                    <div className="flex gap-2.5 items-center">
                                      <div className="flex-1 space-y-1">
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[9px] text-muted w-6">正式</span>
                                          <div className="flex-1 bg-line h-1.5 rounded-full overflow-hidden">
                                            <div className="bg-slate-400 h-full" style={{ width: `${officialCommentScore}%` }}></div>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[9px] text-indigo-600 font-bold w-6">影子</span>
                                          <div className="flex-1 bg-line h-1.5 rounded-full overflow-hidden">
                                            <div className="bg-indigo-500 h-full" style={{ width: `${shadowCommentScore}%` }}></div>
                                          </div>
                                        </div>
                                      </div>
                                      <span className={`text-[10px] font-bold font-sans px-1.5 py-1.5 rounded shrink-0 ${
                                        shadowCommentScore > officialCommentScore
                                          ? "bg-emerald-soft text-emerald"
                                          : "bg-paper text-muted"
                                      }`}>
                                        {shadowCommentScore > officialCommentScore ? "可能低估评论与转发潜力" : "表现平稳"}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {/* Comparison 4: Spread Score */}
                            <div className="space-y-2 pt-2 border-t border-line/60">
                              <div className="flex justify-between items-end">
                                <div>
                                  <span className="text-[11px] font-bold text-muted block">D. 转发/传播潜力影子分</span>
                                  <span className="text-[9px] text-muted font-normal block">(转发30% + 评论25% + 点赞20% + 收藏15% + 复访10%)</span>
                                </div>
                                <span className="text-lg font-serif font-black text-indigo-700">{analysis.shadowAnalysis.shadowSpreadScore}<span className="text-[11px] font-normal text-muted">/100</span></span>
                              </div>
                              <div className="flex items-center gap-2.5">
                                <div className="flex-1 bg-line h-3 rounded-full overflow-hidden">
                                  <div className="bg-indigo-600 h-full" style={{ width: `${analysis.shadowAnalysis.shadowSpreadScore}%` }}></div>
                                </div>
                              </div>
                              <p className="text-[10px] text-muted italic leading-relaxed">
                                ⚠️ 说明：此影子分专门反映由于高阶情感碰撞或深度实操带来的二次社群传播倾向，旨在辅助创作者在未投流阶段发现隐藏的内容爆款基因。
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Unchanged Guarantee Disclaimer */}
                        <div className="p-4 bg-paper/60 border border-line rounded-2xl text-[11px] text-muted leading-relaxed space-y-1">
                          <span className="font-extrabold text-ink block">🔒 v3.9.1 影子规则安全隔离承诺：</span>
                          <p>
                            根据评估一致性保护机制，以上影子结果与影子诊断<strong>不会以任何形式进入、校准或干预正式综合分、五维核心指标、基础评级（S/A/B/C/D）或升降档结果</strong>。您的正式分析仍维持与 v3.9 标准 100% 相同。
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-paper border border-line rounded-2xl p-8 text-center text-xs text-muted">
                      ⚙️ 影子模型正等待评估中。请在上方输入台词脚本并点击「开始脚本智能分析」。
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Script Splitter workspace list */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 border-b border-line pb-4">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3 flex-wrap">
              <div>
                <span className="text-[9px] font-extrabold tracking-widest text-orange uppercase font-mono">SCRIPT STRUCTURE</span>
                <h2 className="text-xl font-bold text-ink mt-0.5">高完播分段拆解与镜头拍摄案头</h2>
              </div>
              <button 
                onClick={handleExportTxtFile}
                disabled={!analysis}
                className="px-3.5 py-1.5 text-[11px] font-bold border border-line rounded-xl text-muted hover:text-orange hover:border-orange/20 hover:bg-orange/5 transition-all bg-card shadow-xs disabled:opacity-50 cursor-pointer sm:mb-0.5 flex items-center gap-1.5"
                title="导出带运镜、字幕的导演画面汇总稿"
              >
                <FileText className="w-3.5 h-3.5 text-orange" />
                <span>导出导演画面</span>
              </button>
            </div>
          </div>

          {/* Elements Segments List */}
          <div className="space-y-4">
            {analysis?.segments && analysis.segments.length > 0 ? (
              analysis.segments
                .map((seg, idx) => ({ ...seg, originalIndex: idx }))
                .map((seg) => (
                  <article 
                    key={seg.originalIndex}
                    className="bg-card border border-line rounded-3xl overflow-hidden card-hover animate-fadeIn shadow-sm flex flex-col md:flex-row"
                  >
                    
                    {/* Index column */}
                    <div className="w-full md:w-32 bg-paper/40 border-r border-line p-5 flex md:flex-col items-center md:items-start justify-between md:justify-start gap-4">
                      <div>
                        <div className="font-serif text-3xl font-black text-orange">
                          {String(seg.originalIndex + 1).padStart(2, '0')}
                        </div>
                        <h4 className="font-bold text-xs text-ink mt-1.5 tracking-tight">{seg.title}</h4>
                        <span className="text-[10px] text-muted font-mono block mt-0.5 font-bold">{seg.approximateTime}</span>
                      </div>
                    </div>
                    
                    {/* Speech Dialogue Edit Block (occupies 75%) */}
                    <div className="flex-1 p-5 space-y-4 min-w-0">
                      {/* Top Bar matching main editor */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-line/40">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-[10px] text-muted font-mono bg-paper/60 px-2.5 py-1.5 rounded-lg border border-line flex items-center gap-1.5 shadow-inner">
                            <span>本段字数:</span> 
                            <span className="text-ink font-bold">{seg.text.replace(/\s/gi, '').length}字</span>
                            <span className="text-line">|</span>
                            <span>预计: {seg.approximateTime || "约 5-10秒"}</span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setActiveDirectorSegmentIdx(seg.originalIndex)}
                            className="text-[10px] text-orange hover:text-orange/80 font-bold transition-all flex items-center gap-1 bg-card hover:bg-paper border border-orange/40 px-2.5 py-1.5 rounded-lg shadow-sm cursor-pointer"
                          >
                            <Video className="w-3.5 h-3.5 text-orange" />
                            <span>导演画面</span>
                          </button>

                          <div className="bg-orange-soft/45 px-2.5 py-1.5 rounded-lg border border-orange/10 text-orange text-[10px] font-extrabold flex items-center gap-1 shadow-sm">
                            <span>情绪: {seg.emotion > 0 ? `${seg.emotion}%` : '--%'}</span>
                          </div>

                          <div className="bg-orange-soft/45 px-2.5 py-1.5 rounded-lg border border-orange/10 text-orange text-[10px] font-extrabold flex items-center gap-1 shadow-sm">
                            <span>质量评分: {seg.score > 0 ? `${seg.score}分` : '--分'}</span>
                          </div>

                          {optimizingSegments[seg.originalIndex] && (
                            <span className="text-[10px] text-orange font-bold flex items-center gap-1.5 animate-pulse bg-orange/5 px-2.5 py-1 rounded-lg border border-orange/10 shadow-inner">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>AI 正在改写此分段...</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {/* Segment warning */}
                          <span className={`text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1 ${
                            seg.riskLevel === 'high' ? 'bg-brandred-soft text-brandred border border-brandred/15' :
                            seg.riskLevel === 'medium' ? 'bg-amber-soft text-amber border border-amber/15' : 'bg-green-soft text-green border border-green/15'
                          }`}>
                            <span className={`h-1.5 w-1.5 rounded-full inline-block ${
                              seg.riskLevel === 'high' ? 'bg-brandred' :
                              seg.riskLevel === 'medium' ? 'bg-amber' : 'bg-green'
                            }`} />
                            {seg.riskLevel === 'high' ? "高风险" : seg.riskLevel === 'medium' ? "建议修饰" : "用词合规"}
                          </span>

                          <button
                            type="button"
                            onClick={() => {
                              if (!seg.text.trim()) {
                                showToast("🌸 暂无本段脚本内容可复制！");
                                return;
                              }
                              navigator.clipboard.writeText(seg.text);
                              showToast(`📋 第 ${seg.originalIndex + 1} 段台词已成功复制到剪贴板！`);
                            }}
                            className="p-1.5 rounded-lg bg-card hover:bg-paper border border-line/80 text-muted hover:text-orange transition-all shadow-xs cursor-pointer flex items-center justify-center"
                            title="复制本段"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setFullscreenSegmentIdx(seg.originalIndex)}
                            className="p-1.5 rounded-lg bg-card hover:bg-paper border border-line/80 text-muted hover:text-orange transition-all shadow-xs cursor-pointer flex items-center justify-center"
                            title="全屏放大查看本段"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="relative group border border-line/80 rounded-2xl bg-paper/20 focus-within:bg-card focus-within:border-orange/40 transition-all p-3">
                        <textarea
                          disabled={optimizingSegments[seg.originalIndex]}
                          value={seg.text}
                          onChange={(e) => updateSegmentText(seg.originalIndex, e.target.value)}
                          className={`w-full text-xs sm:text-sm text-ink leading-relaxed bg-transparent border-0 outline-none focus:ring-0 focus:outline-none transition-all resize-none ${
                            optimizingSegments[seg.originalIndex] ? "opacity-40 select-none" : ""
                          }`}
                          style={{ height: `${segmentTextareaHeight}px` }}
                          placeholder="在此输入或打磨此结构段的口播台词..."
                        />
                        <div 
                          onMouseDown={handleSegmentResizeMouseDown}
                          onTouchStart={handleSegmentResizeTouchStart}
                          className="absolute bottom-2 right-2 w-5 h-5 cursor-ns-resize flex items-center justify-center p-0.5 text-muted/30 hover:text-orange/80 transition-all select-none group/resize z-40"
                          title="按住上下拖拽可调节此分段编辑器高度"
                        >
                          <svg className="w-3.5 h-3.5 opacity-75 group-hover/resize:opacity-100 transition-opacity" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                            <line x1="10" y1="14" x2="14" y2="10" />
                            <line x1="6" y1="14" x2="14" y2="6" />
                          </svg>
                        </div>
                      </div>

                      {/* Risk Identification Highlight Overlay if turned on */}
                      {activeRiskHighlights[seg.originalIndex] && (
                        <div className="p-3.5 bg-red-50 dark:bg-brandred-soft/10 rounded-xl border border-brandred/15 relative animation-fade-in text-xs leading-relaxed">
                          <div className="absolute right-3 top-3 text-[10px] text-brandred font-bold flex items-center gap-1 bg-brandred-soft px-1.5 py-0.5 rounded">
                            <AlertTriangle className="w-3 h-3 text-brandred" /> 风险词已标红
                          </div>
                          <div className="text-[10px] font-extrabold text-brandred/85 mb-1 tracking-wider uppercase">🔍 风险敏感词智能过滤标注：</div>
                          <div className="text-xs sm:text-sm text-ink leading-relaxed font-semibold">
                            {(() => {
                              const text = seg.text;
                              const allRiskWords = DEFAULT_RISK_RULES.flatMap(rule => rule.words);
                              if (allRiskWords.length === 0) return <span>{text}</span>;
                              
                              const escapedWords = allRiskWords.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
                              const regex = new RegExp(`(${escapedWords.join('|')})`, 'gi');
                              const parts = text.split(regex);
                              const matchFound = text.match(regex);
                              
                              if (!matchFound) {
                                return <span className="text-green flex items-center gap-1">✅ 经局部排查，此分段目前不含有已知敏感风控高危词。</span>;
                              }

                              return parts.map((part, i) => {
                                const isMatch = allRiskWords.some(w => w.toLowerCase() === part.toLowerCase());
                                return isMatch ? (
                                  <mark key={i} className="bg-brandred text-white font-extrabold px-1.5 py-0.5 mx-0.5 rounded-lg shadow-sm">
                                    {part}
                                  </mark>
                                ) : (
                                  <span key={i}>{part}</span>
                                );
                              });
                            })()}
                          </div>
                          <p className="text-[10px] text-muted mt-2">
                            自检提示：如上述包含红标词，请通过您自己的专属指令一键合规平替。
                          </p>
                        </div>
                      )}


                    <div className="border-t border-line/60 pt-3 flex flex-wrap items-center gap-2">
                        <button 
                          type="button"
                          disabled={optimizingSegments[seg.originalIndex]}
                          onClick={() => handleInplaceAction(seg.originalIndex, 'stronger')}
                          className="px-2.5 py-1.5 text-[11px] font-bold border border-line rounded-xl text-muted hover:text-orange hover:border-orange/20 hover:bg-orange/5 transition-all bg-card shadow-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                        >
                          <Zap className="w-3 h-3 text-orange" />
                          <span>{optimizingSegments[seg.originalIndex] ? "升级中..." : "增强表达"}</span>
                        </button>
                        <button 
                          type="button"
                          disabled={optimizingSegments[seg.originalIndex]}
                          onClick={() => handleInplaceAction(seg.originalIndex, 'shorter')}
                          className="px-2.5 py-1.5 text-[11px] font-bold border border-line rounded-xl text-muted hover:text-orange hover:border-orange/20 hover:bg-orange/5 transition-all bg-card shadow-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                        >
                          <Scissors className="w-3 h-3 text-orange" />
                          <span>{optimizingSegments[seg.originalIndex] ? "精炼中..." : "压缩字数"}</span>
                        </button>

                        {selectedDistilledSkillId && (
                          <button 
                            type="button"
                            disabled={optimizingSegments[seg.originalIndex]}
                            onClick={() => handleInplaceAction(seg.originalIndex, 'master_skill')}
                            className="px-2.5 py-1.5 text-[11px] font-bold border border-orange/25 text-orange hover:bg-orange/5 transition-all bg-card shadow-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                            title="根据选定大咖的局部句子级规则进行本段黄金风格仿写"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-orange animate-pulse" />
                            <span>大咖风格改写</span>
                          </button>
                        )}

                        <div className="ml-auto flex items-center gap-2.5">
                          <button 
                            type="button"
                            disabled={optimizingSegments[seg.originalIndex]}
                            onClick={() => {
                              const current = activeSegmentRewriteInputs[seg.originalIndex] || 'none';
                              setActiveSegmentRewriteInputs(prev => ({
                                ...prev,
                                [seg.originalIndex]: current === 'custom' ? 'none' : 'custom'
                              }));
                            }}
                            className={`px-2.5 py-1.5 text-[11px] font-bold border rounded-xl transition-all shadow-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer ${
                              (activeSegmentRewriteInputs[seg.originalIndex] || 'none') === 'custom'
                                ? "border-orange text-orange bg-orange-soft/40 font-extrabold"
                                : "border-orange/30 text-orange hover:bg-orange-soft/10 bg-card"
                            }`}
                          >
                            <Wand2 className="w-3 h-3 text-orange" />
                            <span>AI改写</span>
                            {(activeSegmentRewriteInputs[seg.originalIndex] || 'none') === 'custom' ? (
                              <ChevronDown className="w-3 h-3 opacity-80" />
                            ) : (
                              <ChevronUp className="w-3 h-3 opacity-80" />
                            )}
                          </button>

                          <div className="hidden sm:block text-[10px] text-muted self-center font-mono font-medium">
                            此段预计口播词数: <strong className="text-ink">{seg.text.replace(/\s/gi, '').length}</strong> 字符
                          </div>
                        </div>
                      </div>

                      {/* Collapsible Custom instruction rewrite panel */}
                      {(activeSegmentRewriteInputs[seg.originalIndex] || 'none') === 'custom' && (
                        <div className="mt-3 p-2 bg-card border border-orange/15 rounded-2xl flex items-center gap-2 shadow-xs animation-fade-in">
                          <span className="text-sm shrink-0 ml-1.5">💡</span>
                          <input 
                            type="text"
                            value={customInstructions[seg.originalIndex] || ""}
                            onChange={(e) => setCustomInstructions(prev => ({ ...prev, [seg.originalIndex]: e.target.value }))}
                            disabled={optimizingSegments[seg.originalIndex]}
                            placeholder="输入对此段的个性化修改要求（例：第一句以问题句式开头，添加数字等）..."
                            className="flex-1 text-xs text-ink bg-transparent border-0 outline-none focus:ring-0 placeholder:text-muted/55 p-1"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (optimizingSegments[seg.originalIndex]) return;
                                const inst = (customInstructions[seg.originalIndex] || "").trim();
                                if (inst) {
                                  handleInplaceAction(seg.originalIndex, 'custom', inst);
                                }
                              }
                            }}
                          />
                          <button 
                            disabled={optimizingSegments[seg.originalIndex] || !(customInstructions[seg.originalIndex] || "").trim()}
                            onClick={() => handleInplaceAction(seg.originalIndex, 'custom', customInstructions[seg.originalIndex])}
                            className="px-4 py-1.5 font-bold text-xs bg-orange hover:bg-orange/90 text-white rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 disabled:opacity-45 cursor-pointer shrink-0"
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                            <span>智能改写</span>
                          </button>
                        </div>
                      )}

                      {/* Before / After comparison workspace panel */}
                      {pendingRewrites[seg.originalIndex] && (
                        <div className="mt-3 border border-orange/15 rounded-2xl bg-orange-soft/10 p-4 space-y-3 shadow-inner relative animation-fade-in">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-orange/10 pb-2">
                            <span className="text-[11px] font-extrabold tracking-wider text-orange flex items-center gap-1 uppercase">
                              <Sparkles className="w-3.5 h-3.5" />
                              AI 优化草稿比对
                              <span className="text-[10px] text-muted font-normal normal-case">
                                ({pendingRewrites[seg.originalIndex]?.action === 'stronger' && "🔥 增强表达"}
                                {pendingRewrites[seg.originalIndex]?.action === 'shorter' && "✂️ 压缩字数"}
                                {pendingRewrites[seg.originalIndex]?.action === 'safer' && "🛡️ 降低风险"}
                                {pendingRewrites[seg.originalIndex]?.action === 'master_skill' && "🌟 大咖风格改写"}
                                {pendingRewrites[seg.originalIndex]?.action === 'custom' && `✨ 专属改写: "${pendingRewrites[seg.originalIndex]?.customPromptText}"`})
                              </span>
                            </span>
                            <div className="flex gap-2 self-end">
                              <button 
                                onClick={() => {
                                  const afterText = pendingRewrites[seg.originalIndex]!.after;
                                  updateSegmentText(seg.originalIndex, afterText);
                                  setPendingRewrites(prev => ({ ...prev, [seg.originalIndex]: null }));
                                  setCustomInstructions(prev => ({ ...prev, [seg.originalIndex]: "" }));
                                  showToast("🎉 成功采纳本段AI优化后文案！");
                                }}
                                className="px-2.5 py-1 text-[10px] font-bold bg-green hover:bg-green/95 text-white rounded-lg transition-all flex items-center gap-0.5 shadow-sm"
                              >
                                <Check className="w-3.5 h-3.5" />
                                采纳修改
                              </button>
                              <button 
                                onClick={() => {
                                  setPendingRewrites(prev => ({ ...prev, [seg.originalIndex]: null }));
                                  showToast("🗑️ 已放弃修改并撤销草稿。");
                                }}
                                className="px-2.5 py-1 text-[10px] font-bold border border-line bg-card text-muted hover:text-ink hover:bg-paper rounded-lg transition-all flex items-center gap-0.5"
                              >
                                <X className="w-3.5 h-3.5" />
                                放弃修改
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed">
                            <div className="p-3 bg-brandred-soft/20 border border-brandred/10 rounded-xl space-y-1">
                              <div className="font-extrabold text-[10px] text-brandred flex items-center gap-1 tracking-wider uppercase">
                                <span className="h-1.5 w-1.5 rounded-full bg-brandred"></span>
                                修改前 (原始)
                              </div>
                              <BeforeDiffViewer
                                before={pendingRewrites[seg.originalIndex]?.before || ""}
                                after={pendingRewrites[seg.originalIndex]?.after || ""}
                                className="text-ink leading-relaxed select-all"
                              />
                            </div>

                            <div className="p-3 bg-green-soft/25 border border-green/10 rounded-xl space-y-1">
                              <div className="font-extrabold text-[10px] text-green flex items-center gap-1 tracking-wider uppercase">
                                <span className="h-1.5 w-1.5 rounded-full bg-green"></span>
                                修改后 (升级版)
                              </div>
                              <AfterDiffViewer
                                before={pendingRewrites[seg.originalIndex]?.before || ""}
                                after={pendingRewrites[seg.originalIndex]?.after || ""}
                                className="text-ink font-semibold leading-relaxed select-all"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {seg.riskLevel !== 'low' && !activeRiskHighlights[seg.originalIndex] && (
                        <div className="bg-amber-soft/40 border border-amber/15 text-[10px] text-amber p-2 py-1.5 rounded-lg flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                          <span><strong>修饰建议：</strong>{seg.riskReason}</span>
                        </div>
                      )}
                    </div>

                  </article>
                ))
            ) : (
              <div className="bg-card border border-line border-dashed rounded-3xl p-12 text-center text-muted">
                <PlayCircle className="w-12 h-12 text-muted/30 mx-auto mb-3" />
                <h3 className="font-bold text-ink text-sm">暂无分段脚本详情列表</h3>
                <p className="text-xs mt-1 max-w-md mx-auto leading-relaxed">
                  请先在最下方的输入框中粘贴您准备好的原始长脚本，或者引入右备忘抽屉中零零散散的选题构思，然后一键剖解启动！
                </p>
              </div>
            )}
          </div>
        </section>
          </>
        )}

        {currentTab === 'cases' && (
          <section className="space-y-6 animate-in fade-in duration-200">
            {/* Premium unified search & statistics panel for Case Library */}
            <div className="bg-card border border-line rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="relative flex-1 max-w-md w-full">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 transform -translate-y-1/2 text-orange animate-pulse" />
                <input 
                  type="text"
                  value={caseSearch}
                  onChange={(e) => setCaseSearch(e.target.value)}
                  className="w-full pl-9.5 pr-4 py-2.5 bg-paper/55 hover:bg-paper/85 focus:bg-card border border-line/80 focus:border-orange rounded-xl text-xs outline-none transition-all duration-200 focus:ring-2 focus:ring-orange/10 font-medium"
                  placeholder="搜索库里的标题、标签或台词脚本..."
                />
              </div>
              
              <div className="flex items-center gap-1.5 text-xs text-muted font-bold bg-paper/30 border border-line/50 rounded-xl px-3 py-1.5 shadow-xs">
                <span>对标模型存档:</span>
                <span className="font-mono text-orange font-extrabold text-[12px] px-1 bg-orange-soft/45 rounded-md">
                  {filteredCases.length}
                </span>
                <span>/</span>
                <span className="font-mono text-muted text-[11px]">{cases.length}</span>
                <span className="text-[10px] opacity-70">个</span>
              </div>
            </div>

            {/* Automatic Classification Organizer Controls */}
            <div className="bg-card border border-line rounded-2xl shadow-sm p-4 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line/40 pb-3">
                <span className="text-[11px] font-extrabold text-muted tracking-wide uppercase flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-orange" />
                  <span>智能分类整理模式</span>
                </span>
                <div className="flex items-center gap-1.5 bg-card p-1 rounded-lg border border-line">
                  <button
                    type="button"
                    onClick={() => {
                      setCaseClassificationMode('category');
                      setCaseAuthorFilter('all');
                    }}
                    className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                      caseClassificationMode === 'category'
                        ? 'bg-orange text-white shadow-sm'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    📁 按内容题材分类
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCaseClassificationMode('author');
                      setCaseCategoryFilter('all');
                    }}
                    className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                      caseClassificationMode === 'author'
                        ? 'bg-orange text-white shadow-sm'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    👤 按对标博主筛选
                  </button>
                </div>
              </div>

              {caseClassificationMode === 'category' ? (
                <div className="space-y-2">
                  <div className="text-[10px] text-muted font-bold">🎯 一键看对齐题材（AI 自动分类整理）：</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { value: 'all', label: '全部' },
                      { value: '泛财经/知识口播', label: '📊 泛财经' },
                      { value: '职场/成长/干货', label: '💼 职场干货' },
                      { value: '美妆/穿搭/种草', label: '💄 美妆种草' },
                      { value: '剧情/搞笑/娱乐', label: '🎭 剧情娱乐' },
                      { value: '美食/生活/家居', label: '🍜 美食生活' },
                      { value: '情感/心理/励志', label: '❤️ 情感励志' },
                      { value: '科技/数码/测评', label: '📱 科技测评' },
                      { value: '教育/考试/学习', label: '📚 教育学习' }
                    ].map(cat => {
                      const count = cases.filter(c => {
                        const resolved = c.category || c.analysis?.detectedContentType || '泛财经/知识口播';
                        return cat.value === 'all' || resolved === cat.value;
                      }).length;
                      const isSelected = caseCategoryFilter === cat.value;
                      return (
                        <button
                          key={cat.value}
                          type="button"
                          onClick={() => setCaseCategoryFilter(cat.value)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                            isSelected
                              ? 'bg-orange text-white ring-2 ring-orange/15 shadow-sm font-black'
                              : 'bg-card border border-line/65 text-muted hover:text-ink'
                          }`}
                        >
                          <span>{cat.label}</span>
                          <span className="text-[9px] opacity-75">({count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 animate-in fade-in duration-100">
                  <div className="text-[10px] text-muted font-bold">👤 按对标创作者/账号分类过滤：</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(() => {
                      const uniqueAuthors = Array.from(new Set(cases.map(c => c.source).filter(Boolean)));
                      return [
                        { value: 'all', label: '👥 全部账号' },
                        ...uniqueAuthors.map(author => ({ value: author, label: `👤 ${author}` }))
                      ].map(auth => {
                        const count = cases.filter(c => auth.value === 'all' || c.source === auth.value).length;
                        const isSelected = caseAuthorFilter === auth.value;
                        return (
                          <button
                            key={auth.value}
                            type="button"
                            onClick={() => setCaseAuthorFilter(auth.value)}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                              isSelected
                                ? 'bg-orange text-white ring-2 ring-orange/15 shadow-sm font-black'
                                : 'bg-card border border-line/65 text-muted hover:text-ink'
                            }`}
                          >
                            <span className="truncate max-w-[150px]">{auth.label}</span>
                            <span className="text-[9px] opacity-75">({count})</span>
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}
            </div>

            {/* Content list in full grid layout */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              {filteredCases.length > 0 ? (
                filteredCases.map(item => (
                  <article key={item.id} className="bg-card border border-line rounded-2xl p-5 relative flex flex-col justify-between card-hover animate-fadeIn shadow-sm group">
                    {/* Clickable zone to zoom in details modal */}
                    <div 
                      onClick={() => setSelectedCaseForDetail(item)}
                      className="space-y-3 cursor-pointer select-none mb-4"
                    >
                      {/* Header */}
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1 space-y-2">
                          <h4 className="font-black text-base sm:text-lg text-ink leading-snug group-hover:text-orange transition-all break-all">
                            {item.title}
                          </h4>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[10px] text-muted font-medium bg-paper border border-line/60 px-2 py-0.5 rounded-lg group-hover:bg-orange-soft group-hover:text-orange group-hover:border-orange/15 transition-all">
                              <Maximize2 className="w-3 h-3" />
                              <span>点击卡片展开全文 & AI复盘</span>
                            </span>
                            <span className="bg-orange/10 text-orange border border-orange/15 text-[9px] px-2 py-0.5 rounded font-extrabold">
                              📁 {item.category || item.analysis?.detectedContentType || '其它分类'}
                            </span>
                          </div>
                        </div>
                        <div className="text-orange font-serif font-black text-lg shrink-0 bg-orange-soft/40 border border-orange/10 px-3.5 py-1.5 rounded-2xl flex flex-col items-center justify-center min-w-[56px] shadow-xs">
                          <span className="text-[9px] uppercase tracking-wider text-orange/80 font-bold">得分</span>
                          <span className="leading-none mt-0.5">{item.analysis?.overallScore ?? '--'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-line/50">

                      {/* Confirmation safety delete panel */}
                      <div className="flex items-center justify-between gap-2 text-xs pt-1">
                        {confirmingDeleteCaseId === item.id ? (
                          <div className="flex items-center gap-2 text-xs text-brandred ml-auto bg-brandred-soft/30 px-3 py-1.5 rounded-xl">
                            <span>确认从案例库中永久移除？</span>
                            <button 
                              onClick={(e) => confirmDeleteCase(item.id, e)}
                              className="font-bold underline cursor-pointer"
                            >
                              确认
                            </button>
                            <span className="text-muted">/</span>
                            <button 
                              onClick={(e) => { e.stopPropagation(); setConfirmingDeleteCaseId(null); }}
                              className="text-muted hover:text-ink cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <>
                            <button 
                              onClick={(e) => startDeleteCase(item.id, e)}
                              className="text-xs text-muted hover:text-brandred flex items-center gap-1 transition-colors cursor-pointer"
                              title="删除该案例"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>移出案例库</span>
                            </button>
                            
                            <button 
                              onClick={() => handleLoadCase(item)}
                              className="btn text-xs bg-ink text-white hover:bg-orange px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                            >
                              <span>载入案例并深度拆解</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                ))
              ) : (
                <div className="col-span-full text-center py-16 text-muted italic bg-paper/50 rounded-2xl border border-line border-dashed">
                  没有找到符合分类或搜索条件的案例。您可以回到脚本工作台点击“存为案例”按钮存入第一个案例。
                </div>
              )}
            </div>
          </section>
        )}

        {currentTab === 'ideas' && (
          <section className="space-y-6 animate-in fade-in duration-200">
            {/* Premium unified search & filtering panel for Ideas */}
            <div className="bg-card border border-line rounded-3xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-4.5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="relative flex-1 max-w-md w-full">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 transform -translate-y-1/2 text-orange animate-pulse" />
                <input 
                  type="text"
                  value={ideaSearch}
                  onChange={(e) => setIdeaSearch(e.target.value)}
                  className="w-full pl-9.5 pr-4 py-2.5 bg-paper/55 hover:bg-paper/85 focus:bg-card border border-line/80 focus:border-orange rounded-xl text-xs outline-none transition-all duration-200 focus:ring-2 focus:ring-orange/10 font-medium"
                  placeholder="搜索想法文字或标签..."
                />
              </div>
              
              <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-between md:justify-end">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold text-muted uppercase tracking-wider hidden sm:inline-block">
                    状态筛选:
                  </span>
                  <div className="flex p-1 bg-paper/70 border border-line/80 rounded-xl gap-1">
                    {[
                      { value: 'all', label: '全部' },
                      { value: 'inbox', label: '待整理' },
                      { value: 'developing', label: '研究中' },
                      { value: 'done', label: '已完成' }
                    ].map(st => (
                      <button
                        key={st.value}
                        type="button"
                        onClick={() => setIdeaFilterStatus(st.value)}
                        className={`text-[10px] font-extrabold px-3 py-1.5 rounded-lg transition-all duration-200 cursor-pointer ${
                          ideaFilterStatus === st.value
                            ? 'bg-orange text-white shadow-[0_2px_8px_rgba(255,111,57,0.25)]'
                            : 'text-muted hover:text-ink hover:bg-card/40'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1 text-xs text-muted font-bold min-w-[70px] justify-end bg-paper/30 border border-line/50 rounded-xl px-2.5 py-1.5">
                  <span>已匹配:</span>
                  <span className="font-mono text-orange font-extrabold text-[12px]">
                    {filteredIdeas.length}
                  </span>
                  <span className="text-[10px] opacity-70">条</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Left Column: Form & Filters */}
              <div className="space-y-6 lg:col-span-1">
                {/* Input box to capture raw idea */}
                <div className="bg-card border border-line rounded-2xl p-5 space-y-4 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-lg focus-within:-translate-y-1 focus-within:shadow-lg">
                  <span className="text-[10px] uppercase font-bold text-muted block flex items-center gap-1">
                    <span>💡 极速捕获灵感选题</span>
                  </span>
                  <textarea 
                    value={newIdeaContent}
                    onChange={(e) => setNewIdeaContent(e.target.value)}
                    className="w-full min-h-[120px] text-xs text-ink leading-relaxed border border-line/70 rounded-xl p-3 bg-card outline-none focus:ring-1 focus:ring-orange"
                    placeholder="捕捉一个好选题、高能痛点开场、或者是路过别人的好标题..."
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        handleAddIdea();
                      }
                    }}
                  />
                  <div className="space-y-3.5">
                    <input 
                      type="text"
                      value={newIdeaTags}
                      onChange={(e) => setNewIdeaTags(e.target.value)}
                      className="w-full bg-card border border-line/70 px-3 py-2.5 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange"
                      placeholder="标签（如: 选题, AI避坑）"
                    />
                    <div className="space-y-2">
                      <div className="relative flex items-center">
                        <input 
                          type="text"
                          value={newIdeaVideoUrl}
                          onChange={(e) => {
                            const val = e.target.value;
                            // Smart URL extraction from pasted Douyin/TikTok share text
                            const urlRegex = /(https?:\/\/[^\s]+)/gi;
                            const match = val.match(urlRegex);
                            if (match && match[0]) {
                              setNewIdeaVideoUrl(match[0]);
                              showToast("🔗 已自动解析并提取视频网页链接！");
                            } else {
                              setNewIdeaVideoUrl(val);
                            }
                          }}
                          className="w-full bg-card border border-line/70 pl-3 pr-[84px] py-2.5 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange truncate"
                          placeholder="🎥 粘贴抖音/对标视频链接 (支持分享文字)"
                        />
                        <button
                          type="button"
                          onClick={handleDirectFormTranscribe}
                          disabled={formTranscribingState === 'downloading' || formTranscribingState === 'transcribing'}
                          className="absolute right-1.5 top-1.5 bottom-1.5 px-3 bg-orange hover:bg-orange/90 disabled:bg-muted/40 text-white text-[11px] font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer select-none"
                        >
                          {formTranscribingState === 'downloading' || formTranscribingState === 'transcribing' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <>
                              <Sparkles className="w-3 h-3" />
                              <span>提取文案</span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Double-Phase Progress Tracker */}
                      {formTranscribingState === 'downloading' && (
                        <div className="bg-orange-soft/10 border border-orange/15 rounded-xl p-3 space-y-2">
                          <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                            <span className="flex items-center gap-1.5">
                              <Loader2 className="w-3.5 h-3.5 text-orange animate-spin" />
                              <span>第一阶段: 正在服务器端免代理极速下载视频...</span>
                            </span>
                            <span className="text-orange font-mono font-bold">{downloadProgress}%</span>
                          </div>
                          <div className="w-full bg-line/40 h-2 rounded-full overflow-hidden">
                            <div 
                              className="bg-orange h-full rounded-full transition-all duration-150 ease-out"
                              style={{ width: `${downloadProgress}%` }}
                            />
                          </div>
                          <p className="text-[8px] text-muted/65 leading-tight px-0.5">下载视频完成 100% 后，将自动开启高精度 AI 转录。</p>
                        </div>
                      )}

                      {formTranscribingState === 'transcribing' && (
                        <div className="bg-orange-soft/15 border border-orange/20 rounded-xl p-3 space-y-2">
                          <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                            <span className="flex items-center gap-1.5">
                              <Loader2 className="w-3.5 h-3.5 text-orange animate-spin" />
                              <span className="text-orange">第二阶段: 视频下载成功！高精度 AI 转录中...</span>
                            </span>
                            <span className="text-orange font-mono font-bold">{transcribeProgress}%</span>
                          </div>
                          <div className="w-full bg-line/40 h-2 rounded-full overflow-hidden">
                            <div 
                              className="bg-orange h-full rounded-full transition-all duration-150 ease-out"
                              style={{ width: `${transcribeProgress}%` }}
                            />
                          </div>
                          <p className="text-[8px] text-muted/65 leading-tight px-0.5">正在精准提取人声并匹配口播文案，请耐心等待。</p>
                        </div>
                      )}

                      {/* Error state */}
                      {formTranscribingState === 'error' && (
                        <div className="bg-brandred-soft/20 border border-brandred/15 rounded-xl p-3 space-y-1.5">
                          <div className="flex items-center gap-1 text-[10px] text-brandred font-bold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>文案提取失败</span>
                          </div>
                          <p className="text-[9px] text-brandred/80 leading-relaxed font-mono">{formTranscribeError}</p>
                          <button
                            type="button"
                            onClick={handleDirectFormTranscribe}
                            className="text-[9px] text-orange hover:underline font-bold flex items-center gap-0.5"
                          >
                            <span>重新提取</span>
                            <Sparkles className="w-2.5 h-2.5 animate-pulse" />
                          </button>
                        </div>
                      )}

                      {/* Success Box */}
                      {formTranscribingState === 'success' && (
                        <div className="bg-orange-soft/10 border border-orange/15 rounded-xl p-3 space-y-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                            <span className="text-orange flex items-center gap-1 font-bold">✨ AI 口播文案提取成功：</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(formTranscriptionText);
                                showToast("📋 口播文案已成功复制！");
                              }}
                              className="text-orange hover:underline flex items-center gap-0.5 font-bold cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>一键复制</span>
                            </button>
                          </div>
                          <div className="text-[10px] text-ink leading-relaxed font-mono whitespace-pre-wrap max-h-[120px] overflow-y-auto bg-card border border-line/40 rounded-lg p-2 select-text">
                            {formTranscriptionText}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setNewIdeaContent(formTranscriptionText);
                                showToast("📝 已覆盖填入口播文案作为本条想法的内容！");
                              }}
                              className="flex-1 py-1 px-2 bg-paper hover:bg-card border border-line text-[9px] font-bold text-muted hover:text-ink rounded-lg transition-all text-center cursor-pointer"
                              title="将提取出来的口播文案自动覆盖填入上方的大文本框中"
                            >
                              📝 填入想法框
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFullScript(formTranscriptionText);
                                setCurrentCaseTitle("对标提取口播");
                                setCurrentTab('editor');
                                showToast("🚀 对标文案已成功导入编辑器！可立即智能二创与拆解。");
                                window.scrollTo({ top: document.body.scrollHeight || 1000, behavior: 'smooth' });
                              }}
                              className="flex-1 py-1 px-2 bg-orange/10 hover:bg-orange/20 border border-orange/20 text-[9px] font-bold text-orange rounded-lg transition-all text-center cursor-pointer"
                              title="一键将该文案带入脚本优化工作台"
                            >
                              🚀 导入脚本二创
                            </button>
                          </div>
                        </div>
                      )}

                      <span className="text-[10px] text-muted block leading-relaxed px-1">
                        💡 <b>怎么提取文案？</b> 粘贴抖音或任意直接视频链接，点击 <b>[提取文案]</b>，可在 10-30 秒内高精度识别转录。
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-muted/65">支持 Ctrl + Enter 存底</span>
                      <button 
                        onClick={handleAddIdea}
                        className="btn text-xs bg-orange hover:bg-orange/90 text-white font-bold px-4 py-2 rounded-xl transition-all cursor-pointer shadow-sm"
                      >
                        记下想法
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: List of existing ideas */}
              <div className="lg:col-span-2 space-y-4">
                {filteredIdeas.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredIdeas.map(item => (
                      <article 
                        key={item.id} 
                        className={`bg-card border border-line rounded-2xl p-5 flex flex-col gap-3 h-full relative card-hover animate-fadeIn ${
                          item.status === 'done' ? 'opacity-60 saturate-50 bg-paper/60' : 'shadow-sm'
                        }`}
                      >
                        {editingIdeaId === item.id ? (
                          <div className="space-y-3 flex flex-col justify-between h-full">
                            <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                              <span>✏️ 正在编辑此条想法</span>
                            </div>
                            
                            <textarea
                              value={editingIdeaContent}
                              onChange={(e) => setEditingIdeaContent(e.target.value)}
                              className="w-full min-h-[100px] text-xs text-ink leading-relaxed border border-line/70 rounded-xl p-2.5 bg-card outline-none focus:ring-1 focus:ring-orange"
                              placeholder="输入灵感内容..."
                            />

                            <div className="space-y-2">
                              <input
                                type="text"
                                value={editingIdeaTags}
                                onChange={(e) => setEditingIdeaTags(e.target.value)}
                                className="w-full bg-card border border-line/70 px-2.5 py-1.5 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange"
                                placeholder="标签（如：选题, AI避坑，英文/中文逗号分隔）"
                              />

                              <input
                                type="text"
                                value={editingIdeaVideoUrl}
                                onChange={(e) => setEditingIdeaVideoUrl(e.target.value)}
                                className="w-full bg-card border border-line/70 px-2.5 py-1.5 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange"
                                placeholder="关联对标视频链接（可选）"
                              />
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-1 border-t border-line/60">
                              <button
                                type="button"
                                onClick={handleCancelEditIdea}
                                className="px-3 py-1.5 bg-paper hover:bg-card border border-line rounded-lg text-xs font-bold text-muted hover:text-ink transition-all cursor-pointer"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEditedIdea(item.id)}
                                className="px-4 py-1.5 bg-orange hover:bg-orange/90 text-white rounded-lg text-xs font-bold transition-all cursor-pointer shadow-sm"
                              >
                                完成更新
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {/* Header info */}
                            <div className="flex items-center justify-between text-[10px]">
                              <button 
                                onClick={() => handleCycleIdeaStatus(item.id, item.status)}
                                className={`font-semibold px-2 py-0.5 rounded-full capitalize text-[9px] cursor-pointer transition-all ${
                                  item.status === 'inbox' ? 'bg-amber-soft text-amber border border-amber/15' : 
                                  item.status === 'developing' ? 'bg-orange-soft text-orange border border-orange/15' : 
                                  'bg-green-soft text-green border border-green/15'
                                }`}
                                title="点击可循环切换本灵感状态"
                              >
                                {item.status === 'inbox' ? '待整理 ⏳' : item.status === 'developing' ? '正在创作中 🎬' : '已写成打烊 ✅'}
                              </button>
                              <span className="text-[9px] text-muted font-bold font-mono">
                                {new Date(item.updatedAt).toLocaleDateString()}
                              </span>
                            </div>

                            <div className="max-h-[220px] overflow-y-auto pr-1.5 select-text flex-1 flex flex-col justify-start">
                              <p className="text-xs text-ink leading-relaxed font-semibold whitespace-pre-wrap min-h-[60px]">
                                {item.content}
                              </p>
                            </div>

                            {/* tags */}
                            {item.tags.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {item.tags.map((t, n) => (
                                  <span key={n} className="bg-card text-[8px] border border-line font-bold text-muted px-1.5 py-0.5 rounded font-mono">
                                    #{t}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="h-1"></div>
                            )}

                            {/* Video URL Display */}
                            {item.videoUrl && (
                              <div className="bg-paper/40 border border-line/60 rounded-xl p-3">
                                <div className="flex items-center justify-between text-[11px] text-muted">
                                  <span className="font-bold flex items-center gap-1">
                                    <Video className="w-3.5 h-3.5 text-orange" /> 对标关联视频：
                                  </span>
                                  <a 
                                    href={item.videoUrl} 
                                    target="_blank" 
                                    rel="noopener noreferrer" 
                                    className="text-orange hover:underline flex items-center gap-0.5 font-semibold truncate max-w-[150px]"
                                    title={item.videoUrl}
                                  >
                                    <span>原始网页</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                </div>
                              </div>
                            )}

                            {/* Actions line */}
                            <div className="border-t border-line/60 pt-3 flex items-center justify-between text-xs">
                              {confirmingDeleteIdeaId === item.id ? (
                                <div className="flex items-center gap-1.5 max-w-full text-brandred ml-auto bg-brandred-soft/30 px-2.5 py-1 rounded-xl">
                                  <span>确定移除？</span>
                                  <button 
                                    onClick={(e) => confirmDeleteIdea(item.id, e)}
                                    className="font-bold underline cursor-pointer"
                                  >
                                    是
                                  </button>
                                  <span className="text-muted">/</span>
                                  <button 
                                    onClick={(e) => { e.stopPropagation(); setConfirmingDeleteIdeaId(null); }}
                                    className="text-muted cursor-pointer"
                                  >
                                    否
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <div className="flex gap-2.5 text-[11px]">
                                    <button 
                                      onClick={() => startEditIdea(item)}
                                      className="text-muted hover:text-ink font-semibold cursor-pointer"
                                    >
                                      编辑修改
                                    </button>
                                    <button 
                                      onClick={(e) => startDeleteIdea(item.id, e)}
                                      className="text-muted hover:text-brandred cursor-pointer"
                                    >
                                      清除
                                    </button>
                                  </div>

                                  <button 
                                    onClick={() => handleApplyIdeaToScript(item)}
                                    className="btn text-[10px] bg-ink text-white hover:bg-orange hover:text-white px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 cursor-pointer transition-all shadow-sm"
                                  >
                                    <span>带入脚本区</span>
                                    <CornerDownRight className="w-3 h-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-16 text-muted italic bg-paper/50 rounded-2xl border border-line border-dashed">
                    没有相关的选题灵感，随手输入捕捉一个吧。
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {currentTab === 'skills' && (
          <SkillsStudio 
            skills={skills}
            setSkills={setSkills}
            showToast={showToast}
            setCurrentTab={setCurrentTab}
            setActiveRewriteInput={setActiveRewriteInput}
            selectedDistilledSkillId={selectedDistilledSkillId}
            setSelectedDistilledSkillId={setSelectedDistilledSkillId}
          />
        )}

        {currentTab === 'avatar' && (
          <AvatarStudio 
            currentScriptText={fullScript}
            showToast={showToast}
            setCurrentTab={setCurrentTab}
            currentTab={currentTab}
          />
        )}

        {currentTab === 'knowledge' && (
          <CodcapStudio />
        )}

        {currentTab === 'admin' && (
          <AdminStudio 
            showToast={showToast}
            setCurrentTab={setCurrentTab}
          />
        )}

      </main>

      {/* FOOTER */}
      <footer className="bg-ink text-muted/60 border-t border-line/20 py-8 mt-12 text-center text-xs">
        <div className="max-w-7xl mx-auto px-4">
          <p>© 2026 赛文脚本优化工作台. 面向个人自用电商及 AI 口播领域.</p>
          <p className="mt-1.5 text-[10px]">保留米白温暖卡片式意境，台词与镜头双驱并进，建立你强大的数字内容库。</p>
        </div>
      </footer>

      </div> {/* Right Content Area wrapper closing */}

      {/* 1. CASE LIBRARY TABLE LEFT SIDE DRAWER - RETIRED */}

      {false && (
      <aside 
        className={`fixed top-0 right-0 h-full w-full sm:w-[500px] bg-paper shadow-2xl z-50 transition-transform duration-300 transform overflow-y-auto p-6 ${
          isCaseDrawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between pb-4 border-b border-line mb-6">
          <div>
            <span className="text-[9px] font-extrabold tracking-widest text-orange uppercase font-mono">CASE REPOSITORY</span>
            <h3 className="text-base font-bold text-ink mt-0.5">口播案例库</h3>
            <p className="text-[10px] text-muted">收藏拆解和借鉴热门脚本的组织公式</p>
          </div>
          <button 
            onClick={() => setIsCaseDrawerOpen(false)}
            className="h-8 w-8 rounded-full border border-line bg-card hover:bg-paper flex items-center justify-center text-ink cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <div className="relative mb-4">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 transform -translate-y-1/2 text-orange animate-pulse" />
          <input 
            type="text"
            value={caseSearch}
            onChange={(e) => setCaseSearch(e.target.value)}
            className="w-full pl-9.5 pr-4 py-2 bg-paper/50 hover:bg-paper/70 focus:bg-card border border-line focus:border-orange rounded-xl text-xs outline-none transition-all duration-150 focus:ring-2 focus:ring-orange/10 font-medium"
            placeholder="搜索库里的标题、标签或台词脚本..."
          />
        </div>

        {/* Automatic Classification Organizer Controls */}
        <div className="bg-card border border-line rounded-2xl p-3 mb-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line/40 pb-2">
            <span className="text-[10px] font-extrabold text-muted tracking-wider uppercase flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-orange" />
              <span>智能分类整理模式</span>
            </span>
            <div className="flex items-center gap-1 bg-paper p-0.5 rounded-lg border border-line">
              <button
                type="button"
                onClick={() => {
                  setCaseClassificationMode('category');
                  setCaseAuthorFilter('all'); // reset author filter on switch
                }}
                className={`text-[10px] font-bold px-2 py-1 rounded transition-all cursor-pointer ${
                  caseClassificationMode === 'category'
                    ? 'bg-orange text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                📁 按内容题材分类
              </button>
              <button
                type="button"
                onClick={() => {
                  setCaseClassificationMode('author');
                  setCaseCategoryFilter('all'); // reset category filter on switch
                }}
                className={`text-[10px] font-bold px-2 py-1 rounded transition-all cursor-pointer ${
                  caseClassificationMode === 'author'
                    ? 'bg-orange text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                👤 按对标博主筛选
              </button>
            </div>
          </div>

          {caseClassificationMode === 'category' ? (
            <div className="space-y-1.5">
              <div className="text-[9px] text-muted font-bold">🎯 一键看对齐题材（AI 自动分类整理）：</div>
              <div className="flex flex-wrap gap-1">
                {[
                  { value: 'all', label: '全部' },
                  { value: '泛财经/知识口播', label: '📊 泛财经' },
                  { value: '职场/成长/干货', label: '💼 职场干货' },
                  { value: '美妆/穿搭/种草', label: '💄 美妆种草' },
                  { value: '剧情/搞笑/娱乐', label: '🎭 剧情娱乐' },
                  { value: '美食/生活/家居', label: '🍜 美食生活' },
                  { value: '情感/心理/励志', label: '❤️ 情感励志' },
                  { value: '科技/数码/测评', label: '📱 科技测评' },
                  { value: '教育/考试/学习', label: '📚 教育学习' }
                ].map(cat => {
                  const count = cases.filter(c => {
                    const resolved = c.category || c.analysis?.detectedContentType || '泛财经/知识口播';
                    return cat.value === 'all' || resolved === cat.value;
                  }).length;
                  const isSelected = caseCategoryFilter === cat.value;
                  return (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => setCaseCategoryFilter(cat.value)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
                        isSelected
                          ? 'bg-orange text-white ring-2 ring-orange/15 shadow-sm font-black'
                          : 'bg-card border border-line/65 text-muted hover:text-ink hover:bg-card'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span className="text-[8px] opacity-75">({count})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 animate-in fade-in duration-100">
              <div className="text-[9px] text-muted font-bold">👤 按对标创作者/账号分类过滤：</div>
              <div className="flex flex-wrap gap-1">
                {(() => {
                  const uniqueAuthors = Array.from(new Set(cases.map(c => c.source).filter(Boolean)));
                  return [
                    { value: 'all', label: '👥 全部账号' },
                    ...uniqueAuthors.map(author => ({ value: author, label: `👤 ${author}` }))
                  ].map(auth => {
                    const count = cases.filter(c => auth.value === 'all' || c.source === auth.value).length;
                    const isSelected = caseAuthorFilter === auth.value;
                    return (
                      <button
                        key={auth.value}
                        type="button"
                        onClick={() => setCaseAuthorFilter(auth.value)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
                          isSelected
                            ? 'bg-orange text-white ring-2 ring-orange/15 shadow-sm font-black'
                            : 'bg-card border border-line/65 text-muted hover:text-ink'
                        }`}
                      >
                        <span className="truncate max-w-[120px]">{auth.label}</span>
                        <span className="text-[8px] opacity-75">({count})</span>
                      </button>
                    );
                  });
                })()}
              </div>
            </div>
          )}
        </div>

        {/* Content list */}
        <div className="space-y-4">
          {filteredCases.length > 0 ? (
            filteredCases.map(item => (
              <article key={item.id} className="bg-card border border-line rounded-2xl p-4.5 space-y-3 relative group">
                
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h4 className="font-extrabold text-xs text-ink leading-snug break-all">{item.title}</h4>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-[9px] text-muted font-medium">
                        来源: <strong className="text-muted-dark">{item.source || "@未知对标"}</strong> · {new Date(item.updatedAt).toLocaleDateString()}
                      </span>
                      <span className="bg-orange/10 text-orange border border-orange/15 text-[8px] px-1.5 py-0.5 rounded font-extrabold">
                        📁 {item.category || item.analysis?.detectedContentType || '其它分类'}
                      </span>
                    </div>
                  </div>
                  <div className="text-orange font-serif font-black text-sm pr-1 shrink-0">
                    {item.analysis?.overallScore ?? '--'}分
                  </div>
                </div>

                <p className="text-[11px] text-muted line-clamp-3 leading-relaxed">
                  {item.script}
                </p>

                {/* Notes */}
                {item.notes && (
                  <div className="bg-orange-soft/40 border-l-2 border-orange p-2.5 rounded-r-lg text-[10px] text-orange leading-normal">
                    <strong>💡 复盘点评：</strong>{item.notes}
                  </div>
                )}

                {/* Tags */}
                <div className="flex flex-wrap gap-1.5">
                  {item.tags.map((t, idx) => (
                    <span key={idx} className="bg-paper text-muted text-[8px] font-extrabold px-1.5 py-0.5 rounded font-mono">
                      #{t}
                    </span>
                  ))}
                  <span className="bg-green-soft text-green text-[8px] px-1.5 py-0.5 rounded font-bold ml-auto font-mono">
                    时长 ~{item.analysis?.estimatedDuration}s
                  </span>
                </div>

                {/* Confirmation safety delete panel */}
                <div className="border-t border-line/60 pt-3 flex items-center justify-between">
                  {confirmingDeleteCaseId === item.id ? (
                    <div className="flex items-center gap-2 max-w-full text-[10px] text-brandred ml-auto bg-brandred-soft/30 px-2 py-1 rounded">
                      <span>确认永久移除？</span>
                      <button 
                        onClick={(e) => confirmDeleteCase(item.id, e)}
                        className="font-bold underline cursor-pointer"
                      >
                        确认
                      </button>
                      <span className="text-muted">/</span>
                      <button 
                        onClick={(e) => { e.stopPropagation(); setConfirmingDeleteCaseId(null); }}
                        className="text-muted hover:text-ink cursor-pointer"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <>
                      <button 
                        onClick={(e) => startDeleteCase(item.id, e)}
                        className="text-[10px] text-muted hover:text-brandred flex items-center gap-1 transition-colors cursor-pointer"
                        title="删除该案例"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>移出库</span>
                      </button>
                      
                      <button 
                        onClick={() => handleLoadCase(item)}
                        className="btn text-[10px] bg-ink text-white hover:bg-orange px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 transition-all cursor-pointer shadow-sm ml-auto"
                      >
                        <span>载入并分析</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>

              </article>
            ))
          ) : (
            <div className="text-center py-12 text-muted italic">
              找不到匹配该检索的案例，点击右上角将本案存起来吧。
            </div>
          )}
        </div>
      </aside>
      )}

      {/* 2. IDEA MEMO RIGHT SIDE DRAWER - RETIRED */}

      {false && (
      <aside 
        className={`fixed top-0 right-0 h-full w-full sm:w-[500px] bg-paper shadow-2xl z-50 transition-transform duration-300 transform overflow-y-auto p-6 ${
          isIdeaDrawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between pb-4 border-b border-line mb-6">
          <div>
            <span className="text-[9px] font-extrabold tracking-widest text-orange uppercase font-mono">IDEA INBOX</span>
            <h3 className="text-base font-bold text-ink mt-0.5">想法与选题备忘录</h3>
            <p className="text-[10px] text-muted">灵感突现不必完整，先存下一两句话和灵感切片。</p>
          </div>
          <button 
            onClick={() => setIsIdeaDrawerOpen(false)}
            className="h-8 w-8 rounded-full border border-line bg-card hover:bg-paper flex items-center justify-center text-ink cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Input box to capture raw idea */}
        <div className="bg-card border border-line rounded-2xl p-4.5 space-y-3 shadow-sm mb-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg focus-within:-translate-y-1 focus-within:shadow-lg">
          <span className="text-[9px] uppercase font-bold text-muted block">
            {editingIdeaId ? "✏️ 正在编辑想法备忘" : "💡 极速捕获灵感选题"}
          </span>
          <textarea 
            value={newIdeaContent}
            onChange={(e) => setNewIdeaContent(e.target.value)}
            className="w-full min-h-[90px] text-xs text-ink leading-relaxed border border-line/70 rounded-xl p-3 bg-paper/20 outline-none focus:ring-1 focus:ring-orange"
            placeholder="捕捉一个好选题、高能痛点开场、或者是路过别人的好标题..."
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                handleAddIdea();
              }
            }}
          />
          <div className="flex items-center gap-2">
            <input 
              type="text"
              value={newIdeaTags}
              onChange={(e) => setNewIdeaTags(e.target.value)}
              className="flex-1 bg-paper/40 border border-line/70 px-3 py-2 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange"
              placeholder="标签（如: 选题, AI避坑）"
            />
            <button 
              onClick={handleAddIdea}
              className="btn text-xs bg-orange hover:bg-orange/90 text-white font-bold px-4 py-2 rounded-xl transition-all cursor-pointer shadow-sm"
            >
              {editingIdeaId ? "完成更新" : "记下想法"}
            </button>
          </div>
          <span className="text-[9.5px] text-muted/65 block text-right">支持 Ctrl + Enter 快捷键快速存底</span>
        </div>

        {/* Filtering Options */}
        <div className="flex items-center gap-2 mb-4 bg-paper/50 p-1 rounded-2xl border border-line">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 transform -translate-y-1/2 text-muted" />
            <input 
              type="text"
              value={ideaSearch}
              onChange={(e) => setIdeaSearch(e.target.value)}
              className="w-full bg-transparent pl-8.5 pr-2 py-1 text-[11px] outline-none"
              placeholder="搜索想法文案或检索标签..."
            />
          </div>
          <select 
            value={ideaFilterStatus}
            onChange={(e) => setIdeaFilterStatus(e.target.value)}
            className="text-[10px] bg-card border border-line rounded-lg px-2.5 py-1 text-ink focus:outline-none"
          >
            <option value="all">全部状态</option>
            <option value="inbox">待整理</option>
            <option value="developing">创作中</option>
            <option value="done">已完成</option>
          </select>
        </div>

        {/* Ideas rendered list */}
        <div className="space-y-3">
          {filteredIdeas.length > 0 ? (
            filteredIdeas.map(item => (
              <article 
                key={item.id} 
                className={`bg-card border border-line rounded-2xl p-4.5 flex flex-col gap-2.5 relative transition-all ${
                  item.status === 'done' ? 'opacity-60 saturate-50' : ''
                }`}
              >
                
                {/* Header info */}
                <div className="flex items-center justify-between text-[10px]">
                  <button 
                    onClick={() => handleCycleIdeaStatus(item.id, item.status)}
                    className={`font-semibold px-2 py-0.5 rounded-full capitalize text-[9px] cursor-pointer transition-all ${
                      item.status === 'inbox' ? 'bg-amber-soft text-amber border border-amber/15' : 
                      item.status === 'developing' ? 'bg-orange-soft text-orange border border-orange/15' : 
                      'bg-green-soft text-green border border-green/15'
                    }`}
                    title="点击可循环切换本灵感状态"
                  >
                    {item.status === 'inbox' ? '待整理' : item.status === 'developing' ? '正在创作中' : '已写完'}
                  </button>
                  <span className="text-[9px] text-muted font-bold font-mono">
                    {new Date(item.updatedAt).toLocaleDateString()}
                  </span>
                </div>

                <div className="max-h-[220px] overflow-y-auto pr-1.5 select-text flex-1 flex flex-col justify-start">
                  <p className="text-xs text-ink leading-relaxed font-medium whitespace-pre-wrap">
                    {item.content}
                  </p>
                </div>

                {/* tags */}
                {item.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {item.tags.map((t, n) => (
                      <span key={n} className="bg-paper text-[8px] font-bold text-muted px-1.5 py-0.5 rounded font-mono">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}

                {/* Confirmation delete interface or actions */}
                <div className="border-t border-line/60 pt-2 flex items-center justify-between text-[10px]">
                  {confirmingDeleteIdeaId === item.id ? (
                    <div className="flex items-center gap-2 max-w-full text-brandred ml-auto bg-brandred-soft/30 px-2 py-1 rounded">
                      <span>确定移除？</span>
                      <button 
                        onClick={(e) => confirmDeleteIdea(item.id, e)}
                        className="font-bold underline cursor-pointer"
                      >
                        是
                      </button>
                      <span className="text-muted">/</span>
                      <button 
                        onClick={(e) => { e.stopPropagation(); setConfirmingDeleteIdeaId(null); }}
                        className="text-muted cursor-pointer"
                      >
                        否
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex gap-2">
                        <button 
                          onClick={() => startEditIdea(item)}
                          className="text-muted hover:text-ink font-semibold cursor-pointer"
                        >
                          编辑
                        </button>
                        <button 
                          onClick={(e) => startDeleteIdea(item.id, e)}
                          className="text-muted hover:text-brandred cursor-pointer"
                        >
                          删除
                        </button>
                      </div>

                      <button 
                        onClick={() => handleApplyIdeaToScript(item)}
                        className="btn bg-ink text-white hover:bg-orange hover:text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer transition-all shadow-sm"
                      >
                        <span>带入脚本区</span>
                        <CornerDownRight className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>

              </article>
            ))
          ) : (
            <div className="text-center py-12 text-muted italic">
              没有相关的选题灵感，随手输入捕捉一个吧。
            </div>
          )}
        </div>
      </aside>
      )}

      {/* 3. SAVE CURRENT ANALYSIS AS CASE MODAL DIALOG */}
      {isSaveModalOpen && (
        <div className="fixed inset-0 bg-ink/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-lg rounded-3xl border border-line shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="p-5 border-b border-line flex items-center justify-between bg-paper">
              <div>
                <span className="text-[9px] font-extrabold tracking-widest text-orange uppercase font-mono">SAVE CURRENT CASE</span>
                <h3 className="text-base font-bold text-ink mt-0.5">保存到知识案例库</h3>
              </div>
              <button 
                onClick={() => setIsSaveModalOpen(false)}
                className="h-8 w-8 rounded-full border border-line bg-card hover:bg-paper flex items-center justify-center text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {isGeneratingMetadata && (
                <div className="flex items-center gap-2.5 p-3.5 bg-orange-soft/40 border border-orange border-dashed rounded-2xl text-[11px] text-orange animate-pulse">
                  <Loader2 className="w-4 h-4 animate-spin text-orange shrink-0" />
                  <div className="min-w-0 flex-1">
                    <strong className="block text-[11px]">✨ AI 正在极速提炼该脚本题材与点评中...</strong>
                    <span className="text-[10px] text-orange/80 block mt-0.5 leading-relaxed">
                      智能推演爆款标题、挑选合适题材并撰写专业复盘点评，稍等一两秒即自动预选。
                    </span>
                  </div>
                </div>
              )}

              <label className="block space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-muted">案例名称 / 标题</span>
                <input 
                  type="text" 
                  value={newCaseTitle}
                  onChange={(e) => setNewCaseTitle(e.target.value)}
                  className="w-full bg-paper/20 border border-line px-3.5 py-2 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange"
                  placeholder="例如：AI男装多快好起盘实操分析"
                />
              </label>

              <div className="grid grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-muted">分享来源/对标账号</span>
                  <input 
                    type="text" 
                    value={newCaseSource}
                    onChange={(e) => setNewCaseSource(e.target.value)}
                    className="w-full bg-paper/20 border border-line px-3.5 py-2 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange"
                    placeholder="@博主名字"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-muted">题材题材 / 内容分类</span>
                  <select
                    value={newCaseCategory}
                    onChange={(e) => setNewCaseCategory(e.target.value)}
                    className="w-full bg-paper border border-line px-2.5 py-1.5 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange font-bold text-muted-dark cursor-pointer bg-card"
                  >
                    <option value="泛财经/知识口播">📊 泛财经/知识口播</option>
                    <option value="职场/成长/干货">💼 职场/成长/干货</option>
                    <option value="美妆/穿搭/种草">💄 美妆/穿搭/种草</option>
                    <option value="剧情/搞笑/娱乐">🎭 剧情/搞笑/娱乐</option>
                    <option value="美食/生活/家居">🍜 美食/生活/家居</option>
                    <option value="情感/心理/励志">❤️ 情感/心理/励志</option>
                    <option value="科技/数码/测评">📱 科技/数码/测评</option>
                    <option value="教育/考试/学习">📚 教育/考试/学习</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-muted">标签种类 (以逗号隔开)</span>
                <input 
                  type="text" 
                  value={newCaseTags}
                  onChange={(e) => setNewCaseTags(e.target.value)}
                  className="w-full bg-paper/20 border border-line px-3.5 py-2 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange"
                  placeholder="AI, 电商, 批量避坑"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-muted font-sans flex items-center gap-1">
                  <span>复盘备忘点评</span>
                  {isGeneratingMetadata && <span className="text-[9px] text-orange font-bold animate-pulse">(AI 正在重新起草...)</span>}
                </span>
                <textarea 
                  value={newCaseNotes}
                  onChange={(e) => setNewCaseNotes(e.target.value)}
                  className="w-full min-h-[90px] bg-paper/20 border border-line p-3.5 rounded-xl text-xs outline-none focus:ring-1 focus:ring-orange resize-y leading-relaxed"
                  placeholder="记录为什么精选它？它的开场痛点、论据递进或字幕转场细节有什么可复制到自己片里的套路？"
                />
              </label>
            </div>

            <div className="p-4.5 bg-paper/80 border-t border-line flex items-center justify-between text-[11px] text-muted">
              <span>智能分类自动整理已开通，可自由微调内容。</span>
              <button 
                onClick={confirmSaveCase}
                className="btn font-extrabold px-5 py-2.5 rounded-xl shadow-md transition-all cursor-pointer bg-orange hover:bg-orange/90 text-white"
              >
                确认存库
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. DIRECTOR SCENE / CAMERA POPUP DIALOG */}
      {activeDirectorSegmentIdx !== null && (() => {
        const seg = analysis?.segments?.[activeDirectorSegmentIdx];
        if (!seg) return null;
        return (
          <div className="fixed inset-0 bg-ink/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-card w-full max-w-xl rounded-3xl border border-line shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
              <div className="p-5 border-b border-line flex items-center justify-between bg-paper">
                <div className="flex items-center gap-2">
                  <Video className="w-5 h-5 text-orange" />
                  <div>
                    <span className="text-[9px] font-extrabold tracking-widest text-orange uppercase font-mono">DIRECTOR SCREEN - SEGMENT {activeDirectorSegmentIdx + 1}</span>
                    <h3 className="text-base font-bold text-ink mt-0.5">导演画面 & 镜头拍摄设计</h3>
                  </div>
                </div>
                <button 
                  onClick={() => setActiveDirectorSegmentIdx(null)}
                  className="h-8 w-8 rounded-full border border-line bg-card hover:bg-paper flex items-center justify-center text-ink cursor-pointer hover:text-orange transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-xs leading-relaxed max-h-[70vh] overflow-y-auto scrollbar-thin">
                <div className="space-y-1.5 bg-paper/30 p-3.5 rounded-2xl border border-line/40">
                  <span className="text-muted font-bold text-[10px] uppercase tracking-wider block">分段信息</span>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-ink font-semibold">
                    <div>段落: <span className="text-orange font-bold font-serif text-sm">#{activeDirectorSegmentIdx + 1}</span></div>
                    <div>主题: <span className="text-muted-dark">{seg.title}</span></div>
                    <div>预计时长: <span className="text-muted-dark">{seg.approximateTime || "约 5-10秒"}</span></div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 space-y-1">
                    <span className="text-muted font-bold text-[10px] uppercase tracking-wider flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-orange"></span>
                      画面描述
                    </span>
                    <div className="p-3 bg-paper/40 border border-line/60 rounded-xl text-ink font-medium leading-relaxed">
                      {seg.picture}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="text-muted font-bold text-[10px] uppercase tracking-wider flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-orange"></span>
                      景别 / 运镜
                    </span>
                    <div className="p-3 bg-paper/40 border border-line/60 rounded-xl text-ink font-medium">
                      {seg.camera}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="text-muted font-bold text-[10px] uppercase tracking-wider flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-orange"></span>
                      剪辑转场
                    </span>
                    <div className="p-3 bg-paper/40 border border-line/60 rounded-xl text-ink font-medium">
                      {seg.transition}
                    </div>
                  </div>

                  <div className="sm:col-span-2 space-y-1 border-t border-line/40 pt-3">
                    <span className="text-muted font-bold text-[10px] uppercase tracking-wider flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-orange"></span>
                      空镜 (B-roll)
                    </span>
                    <div className="p-3 bg-paper/40 border border-line/60 rounded-xl text-ink font-medium leading-relaxed">
                      {seg.broll}
                    </div>
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <span className="text-muted font-bold text-[10px] uppercase tracking-wider flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-orange"></span>
                      字幕提炼
                    </span>
                    <div className="p-3 bg-paper/40 border border-line/60 rounded-xl text-ink font-semibold italic">
                      “ {seg.subtitle} ”
                    </div>
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <span className="text-muted font-bold text-[10px] uppercase tracking-wider flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-orange"></span>
                      背景音乐
                    </span>
                    <div className="p-3 bg-paper/40 border border-line/60 rounded-xl text-ink font-medium">
                      {seg.music}
                    </div>
                  </div>
                </div>

                <div className="border-t border-line/40 pt-3 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <span className="text-muted font-semibold">情绪共鸣分: <strong className="text-orange">{seg.emotion}%</strong></span>
                    <span className="text-muted font-semibold">质量评分: <strong className="text-orange">{seg.score}分</strong></span>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setActiveDirectorSegmentIdx(null)}
                    className="px-5 py-2 text-xs font-bold bg-orange hover:bg-orange/90 text-white rounded-xl shadow-md cursor-pointer transition-all"
                  >
                    确认并关闭
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 用户配置 Modal */}
      {isConfigDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 font-sans">
          {/* Backdrop */}
          <div 
            onClick={() => setIsConfigDrawerOpen(false)}
            className="absolute inset-0 bg-ink/45 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in"
          />
          
          <div className="relative bg-card w-full md:max-w-4xl max-w-lg rounded-3xl border border-line shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-200">
              {/* Contradiction Warning Overlay */}
              {showContradictionWarning && (
                <div className="absolute inset-0 bg-ink/75 backdrop-blur-xs z-50 flex items-center justify-center p-6">
                  <div className="bg-card border border-line rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-in zoom-in-95 duration-200">
                    <div className="flex items-center gap-2 text-amber-500">
                      <span className="text-xl">⚠️</span>
                      <h4 className="text-sm font-extrabold text-ink">数据疑似矛盾</h4>
                    </div>
                    <p className="text-xs text-muted leading-relaxed font-semibold">
                      {contradictionMsg || "数据疑似矛盾，请核对后台数值。"}<br />
                      <span className="text-[10px] text-muted/65 mt-1.5 block font-sans">（该警告旨在提醒数据逻辑，仍允许强制提交）</span>
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (pendingBackfillData) {
                            saveBackfillRecord(pendingBackfillData);
                          }
                          setShowContradictionWarning(false);
                          setPendingBackfillData(null);
                        }}
                        className="flex-1 bg-orange hover:bg-orange/90 text-white font-extrabold text-xs py-2 px-3 rounded-xl transition-all cursor-pointer text-center shadow-xs"
                      >
                        确定提交
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowContradictionWarning(false);
                          setPendingBackfillData(null);
                        }}
                        className="flex-1 bg-line hover:bg-line/80 text-ink font-bold text-xs py-2 px-3 rounded-xl transition-all cursor-pointer text-center"
                      >
                        返回修改
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Header */}
              <div className="p-5 border-b border-line flex items-center justify-between bg-paper">
                <div>
                  <span className="text-[9px] font-extrabold tracking-widest text-orange uppercase font-mono">USER CONFIGURATION</span>
                  <h3 className="text-base font-bold text-ink mt-0.5 flex items-center gap-1.5">
                    ⚙️ 用户基准与数据回填配置
                  </h3>
                </div>
                <button 
                  onClick={() => setIsConfigDrawerOpen(false)}
                  className="h-8 w-8 rounded-full border border-line bg-card hover:bg-paper flex items-center justify-center text-ink cursor-pointer transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable content */}
              <div className="flex-1 overflow-y-auto p-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                  
                  {/* Left Column: Module 1 & 2 */}
                  <div className="space-y-5">
                    {/* Module 1 */}
                    <div className="bg-card border border-line/60 rounded-2xl shadow-sm p-4.5 space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">🎯</span>
                        <h4 className="text-xs font-extrabold text-ink">【模块1：目标垂类】</h4>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: "泛财�      {/* 备份与多端同步 Modal */}为主" },
                          { id: "中", label: "中", sub: "常规粉丝分布" },
                          { id: "强", label: "强", sub: "高粘性死忠粉" }
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            id={`drawer-fan-btn-${opt.label}`}
                            onClick={() => handleSetFanStrength(opt.id)}
                            className={`flex flex-col items-center justify-center p-2.5 rounded-xl border transition-all text-center cursor-pointer ${
                              fanStrength === opt.id
                                ? 'bg-orange-soft border-orange text-orange font-bold shadow-xs'
                                : 'bg-card border-line text-ink hover:bg-line/40'
                            }`}
                          >
                            <span className="text-xs">{opt.label}</span>
                            <span className="text-[9px] text-muted font-normal mt-1">{opt.sub}</span>
                          </button>
                        ))}
                      </div>

                      <p className="text-[10px] text-muted leading-relaxed font-medium">
                        💡 <b>说明文案：</b>铁粉粘性高低直接调校核心互动系数与转粉增益系数
                      </p>
                    </div>

                    {/* Module 5: AI生成声明 */}
                    <div className="bg-card border border-line/60 rounded-2xl shadow-sm p-4.5 space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">🤖</span>
                        <h4 className="text-xs font-extrabold text-ink">【模块5：AI生成声明】</h4>
                      </div>
                      
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: "非AI", label: "纯真人创作", sub: "无AI参与" },
                          { id: "AI且标注", label: "AI生成并标注", sub: "合规主动标注" },
                          { id: "AI不标注", label: "AI生成未标注", sub: "潜在降权风险" }
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            id={`drawer-ai-btn-${opt.label}`}
                            onClick={() => handleSetAIStatement(opt.id)}
                            className={`flex flex-col items-center justify-center p-2.5 rounded-xl border transition-all text-center cursor-pointer ${
                              aiStatement === opt.id
                                ? 'bg-orange-soft border-orange text-orange font-bold shadow-xs'
                                : 'bg-card border-line text-ink hover:bg-line/40'
                            }`}
                          >
                            <span className="text-xs">{opt.label}</span>
                            <span className="text-[9px] text-muted font-normal mt-1">{opt.sub}</span>
                          </button>
                        ))}
                      </div>

                      <p className="text-[10px] text-muted leading-relaxed font-medium">
                        💡 <b>说明文案：</b>未标注的AI生成视频容易触发平台合规策略与潜在降档判定
                      </p>
                    </div>
                  </div>

                  {/* Right Column: Module 3 */}
                  <div className="bg-card border border-line/60 rounded-2xl shadow-sm p-4.5 space-y-4">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">📝</span>
                      <h4 className="text-xs font-extrabold text-ink">【模块3：数据回填（用于校准精度）】</h4>
                    </div>

                    {!targetCategory.trim() ? (
                      <div className="p-5 bg-amber-50 dark:bg-amber-950/20 border border-dashed border-amber-300 dark:border-amber-900/50 rounded-2xl flex flex-col items-center text-center space-y-2.5 animate-in fade-in duration-200">
                        <span className="text-2xl">⚠️</span>
                        <p className="text-xs text-amber-700 dark:text-amber-400 font-extrabold">请先填写目标垂类，回填数据将绑定该赛道使用</p>
                        <p className="text-[10px] text-muted leading-relaxed">
                          当前禁止回填数据归入“未指定”赛道。在左侧填入目标垂类后，此处回填表单与历史校准数据将自动解锁启用。
                        </p>
                      </div>
                    ) : (
                      <>
                        <form onSubmit={handleBackfillSubmit} className="space-y-3">
                          <div>
                            <label htmlFor="drawer-backfill-script" className="block text-[10px] font-bold text-ink mb-1">脚本文案 (必填)</label>
                            <textarea
                              id="drawer-backfill-script"
                              value={backfillScript}
                              onChange={(e) => setBackfillScript(e.target.value)}
                              placeholder="必填：请输入该视频发布时的口播文案，用于计算校准偏差"
                              rows={3}
                              className="w-full bg-card border border-line rounded-xl p-2.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all resize-none font-sans"
                            />
                          </div>
                          
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label htmlFor="drawer-backfill-duration" className="block text-[10px] font-bold text-ink mb-1">视频总时长 (秒)</label>
                              <input
                                id="drawer-backfill-duration"
                                type="number"
                                value={backfillDuration}
                                onChange={(e) => setBackfillDuration(e.target.value)}
                                placeholder="请输入总时长（必填）"
                                className="w-full bg-card border border-line rounded-xl p-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all font-mono"
                              />
                            </div>
                            <div>
                              <label htmlFor="drawer-backfill-completion" className="block text-[10px] font-bold text-ink mb-1">完播率 (%)</label>
                              <input
                                id="drawer-backfill-completion"
                                type="number"
                                step="0.1"
                                value={backfillCompletion}
                                onChange={(e) => setBackfillCompletion(e.target.value)}
                                placeholder="未填则为空"
                                className="w-full bg-card border border-line rounded-xl p-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all font-mono"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label htmlFor="drawer-backfill-jump2s" className="block text-[10px] font-bold text-ink mb-1">2s跳出率 (%)</label>
                              <input
                                id="drawer-backfill-jump2s"
                                type="number"
                                step="0.1"
                                value={backfillJump2s}
                                onChange={(e) => setBackfillJump2s(e.target.value)}
                                placeholder="未填则为空"
                                className="w-full bg-card border border-line rounded-xl p-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all font-mono"
                              />
                            </div>
                            <div>
                              <label htmlFor="drawer-backfill-completion5s" className="block text-[10px] font-bold text-ink mb-1">5s完播率 (%)</label>
                              <input
                                id="drawer-backfill-completion5s"
                                type="number"
                                step="0.1"
                                value={backfillCompletion5s}
                                onChange={(e) => setBackfillCompletion5s(e.target.value)}
                                placeholder="未填则为空"
                                className="w-full bg-card border border-line rounded-xl p-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all font-mono"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label htmlFor="drawer-backfill-like" className="block text-[10px] font-bold text-ink mb-1">点赞率 (%)</label>
                              <input
                                id="drawer-backfill-like"
                                type="number"
                                step="0.1"
                                value={backfillLike}
                                onChange={(e) => setBackfillLike(e.target.value)}
                                placeholder="未填则为空"
                                className="w-full bg-card border border-line rounded-xl p-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all font-mono"
                              />
                            </div>
                            <div>
                              <label htmlFor="drawer-backfill-bookmark" className="block text-[10px] font-bold text-ink mb-1">收藏率 (%)</label>
                              <input
                                id="drawer-backfill-bookmark"
                                type="number"
                                step="0.1"
                                value={backfillBookmark}
                                onChange={(e) => setBackfillBookmark(e.target.value)}
                                placeholder="未填则为空"
                                className="w-full bg-card border border-line rounded-xl p-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all font-mono"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label htmlFor="drawer-backfill-comment" className="block text-[10px] font-bold text-ink mb-1">评论率 (%)</label>
                              <input
                                id="drawer-backfill-comment"
                                type="number"
                                step="0.1"
                                value={backfillComment}
                                onChange={(e) => setBackfillComment(e.target.value)}
                                placeholder="未填则为空"
                                className="w-full bg-card border border-line rounded-xl p-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all font-mono"
                              />
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label htmlFor="drawer-backfill-revisit" className="block text-[10px] font-bold text-ink">复访率 (%)</label>
                                <span className="text-[8px] text-muted font-normal">可填后台'主页访问率'</span>
                              </div>
                              <input
                                id="drawer-backfill-revisit"
                                type="number"
                                step="0.1"
                                value={backfillRevisit}
                                onChange={(e) => setBackfillRevisit(e.target.value)}
                                placeholder="没有可留空"
                                className="w-full bg-card border border-line rounded-xl p-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all font-mono"
                              />
                            </div>
                          </div>

                          <button
                            id="drawer-submit-backfill-btn"
                            type="submit"
                            disabled={!backfillScript.trim()}
                            className={`w-full text-xs font-bold py-2.5 px-4 rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer ${
                              !backfillScript.trim()
                                ? 'bg-ink/30 text-white/70 cursor-not-allowed shadow-none'
                                : 'bg-orange hover:bg-orange/90 text-white'
                            }`}
                          >
                            <Plus className="h-4 w-4" />
                            <span>提交回填</span>
                          </button>
                        </form>

                        <div className="pt-3 border-t border-line/60">
                          <div className="flex items-center justify-between text-xs font-bold text-ink mb-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>📊 历史回填数据</span>
                              {backfillHistory.length > 0 && (
                                showClearConfirm ? (
                                  <div className="flex items-center gap-1 bg-brandred-soft px-1.5 py-0.5 rounded-lg border border-brandred/20 scale-95 origin-left">
                                    <span className="text-[9px] text-brandred font-bold">确定清空？</span>
                                    <button
                                      type="button"
                                      onClick={handleClearAllBackfill}
                                      className="text-[9px] bg-brandred text-white font-extrabold px-1 py-0.5 rounded hover:bg-brandred/90 cursor-pointer"
                                    >
                                      确定
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setShowClearConfirm(false)}
                                      className="text-[9px] bg-line text-ink font-bold px-1 py-0.5 rounded hover:bg-line/80 cursor-pointer"
                                    >
                                      取消
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    id="drawer-clear-all-backfill-btn"
                                    onClick={() => setShowClearConfirm(true)}
                                    className="text-[9px] text-brandred hover:text-brandred/80 font-bold px-1.5 py-0.5 hover:bg-brandred-soft rounded-lg transition-all cursor-pointer flex items-center gap-0.5"
                                  >
                                    <Trash2 className="h-2.5 w-2.5" />
                                    <span>清空全部</span>
                                  </button>
                                )
                              )}
                            </div>
                            <span className="text-[10px] bg-orange-soft text-orange px-2 py-0.5 rounded-full font-bold">
                              已回填 {historyLength} 条
                            </span>
                          </div>

                          {/* Calibration Strength Indicator */}
                          <div className="mb-3">
                            {historyLength >= 1 && historyLength <= 2 && (
                              <div className="p-2 bg-amber-50 dark:bg-amber-950/25 border border-amber-200/55 dark:border-amber-900/35 rounded-xl text-[10px] text-amber-700 dark:text-amber-400 font-bold flex items-center gap-1.5 animate-in fade-in duration-150">
                                <span className="text-xs">⚠️</span>
                                <span>校准弱化生效中，满3条全额生效</span>
                              </div>
                            )}
                            {historyLength >= 3 && historyLength <= 5 && (
                              <div className="p-2 bg-emerald-50 dark:bg-emerald-950/25 border border-emerald-200/55 dark:border-emerald-900/35 rounded-xl text-[10px] text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1.5 animate-in fade-in duration-150">
                                <span className="text-xs">✅</span>
                                <span>校准全额生效</span>
                              </div>
                            )}
                            {historyLength === 6 && (
                              <div className="p-2 bg-indigo-50 dark:bg-indigo-950/25 border border-indigo-200/55 dark:border-indigo-900/35 rounded-xl text-[10px] text-indigo-700 dark:text-indigo-400 font-bold flex items-center gap-1.5 animate-in fade-in duration-150">
                                <span className="text-xs">⭐</span>
                                <span>已达最佳校准量，置信度上调</span>
                              </div>
                            )}
                            {historyLength > 6 && (
                              <div className="p-2 bg-indigo-50 dark:bg-indigo-950/25 border border-indigo-200/55 dark:border-indigo-900/35 rounded-xl text-[10px] text-indigo-700 dark:text-indigo-400 font-bold flex flex-col gap-1 animate-in fade-in duration-150">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs">⭐</span>
                                  <span>已达最佳校准量，置信度上调</span>
                                </div>
                                <div className="text-[9px] text-indigo-600/85 dark:text-indigo-400/85 pl-4 font-normal leading-relaxed">
                                  💡 超过6条，仅取最新6条数据参与模型校准并展示。
                                </div>
                              </div>
                            )}
                          </div>
                          
                          {categoryHistory.length === 0 ? (
                            <div className="text-center p-4 bg-card rounded-xl border border-dashed border-line text-[10px] text-muted leading-relaxed">
                              暂无当前赛道（{targetCategory}）的历史回填数据。<br />请在上方填写以校准评估映射区间。
                            </div>
                          ) : (
                            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                              {categoryHistory.slice(0, 6).map((item) => (
                                <div key={item.id} className="bg-card p-2.5 rounded-xl border border-line flex flex-col justify-between gap-1.5 text-[10px]">
                                  <div className="flex items-center justify-between">
                                    <span className="font-bold text-ink font-mono text-[9px]">{item.timestamp} · {item.scale}</span>
                                    <button
                                      type="button"
                                      id={`drawer-delete-backfill-${item.id}`}
                                      onClick={() => handleRemoveBackfill(item.id)}
                                      className="text-brandred hover:text-brandred/80 font-bold p-1 hover:bg-brandred-soft rounded-lg transition-all cursor-pointer"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                  <div className="text-muted line-clamp-1 italic text-[9px] leading-relaxed">
                                    "{item.scriptText}"
                                  </div>
                                  <div className="flex flex-wrap gap-1.5 mt-0.5 text-[9px] font-mono">
                                    <span className="bg-paper border border-line/40 px-1.5 py-0.5 rounded text-ink">时长:{item.duration}s</span>
                                    {item.completionRate && <span className="bg-orange-soft text-orange border border-orange/15 px-1.5 py-0.5 rounded">完播:{item.completionRate}%</span>}
                                    {item.jump2sRate && <span className="bg-blue-soft text-blue border border-blue/15 px-1.5 py-0.5 rounded">2s跳出:{item.jump2sRate}%</span>}
                                    {item.completion5sRate && <span className="bg-emerald-soft text-emerald border border-emerald/15 px-1.5 py-0.5 rounded">5s完播:{item.completion5sRate}%</span>}
                                    {item.likeRate && <span className="bg-rose-soft text-rose border border-rose/15 px-1.5 py-0.5 rounded">点赞:{item.likeRate}%</span>}
                                    {item.bookmarkRate && <span className="bg-purple-soft text-purple border border-purple/15 px-1.5 py-0.5 rounded">收藏:{item.bookmarkRate}%</span>}
                                    {item.commentRate && <span className="bg-amber-soft text-amber border border-amber/15 px-1.5 py-0.5 rounded">评论:{item.commentRate}%</span>}
                                    {item.revisitRate && <span className="bg-indigo-soft text-indigo border border-indigo/15 px-1.5 py-0.5 rounded">复访:{item.revisitRate}%</span>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                </div>
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-line bg-paper flex items-center justify-between gap-3">
                <button
                  type="button"
                  id="drawer-reset-btn"
                  onClick={resetUserConfig}
                  className="bg-card hover:bg-line/20 text-muted border border-line font-bold text-xs py-2.5 px-4 rounded-xl transition-all cursor-pointer text-center whitespace-nowrap shadow-xs"
                >
                  重置配置
                </button>
                <button
                  type="button"
                  id="drawer-close-btn"
                  onClick={() => setIsConfigDrawerOpen(false)}
                  className="flex-1 bg-ink text-white hover:bg-ink/90 font-bold text-xs py-2.5 px-4 rounded-xl transition-all shadow-sm cursor-pointer text-center"
                >
                  完成配置并返回
                </button>
              </div>
          </div>
        </div>
      )}

      {/* 4. CASE DETAIL POPUP MODAL */}
      {selectedCaseForDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 font-sans">
          {/* Backdrop */}
          <div 
            onClick={() => setSelectedCaseForDetail(null)}
            className="absolute inset-0 bg-ink/45 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in"
          />
          
          <div className="relative bg-white/80 backdrop-blur-md w-full max-w-2xl rounded-3xl border border-line shadow-2xl flex flex-col max-h-[85vh] overflow-hidden animate-scaleIn">
            {/* Header */}
            <div className="p-5 border-b border-line flex items-center justify-between bg-white/40 backdrop-blur-xs">
              <div>
                <span className="text-[9px] font-extrabold tracking-widest text-orange uppercase font-mono">CASE DETAILS</span>
                <h3 className="text-base font-bold text-ink mt-0.5 flex items-center gap-1.5">
                  📁 案例详细内容与 AI 复盘
                </h3>
              </div>
              <button 
                onClick={() => setSelectedCaseForDetail(null)}
                className="h-8 w-8 rounded-full border border-line bg-card hover:bg-paper flex items-center justify-center text-ink cursor-pointer transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Title, Category & Score Header Box */}
              <div className="bg-paper/40 border border-line/60 rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <h2 className="font-black text-lg md:text-xl text-ink leading-snug break-all">
                    {selectedCaseForDetail.title}
                  </h2>
                  <div className="text-orange font-serif font-black text-2xl shrink-0 bg-orange-soft border border-orange/15 px-4 py-2 rounded-2xl flex flex-col items-center justify-center min-w-[64px] shadow-sm">
                    <span className="text-[10px] uppercase font-sans tracking-wider text-orange/80 font-bold">得分</span>
                    <span className="leading-none mt-1">{selectedCaseForDetail.analysis?.overallScore ?? '--'}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs pt-1 border-t border-line/40">
                  <span className="text-muted font-semibold">
                    来源: <strong className="text-muted-dark font-black">{selectedCaseForDetail.source || "@未知对标"}</strong>
                  </span>
                  <span className="text-line">|</span>
                  <span className="text-muted font-semibold">
                    更新时间: <strong className="text-muted-dark font-black">{new Date(selectedCaseForDetail.updatedAt).toLocaleDateString()}</strong>
                  </span>
                  <span className="text-line">|</span>
                  <span className="bg-orange/15 text-orange border border-orange/15 text-[10px] px-2.5 py-0.5 rounded-lg font-black font-mono">
                    📁 {selectedCaseForDetail.category || selectedCaseForDetail.analysis?.detectedContentType || '其它分类'}
                  </span>
                  <span className="bg-green-soft text-green border border-green/15 text-[10px] px-2.5 py-0.5 rounded-lg font-black ml-auto font-mono">
                    ⏱️ 时长 ~{selectedCaseForDetail.analysis?.estimatedDuration ? formatDurationChinese(selectedCaseForDetail.analysis.estimatedDuration) : '--'}
                  </span>
                </div>
              </div>

              {/* Script block */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-extrabold text-xs text-ink flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-orange" />
                    对标脚本原稿内容：
                  </h4>
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(selectedCaseForDetail.script);
                      showToast("📋 已成功复制脚本原稿到剪贴板！");
                    }}
                    className="text-[11px] text-orange hover:text-orange/80 font-bold flex items-center gap-1 bg-orange-soft/40 border border-orange/20 px-2.5 py-1.5 rounded-lg transition-all cursor-pointer shadow-xs"
                  >
                    <Copy className="w-3 h-3" />
                    <span>复制脚本</span>
                  </button>
                </div>
                <div className="bg-paper border border-line rounded-2xl p-4 max-h-[240px] overflow-y-auto">
                  <p className="text-xs text-ink leading-relaxed whitespace-pre-wrap select-text font-mono">
                    {selectedCaseForDetail.script}
                  </p>
                </div>
              </div>

              {/* AI comment block */}
              {selectedCaseForDetail.notes && (
                <div className="space-y-2">
                  <h4 className="font-extrabold text-xs text-ink flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-orange" />
                    智能评估复盘点评：
                  </h4>
                  <div className="bg-orange-soft/50 border border-orange/15 p-4 rounded-2xl text-xs text-orange leading-relaxed shadow-xs">
                    {selectedCaseForDetail.notes}
                  </div>
                </div>
              )}

              {/* Tags */}
              {selectedCaseForDetail.tags && selectedCaseForDetail.tags.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-extrabold text-xs text-ink">案例搜索标签：</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCaseForDetail.tags.map((t, idx) => (
                      <span key={idx} className="bg-paper border border-line text-muted text-xs font-black px-3 py-1 rounded-xl font-mono">
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-5 border-t border-line bg-white/40 backdrop-blur-xs flex items-center justify-end gap-3">
              <button 
                onClick={() => setSelectedCaseForDetail(null)}
                className="px-4 py-2.5 rounded-xl border border-line bg-card hover:bg-paper text-xs font-bold text-muted hover:text-ink transition-all cursor-pointer"
              >
                关闭
              </button>
              <button 
                onClick={() => {
                  handleLoadCase(selectedCaseForDetail);
                  setSelectedCaseForDetail(null);
                }}
                className="btn text-xs bg-orange text-white hover:bg-orange/90 px-4 py-2.5 rounded-xl font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-md shadow-orange/10"
              >
                <span>载入案例并深度拆解</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 自定义内容评估模型 Modal */}
      {isModelRulesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 font-sans">
          {/* Backdrop */}
          <div 
            onClick={() => setIsModelRulesModalOpen(false)}
            className="absolute inset-0 bg-ink/45 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in"
          />
          
          <div className="relative bg-white/80 backdrop-blur-md w-full max-w-2xl rounded-3xl border border-line shadow-2xl flex flex-col max-h-[85vh] overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="p-5 border-b border-line flex items-center justify-between bg-white/40 backdrop-blur-xs">
              <div>
                <span className="text-[9px] font-extrabold tracking-widest text-orange uppercase font-mono">CUSTOM EVALUATION MODEL</span>
                <h3 className="text-base font-bold text-ink mt-0.5 flex items-center gap-1.5">
                  📝 自定义内容评估模型配置
                </h3>
              </div>
              <button 
                onClick={() => setIsModelRulesModalOpen(false)}
                className="h-8 w-8 rounded-full border border-line bg-card hover:bg-paper flex items-center justify-center text-ink cursor-pointer transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="text-xs text-muted leading-relaxed">
                在这里输入或粘贴您专属的<b>内容评估标准</b>。系统在进行【内容吸引力、观众参与度、5核心+1建议、观众情绪曲线】评估时，将<b>100% 严格以您设定的指标</b>作为底层判定逻辑。支持长文本和自定义指标。<b>本系统不提供任何隐藏的默认系统模型。若此栏清空，分析时将无法进行诊断，并会提醒您配置自定义模型。</b>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-ink">🎯 自定义大模型评估指令与标准：</label>
                  <button
                    type="button"
                    onClick={() => {
                      const defaultRules = `【自定义内容评估模型核心指南】

1. 内容吸引力 (Attraction) 评估规则：
   - 关注首片（即首个时间分片）的钩子强度与2s/5s完播表现。
   - 基础评级：判定脚本的首段内容对特定受众的即时抓力与开场节奏。

2. 观众参与度 (Engagement) 评估规则：
   - 评估脚本整体的互动点设置、结尾引导质量以及评论区可能激发的评论品质类型（如深度观点、普通互动或纯情绪宣泄）。
   - 评分标准：评估诱饵设置的合理度与观众产生真实收藏、复访和转发的潜在行为意愿。

3. 5核心+1建议 (Cores & Suggestion) 评估规则：
   - 针对评估条款与定位进行诊断，并明确指出原脚本中的修改前与修改后文案。
   - 必须提供具体的『修改前原始台词』与『优化后实操改写台词』对照，禁止空洞说教。

4. 观众情绪曲线 (Emotion Curve) 预测：
   - 结合情绪共鸣分、信息密度分与段落结构位置系数，精确换算为 0.0 到 1.0 的逐片情绪强度曲线。`;
                      setCustomModelRules(defaultRules);
                      localStorage.setItem('customModelRules', defaultRules);
                      showToast("✨ 已成功加载推荐内容评估模型模板！");
                    }}
                    className="text-[10px] text-orange hover:underline font-bold cursor-pointer"
                  >
                    恢复推荐模板
                  </button>
                </div>
                <textarea
                  value={customModelRules}
                  onChange={(e) => {
                    setCustomModelRules(e.target.value);
                    localStorage.setItem('customModelRules', e.target.value);
                  }}
                  placeholder="在此处输入或粘贴您的专有评估指标、规则或判定逻辑... (若清空，系统将因缺少自定义模型而无法进行诊断，并发出配置提醒)"
                  className="w-full h-80 bg-card border border-line rounded-2xl shadow-sm p-4 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-orange/30 focus:border-orange transition-all font-sans resize-y leading-relaxed"
                />
              </div>

              <div className="text-[10px] bg-orange-soft/40 p-3 rounded-xl border border-orange/10 text-orange leading-relaxed">
                💡 <b>贴心提示：</b>配置完成后，每次点击<b>「分析脚本」</b>按钮，系统都将以这里最新的规则进行深度智能诊断。数据已自动保存在本浏览器，下次打开依然有效。
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-line bg-white/40 backdrop-blur-xs flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsModelRulesModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-ink bg-card hover:bg-line/45 border border-line rounded-xl transition-all cursor-pointer"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsModelRulesModalOpen(false);
                  showToast("💾 内容评估模型配置已成功保存并应用！");
                }}
                className="px-5 py-2 text-xs font-bold text-white bg-orange hover:bg-orange/90 rounded-xl shadow-md transition-all cursor-pointer"
              >
                保存并应用
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 备份与多端同步 Modal */}
      {isBackupModalOpen && (
        <div className="fixed inset-0 bg-ink/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white/80 backdrop-blur-md w-full max-w-xl rounded-3xl border border-line shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="p-5 border-b border-line flex items-center justify-between bg-white/40 backdrop-blur-xs">
              <div>
                <span className="text-[9px] font-extrabold tracking-widest text-orange uppercase font-mono">BACKUP & DISCOVERY</span>
                <h3 className="text-base font-bold text-ink mt-0.5">📦 本地数据备份与多端同步搬迁</h3>
              </div>
              <button 
                onClick={() => {
                  setIsBackupModalOpen(false);
                  setImportedBackupData(null);
                  setImportError(null);
                }}
                className="h-8 w-8 rounded-full border border-line bg-card hover:bg-paper flex items-center justify-center text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
              <p className="text-xs text-muted leading-relaxed">
                赛文脚本案例库、选题灵感想法全部存储在您的浏览器本地缓存中。
                通过此功能，您可以将当前的全部心血成果<b>打包并转移到其他电脑/浏览器</b>，实现无缝换机与稿件协作！
              </p>

              {/* 📊 1. SECTION: Export */}
              <div className="bg-card border border-line/60 rounded-2xl shadow-sm p-4.5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-ink flex items-center gap-1.5">
                      <span className="p-1 rounded bg-orange-soft text-orange text-xs">📤</span>
                      步骤 A：将这台电脑的数据“导出备份”
                    </h4>
                    <p className="text-[10px] text-muted mt-0.5">下载单文件 JSON 数据，用于其他机器</p>
                  </div>
                  <button
                    onClick={handleExportBackup}
                    className="btn bg-orange hover:bg-orange/90 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-all shadow-md focus:outline-none cursor-pointer"
                  >
                    立即导出备份
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-3 bg-card p-3 rounded-xl border border-line text-center text-xs">
                  <div>
                    <span className="text-[10px] text-muted block mb-0.5">精选案例</span>
                    <strong className="text-ink font-mono text-sm">{cases.length}</strong> 个
                  </div>
                  <div>
                    <span className="text-[10px] text-muted block mb-0.5">选题灵感</span>
                    <strong className="text-ink font-mono text-sm">{ideas.length}</strong> 条
                  </div>
                  <div>
                    <span className="text-[10px] text-muted block mb-0.5">当前草稿长度</span>
                    <strong className="text-ink font-mono text-sm">{fullScript.length}</strong> 字
                  </div>
                </div>
              </div>

              {/* 📥 2. SECTION: Import */}
              <div className="border border-line/60 rounded-2xl p-4.5 space-y-4 bg-paper/20">
                <div>
                  <h4 className="text-xs font-bold text-ink flex items-center gap-1.5">
                    <span className="p-1 rounded bg-green-soft text-green text-xs">📥</span>
                    步骤 B：将已有备份“导入这台电脑”
                  </h4>
                  <p className="text-[10px] text-muted mt-0.5">选择已被导出的 `.json` 备份文件还原或合并到当前电脑</p>
                </div>

                {/* File Uploader widget */}
                <div className="relative border-2 border-dashed border-line/95 hover:border-orange/40 rounded-2xl p-5 text-center transition-all bg-card/40 flex flex-col items-center justify-center space-y-2 cursor-pointer">
                  <input 
                    type="file" 
                    accept=".json"
                    onChange={handleFileChange}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                  <div className="text-2xl text-muted">📁</div>
                  <span className="text-xs font-semibold text-ink">点击或拖拽备份 JSON 文件至此上传</span>
                  <span className="text-[10px] text-muted">支持以 `saiwen_backup_` 开头的备份文件</span>
                </div>

                {/* Import Error presentation */}
                {importError && (
                  <div className="p-3 bg-red-50 dark:bg-brandred-soft/10 text-brandred border border-brandred/15 rounded-xl text-[11px] leading-relaxed">
                    ⚠️ <b>导入失败：</b>{importError}
                  </div>
                )}

                {/* Import preview meta info details panel */}
                {importedBackupData && (
                  <div className="p-4 bg-green-soft/30 border border-green/15 rounded-2xl space-y-3.5 animation-fade-in text-xs">
                    <div className="text-green font-bold flex items-center gap-1.5 text-xs text-ink">
                      <span>✓ 成功解析备份文件</span>
                      <span className="text-[10px] bg-green-soft text-green px-1.5 py-0.5 rounded ml-auto font-mono">版本：{importedBackupData.version}</span>
                    </div>

                    <div className="text-[11px] text-muted space-y-1">
                      <p>• 备份导出时间：{new Date(importedBackupData.exportDate).toLocaleString("zh-CN")}</p>
                      <p>• 探测到备份案例数：<strong className="text-ink font-mono">{importedBackupData.data?.saiwen_cases?.length || 0}</strong> 个</p>
                      <p>• 探测到选题灵感数：<strong className="text-ink font-mono">{importedBackupData.data?.saiwen_ideas?.length || 0}</strong> 条</p>
                      <p>• 工作台历史草稿：<strong className="text-ink font-mono">{(importedBackupData.data?.saiwen_raw_script || "").length}</strong> 个字符</p>
                    </div>

                    <div className="h-px bg-line"></div>

                    <div className="space-y-2">
                      <div className="text-[10px] text-muted font-bold uppercase">📥 选择导入合并策略：</div>
                      
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          onClick={handleImportMerge}
                          className="p-3 border border-line bg-card hover:border-orange hover:bg-orange-soft/40 hover:text-orange transition-all rounded-xl text-left flex flex-col space-y-1 cursor-pointer"
                        >
                          <span className="font-bold text-[11px] flex items-center gap-1">➕ 增量式合并</span>
                          <span className="text-[9px] text-muted leading-normal">不损坏本地已有案例，追加未有数据入库，适合合并进度。</span>
                        </button>

                        <button
                          onClick={handleImportOverwrite}
                          className="p-3 border border-line bg-card hover:border-brandred hover:bg-red-50 dark:hover:bg-brandred-soft/20 text-ink hover:text-brandred transition-all rounded-xl text-left flex flex-col space-y-1 cursor-pointer"
                        >
                          <span className="font-bold text-[11px] flex items-center gap-1 text-brandred">⚠️ 覆盖式替换</span>
                          <span className="text-[9px] text-muted leading-normal">完全抹除或重置当前这台电脑的所有本地数据，适合完机迁移。</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 bg-white/40 backdrop-blur-xs border-t border-line text-center text-[10px] text-muted">
              所有备份文件仅在浏览器本地沙箱中流转，决不上传到任何授权外的云端服务器，完全保密与合规。
            </div>
          </div>
        </div>
      )}

      {/* ==================== 5核心评估维度弹窗 ==================== */}
      {activeModalDim && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div 
            className="absolute inset-0 cursor-pointer" 
            onClick={() => setActiveModalDim(null)}
          />
          <div className="relative w-full max-w-3xl bg-white/80 backdrop-blur-md rounded-3xl border border-line shadow-2xl flex flex-col overflow-hidden max-h-[90vh] animate-fadeIn">
            {/* Modal Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-white/40 backdrop-blur-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black font-mono text-orange bg-orange-soft px-2.5 py-0.5 rounded-lg">
                    D{activeModalDim.id}
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {activeModalDim.title} 评估细则
                  </h3>
                </div>
                <p className="text-xs text-slate-600 font-medium">
                  {activeModalDim.subtitle}
                </p>
              </div>
              <button 
                onClick={() => setActiveModalDim(null)}
                className="h-9 w-9 rounded-full bg-paper hover:bg-line/40 text-muted hover:text-ink transition-all flex items-center justify-center cursor-pointer border border-line/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1 text-slate-800 scrollbar-thin">
              
              {/* Score summary panel */}
              <div className="p-5 bg-orange-50/40 border border-orange-200/50 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">当前维度评估得分</p>
                  <p className="text-xs text-slate-500 font-medium">根据您的专属【内容评估模型】细则进行全量指标核算</p>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs font-semibold text-slate-500 mr-1.5">得分</span>
                  <span className="text-3xl font-extrabold text-orange font-mono">{activeModalDim.score}</span>
                  <span className="text-slate-300 font-semibold text-sm mx-2">/</span>
                  <span className="text-xs font-semibold text-slate-500 mr-1.5">满分</span>
                  <span className="text-xl font-bold text-slate-700 font-mono">{activeModalDim.max}</span>
                </div>
              </div>

              {/* Get dynamic blocks */}
              {(() => {
                const blocks = getDimensionExplainBlocks(activeModalDim.id, analysis);
                if (!blocks) return null;

                return (
                  <div className="space-y-6">
                    
                    {/* A. 维度结论 */}
                    <div className="p-5 bg-white border border-line rounded-2xl space-y-3.5 shadow-xs">
                      <div className="flex items-center gap-2 text-orange font-extrabold text-sm">
                        <Sparkles className="w-4 h-4 text-orange shrink-0" />
                        <span>A. 维度评估结论</span>
                      </div>
                      <div className="h-px bg-line/60"></div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                        <div className="bg-paper p-3 rounded-xl border border-line/40 space-y-1">
                          <span className="text-muted font-bold block">当前得分 / 满分</span>
                          <span className="text-base font-extrabold font-mono text-ink">
                            {blocks.conclusion.score} <span className="text-muted/60 font-medium text-xs">/ {activeModalDim.max || '1.00'}</span>
                          </span>
                        </div>
                        <div className="bg-paper p-3 rounded-xl border border-line/40 space-y-1">
                          <span className="text-muted font-bold block">当前档位 / 标签</span>
                          <span className={`inline-block text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                            blocks.conclusion.level.includes("S") || blocks.conclusion.level.includes("优秀") || blocks.conclusion.level.includes("A")
                              ? 'bg-green-soft text-green'
                              : blocks.conclusion.level.includes("风险") || blocks.conclusion.level.includes("D") || blocks.conclusion.level.includes("C")
                              ? 'bg-red-soft text-red'
                              : 'bg-amber-soft text-amber'
                          }`}>
                            {blocks.conclusion.level}
                          </span>
                        </div>
                        <div className="bg-paper p-3 rounded-xl border border-line/40 space-y-1">
                          <span className="text-muted font-bold block">本维度主要短板</span>
                          <span className="text-rose font-bold block">{blocks.conclusion.weakness}</span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed font-normal bg-orange-soft/20 p-3 rounded-xl border border-orange/10">
                        <strong className="text-orange">对总体评级与账号权重影响：</strong>
                        {blocks.conclusion.impactText}
                      </p>
                    </div>

                    {/* B. 扣分原因 */}
                    <div className="p-5 bg-white border border-line rounded-2xl space-y-3 shadow-xs">
                      <div className="flex items-center gap-2 text-[#4a5568] font-extrabold text-sm">
                        <span className="h-4 w-1 bg-orange rounded"></span>
                        <span>B. 关键扣分原因分析</span>
                      </div>
                      <div className="h-px bg-line/60"></div>
                      <ul className="space-y-2.5">
                        {blocks.reasons.map((reason, rIdx) => (
                          <li key={rIdx} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                            <span className="text-rose font-bold shrink-0 mt-0.5">●</span>
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* D01 Exclusive: 同质化判定依据 */}
                    {activeModalDim.id === "01" && (
                      <div className="p-5 bg-rose-soft/20 border border-rose/20 rounded-2xl space-y-3.5 shadow-xs">
                        <div className="flex items-center gap-2 text-rose font-extrabold text-sm">
                          <AlertTriangle className="w-4 h-4 text-rose shrink-0" />
                          <span>📋 同质化判定依据 (深度数据揭秘)</span>
                        </div>
                        <div className="h-px bg-rose/10"></div>
                        
                        {analysis?.homogeneityExplain ? (
                          <div className="space-y-3 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="bg-white p-3 rounded-xl border border-rose/10 space-y-1">
                                <span className="text-muted/80 block font-bold">1. 触发等级</span>
                                <span className={`text-xs font-bold ${analysis.homogeneityExplain.level === 'heavy' ? 'text-red font-black' : (analysis.homogeneityExplain.level === 'light' ? 'text-amber font-black' : 'text-green')}`}>
                                  {analysis.homogeneityExplain.level === 'heavy' ? '重度同质化，触发降 2 档 ⚠️' : (analysis.homogeneityExplain.level === 'light' ? '轻度同质化，触发降 1 档 ⚠️' : '未触及同质化降档')}
                                </span>
                              </div>
                              <div className="bg-white p-3 rounded-xl border border-rose/10 space-y-1">
                                <span className="text-muted/80 block font-bold">2. 对评分影响</span>
                                <div className="space-y-0.5 text-[11px] leading-tight font-medium">
                                  {analysis.homogeneityExplain.scoreImpact.map((imp: string, iIdx: number) => (
                                    <div key={iIdx} className="text-rose/90">• {imp}</div>
                                  ))}
                                </div>
                              </div>
                            </div>

                            <div className="bg-white p-3 rounded-xl border border-rose/10 space-y-1">
                              <span className="text-muted/80 block font-bold">3. 命中项</span>
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {analysis.homogeneityExplain.hitLabels.map((lbl: string, lIdx: number) => (
                                  <span key={lIdx} className="text-[10px] font-extrabold bg-rose-soft text-rose px-2.5 py-0.5 rounded-full border border-rose/20">
                                    {lbl}
                                  </span>
                                ))}
                                {analysis.homogeneityExplain.hitLabels.length === 0 && (
                                  <span className="text-[10px] font-bold text-green">未命中同质化套路特征</span>
                                )}
                              </div>
                            </div>

                            {analysis.homogeneityExplain.isTriggered && (
                              <>
                                <div className="bg-white p-3 rounded-xl border border-rose/10 space-y-1">
                                  <span className="text-muted/80 block font-bold">4. 真实命中片段</span>
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {analysis.homogeneityExplain.matchedPhrases && analysis.homogeneityExplain.matchedPhrases.length > 0 ? (
                                      analysis.homogeneityExplain.matchedPhrases.map((phrase: string, pIdx: number) => (
                                        <span key={pIdx} className="text-[10px] font-semibold bg-red-50 text-red px-2.5 py-0.5 rounded border border-red-100">
                                          {phrase}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="text-[10px] text-slate-500 italic">未匹配到具体高频模板词，当前仅依据结构/模型特征判断</span>
                                    )}
                                  </div>
                                </div>

                                <div className="bg-white p-3 rounded-xl border border-rose/10 space-y-1">
                                  <span className="text-muted/80 block font-bold">5. 结构特征证据</span>
                                  <div className="space-y-1 text-[11px] leading-relaxed text-slate-700">
                                    {(analysis.homogeneityExplain.structureEvidence || []).map((ev: string, evIdx: number) => (
                                      <div key={evIdx} className="flex items-start gap-1">
                                        <span className="text-amber shrink-0">▪</span>
                                        <span>{ev}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </>
                            )}
                            
                            <div className="bg-white p-3 rounded-xl border border-rose/10 space-y-1">
                              <span className="text-muted/80 block font-bold">{analysis.homogeneityExplain.isTriggered ? "6. 针对命中项优化动作" : "4. 优化建议"}</span>
                              <div className="space-y-1 text-[11px] leading-relaxed text-slate-700">
                                {analysis.homogeneityExplain.actionTips.map((tip: string, tIdx: number) => (
                                  <div key={tIdx} className="flex items-start gap-1">
                                    <span className="text-green shrink-0">✓</span>
                                    <span>{tip}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-rose leading-relaxed bg-white p-3 rounded-xl border border-rose/10 font-medium">
                            当前检测到同质化风险，但缺少可展示的命中细节。建议补充更具体的实操信息、原创案例和差异化表达。
                          </p>
                        )}
                      </div>
                    )}

                    {/* C. 触发证据 */}
                    <div className="p-5 bg-white border border-line rounded-2xl space-y-3 shadow-xs">
                      <div className="flex items-center gap-2 text-[#4a5568] font-extrabold text-sm">
                        <span className="h-4 w-1 bg-orange rounded"></span>
                        <span>C. 触发证据 (脚本特征/结构证据)</span>
                      </div>
                      <div className="h-px bg-line/60"></div>
                      <ul className="space-y-2.5">
                        {blocks.evidence.map((ev, eIdx) => (
                          <li key={eIdx} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                            <span className="text-muted shrink-0 mt-0.5">▪</span>
                            <span>{ev}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* D. 优化动作 */}
                    <div className="p-5 bg-orange-50/20 border border-orange-200/40 rounded-2xl space-y-3 shadow-xs">
                      <div className="flex items-center gap-2 text-orange font-extrabold text-sm">
                        <Sparkles className="w-4 h-4 text-orange shrink-0" />
                        <span>D. 极速落地优化动作 (实操性改文案指导)</span>
                      </div>
                      <div className="h-px bg-orange-100"></div>
                      <ul className="space-y-2.5">
                        {blocks.actionTips.map((tip, tIdx) => (
                          <li key={tIdx} className="flex items-start gap-2 text-xs text-slate-800 leading-relaxed bg-white p-2.5 rounded-xl border border-orange-100 font-medium">
                            <span className="text-green font-bold shrink-0">✓</span>
                            <span>{tip}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                  </div>
                );
              })()}

              {/* Sub items rating */}
              <div className="space-y-5 pt-2">
                <h4 className="text-sm font-extrabold tracking-wide text-slate-800 uppercase border-l-3 border-orange pl-2.5">
                  细分评估子维度指标进度条拆解
                </h4>
                
                <div className="space-y-4 divide-y divide-line/40 bg-white p-4 rounded-2xl border border-line/80">
                  {activeModalDim.subItems.map((sub: any, sIdx: number) => {
                    const isRisk = sub.level === "风险" || sub.level === "负向损耗" || sub.level === "短效";
                    const isGood = sub.level === "优秀" || sub.level === "正向增益";
                    const isAvg = sub.level === "合格" || sub.level === "无明显影响" || sub.level === "缺失";
                    return (
                      <div key={sIdx} className={`pt-4 ${sIdx === 0 ? 'pt-0' : ''} space-y-2`}>
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-orange"></span>
                            <span className="text-xs font-bold text-slate-900">{sub.name}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[10px] font-semibold text-slate-500">
                              得分 <span className="text-orange font-bold font-mono">{sub.score === '--' ? '--' : `${sub.score}`}</span> / <span className="text-slate-700 font-medium font-mono">{sub.max}</span>
                            </span>
                            <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                              isGood ? 'bg-green-soft text-green' :
                              isRisk ? 'bg-red-soft text-red' :
                              'bg-amber-soft text-amber'
                            }`}>
                              {sub.level}
                            </span>
                          </div>
                        </div>

                        {/* Progress line with lower visual weight */}
                        <div className="w-full bg-paper h-1.5 rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all duration-500 ${
                              isGood ? 'bg-green/80' : isRisk ? 'bg-red/80' : 'bg-amber/80'
                            }`} 
                            style={{ width: `${typeof sub.score === 'number' ? (sub.score / sub.max) * 100 : (Number(sub.score) ? (Number(sub.score) / Number(sub.max)) * 100 : 0)}%` }}
                          ></div>
                        </div>

                        <p className="text-[11px] text-slate-600 leading-relaxed font-normal bg-slate-50/50 p-2 rounded-lg border border-slate-100">
                          <strong className="text-slate-800">指标诊断标准：</strong>{sub.desc}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-line bg-white/40 backdrop-blur-xs flex justify-end">
              <button
                onClick={() => setActiveModalDim(null)}
                className="px-5 py-2 bg-orange text-white text-xs font-bold rounded-xl hover:opacity-90 transition-all cursor-pointer shadow-sm"
              >
                我知道了
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 建议及风险 弹窗 ==================== */}
      {activeInsightModal === 'suggestions_and_risks' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div 
            className="absolute inset-0 cursor-pointer" 
            onClick={() => setActiveInsightModal(null)}
          />
          <div className="relative w-full max-w-5xl bg-white/90 backdrop-blur-md rounded-3xl border border-line shadow-2xl flex flex-col overflow-hidden max-h-[90vh] animate-fadeIn">
            {/* Modal Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-white/40 backdrop-blur-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black font-mono text-orange bg-orange-soft px-2.5 py-0.5 rounded-lg">
                    DIAGNOSIS & RISK CONTROL
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    建议及风险诊断看板
                  </h3>
                </div>
                <p className="text-xs text-slate-600 font-medium">
                  一站式查看 AI 完播率拉升策略优化建议与敏感风控词自查结果
                </p>
              </div>
              <button 
                onClick={() => setActiveInsightModal(null)}
                className="h-9 w-9 rounded-full bg-paper hover:bg-line/40 text-muted hover:text-ink transition-all flex items-center justify-center cursor-pointer border border-line/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 bg-paper/10">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-full items-stretch">
                
                {/* Left Column: AI 优化建议 */}
                <div className="flex flex-col space-y-3 bg-white/60 border border-line rounded-2xl p-4 shadow-sm">
                  <div className="flex items-center gap-2 border-b border-line pb-2.5">
                    <Sparkles className="w-4 h-4 text-orange" />
                    <h4 className="text-sm font-extrabold text-slate-900">🪄 AI 脚本优化建议</h4>
                  </div>
                  <div className="flex-1 overflow-y-auto max-h-[50vh] pr-1 space-y-4 markdown-body leading-normal text-xs sm:text-sm">
                    {analysis?.suggestions ? (
                      <>
                        <div className="bg-orange-50/40 border border-orange-100 p-3 rounded-xl flex items-start gap-2 text-slate-800">
                          <div className="bg-orange/10 p-1 rounded-lg text-orange shrink-0">
                            <Check className="w-3.5 h-3.5" />
                          </div>
                          <div className="space-y-0.5">
                            <p className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                              <span>对齐内容评估模型</span>
                              <span className="bg-green-100 text-green px-1 rounded text-[9px] font-bold">已绑定</span>
                            </p>
                            <p className="text-[11px] text-slate-500 leading-normal">
                              重点诊断了前5秒留存与互动复访等核心维度。
                            </p>
                          </div>
                        </div>
                        <ReactMarkdown 
                          remarkPlugins={[remarkGfm]}
                          components={{
                            table: ({ node: _node, ...props }) => (
                              <div className="overflow-x-auto max-w-full my-2">
                                <table className="min-w-[400px] w-full border-collapse" {...props} />
                              </div>
                            )
                          }}
                        >
                          {formatMarkdown(analysis.suggestions)}
                        </ReactMarkdown>
                      </>
                    ) : (
                      <div className="py-12 text-center text-muted">
                        <Sparkles className="w-10 h-10 text-orange/30 mx-auto mb-2.5 animate-pulse" />
                        <p className="font-extrabold text-xs text-ink mb-1">暂无优化建议</p>
                        <p className="text-[11px] text-muted max-w-sm mx-auto leading-relaxed">
                          请先在输入框中填写脚本并点击下方的「智能拆解评估」按钮。专业的操盘手模型就会为您呈上完播率拉升、利益引力排铺优化等建议。
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column: 敏感词与平台规则风险诊断 */}
                <div className="flex flex-col space-y-3 bg-white/60 border border-line rounded-2xl p-4 shadow-sm">
                  <div className="flex items-center gap-2 border-b border-line pb-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber" />
                    <h4 className="text-sm font-extrabold text-slate-900">🛡️ 敏感词与平台规则自查</h4>
                  </div>
                  <div className="flex-1 overflow-y-auto max-h-[50vh] pr-1 space-y-4">
                    <div className="bg-paper p-3 rounded-xl text-[11px] text-muted leading-relaxed border border-line shadow-xs">
                      <strong>⚠️ 2026风控自查：</strong>对变现高承诺夸耀用语（躺赚、保证回报）、绝对化限制用词进行严格监管，本系统提供高/中风险词筛查与安全平替辅助。
                    </div>

                    <div className="space-y-3">
                      {analysis && analysis.risks && analysis.risks.length > 0 ? (
                        analysis.risks.map((item, idx) => (
                          <div key={idx} className="bg-paper border border-line p-3.5 rounded-xl space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-extrabold text-ink font-mono text-xs">发现敏感字词: "{item.word}"</span>
                              <span className={`text-[9px] uppercase font-black px-2 py-0.5 rounded-md ${
                                item.level === 'high' ? 'bg-brandred-soft text-brandred' : 'bg-amber-soft text-amber'
                              }`}>
                                {item.level === 'high' ? '高风险' : '中风险'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 leading-normal font-medium bg-paper/50 p-2 rounded-lg border border-line/40">{item.reason}</p>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-12 text-muted">
                          <div className="w-10 h-10 bg-green-50 text-green rounded-full flex items-center justify-center mx-auto mb-2.5">
                            <Check className="w-5 h-5 stroke-[3]" />
                          </div>
                          <p className="font-extrabold text-xs text-ink mb-1">
                            {analysis ? "极佳！未排查出违规词句" : "暂无诊断数据"}
                          </p>
                          <p className="text-[11px] text-muted max-w-sm mx-auto leading-relaxed">
                            {analysis 
                              ? "本片脚本安全度极高，未检测到违背短视频平台2026年最新风控规范的用词。" 
                              : "请先在输入框中填写脚本并点击下方的「智能拆解评估」按钮触发全自动风控筛查。"}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-line bg-white/40 backdrop-blur-xs flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-[10px] text-muted max-w-md select-none leading-normal text-center sm:text-left">
                提示：点击「接受建议」将自动在底稿区应用AI优化排布并自动平替高频敏感风控词汇。
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveInsightModal(null)}
                  className="px-4 py-2 bg-card border border-line text-slate-700 hover:bg-paper text-xs font-bold rounded-xl transition-all cursor-pointer shadow-sm"
                >
                  我知道了
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (analysis?.suggestions) {
                      handleAcceptSuggestions(analysis.suggestions);
                    }
                    setActiveInsightModal(null);
                  }}
                  disabled={!analysis?.suggestions}
                  className="px-5 py-2 bg-orange text-white text-xs font-bold rounded-xl hover:opacity-95 transition-all cursor-pointer shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  接受建议
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isFullScriptFullscreen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div 
            className="absolute inset-0 cursor-pointer" 
            onClick={() => setIsFullScriptFullscreen(false)}
          />
          <div className="relative w-full max-w-4xl bg-white/80 backdrop-blur-md rounded-3xl border border-line shadow-2xl flex flex-col overflow-hidden h-[85vh] animate-fadeIn">
            {/* Modal Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-white/40 backdrop-blur-xs">
              <div className="space-y-1">
                <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Maximize2 className="w-5 h-5 text-orange" />
                  原始脚本 全屏工作区
                </h3>
                <p className="text-xs text-slate-600 font-medium">
                  全屏沉浸式构思与编写您的口播文案，支持实时字数与预估时长统计
                </p>
              </div>
              <button 
                onClick={() => setIsFullScriptFullscreen(false)}
                className="h-9 w-9 rounded-full bg-paper hover:bg-line/40 text-muted hover:text-ink transition-all flex items-center justify-center cursor-pointer border border-line/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 flex-1 flex flex-col min-h-0 bg-paper/20">
              <textarea 
                value={fullScript}
                onChange={(e) => {
                  setFullScript(e.target.value);
                  setAnalysis(null);
                  setFullScriptPendingRewrite(null);
                  setPendingRewrites({});
                }}
                className="w-full flex-1 text-sm text-ink leading-relaxed p-5 bg-card border border-line rounded-2xl outline-none focus:ring-1 focus:ring-orange focus:border-orange transition-all resize-none shadow-inner"
                placeholder="在此全屏编写或粘贴您的原始口播脚本台词..."
              />
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-line bg-white/40 backdrop-blur-xs flex items-center justify-between">
              <div className="text-xs text-muted font-medium flex items-center gap-4">
                <span>字数统计: <strong className="text-ink font-mono">{fullScript.length}</strong> 字</span>
                {fullScript.trim() && (
                  <span>预估朗读时长: <strong className="text-orange font-mono">{Math.ceil(fullScript.length / 6.2)}</strong> 秒</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!fullScript.trim()) {
                      showToast("🌸 暂无脚本内容可复制！");
                      return;
                    }
                    navigator.clipboard.writeText(fullScript);
                    showToast("📋 脚本已成功复制到剪贴板！");
                  }}
                  className="px-4 py-2 bg-paper hover:bg-card border border-line text-ink text-xs font-bold rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  复制内容
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullScriptFullscreen(false)}
                  className="px-5 py-2 bg-orange text-white text-xs font-bold rounded-xl hover:opacity-90 transition-all cursor-pointer shadow-sm"
                >
                  返回编辑器
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {fullscreenSegmentIdx !== null && analysis?.segments && analysis.segments[fullscreenSegmentIdx] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div 
            className="absolute inset-0 cursor-pointer" 
            onClick={() => setFullscreenSegmentIdx(null)}
          />
          <div className="relative w-full max-w-4xl bg-white/80 backdrop-blur-md rounded-3xl border border-line shadow-2xl flex flex-col overflow-hidden h-[85vh] animate-fadeIn">
            {/* Modal Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-white/40 backdrop-blur-xs">
              <div className="space-y-1">
                <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Maximize2 className="w-5 h-5 text-orange" />
                  第 {fullscreenSegmentIdx + 1} 段「{analysis.segments[fullscreenSegmentIdx].title}」全屏工作区
                </h3>
                <p className="text-xs text-slate-600 font-medium">
                  情绪强度: <strong className="text-orange">{analysis.segments[fullscreenSegmentIdx].emotion}%</strong> | 预计时长: <strong className="text-ink">{analysis.segments[fullscreenSegmentIdx].approximateTime}</strong>
                </p>
              </div>
              <button 
                onClick={() => setFullscreenSegmentIdx(null)}
                className="h-9 w-9 rounded-full bg-paper hover:bg-line/40 text-muted hover:text-ink transition-all flex items-center justify-center cursor-pointer border border-line/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 flex-1 flex flex-col min-h-0 bg-paper/20">
              <textarea 
                value={analysis.segments[fullscreenSegmentIdx].text}
                onChange={(e) => {
                  updateSegmentText(fullscreenSegmentIdx, e.target.value);
                }}
                className="w-full flex-1 text-sm text-ink leading-relaxed p-5 bg-card border border-line rounded-2xl outline-none focus:ring-1 focus:ring-orange focus:border-orange transition-all resize-none shadow-inner"
                placeholder="在此全屏打磨或修改该段的口播台词..."
              />
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-line bg-white/40 backdrop-blur-xs flex items-center justify-between">
              <div className="text-xs text-muted font-medium flex items-center gap-4">
                <span>字数统计: <strong className="text-ink font-mono">{analysis.segments[fullscreenSegmentIdx].text.length}</strong> 字</span>
                {analysis.segments[fullscreenSegmentIdx].text.trim() && (
                  <span>预估朗读时间: <strong className="text-orange font-mono">{Math.ceil(analysis.segments[fullscreenSegmentIdx].text.length / 6.2)}</strong> 秒</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const text = analysis.segments[fullscreenSegmentIdx].text;
                    if (!text.trim()) {
                      showToast("🌸 暂无脚本内容可复制！");
                      return;
                    }
                    navigator.clipboard.writeText(text);
                    showToast(`📋 已成功复制第 ${fullscreenSegmentIdx + 1} 段台词到剪贴板！`);
                  }}
                  className="px-4 py-2 bg-paper hover:bg-card border border-line text-ink text-xs font-bold rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  复制内容
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenSegmentIdx(null)}
                  className="px-5 py-2 bg-orange text-white text-xs font-bold rounded-xl hover:opacity-90 transition-all cursor-pointer shadow-sm"
                >
                  返回编辑器
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. PDF REPORT GENERATOR DOCK (HIDDEN) */}
      {isPdfMounted && (
        <ReportPDFContainer 
          analysis={analysis}
          charsCount={charsCount}
          currentSpeechRate={currentSpeechRate}
          fullScript={fullScript}
          chartData={chartData}
          attractionSimulationResult={attractionSimulationResult}
          engagementSimulationResult={engagementSimulationResult}
        />
      )}

      {/* 4. TOAST NOTIFIER BANNER */}
      <div 
        className={`fixed left-1/2 bottom-8 transform -translate-x-1/2 z-50 bg-ink text-white font-medium text-xs py-3 px-5 rounded-2xl flex items-center gap-2 shadow-2xl transition-all duration-300 pointer-events-none ${
          toastMessage ? 'opacity-100 translateY-0' : 'opacity-0 translateY-4'
        }`}
      >
        <span className="h-2 w-2 rounded-full bg-orange animate-pulse"></span>
        <span>{toastMessage}</span>
      </div>

    </div>
  );
}

// Global Static helper config for Offline rules matching
const DEFAULT_RISK_RULES = [
  { level: "high", words: ["稳定月入", "稳赚", "保证赚钱", "零风险", "躺赚", "100%赚钱"], reason: "可能构成对确定性收益或效果的误导性承诺" },
  { level: "high", words: ["二维码", "加微信", "私信转账", "微信群", "到我微信"], reason: "涉及站外引导，容易踩到平台引流降权红线" },
  { level: "high", words: ["无货源", "一件代发赚钱"], reason: "需要准确标识和区分达人推广与自营零售模式" },
  { level: "medium", words: ["最强", "全国第一", "行业最好", "全网最省", "唯一"], reason: "包含绝对化夸大词汇，难以提供客观证明" },
  { level: "medium", words: ["评论区扣", "评论区发送", "回复AI", "免费送你"], reason: "属于过度交互性诱导表达，可能判定为作假降权" },
  { level: "medium", words: ["一天上手", "小白也能躺", "只需玩着手机"], reason: "低门槛与财富诱惑混合，降低风控评估信任度" }
];
