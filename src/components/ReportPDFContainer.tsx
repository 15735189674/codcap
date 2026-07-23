import React, { useMemo } from 'react';
import { 
  Sparkles, TrendingUp, ThumbsUp, Compass, AlertCircle, 
  Calendar, Hash, Clock, User, Check, Video, MessageSquare,
  AlertTriangle
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AnalysisResult } from '../types';
import { getMetricRangeAndGrade } from '../utils/metric';

interface ReportPDFContainerProps {
  analysis: AnalysisResult | null;
  charsCount: number;
  currentSpeechRate: number;
  fullScript: string;
  chartData: any[];
  attractionSimulationResult: any;
  engagementSimulationResult: any;
}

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
        impactText: "如果5s完播率低于35%，将降 1 档。中段承接不足会导致整体播放时长与完播率均偏低，限制后续推荐量。"
      },
      reasons: [
        "黄金前 5 秒吸睛度高、能留住人，但随后的中段情节承接力较弱，导致完播率高开低走。",
        "脚本中段推进过于平淡，缺乏阶段性的高潮点或悬念，读者缺乏继续观看的动力。",
        "核心收益点铺陈太慢，导致中途流失率激增，拖垮整体平均播放时长。"
      ],
      evidence: [
        "承接走势数据：前 5 秒跳出表现尚可，但在脚本中后段停留留存曲线出现明显降幅。",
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
        impactText: "7天长效赛马分数达到 0.85 以上可触发升 1 档加成。长尾推荐偏低会导致视频在发布 24 小时后播放量陷入停滞。"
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
    
    const explain = analysis?.homogeneityExplain || { level: 'none', score: 1.0, isTriggered: false };
    const homogLevel = explain.level || "none";

    const gradeShiftTextStr = analysis?.gradeShiftText || "";
    const finalGradeStr = analysis?.finalGrade || "";
    const isVetoLocked = [
      "一票否决",
      "锁D",
      "锁d",
      "站外导流",
      "私信",
      "微信",
      "资料领取"
    ].some(keyword => gradeShiftTextStr.includes(keyword) || finalGradeStr.includes(keyword));

    let impactText = "本维度综合考核账号原创信用与铁粉粘性沉淀。无同质化连锁扣分，有利于保持账号长期的原创权重和健康度。";
    if (isVetoLocked) {
      if (homogLevel === "heavy") {
        impactText = "重度同质化特征已触发（降 2 档，D05 -0.15 连锁扣分），且站外导流话术触发一票否决锁 D，账号推荐权重与安全性受到极端限制。";
      } else if (homogLevel === "light") {
        impactText = "轻度同质化已触发（D01 风险压制至 0.40，进入 D05 连锁扣分阈值产生 -0.15 负向影响），且站外导流话术触发一票否决锁 D，账号推荐权重受到严厉限制。";
      } else {
        impactText = "站外导流话术触发一票否决锁 D，账号安全性与推荐权重受到严重限制，即使综合分较高也将被平台安全规则锁定为 D 级。";
      }
    } else {
      if (homogLevel === "heavy") {
        impactText = "重度同质化倾向严重，触发降 2 档及 D05 -0.15 连锁扣分，严重拖累账号的原创信用与推荐权重。";
      } else if (homogLevel === "light") {
        impactText = "轻度同质化已触发，D01 同质化风险压制至 0.40。因 sub_homog = 0.40 进入 D05 连锁扣分阈值，对账号原创信用产生 -0.15 负向影响。";
      }
    }

    const reasons: string[] = [];
    if (isVetoLocked) {
      reasons.push(
        "站外导流话术触发一票否决锁 D（引导加微信、私信、进行资料领取等敏感行为）。",
        "该类风险会额外压低账号安全性与推荐权重。",
        "即使综合分较高，也会被平台安全规则锁定为 D 级或限制推荐。"
      );
      if (homogLevel === "heavy") {
        reasons.push("由于内容触发了重度同质化降档（强制降低 2 档），重度同质化倾向严重，对账号长期的原创信用评分产生 -0.15 负向连锁扣分影响。");
      } else if (homogLevel === "light") {
        reasons.push(
          "轻度同质化已触发，D01 同质化风险压制至 0.40。",
          "因 sub_homog = 0.40，进入 D05 连锁扣分阈值，对账号原创信用产生 -0.15 负向影响。"
        );
      }
      reasons.push("缺少铁粉专属的内容桥梁或互动粘度，导致老粉激活与推荐复看回馈能力偏低。");
    } else {
      if (homogLevel === "heavy") {
        reasons.push(
          "由于内容触发了重度同质化降档（强制降低 2 档），重度同质化倾向严重，对账号长期的原创信用评分产生 -0.15 负向连锁扣分影响。",
          "同质化指标得分过低，导致 sub_homog 跌入负向扣分区间。",
          "缺少铁粉专属的内容桥梁或互动粘度，导致老粉激活与推荐复看回馈能力偏低。",
          "本条视频与账号垂直核心标签契合度中等，未能有效为账号沉淀独特的资产与高黏性画像。"
        );
      } else if (homogLevel === "light") {
        reasons.push(
          "轻度同质化已触发，D01 同质化风险压制至 0.40。",
          "因 sub_homog = 0.40，进入 D05 连锁扣分阈值，对账号原创信用产生 -0.15 负向影响。",
          "作品在个人 IP 印记与老粉共鸣上稍显不足，削弱了长期推荐的滚量潜力。",
          "本条视频与账号垂直核心标签契合度中等，未能有效为账号沉淀独特的资产与高黏性画像。"
        );
      } else {
        reasons.push(
          "账号原创信用表现良好，未受到任何同质化连锁扣分影响。",
          "账号标签与内容垂直度较好，表现出不错的定位一致性与内容粘性。",
          "老粉沉淀或复访价值较稳定，整体垂类心智绑定相对清晰。",
          "可继续强化个人 IP 记忆点和系列化内容，提升老粉激活与回访频率。"
        );
      }
    }

    const evidence: string[] = [];
    if (isVetoLocked) {
      evidence.push(
        "合规安全风险：口播或文案中包含站外导流敏感内容，触发一票否决锁 D（限制推荐）。",
        "平台规则限制：该类风险会额外压低账号安全性与推荐权重，锁定为 D 级。"
      );
      if (homogLevel === "heavy") {
        evidence.push("原创信用评分：重度同质化特征明显，触发了 D05 -0.15 分同质化连锁扣分。");
      } else if (homogLevel === "light") {
        evidence.push("原创信用评分：轻度同质化已触发，D01 同质化风险压制至 0.40，因 sub_homog = 0.40 触发了 D05 -0.15 分连锁扣分。");
      }
    } else {
      if (homogLevel === "heavy") {
        evidence.push(
          "账号增益评分：重度同质化特征明显，触发了 D05 -0.15 分同质化连锁扣分。",
          "垂直契合表现：对垂直粉丝的铁粉粘性赋能不足，缺少能让老粉直接互动、反复回看的特色设计。"
        );
      } else if (homogLevel === "light") {
        evidence.push(
          "账号增益评分：轻度同质化已触发，D01 同质化风险压制至 0.40，因 sub_homog = 0.40 触发了 D05 -0.15 分连锁扣分。",
          "垂直契合表现：作品特色标志感稍显平淡，未能完全形成对铁粉的差异化原创粘度绑定。"
        );
      } else {
        evidence.push(
          "账号增益评估：原创保持度高，无同质化套路带来的原创信用拖累。",
          "垂直契合表现：垂类内容受众明确，符合目标粉丝的内容消费期望。"
        );
      }
    }

    const actionTips: string[] = [];
    if (isVetoLocked) {
      actionTips.push(
        "立即整改并删除所有涉及微信、私信、资料领取等站外导流敏感话术，确保内容完全符合平台合规标准。",
        "将引流动作转移至合规的评论区或置顶位置，避免在主脚本或口播文案中直接提及任何联系方式。"
      );
      if (homogLevel === "heavy") {
        actionTips.push("彻底规避公版内容与同质化题材，重新铺设高原创度内容以增加原创信用评分，拉回增益区间。");
      } else if (homogLevel === "light") {
        actionTips.push("针对同质化高发点进行脚本字句重组与修辞升级，重新注入差异化的叙事主轴。");
      }
    } else {
      if (homogLevel === "heavy") {
        actionTips.push(
          "彻底规避公版内容与同质化题材，重新铺设高原创度内容以增加原创信用评分，拉回增益区间。",
          "加入极具个人 IP 标签的专属符号、口头禅或特色转折，强化视频的辨识度，实现老粉高效激活。",
          "每条视频都与账号的主题主轴严格对齐，形成系统性的知识连载或垂直矩阵系列。"
        );
      } else if (homogLevel === "light") {
        actionTips.push(
          "针对同质化高发点进行脚本字句重组与修辞升级，重新注入差异化的叙事主轴。",
          "加入极具个人 IP 标签的专属符号、口头禅或特色转折，强化视频的辨识度。",
          "通过系列化内容设计提高老粉回看率，拉升 sub_homog 分值离开扣分警戒区。"
        );
      } else {
        actionTips.push(
          "可继续强化个人 IP 核心记忆点和系列化内容，打造更强的个人认知差。",
          "定期通过深度专栏或连载形式强化老粉多次回访粘性，提升内容垂直稳定分。",
          "结合个人标志性的高频互动口头禅或固定栏目包装，进一步稳固铁粉高频回踩。"
        );
      }
    }

    return {
      title: "D05 账号整体权重增益分析",
      conclusion: {
        score,
        level,
        weakness: "原创信用分 / 铁粉价值 / 账号沉淀",
        impactText
      },
      reasons,
      evidence,
      actionTips
    };
  }

  return null;
};

export interface PriorityRiskItem {
  id: string;
  title: string;
  subtitle: string;
  score: number;
  max: number;
  level: string;
  severity: number;
  reasonTitle: string;
  reasonDesc: string;
  suggestions: string[];
  priorityLabel?: string;
  bgStyle?: string;
  textStyle?: string;
}

export function buildPriorityRiskItems(analysis: any) {
  if (!analysis || !analysis.dimensions) return { risks: [], passed: [] };

  const dimensions = analysis.dimensions;
  const homogeneityExplain = analysis.homogeneityExplain || { level: 'none', score: 1.0, isTriggered: false };
  const d01SubItems = dimensions.find((d: any) => d.id === "01")?.subItems || [];
  const homogSubItem = d01SubItems.find((s: any) => s.name === "同质化风险" || s.name?.includes("同质化"));
  const sub_homog = homogSubItem ? homogSubItem.score : 1.0;
  
  const d1 = dimensions.find((d: any) => d.id === "01");
  const d2 = dimensions.find((d: any) => d.id === "02");
  const d3 = dimensions.find((d: any) => d.id === "03");
  const d4 = dimensions.find((d: any) => d.id === "04");
  const d5 = dimensions.find((d: any) => d.id === "05");

  const d1Score = d1 ? d1.score : 1.0;
  const d2Score = d2 ? d2.score : 1.0;
  const d3Score = d3 ? d3.score : 1.0;
  const d4Score = d4 ? d4.score : 1.0;
  const d5Score = d5 ? d5.score : 1.0;

  const gradeShiftTextStr = analysis?.gradeShiftText || "";
  const finalGradeStr = analysis?.finalGrade || "";
  const isVetoLocked = [
    "一票否决",
    "锁D",
    "锁d",
    "站外导流",
    "私信",
    "微信",
    "资料领取"
  ].some(keyword => gradeShiftTextStr.includes(keyword) || finalGradeStr.includes(keyword));
  const homogLevel = homogeneityExplain.level || "none";

  let d5ReasonDesc = "";
  let d5Suggestions: string[] = [];

  if (isVetoLocked) {
    if (homogLevel === "heavy") {
      d5ReasonDesc = "站外导流话术触发一票否决锁 D，且受前置重度同质化风险连锁惩罚（重度同质化倾向严重，产生 -0.15 分连锁扣分），该类风险会额外压低账号安全性与推荐权重，即使综合分较高，也会被平台安全规则锁定为 D 级或限制推荐。";
      d5Suggestions = [
        "立即整改并删除所有涉及微信、私信、资料领取等站外导流敏感话术，确保内容完全符合平台合规标准。",
        "彻底规避公版内容与同质化题材，重新铺设高原创度内容以增加原创信用评分，拉回增益区间。"
      ];
    } else if (homogLevel === "light") {
      d5ReasonDesc = "站外导流话术触发一票否决锁 D，且触发轻度同质化（D01 风险压制至 0.40，进入 D05 连锁扣分阈值产生 -0.15 负向影响），该类风险会额外压低账号安全性与推荐权重，即使综合分较高，也会被平台安全规则锁定为 D 级。";
      d5Suggestions = [
        "立即整改并删除所有涉及微信、私信、资料领取等站外导流敏感话术，确保内容完全符合平台合规标准。",
        "针对同质化高发点进行脚本字句重组与修辞升级，重新注入差异化的叙事主轴。"
      ];
    } else {
      d5ReasonDesc = "站外导流话术触发一票否决锁 D（如引导加微信、私信、资料领取等），该类风险会额外压低账号安全性与推荐权重，即使综合分较高，也会被平台安全规则锁定为 D 级或限制推荐。";
      d5Suggestions = [
        "立即整改并删除所有涉及微信、私信、资料领取等站外导流敏感话术，确保内容完全符合平台合规标准。",
        "将引流动作转移至合规的评论区或置顶位置，避免在主脚本或口播文案中直接提及任何联系方式。"
      ];
    }
  } else {
    if (homogLevel === "heavy") {
      d5ReasonDesc = "受前置重度同质化风险的连锁惩罚（重度同质化倾向严重，同质化指标得分过低，导致 sub_homog 跌入负向扣分区间，产生 -0.15 分连锁惩罚），本脚本可能对账号整体原创信用评分带来严重拖累。";
      d5Suggestions = [
        "彻底规避公版内容与同质化题材，在脚本中穿插具有鲜明个人 IP 特征的表达，拉回原创信用评分增益区间。",
        "保持账号垂直标签高度对齐，设置系统化的知识连载或垂直矩阵主题，实现老粉高效激活。"
      ];
    } else if (homogLevel === "light") {
      d5ReasonDesc = "受轻度同质化已触发的影响（D01 同质化风险压制至 0.40，因 sub_homog = 0.40，进入 D05 连锁扣分阈值，对账号原创信用产生 -0.15 负向影响），削弱了长期推荐的滚量潜力。";
      d5Suggestions = [
        "针对同质化高发点进行脚本字句重组与修辞升级，重新注入差异化的叙事主轴并提高原创辨识度。",
        "通过系列化内容设计提高老粉回看率，拉升 sub_homog 分值离开扣分警戒区。"
      ];
    } else {
      if (d5Score < 0.40) {
        d5ReasonDesc = "作品无法提供激发老粉黏性激活和多次回访的高效通道，对账号历史权重基底分无显著回馈，契合度较低。";
      } else if (d5Score < 0.55) {
        d5ReasonDesc = "缺乏鲜明的个人 IP 属性印记与老粉共鸣，文案的原创信用贡献和垂直沉淀效果平庸，导致老粉高频回踩倾向较弱。";
      } else {
        d5ReasonDesc = "账号原创信用表现良好，账号标签与内容垂直度较好，老粉沉淀或复访价值较稳定，可继续强化个人 IP 记忆点和系列化内容。";
      }
      d5Suggestions = [
        "可继续强化个人 IP 核心记忆点和系列化内容，打造更强的个人认知差。",
        "定期通过深度专栏或连载形式强化老粉多次回访粘性，提升内容垂直稳定分。"
      ];
    }
  }

  // Compute severity scores
  const itemsWithSeverity: PriorityRiskItem[] = [
    {
      id: "01",
      title: "D01 前置准入风险诊断",
      subtitle: d1?.subtitle || "内容裁判机制 + 原创信用分",
      score: d1Score,
      max: 1.0,
      level: d1?.level || "A级",
      severity: homogeneityExplain.level === 'heavy' ? 10 : (homogeneityExplain.level === 'light' ? 7 : (d1Score < 0.40 ? 4 : (d1Score < 0.55 ? 3 : (d1Score < 0.75 ? 1 : -10)))),
      reasonTitle: "● 主要判定与状态说明：",
      reasonDesc: homogeneityExplain.level === 'heavy'
        ? "系统检测到严重的重度同质化倾向。题材或话术与全网已有内容高度雷同，面临严重的同质化推荐压制，最终评级降低 2 档。"
        : (homogeneityExplain.level === 'light'
          ? "过渡话术带有明显的公版模板化色彩，文案缺乏足够的信息增量与独特切角，容易被判定为轻度同质化，评级降低 1 档。"
          : "文案可能存在部分重复套路，建议适当丰富原创细节，切实增加文案的差异性。"),
      suggestions: homogeneityExplain.actionTips && homogeneityExplain.actionTips.length > 0
        ? homogeneityExplain.actionTips
        : [
            "建议注入强烈的个人实测过程与独立判断，替换或大幅修正模板化的主体框架，切实增加原创信息增量",
            "建议针对该选题增加具体行业应用场景、真实案例，或换成新颖独特的切入视角，避开陈旧红海套路"
          ]
    },
    {
      id: "02",
      title: "D02 冷启动流量承接分析",
      subtitle: d2?.subtitle || "10分钟实时晋级 + 前5秒留存",
      score: d2Score,
      max: 1.0,
      level: d2?.level || "A级",
      severity: (d2Score < 0.40 ? 8 : (d2Score < 0.55 ? 6 : (d2Score < 0.70 ? 4 : 1))) + (analysis.completion5sRate < 35 ? 1.5 : 0),
      reasonTitle: "● 主要风险与关键扣分原因：",
      reasonDesc: d2Score < 0.40
        ? "黄金前 5 秒吸睛表现不佳，且中后段停留流失曲线处于极低状态，5s完播率远低于健康水平，极大程度拖累了冷启动流量推荐。"
        : (d2Score < 0.55
          ? "脚本中段过渡推进较为平淡拖沓，缺乏阶段性的高潮点或悬念，中途流失率偏高，拖累了整体平均播放时长。"
          : "开篇钩子和完播率表现一般，中段过渡词需要微调紧凑，避免非核心收益点导致的观众快速划走。"),
      suggestions: [
        "开篇黄金钩子抓住眼球后，中段必须通过分步骤拆解或抛出递进悬念，维持阶段性关注收益。",
        "精简中段非必要客套话，确保每 10 秒都有一个独立的信息增量，实现整体高完播率。"
      ]
    },
    {
      id: "03",
      title: "D03 高权重指标拉升评估",
      subtitle: d3?.subtitle || "收藏率 > 复访率 > 深度评论",
      score: d3Score,
      max: 1.0,
      level: d3?.level || "A级",
      severity: d3Score < 0.40 ? 7.5 : (d3Score < 0.55 ? 5.5 : (d3Score < 0.70 ? 3.5 : 0.5)),
      reasonTitle: "● 主要风险与关键扣分原因：",
      reasonDesc: d3Score < 0.40
        ? "脚本内部严重缺乏结构化的整理，没有能激发观众评论、截图保存或主动收藏的强力价值锚点，导致预计收藏率和复访率处于低位。"
        : (d3Score < 0.55
          ? "文案虽然包含干货，但尾部互动引导过于单一平庸，缺乏具有高博弈探讨空间的开放式提问，导致评论区互动和转发热度不足。"
          : "内容互动设计可以更加巧妙，针对收藏、复访和转发提供更明显、更具说服力的“收藏以后看”等利益引导。"),
      suggestions: [
        "在视频中段或尾部，将复杂的公式、步骤、清单整合为一张‘可截图/可收藏的对照表’，引导用户收藏。",
        "抛出具有争议性或强探讨空间的开放式结论，引导观众在评论区开展正反双方博弈与高频互动。"
      ]
    },
    {
      id: "04",
      title: "D04 7天长效赛马潜力评估",
      subtitle: d4?.subtitle || "7天滚动考核 + 长尾流量机制",
      score: d4Score,
      max: 1.0,
      level: d4?.level || "A级",
      severity: d4Score < 0.40 ? 7.0 : (d4Score < 0.55 ? 5.0 : (d4Score < 0.70 ? 3.0 : 0)),
      reasonTitle: "● 主要风险与关键扣分原因：",
      reasonDesc: d4Score < 0.40
        ? "选题极其局限时效性，难以产生长尾热度，且未在文案中卡位任何特定行业高频检索热词，导致搜索二次推荐召回概率偏低。"
        : (d4Score < 0.55
          ? "内容不具备高复用查阅价值，生命周期预测走势表现为单日脉冲型，发布24小时后流量增长易陷入停滞，长尾赛马潜力薄弱。"
          : "长尾检索优化较弱，建议在文案中增补具有检索价值的痛点、黑话或核心词组，促进自然搜索引流。"),
      suggestions: [
        "将文案中宽泛的概念词替换为具有长期检索价值的行业黑话、热门工具名、行业特定痛点，强化搜索卡位。",
        "在文案中植入明确的长尾检索高频词，并围绕核心痛点深入解释以提高多日滚动推荐概率。"
      ]
    },
    {
      id: "05",
      title: "D05 账号整体权重增益分析",
      subtitle: d5?.subtitle || "账号 + 作品双维度考核",
      score: d5Score,
      max: 1.0,
      level: d5?.level || "A级",
      severity: isVetoLocked ? 12 : ((d5Score < 0.40 ? 7.2 : (d5Score < 0.55 ? 5.2 : (d5Score < 0.70 ? 3.2 : 0.2))) + (homogLevel !== "none" && sub_homog <= 0.4 ? 1.5 : 0)),
      reasonTitle: "● 主要风险与关键扣分原因：",
      reasonDesc: d5ReasonDesc,
      suggestions: d5Suggestions
    }
  ];

  // Risks: severity >= 3.0
  const risks = itemsWithSeverity
    .filter(item => item.severity >= 3.0)
    .sort((a, b) => b.severity - a.severity)
    .slice(0, 3);

  const passed = itemsWithSeverity
    .filter(item => item.severity < 3.0);

  const priorityLabels = ["P01 极高优先级", "P02 高优先级", "P03 中等优先级"];
  const priorityBg = ["border-red/20 bg-rose-50/10", "border-orange/20 bg-orange-soft/10", "border-amber/20 bg-amber/5"];
  const priorityText = ["text-red", "text-orange", "text-amber-700"];

  const risksWithPriority = risks.map((item, idx) => {
    return {
      ...item,
      priorityLabel: priorityLabels[idx] || "P03 中等优先级",
      bgStyle: priorityBg[idx] || "border-amber/20 bg-amber/5",
      textStyle: priorityText[idx] || "text-amber-700"
    };
  });

  return {
    risks: risksWithPriority,
    passed
  };
}

export const ReportPDFContainer: React.FC<ReportPDFContainerProps> = ({
  analysis,
  charsCount,
  currentSpeechRate,
  fullScript,
  chartData,
  attractionSimulationResult,
  engagementSimulationResult,
}) => {
  if (!analysis) return null;

  const priorityInfo = useMemo(() => buildPriorityRiskItems(analysis), [analysis]);
  const { risks: priorityRisks, passed: priorityPassed } = priorityInfo;

  const segments = analysis.segments || [];
  const firstPageSegments = segments.slice(0, 2);
  const remainingSegments = segments.slice(2);
  
  // Chunk remaining segments into pages of up to 3 segments each
  const segmentChunks: any[][] = [];
  for (let i = 0; i < remainingSegments.length; i += 3) {
    segmentChunks.push(remainingSegments.slice(i, i + 3));
  }
  
  const extraPagesCount = segmentChunks.length;
  const homogPageCount = analysis?.homogeneityExplain?.isTriggered === true ? 1 : 0;
  const totalPagesCount = 9 + extraPagesCount + homogPageCount;

  const renderSegmentCard = (seg: any, index: number) => {
    return (
      <div key={index} className="border border-line/30 rounded-2xl p-3.5 bg-slate-50/30 grid grid-cols-12 gap-4">
        {/* Index & Title */}
        <div className="col-span-3 border-r border-line/30 pr-3 flex flex-col justify-between">
          <div>
            <span className="text-base font-serif font-black text-orange leading-none block pb-0.5">
              {String(index + 1).padStart(2, '0')}
            </span>
            <h5 className="text-[11px] font-extrabold text-slate-900 mt-1 pb-0.5 leading-tight whitespace-pre-wrap break-all">{seg.title}</h5>
            <p className="text-[8.5px] text-slate-400 font-bold font-mono mt-0.5 leading-none">{seg.approximateTime}</p>
          </div>
          <div className="space-y-0.5 mt-2">
            <div className="flex justify-between text-[7.5px] text-slate-500 font-bold leading-none">
              <span>质量评分:</span>
              <span className="text-slate-800 font-extrabold">{seg.score}分</span>
            </div>
            <div className="flex justify-between text-[7.5px] text-slate-500 font-bold leading-none">
              <span>情绪指数:</span>
              <span className="text-orange font-extrabold">{seg.emotion}%</span>
            </div>
          </div>
        </div>

        {/* Speech snippet */}
        <div className="col-span-5 flex flex-col justify-between min-w-0">
          <p className="text-[10px] text-slate-800 font-medium leading-relaxed italic">
            “ {seg.text.length > 120 ? seg.text.substring(0, 117) + '...' : seg.text} ”
          </p>
          <div className="text-[8.5px] text-slate-400 font-bold font-mono mt-1.5 flex items-center gap-1 leading-none">
            <span>字数:</span>
            <span className="text-slate-700 font-extrabold">{seg.text.length}字</span>
          </div>
        </div>

        {/* Shooting directions (All 6 fields!) */}
        <div className="col-span-4 bg-white/70 border border-line/20 p-2 rounded-xl text-[8.5px] text-slate-600 font-medium space-y-1.5 leading-normal">
          {seg.camera && (
            <p className="flex items-start gap-1">
              <Video className="h-2.5 w-2.5 text-orange mt-0.5 shrink-0" />
              <span><strong>镜头:</strong> {seg.camera}</span>
            </p>
          )}
          {seg.picture && (
            <p className="flex items-start gap-1">
              <MessageSquare className="h-2.5 w-2.5 text-orange mt-0.5 shrink-0" />
              <span><strong>画面:</strong> {seg.picture}</span>
            </p>
          )}
          {seg.transition && (
            <p className="flex items-start gap-1">
              <span className="h-2.5 w-2.5 rounded bg-orange-soft text-orange flex items-center justify-center font-bold text-[6px] shrink-0 font-mono mt-0.5">T</span>
              <span><strong>转场:</strong> {seg.transition}</span>
            </p>
          )}
          {seg.broll && (
            <p className="flex items-start gap-1">
              <span className="h-2.5 w-2.5 rounded bg-orange-soft text-orange flex items-center justify-center font-bold text-[6px] shrink-0 font-mono mt-0.5">B</span>
              <span><strong>空镜:</strong> {seg.broll}</span>
            </p>
          )}
          {seg.subtitle && (
            <p className="flex items-start gap-1">
              <span className="h-2.5 w-2.5 rounded bg-orange-soft text-orange flex items-center justify-center font-bold text-[6px] shrink-0 font-mono mt-0.5">S</span>
              <span><strong>字幕:</strong> {seg.subtitle}</span>
            </p>
          )}
          {seg.music && (
            <p className="flex items-start gap-1">
              <span className="h-2.5 w-2.5 rounded bg-orange-soft text-orange flex items-center justify-center font-bold text-[6px] shrink-0 font-mono mt-0.5">M</span>
              <span><strong>音乐:</strong> {seg.music}</span>
            </p>
          )}
        </div>
      </div>
    );
  };

  // Format helper
  const formatMarkdown = (text: string | null | undefined): string => {
    if (!text) return "";
    return text
      .replace(/\\n/g, "\n")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");
  };

  // Helper for metric styling
  const getMetricColor = (grade: string) => {
    if (grade.includes('A') || grade.includes('优秀') || grade.includes('S')) return { bg: 'bg-green-50 border-green-200 text-green-700', text: 'text-green-600', border: 'border-green-500' };
    if (grade.includes('B') || grade.includes('良好') || grade.includes('中等')) return { bg: 'bg-amber-50 border-amber-200 text-amber-700', text: 'text-amber-600', border: 'border-amber-500' };
    return { bg: 'bg-rose-50 border-rose-200 text-rose-700', text: 'text-rose-600', border: 'border-rose-500' };
  };

  const renderDimensionCard = (dimId: string, dim: any) => {
    const blocks = getDimensionExplainBlocks(dimId, analysis);
    if (!blocks) return null;

    const scoreVal = typeof dim?.score === 'number' ? dim.score : 0.0;
    const maxVal = typeof dim?.max === 'number' ? dim.max : 1.0;
    const levelStr = dim?.level || "--";
    const colors = getMetricColor(levelStr);

    return (
      <div className="border border-line/30 rounded-2xl p-4 bg-slate-50/20 space-y-3.5 text-xs">
        {/* Title row */}
        <div className="flex items-center justify-between border-b border-line/30 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-1.5 py-0.5 rounded-md">
              D{dimId}
            </span>
            <h4 className="text-xs font-extrabold text-slate-900">{dim?.title || blocks.title}</h4>
            <span className="text-[9px] text-slate-400 font-semibold">({dim?.subtitle})</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-bold font-mono text-slate-500">
              得分: <strong className="text-orange">{scoreVal.toFixed(2)}</strong> / {maxVal.toFixed(2)}
            </span>
            <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded-full border ${colors.bg}`}>
              {levelStr}
            </span>
          </div>
        </div>

        {/* Conclusion / Weakness Row */}
        <div className="grid grid-cols-2 gap-3 bg-white border border-line/30 p-2.5 rounded-xl text-[10px]">
          <div>
            <span className="text-slate-400 font-bold block mb-0.5">本维度主要短板</span>
            <span className="text-rose font-extrabold">{blocks.conclusion.weakness}</span>
          </div>
          <div>
            <span className="text-slate-400 font-bold block mb-0.5">档位 / 评估级别</span>
            <span className="text-slate-700 font-extrabold">{blocks.conclusion.level}</span>
          </div>
        </div>

        {/* Impact row */}
        <p className="text-[10px] text-slate-600 leading-relaxed bg-orange-soft/20 p-2.5 rounded-xl border border-orange/10 font-medium">
          <strong className="text-orange">对总体评级与账号权重影响：</strong>
          {blocks.conclusion.impactText}
        </p>

        {/* Reasons & Evidence */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <span className="font-extrabold text-[10.5px] text-slate-800 block font-bold">● 关键扣分原因分析</span>
            <ul className="space-y-1 pl-1 text-[10px] text-slate-600 leading-relaxed font-medium">
              {blocks.reasons.map((reason, rIdx) => (
                <li key={rIdx} className="flex items-start gap-1">
                  <span className="text-rose shrink-0 mt-0.5">●</span>
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-1.5">
            <span className="font-extrabold text-[10.5px] text-slate-800 block font-bold">● 触发证据 (特征/结构证据)</span>
            <ul className="space-y-1 pl-1 text-[10px] text-slate-600 leading-relaxed font-medium">
              {blocks.evidence.map((ev, eIdx) => (
                <li key={eIdx} className="flex items-start gap-1">
                  <span className="text-slate-400 shrink-0 mt-0.5">▪</span>
                  <span>{ev}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Action Tips */}
        <div className="space-y-1 bg-emerald-50/20 border border-emerald-100 p-2.5 rounded-xl">
          <span className="font-extrabold text-[10.5px] text-emerald-800 block font-bold">💡 落地优化动作</span>
          <ul className="space-y-1 text-[10px] text-slate-600 leading-relaxed font-medium">
            {blocks.actionTips.map((tip, tIdx) => (
              <li key={tIdx} className="flex items-start gap-1">
                <span className="text-green-600 shrink-0">✓</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  };

  // Custom SVG line chart generators
  const renderAttractionSVG = () => {
    const data = attractionSimulationResult?.chartData || [];
    if (data.length === 0) return null;

    const width = 320;
    const height = 110;
    const padding = { left: 20, right: 10, top: 10, bottom: 15 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const maxTime = Number(data[data.length - 1].time) || 42;
    
    // Generate paths
    const pointsRet = data.map((d: any) => {
      const timeVal = Number(d.time) || 0;
      const retentionVal = Number(d.retention) || 0;
      const x = padding.left + (timeVal / Math.max(1, maxTime)) * chartW;
      const y = padding.top + (1 - retentionVal / 100) * chartH;
      return `${x},${y}`;
    });

    const pointsBounce = data.map((d: any) => {
      const timeVal = Number(d.time) || 0;
      const bounceVal = Number(d.bounce) || 0;
      const x = padding.left + (timeVal / Math.max(1, maxTime)) * chartW;
      const y = padding.top + (1 - bounceVal / 100) * chartH;
      return `${x},${y}`;
    });

    const pathRet = `M ${pointsRet.join(' L ')}`;
    const pathBounce = `M ${pointsBounce.join(' L ')}`;

    // Filled area under retention path
    const areaRet = `${pathRet} L ${padding.left + chartW},${padding.top + chartH} L ${padding.left},${padding.top + chartH} Z`;

    return (
      <svg width="100%" height="110px" viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
        <defs>
          <linearGradient id="pdfRetGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f97316" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Grids */}
        {[0, 0.25, 0.5, 0.75, 1].map((r, i) => (
          <line 
            key={i} 
            x1={padding.left} 
            y1={padding.top + r * chartH} 
            x2={padding.left + chartW} 
            y2={padding.top + r * chartH} 
            stroke="#f1f5f9" 
            strokeWidth="1" 
          />
        ))}
        {/* Area fill */}
        <path d={areaRet} fill="url(#pdfRetGrad)" />
        {/* Retention line */}
        <path d={pathRet} fill="none" stroke="#f97316" strokeWidth="2" strokeLinecap="round" />
        {/* Bounce line */}
        <path d={pathBounce} fill="none" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="3 3" />
        {/* Axes */}
        <line x1={padding.left} y1={padding.top + chartH} x2={padding.left + chartW} y2={padding.top + chartH} stroke="#cbd5e1" strokeWidth="1" />
        {/* Axis Labels */}
        <text x={padding.left} y={height - 2} fill="#64748b" fontSize="8" fontWeight="bold">0s</text>
        <text x={padding.left + chartW} y={height - 2} fill="#64748b" fontSize="8" fontWeight="bold" textAnchor="end">{maxTime}s</text>
      </svg>
    );
  };

  const renderEngagementSVG = () => {
    const data = engagementSimulationResult?.chartData || [];
    if (data.length === 0) return null;

    const width = 320;
    const height = 110;
    const padding = { left: 20, right: 10, top: 10, bottom: 15 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const maxTime = Number(data[data.length - 1].time) || 42;

    const pointsInteract = data.map((d: any) => {
      const timeVal = Number(d.time) || 0;
      const interactVal = d["互动意愿指数"] !== undefined ? Number(d["互动意愿指数"]) : d.likeIndex !== undefined ? Number(d.likeIndex) : 50;
      const x = padding.left + (timeVal / Math.max(1, maxTime)) * chartW;
      const y = padding.top + (1 - interactVal / 100) * chartH;
      return `${x},${y}`;
    });

    return (
      <svg width="100%" height="110px" viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
        {/* Grids */}
        {[0, 0.25, 0.5, 0.75, 1].map((r, i) => (
          <line 
            key={i} 
            x1={padding.left} 
            y1={padding.top + r * chartH} 
            x2={padding.left + chartW} 
            y2={padding.top + r * chartH} 
            stroke="#f1f5f9" 
            strokeWidth="1" 
          />
        ))}
        {/* Interact Line */}
        <path d={`M ${pointsInteract.join(' L ')}`} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />
        {/* Axes */}
        <line x1={padding.left} y1={padding.top + chartH} x2={padding.left + chartW} y2={padding.top + chartH} stroke="#cbd5e1" strokeWidth="1" />
        <text x={padding.left} y={height - 2} fill="#64748b" fontSize="8" fontWeight="bold">0s</text>
        <text x={padding.left + chartW} y={height - 2} fill="#64748b" fontSize="8" fontWeight="bold" textAnchor="end">{maxTime}s</text>
      </svg>
    );
  };

  const renderEmotionSVG = () => {
    const data = analysis?.emotionCurveDetails || [];
    if (data.length === 0) return null;

    const width = 720;
    const height = 110;
    const padding = { left: 30, right: 20, top: 15, bottom: 15 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const points = data.map((d: any, idx: number) => {
      const scoreVal = Number(d.intensity !== undefined ? d.intensity : d.score !== undefined ? d.score : 50);
      const x = padding.left + (idx / Math.max(1, data.length - 1)) * chartW;
      const y = padding.top + (1 - scoreVal / 100) * chartH;
      return { x, y, score: scoreVal, label: d.timeStr || d.label || "" };
    });

    const pathD = `M ${points.map(p => `${p.x},${p.y}`).join(' L ')}`;

    return (
      <svg width="100%" height="110px" viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
        <defs>
          <linearGradient id="pdfEmoGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f97316" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Grids */}
        {[0, 0.25, 0.5, 0.75, 1].map((r, i) => (
          <line 
            key={i} 
            x1={padding.left} 
            y1={padding.top + r * chartH} 
            x2={padding.left + chartW} 
            y2={padding.top + r * chartH} 
            stroke="#f1f5f9" 
            strokeWidth="1" 
          />
        ))}
        {/* Area fill */}
        <path d={`${pathD} L ${padding.left + chartW},${padding.top + chartH} L ${padding.left},${padding.top + chartH} Z`} fill="url(#pdfEmoGrad)" />
        {/* Line */}
        <path d={pathD} fill="none" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {/* Nodes (Render at most 6 nodes to prevent overcrowding/overlapping text) */}
        {points.map((p, i) => {
          const step = Math.max(1, Math.floor(points.length / 6));
          const shouldShow = i % step === 0 || i === points.length - 1;
          if (!shouldShow) return null;
          return (
            <g key={i}>
              <circle cx={p.x} cy={p.y} r="4.5" fill="#ffffff" stroke="#f97316" strokeWidth="2.5" />
              <text x={p.x} y={p.y - 8} fill="#f97316" fontSize="7.5" fontWeight="black" textAnchor="middle">{p.score}%</text>
              <text x={p.x} y={padding.top + chartH + 12} fill="#64748b" fontSize="7.5" fontWeight="bold" textAnchor="middle">{p.label}</text>
            </g>
          );
        })}
        {/* Y Axis Labels */}
        {[0, 50, 100].map((v) => (
          <text 
            key={v} 
            x={padding.left - 6} 
            y={padding.top + (1 - v/100) * chartH + 3} 
            fill="#94a3b8" 
            fontSize="8" 
            fontWeight="bold" 
            textAnchor="end"
          >
            {v}%
          </text>
        ))}
      </svg>
    );
  };

  return (
    <div 
      id="script-diagnosis-report-pdf-root"
      className="hidden w-[800px] bg-slate-50 text-slate-800 font-sans"
      style={{ width: '800px' }}
    >
      {/* ========================================================================================= */}
      {/* PAGE 1: COVER PAGE */}
      {/* ========================================================================================= */}
      <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden border-b border-gray-100 shrink-0 select-none">
        {/* Aesthetic background details */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-orange/5 rounded-full blur-3xl -mr-32 -mt-32 pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-orange-soft/30 rounded-full blur-3xl -ml-32 -mb-32 pointer-events-none" />
        
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-line/60 pb-5">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-orange flex items-center justify-center text-white">
              <Sparkles className="h-4 w-4 fill-white" />
            </div>
            <span className="font-sans font-black text-xs tracking-widest text-slate-900 uppercase">
              AI STUDIO • 脚本智囊团
            </span>
          </div>
          <span className="text-[10px] text-muted/70 font-mono font-bold tracking-wider">
            REPORT ID: {analysis.detectedContentType?.toUpperCase() || "SCRIPT"}-{Date.now().toString().slice(-6)}
          </span>
        </div>

        {/* Title area */}
        <div className="my-auto space-y-6">
          <div className="space-y-3">
            <span className="bg-orange-soft text-orange px-3 py-1 rounded-full text-xs font-black tracking-widest font-sans uppercase">
              智能量化诊断报告
            </span>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 leading-tight">
              短视频文案脚本<br />
              <span className="text-orange">精准度量与落地整改</span> 咨询报告
            </h1>
          </div>

          <p className="text-sm text-slate-600 font-medium max-w-xl leading-relaxed">
            本报告结合您在【内容评估模型】中深度绑定的私有测评标准，对您当前的脚本台词进行高精度、针对性的五维漏斗和情绪波动模拟计算，提供绝对中肯、可落地的硬伤修改建议。
          </p>

          {/* Large overall score block */}
          <div className="flex items-center gap-8 bg-slate-50 border border-line/50 p-6 rounded-3xl max-w-md shadow-xs">
            <div className="h-20 w-20 rounded-2xl bg-orange flex flex-col items-center justify-center text-white shrink-0 shadow-md shadow-orange/20">
              <span className="text-xs font-bold font-mono opacity-80 leading-none">综合评分</span>
              <span className="text-3xl font-black font-mono leading-none mt-1">{analysis.overallScore}</span>
            </div>
            <div className="space-y-1.5 flex-1">
              <p className="text-xs font-extrabold text-slate-900">
                评估结论：{(() => {
                  const rawGrade = (analysis.finalGrade || (analysis.overallScore >= 80 ? "S" : analysis.overallScore >= 60 ? "A" : analysis.overallScore >= 50 ? "B" : "C")).toUpperCase().trim().charAt(0);
                  if (rawGrade === "S") return "S级 极高分发潜力";
                  if (rawGrade === "A") return "A级 优质推荐水平";
                  if (rawGrade === "B") return "B级 中等优化水平";
                  if (rawGrade === "C") return "C级 待优化及整改";
                  return "D级 需大幅整改";
                })()}
              </p>
              <div className="text-[11px] text-slate-500 font-medium leading-relaxed">
                <strong>档位调整说明：</strong>{analysis.gradeShiftText || "未满足任何升降档标准，维持基础评级。"}
              </div>
            </div>
          </div>

          {/* Core Metrics Quick Overview Table */}
          <div className="border border-line/40 rounded-2xl p-4 bg-slate-50/50 space-y-2 max-w-xl">
            <span className="text-[11px] font-black text-slate-900 block pb-1 border-b border-line/30">
              📊 核心漏斗与互动指标预测速览
            </span>
            <div className="grid grid-cols-4 gap-3 text-[10px] leading-normal font-medium">
              <div className="bg-white border border-line/20 p-2 rounded-xl">
                <span className="text-slate-400 font-bold block text-[9px]">完播率</span>
                <span className="text-slate-900 font-black font-mono">{analysis.overallCompletionRate?.toFixed(2)}%</span>
              </div>
              <div className="bg-white border border-line/20 p-2 rounded-xl">
                <span className="text-slate-400 font-bold block text-[9px]">5s完播率</span>
                <span className="text-slate-900 font-black font-mono">{analysis.completion5sRate?.toFixed(2)}%</span>
              </div>
              <div className="bg-white border border-line/20 p-2 rounded-xl">
                <span className="text-slate-400 font-bold block text-[9px]">2s跳出率</span>
                <span className="text-slate-900 font-black font-mono text-rose">{analysis.jump2sRate?.toFixed(2)}%</span>
              </div>
              <div className="bg-white border border-line/20 p-2 rounded-xl">
                <span className="text-slate-400 font-bold block text-[9px]">平均播放占比</span>
                <span className="text-slate-900 font-black font-mono">{analysis.avgPlaytimePercent?.toFixed(2)}%</span>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-3 text-[10px] leading-normal font-medium mt-2">
              <div className="bg-white border border-line/20 p-2 rounded-xl">
                <span className="text-slate-400 font-bold block text-[9px]">预期点赞率</span>
                <span className="text-slate-900 font-black font-mono">{(analysis.likeRate * 0.8).toFixed(2)}%~{(analysis.likeRate * 1.2).toFixed(2)}%</span>
              </div>
              <div className="bg-white border border-line/20 p-2 rounded-xl">
                <span className="text-slate-400 font-bold block text-[9px]">预期评论率</span>
                <span className="text-slate-900 font-black font-mono">{(analysis.commentRate * 0.8).toFixed(2)}%~{(analysis.commentRate * 1.2).toFixed(2)}%</span>
              </div>
              <div className="bg-white border border-line/20 p-2 rounded-xl">
                <span className="text-slate-400 font-bold block text-[9px]">预期收藏率</span>
                <span className="text-slate-900 font-black font-mono">{(analysis.bookmarkRate * 0.8).toFixed(2)}%~{(analysis.bookmarkRate * 1.2).toFixed(2)}%</span>
              </div>
              <div className="bg-white border border-line/20 p-2 rounded-xl">
                <span className="text-slate-400 font-bold block text-[9px]">不感兴趣率</span>
                <span className="text-slate-900 font-black font-mono text-rose">{analysis.negRate?.toFixed(3)}%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Info Grid & Footer */}
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-x-12 gap-y-4 border-t border-line/60 pt-6 text-xs font-medium text-slate-600">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-orange shrink-0" />
              <span>评估日期：{new Date().toLocaleDateString()}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Hash className="h-4 w-4 text-orange shrink-0" />
              <span>文案字数：{charsCount} 字</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 text-orange shrink-0" />
              <span>预测时长：{analysis.estimatedDuration} 秒</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Compass className="h-4 w-4 text-orange shrink-0" />
              <span>内容分类：{analysis.detectedContentType}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <TrendingUp className="h-4 w-4 text-orange shrink-0" />
              <span>设定语速：{currentSpeechRate} 字/秒</span>
            </div>
            <div className="flex items-center gap-2.5">
              <User className="h-4 w-4 text-orange shrink-0" />
              <span>诊断机理：自定义内容评估对齐</span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
            <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
            <span>第 1 页，共 {totalPagesCount} 页</span>
          </div>
        </div>
      </section>

      {/* ========================================================================================= */}
      {/* PAGE 2: PRIORITY ACTIONS & RISKS OVERVIEW */}
      {/* ========================================================================================= */}
      <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden border-b border-gray-100 shrink-0 select-none">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line pb-4 mb-4">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-2 py-0.5 rounded-md">
                PRIORITY
              </span>
              <h3 className="text-base font-extrabold text-slate-900">优先处理项：核心风险与落地优化建议</h3>
            </div>
            <span className="text-xs text-muted/60 font-mono font-bold">CORE RISKS & PRIORITY ACTIONS</span>
          </div>

          <p className="text-[11px] text-slate-500 font-medium mb-4 leading-relaxed">
            根据对该脚本在五个核心维度上的量化测算，算法动态定位对最终分发潜力影响最大的核心短板。请优先针对以下高优先级风险进行修改，以实现最大化的流量增益。
          </p>

          {/* Dynamic Risk Stack */}
          <div className="space-y-3">
            {priorityRisks.length > 0 ? (
              priorityRisks.map((item: any, idx: number) => (
                <div key={idx} className={`border rounded-xl p-3.5 space-y-2.5 ${item.bgStyle}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`text-[8.5px] font-black text-white px-1.5 py-0.5 rounded uppercase ${
                        item.priorityLabel.includes('极高') ? 'bg-red-500' : (item.priorityLabel.includes('高') ? 'bg-orange' : 'bg-amber-600')
                      }`}>
                        {item.priorityLabel}
                      </span>
                      <h4 className="text-xs font-black text-slate-900">{item.title}</h4>
                    </div>
                    <span className="text-xs font-bold text-slate-700 font-mono">
                      得分: <strong className="text-orange">{item.score?.toFixed(2)}</strong> / {item.max?.toFixed(2)}
                    </span>
                  </div>
                  
                  <div className="space-y-1.5 text-[10px] leading-relaxed">
                    <div className="flex gap-1.5 items-start">
                      <span className="text-slate-400 font-extrabold shrink-0">主要风险：</span>
                      <p className="text-slate-600 font-medium text-[9.5px]">
                        {item.reasonDesc}
                      </p>
                    </div>
                    <div className="pt-1.5 border-t border-slate-100 flex gap-1.5 items-start">
                      <span className="text-emerald-800 font-extrabold shrink-0">整改建议：</span>
                      <ul className="text-slate-600 font-medium text-[9.5px] space-y-0.5 pl-1.5 list-disc flex-1">
                        {item.suggestions.map((s: string, sIdx: number) => (
                          <li key={sIdx}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="border border-emerald-100 bg-emerald-50/10 rounded-xl p-8 text-center space-y-3">
                <div className="h-12 w-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <Check className="h-6 w-6 stroke-[3]" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-900">无可落脚的核心整改风险！</h4>
                  <p className="text-[10px] text-slate-500 max-w-sm mx-auto mt-1 leading-relaxed">
                    本篇脚本在各项维度指标预测上表现极佳，原创信用卓越、停留粘性充沛，未触发任何同质化机制或降档阀值，请继续保持。
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Passed and Maintained Section */}
          <div className="mt-5 space-y-2">
            <span className="text-[10.5px] font-black text-slate-900 flex items-center gap-1">
              💡 状态优良 / 原创保持项
            </span>
            <div className="grid grid-cols-2 gap-3">
              {priorityPassed.map((item: any, idx: number) => (
                <div key={idx} className="border border-emerald-200/60 bg-emerald-50/5 rounded-xl p-2.5 flex items-center justify-between text-[9.5px]">
                  <div className="flex items-center gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 stroke-[2.5]" />
                    <div>
                      <span className="font-extrabold text-slate-800">{item.title.substring(4)}</span>
                      <span className="text-slate-400 font-bold ml-1.5 block text-[8px]">{item.subtitle}</span>
                    </div>
                  </div>
                  <span className="text-emerald-600 font-extrabold font-mono text-right shrink-0">
                    {item.score?.toFixed(2)} <span className="text-[7.5px] text-slate-400">({item.level})</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
          <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
          <span>第 2 页，共 {totalPagesCount} 页</span>
        </div>
      </section>

      {/* ========================================================================================= */}
      {/* PAGE 3: FIVE CORES DETAILED AUDIT - PART 1 (D01 & HOMOGENEITY) */}
      {/* ========================================================================================= */}
      <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden border-b border-gray-100 shrink-0 select-none">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line pb-4 mb-6">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-2 py-0.5 rounded-md">
                SECTION 01 (1/3)
              </span>
              <h3 className="text-base font-extrabold text-slate-900">五维核心漏斗诊断：前置准入风险与同质化深剖</h3>
            </div>
            <span className="text-xs text-muted/60 font-mono font-bold">D01 AUDIT & HOMOGENEITY</span>
          </div>

          <div className="space-y-4">
            {/* D01 Card */}
            {analysis?.dimensions?.find((d: any) => d.id === "01") && 
              renderDimensionCard("01", analysis.dimensions.find((d: any) => d.id === "01"))}

            {/* D01 Homogeneity Explainer Box */}
            {analysis?.homogeneityExplain && (
              analysis.homogeneityExplain.isTriggered ? (
                /* Dynamic continuation notice for triggered samples to prevent overflow */
                <div className="p-4 bg-rose-50/50 border border-rose/20 rounded-2xl space-y-2.5 shadow-xs text-xs text-slate-800 font-medium">
                  <div className="flex items-center gap-2 font-black text-rose">
                    <AlertTriangle className="w-4 h-4 text-rose shrink-0" />
                    <span>⚠️ 触发同质化深度风险特征，具体详情及优化策略已拆分至专属续页</span>
                  </div>
                  <p className="leading-relaxed text-[10px] text-slate-600">
                    系统检测到脚本在结构、表达或选题上具有较为显著的模板同质化特征（D01 同质化评分触发扣分与降档）。为了保障报告的完整排版及高可读性，包含：<strong>1. 触发等级、2. 评分影响、3. 命中项、4. 真实命中片段、5. 结构特征证据</strong> 以及 <strong>6. 针对性优化动作</strong> 的 6 大深剖模块，已自动拆分并开辟至 <strong>D01 同质化判定依据专属续页（第 4 页）</strong> 供案头深度调阅。
                  </p>
                </div>
              ) : (
                /* Non-triggered case stays nicely on one page */
                <div className="p-3 bg-rose-soft/20 border border-rose/20 rounded-2xl space-y-2.5 shadow-xs">
                  <div className="flex items-center gap-2 text-rose font-extrabold text-xs">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose shrink-0" />
                    <span>📋 D01 同质化判定依据 (深度数据揭秘)</span>
                  </div>
                  <div className="h-px bg-rose/10"></div>
                  <div className="grid grid-cols-2 gap-3 text-[10px] font-medium leading-relaxed">
                    <div className="bg-white p-2.5 rounded-xl border border-rose/10 space-y-1">
                      <span className="text-slate-400 block font-bold">1. 触发等级</span>
                      <span className="font-black text-green-600">未触及同质化降档</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-rose/10 space-y-1">
                      <span className="text-slate-400 block font-bold">2. 对评分影响</span>
                      <div className="space-y-0.5 text-[9px] leading-tight font-bold text-rose">
                        {(analysis.homogeneityExplain.scoreImpact || []).map((imp: string, iIdx: number) => (
                          <div key={iIdx}>• {imp}</div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-2.5 rounded-xl border border-rose/10 text-[10px] font-medium">
                    <span className="text-slate-400 block font-bold mb-1">3. 命中项</span>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="text-[9px] font-bold text-green-600">未命中同质化套路特征</span>
                    </div>
                  </div>

                  <div className="bg-white p-2.5 rounded-xl border border-rose/10 text-[10px] font-medium">
                    <span className="text-slate-400 block font-bold mb-1">4. 优化建议</span>
                    <div className="space-y-1 text-[9px] leading-relaxed text-slate-700">
                      {(analysis.homogeneityExplain.actionTips || []).map((tip: string, tIdx: number) => (
                        <div key={tIdx} className="flex items-start gap-1">
                          <span className="text-green-600 shrink-0">✓</span>
                          <span>{tip}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
          <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
          <span>第 3 页，共 {totalPagesCount} 页</span>
        </div>
      </section>

      {/* ========================================================================================= */}
      {/* PAGE 4 (NEW): D01 HOMOGENEITY DETAILS DEDICATED PAGE (Only shown for triggered reports) */}
      {/* ========================================================================================= */}
      {analysis?.homogeneityExplain?.isTriggered && (
        <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden border-b border-gray-100 shrink-0 select-none">
          <div>
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line pb-4 mb-6">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black font-mono text-rose bg-rose-soft px-2 py-0.5 rounded-md">
                  SECTION 01 (续页)
                </span>
                <h3 className="text-base font-extrabold text-slate-900">五维核心漏斗诊断：D01 同质化判定依据（深度揭秘续页）</h3>
              </div>
              <span className="text-xs text-muted/60 font-mono font-bold">D01 HOMOGENEITY DETAILS</span>
            </div>

            <div className="space-y-3.5">
              <div className="p-4 bg-rose-soft/20 border border-rose/20 rounded-2xl space-y-3 shadow-xs">
                <div className="flex items-center gap-2 text-rose font-black text-xs border-b border-rose/10 pb-2">
                  <AlertTriangle className="w-4 h-4 text-rose shrink-0" />
                  <span>📋 D01 同质化判定依据 (深度数据揭秘续页)</span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-[10px] font-medium leading-relaxed">
                  <div className="bg-white p-2.5 rounded-xl border border-rose/10 space-y-1">
                    <span className="text-slate-400 block font-bold">1. 触发等级</span>
                    <span className={`font-black ${analysis.homogeneityExplain.level === 'heavy' ? 'text-red font-black' : 'text-amber font-black'}`}>
                      {analysis.homogeneityExplain.level === 'heavy' ? '重度同质化，触发降 2 档 ⚠️' : '轻度同质化，触发降 1 档 ⚠️'}
                    </span>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-rose/10 space-y-1">
                    <span className="text-slate-400 block font-bold">2. 对评分影响</span>
                    <div className="space-y-0.5 text-[9px] leading-tight font-bold text-rose">
                      {(analysis.homogeneityExplain.scoreImpact || []).map((imp: string, iIdx: number) => (
                        <div key={iIdx}>• {imp}</div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="bg-white p-2.5 rounded-xl border border-rose/10 text-[10px] font-medium">
                  <span className="text-slate-400 block font-bold mb-1">3. 命中项</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(analysis.homogeneityExplain.hitLabels || []).map((lbl: string, lIdx: number) => (
                      <span key={lIdx} className="text-[9px] font-extrabold bg-rose-soft text-rose px-2.5 py-0.5 rounded-full border border-rose/20">
                        {lbl}
                      </span>
                    ))}
                    {(!analysis.homogeneityExplain.hitLabels || analysis.homogeneityExplain.hitLabels.length === 0) && (
                      <span className="text-[9px] font-bold text-green-600">未命中同质化套路特征</span>
                    )}
                  </div>
                </div>

                <div className="bg-white p-2.5 rounded-xl border border-rose/10 text-[10px] font-medium">
                  <span className="text-slate-400 block font-bold mb-1">4. 真实命中片段</span>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.homogeneityExplain.matchedPhrases && analysis.homogeneityExplain.matchedPhrases.length > 0 ? (
                      analysis.homogeneityExplain.matchedPhrases.map((phrase: string, pIdx: number) => (
                        <span key={pIdx} className="text-[9px] font-semibold bg-red-50 text-red px-2 py-0.5 rounded border border-red-100">
                          {phrase}
                        </span>
                      ))
                    ) : (
                      <span className="text-[9px] text-slate-500 italic">未匹配到具体高频模板词，当前仅依据结构/模型特征判断</span>
                    )}
                  </div>
                </div>

                <div className="bg-white p-2.5 rounded-xl border border-rose/10 text-[10px] font-medium">
                  <span className="text-slate-400 block font-bold mb-1">5. 结构特征证据</span>
                  <div className="space-y-1 text-[9px] leading-relaxed text-slate-700">
                    {(analysis.homogeneityExplain.structureEvidence || []).map((ev: string, evIdx: number) => (
                      <div key={evIdx} className="flex items-start gap-1">
                        <span className="text-amber shrink-0">▪</span>
                        <span>{ev}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white p-2.5 rounded-xl border border-rose/10 text-[10px] font-medium">
                  <span className="text-slate-400 block font-bold mb-1">6. 针对命中项优化动作</span>
                  <div className="space-y-1 text-[9px] leading-relaxed text-slate-700">
                    {(analysis.homogeneityExplain.actionTips || []).map((tip: string, tIdx: number) => (
                      <div key={tIdx} className="flex items-start gap-1">
                        <span className="text-green-600 shrink-0">✓</span>
                        <span>{tip}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
            <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
            <span>第 4 页，共 {totalPagesCount} 页</span>
          </div>
        </section>
      )}

      {/* ========================================================================================= */}
      {/* PAGE 4: FIVE CORES DETAILED AUDIT - PART 2 (D02 & D03) */}
      {/* ========================================================================================= */}
      <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden border-b border-gray-100 shrink-0 select-none">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line pb-4 mb-6">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-2 py-0.5 rounded-md">
                SECTION 01 (2/3)
              </span>
              <h3 className="text-base font-extrabold text-slate-900">五维核心漏斗诊断：冷启动承接与高权重拉升</h3>
            </div>
            <span className="text-xs text-muted/60 font-mono font-bold">D02 & D03 AUDITS</span>
          </div>

          <div className="space-y-4">
            {analysis?.dimensions?.find((d: any) => d.id === "02") && 
              renderDimensionCard("02", analysis.dimensions.find((d: any) => d.id === "02"))}

            {analysis?.dimensions?.find((d: any) => d.id === "03") && 
              renderDimensionCard("03", analysis.dimensions.find((d: any) => d.id === "03"))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
          <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
          <span>第 {4 + homogPageCount} 页，共 {totalPagesCount} 页</span>
        </div>
      </section>

      {/* ========================================================================================= */}
      {/* PAGE 5: FIVE CORES DETAILED AUDIT - PART 3 (D04 & D05) */}
      {/* ========================================================================================= */}
      <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden border-b border-gray-100 shrink-0 select-none">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line pb-4 mb-6">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-2 py-0.5 rounded-md">
                SECTION 01 (3/3)
              </span>
              <h3 className="text-base font-extrabold text-slate-900">五维核心漏斗诊断：长效赛马与账号权重增益</h3>
            </div>
            <span className="text-xs text-muted/60 font-mono font-bold">D04 & D05 AUDITS</span>
          </div>

          <div className="space-y-4">
            {analysis?.dimensions?.find((d: any) => d.id === "04") && 
              renderDimensionCard("04", analysis.dimensions.find((d: any) => d.id === "04"))}

            {analysis?.dimensions?.find((d: any) => d.id === "05") && 
              renderDimensionCard("05", analysis.dimensions.find((d: any) => d.id === "05"))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
          <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
          <span>第 {5 + homogPageCount} 页，共 {totalPagesCount} 页</span>
        </div>
      </section>

      {/* ========================================================================================= */}
      {/* PAGE 6: CORE METRICS DETAILED PREDICTION */}
      {/* ========================================================================================= */}
      <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden border-b border-gray-100 shrink-0 select-none">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line pb-4 mb-6">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-2 py-0.5 rounded-md">
                SECTION 02
              </span>
              <h3 className="text-base font-extrabold text-slate-900">核心漏斗指标深剖</h3>
            </div>
            <span className="text-xs text-muted/60 font-mono font-bold">ATTRACTION & ENGAGEMENT</span>
          </div>

          {/* Content Attraction Section */}
          <div className="space-y-4 mb-8">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-orange" />
                <h4 className="text-sm font-extrabold text-slate-900">1. 内容吸引力诊断 (Attraction)</h4>
              </div>
              <span className="text-xs text-muted/50 font-bold">前置跳出率与中段留存计算</span>
            </div>

            <div className="grid grid-cols-12 gap-6 items-center">
              {/* Metrics block */}
              <div className="col-span-6 grid grid-cols-2 gap-3.5">
                {[
                  { label: "完播率预测", val: analysis.overallCompletionRate, min: analysis.completionMin ?? 5.0, max: analysis.completionMax ?? 35.0, key: 'overallComp' },
                  { label: "2s跳出率", val: analysis.jump2sRate, min: 10.0, max: 80.0, invert: true, key: 'jump2s' },
                  { label: "5s完播率", val: analysis.completion5sRate, min: 20.0, max: 90.0, key: 'comp5s' },
                  { label: "平均播放占比", val: analysis.avgPlaytimePercent, min: 10.0, max: 70.0, key: 'playPct' }
                ].map((item, idx) => {
                  const res = getMetricRangeAndGrade(item.val, item.min, item.max, item.invert, true, analysis.positionLabels?.[item.key]);
                  const colors = getMetricColor(res.grade);
                  return (
                    <div key={idx} className="bg-slate-50 border border-line/40 p-3 rounded-2xl flex flex-col justify-between">
                      <span className="text-[10px] text-slate-500 font-extrabold">{item.label}</span>
                      <div className="mt-1 flex items-baseline gap-1">
                        <span className="text-lg font-black font-mono text-slate-900 leading-normal pb-0.5 whitespace-nowrap">{item.val?.toFixed(2)}%</span>
                      </div>
                      <span className={`text-[8.5px] font-bold px-1.5 py-0.5 rounded mt-1.5 border self-start ${colors.bg}`}>
                        {res.grade.split("｜")[1] || "中等"}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Chart block */}
              <div className="col-span-6 bg-slate-50/50 border border-line/40 p-3 rounded-2xl">
                <div className="flex items-center justify-between mb-2 px-1">
                  <span className="text-[10px] text-slate-800 font-black">观众留存与跳出曲线</span>
                  <div className="flex gap-2 text-[8px] font-bold text-slate-500">
                    <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 bg-orange rounded-full" /> 留存率</span>
                    <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 bg-slate-400 rounded-full" /> 跳出率</span>
                  </div>
                </div>
                {renderAttractionSVG()}
              </div>
            </div>

            {/* Diagnostic Advice */}
            <div className="bg-emerald-50/30 border border-emerald-100 p-3.5 rounded-2xl text-[11px] text-emerald-800 leading-relaxed font-medium">
              <strong className="text-emerald-950">💡 吸引力专家评估：</strong>
              {analysis.attractionDiagnosis || "脚本黄金开篇黄金3秒完播承接正常, 2s跳出控制在良性水平。中段承接平稳, 能够牢固锁住用户的阅读视野。建议导入前置钩子以拉抬完播。"}
            </div>
          </div>

          {/* Viewer Engagement Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-orange" />
                <h4 className="text-sm font-extrabold text-slate-900">2. 观众参与度诊断 (Engagement)</h4>
              </div>
              <span className="text-xs text-muted/50 font-bold">粉丝复访倾向及交互习惯预测</span>
            </div>

            <div className="grid grid-cols-12 gap-6 items-center">
              {/* Metrics block */}
              <div className="col-span-6 grid grid-cols-2 gap-3.5">
                {[
                  { label: "预期点赞率", val: analysis.likeRate, min: 0.3, max: 8.0, key: 'like' },
                  { label: "预期评论率", val: analysis.commentRate, min: 0.01, max: 3.0, key: 'comment' },
                  { label: "预期收藏率", val: analysis.bookmarkRate, min: 0.2, max: 12.0, key: 'bookmark' },
                  { label: "复访倾向", val: analysis.revisitRate, min: 0.1, max: 10.0, key: 'revisit' },
                  { label: "转发率", val: analysis.transferRate, min: 0.05, max: 3.0, key: 'transfer' },
                  { label: "不感兴趣率", val: analysis.negRate, min: 0.001, max: 1.0, key: 'disinterest', invert: true }
                ].map((item, idx) => {
                  const res = getMetricRangeAndGrade(item.val, item.min, item.max, item.invert, true, analysis.positionLabels?.[item.key]);
                  const colors = getMetricColor(res.grade);
                  return (
                    <div key={idx} className="bg-slate-50 border border-line/40 p-2 rounded-2xl flex flex-col justify-between">
                      <span className="text-[10px] text-slate-500 font-extrabold">{item.label}</span>
                      <div className="mt-1 flex items-baseline gap-0.5 min-w-0">
                        <span className="text-[11px] font-black font-mono text-slate-900 leading-none whitespace-nowrap">
                          {res.low.toFixed(2)}% ~ {res.high.toFixed(2)}%
                        </span>
                      </div>
                      <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded mt-1 border self-start ${colors.bg}`}>
                        {res.grade.split("｜")[1] || "中等"}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Chart block */}
              <div className="col-span-6 bg-slate-50/50 border border-line/40 p-3 rounded-2xl">
                <div className="flex items-center justify-between mb-2 px-1">
                  <span className="text-[10px] text-slate-800 font-black">多维互动概率趋势</span>
                  <div className="flex gap-2 text-[8px] font-bold text-slate-500">
                    <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 bg-blue-600 rounded-full" /> 互动意愿指数</span>
                  </div>
                </div>
                {renderEngagementSVG()}
              </div>
            </div>

            {/* Diagnostic Advice */}
            <div className="bg-emerald-50/30 border border-emerald-100 p-3.5 rounded-2xl text-[11px] text-emerald-800 leading-relaxed font-medium">
              <strong className="text-emerald-950">💡 参与度专家评估：</strong>
              {analysis.engagementDiagnosis || "脚本由于干货极多且具有很强的系统整理感, 预期的收藏概率表现出色。但观众开口表达意愿、产生热评互动的场景仍需进一步打磨、增加共鸣气口。"}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
          <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
          <span>第 {6 + homogPageCount} 页，共 {totalPagesCount} 页</span>
        </div>
      </section>

      {/* ========================================================================================= */}
      {/* PAGE 7: D6 LANDING RECOMMENDATIONS */}
      {/* ========================================================================================= */}
      <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden shrink-0 select-none">
        {/* Abstract page-top accent */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-orange to-amber-500" />
        
        <div>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line pb-4 mb-6">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-2 py-0.5 rounded-md">
                SECTION 03
              </span>
              <h3 className="text-base font-extrabold text-slate-900">落地优化建议 (D6)</h3>
            </div>
            <span className="text-xs text-muted/60 font-mono font-bold">EXECUTIVE REALIZATION PLANS</span>
          </div>

          {/* Complete markdown analysis.suggestions rendered beautifully */}
          <div className="space-y-4">
            <div className="bg-orange-soft/30 border border-orange/15 p-4 rounded-2xl flex items-start gap-3 text-slate-800">
              <div className="bg-orange/10 p-2.5 rounded-xl text-orange shrink-0">
                <Check className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <p className="font-extrabold text-xs text-slate-900">
                  前置准入及冷启动全流程落地方案
                </p>
                <p className="text-[11px] text-slate-500 leading-normal font-medium">
                  本部分由智能算法深度对齐您的自定义判定指标后生成。点击“接受建议”将一键完成脚本在编辑器中的内容覆盖和落地优化！
                </p>
              </div>
            </div>

            {/* Custom styled container for markdown */}
            <div className="bg-slate-50 border border-line/40 p-6 rounded-2xl h-[700px] overflow-hidden leading-relaxed">
              <div className="markdown-body text-slate-800 font-medium text-xs max-h-[100%] overflow-y-auto pr-2 space-y-4">
                <ReactMarkdown 
                  remarkPlugins={[remarkGfm]}
                  components={{
                    table: ({ node: _node, ...props }) => (
                      <div className="overflow-x-auto max-w-full my-2">
                        <table className="min-w-[400px] w-full border-collapse text-[11px]" {...props} />
                      </div>
                    ),
                    h1: ({ ...props }) => <h1 className="text-sm font-extrabold text-slate-900 border-b border-line/60 pb-1.5 mt-3 mb-2" {...props} />,
                    h2: ({ ...props }) => <h2 className="text-xs font-extrabold text-slate-900 border-l-2 border-orange pl-1.5 mt-2.5 mb-1.5" {...props} />,
                    h3: ({ ...props }) => <h3 className="text-[11px] font-extrabold text-slate-900 mt-2 mb-1" {...props} />,
                    p: ({ ...props }) => <p className="text-[10.5px] leading-relaxed mb-2" {...props} />,
                    li: ({ ...props }) => <li className="text-[10.5px] leading-relaxed mb-1" {...props} />,
                    strong: ({ ...props }) => <strong className="font-extrabold text-slate-950" {...props} />,
                  }}
                >
                  {formatMarkdown(analysis.suggestions)}
                </ReactMarkdown>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
          <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
          <span>第 {7 + homogPageCount} 页，共 {totalPagesCount} 页</span>
        </div>
      </section>

      {/* ========================================================================================= */}
      {/* PAGE 8: SENSITIVE WORDS & PLATFORM RULES AUDITING */}
      {/* ========================================================================================= */}
      <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden shrink-0 select-none">
        {/* Abstract page-top accent */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-red-500 to-orange" />
        
        <div>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line pb-4 mb-6">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black font-mono text-red-500 bg-red-50 px-2 py-0.5 rounded-md">
                SECTION 04
              </span>
              <h3 className="text-base font-extrabold text-slate-900">敏感词与平台规则自查</h3>
            </div>
            <span className="text-xs text-muted/60 font-mono font-bold">SENSITIVE WORDS & PLATFORM RULES</span>
          </div>

          <div className="space-y-4">
            {/* Overview card */}
            <div className="bg-amber-50/40 border border-amber-200/40 p-4 rounded-2xl flex items-start gap-3 text-slate-800">
              <div className="bg-amber-500/10 p-2 text-amber-600 rounded-xl shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <p className="font-extrabold text-xs text-slate-900">
                  2026风控与安全过审指引说明
                </p>
                <p className="text-[11px] text-slate-500 leading-normal font-medium">
                  根据短视频平台最新风控规范，对含有变现高承诺夸耀用语、绝对化词组以及站外私域引流倾向的用词进行排查。系统自动提炼高/中风险词汇并提供落地替换建议。
                </p>
              </div>
            </div>

            {/* List container */}
            <div className="space-y-3.5 max-h-[750px] overflow-hidden">
              {analysis.risks && analysis.risks.length > 0 ? (
                <div className="grid grid-cols-2 gap-4">
                  {analysis.risks.map((item, idx) => (
                    <div key={idx} className="border border-line/40 p-4 bg-slate-50/40 rounded-2xl space-y-2">
                      <div className="flex items-center justify-between border-b border-line/30 pb-2">
                        <span className="font-extrabold text-slate-900 font-mono text-xs">发现词汇: <span className="text-red-500">"{item.word}"</span></span>
                        <span className={`text-[8px] font-black px-1.5 py-0.5 rounded ${
                          item.level === 'high' ? 'bg-red-50 border border-red-200 text-red-600' : 'bg-amber-50 border border-amber-200 text-amber-600'
                        }`}>
                          {item.level === 'high' ? '高风险' : '中风险'}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-600 leading-relaxed font-medium">
                        <strong>修改及合规建议：</strong>{item.reason}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="border border-line/40 rounded-2xl p-12 text-center bg-emerald-50/10 space-y-4 my-8">
                  <div className="h-16 w-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
                    <Check className="h-8 w-8 stroke-[3]" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-extrabold text-slate-900">安全体检结果：极佳！未排查出任何违规词句</h4>
                    <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                      本篇文案安全水平极高，未检测到任何违背短视频平台2026年最新风控与反作弊规范的敏感词汇，建议放心开拍。
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
          <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
          <span>第 {8 + homogPageCount} 页，共 {totalPagesCount} 页</span>
        </div>
      </section>

      {/* ========================================================================================= */}
      {/* PAGE 9: EMOTION CURVE & SEGMENT ADVICE */}
      {/* ========================================================================================= */}
      <section className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden border-b border-gray-100 shrink-0 select-none">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line pb-4 mb-6">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-2 py-0.5 rounded-md">
                SECTION 05
              </span>
              <h3 className="text-base font-extrabold text-slate-900">观众情绪起伏与分段脚本推荐</h3>
            </div>
            <span className="text-xs text-muted/60 font-mono font-bold">EMOTION CURVE & SHOOTING SCHEMES</span>
          </div>

          <div className="space-y-6">
            {/* Emotion Curve */}
            <div className="bg-slate-50/50 border border-line/40 p-4 rounded-2xl">
              <div className="flex items-center justify-between mb-3 px-1">
                <span className="text-xs font-black text-slate-800 flex items-center gap-1">
                  <span className="h-1.5 w-1.5 bg-orange rounded-full animate-pulse" />
                  观众情绪起伏模拟轨迹
                </span>
                <span className="text-[10px] text-slate-500 font-bold">纵坐标代表观众心理共鸣、爽感与紧张强度百分比</span>
              </div>
              {renderEmotionSVG()}
            </div>

            {/* Segment Breakdown list - Top segments shown beautifully */}
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Check className="h-4 w-4 text-orange" />
                各章节台词质量评估与现场导演(B-roll/镜头)指引 (前2段)
              </h4>

              <div className="space-y-3.5">
                {firstPageSegments.map((seg, sIdx) => renderSegmentCard(seg, sIdx))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
          <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
          <span>第 {9 + homogPageCount} 页，共 {totalPagesCount} 页</span>
        </div>
      </section>

      {/* ========================================================================================= */}
      {/* EXTRA SEGMENT PAGES */}
      {/* ========================================================================================= */}
      {segmentChunks.map((chunk, chunkIdx) => {
        const pageNum = 10 + homogPageCount + chunkIdx;
        return (
          <section key={chunkIdx} className="w-[800px] h-[1130px] p-12 bg-white flex flex-col justify-between relative overflow-hidden border-b border-gray-100 shrink-0 select-none">
            <div>
              {/* Header */}
              <div className="flex items-center justify-between border-b border-line pb-4 mb-6">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black font-mono text-orange bg-orange-soft px-2 py-0.5 rounded-md">
                    SECTION 05 (续)
                  </span>
                  <h3 className="text-base font-extrabold text-slate-900">分段镜头与导演拍摄指引 (段落 {3 + chunkIdx * 3} - {Math.min(segments.length, 2 + (chunkIdx + 1) * 3)})</h3>
                </div>
                <span className="text-xs text-muted/60 font-mono font-bold">SHOOTING SCHEMES (CONT.)</span>
              </div>

              <div className="space-y-4">
                <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-orange" />
                  各章节台词质量评估与现场导演(B-roll/镜头)指引 (续)
                </h4>

                <div className="space-y-3.5">
                  {chunk.map((seg, sIdx) => renderSegmentCard(seg, 2 + chunkIdx * 3 + sIdx))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between text-[10px] text-muted/60 font-semibold border-t border-line/40 pt-4">
              <span>© 2026 AI STUDIO • SCRIPT BRAIN INC. ALL RIGHTS RESERVED.</span>
              <span>第 {pageNum} 页，共 {totalPagesCount} 页</span>
            </div>
          </section>
        );
      })}
    </div>
  );
};
