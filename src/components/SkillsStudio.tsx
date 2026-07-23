import { useState } from 'react';
import { 
  Wand2, Sparkles, Plus, X, Search, Trash2, Check, Bookmark, 
  BookOpen, ArrowRight, Copy, Loader2, Download, ExternalLink, 
  ChevronRight, ArrowUpRight, Scissors, PlayCircle, Video,
  Maximize2, Edit2, ChevronDown, Eye
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { DistilledSkill } from '../types';

interface SkillsStudioProps {
  skills: DistilledSkill[];
  setSkills: React.Dispatch<React.SetStateAction<DistilledSkill[]>>;
  showToast: (msg: string) => void;
  setCurrentTab: (tab: 'editor' | 'cases' | 'ideas' | 'skills' | 'avatar' | 'knowledge') => void;
  setActiveRewriteInput: (input: 'none' | 'custom' | 'benchmark' | 'master_skill') => void;
  selectedDistilledSkillId: string;
  setSelectedDistilledSkillId: (id: string) => void;
}

const DEFAULT_DISTILL_INSTRUCTION = `你是一位精通短视频爆款文案和自媒体底层逻辑的顶级文案拆解专家。
你的任务是从提供给你的多篇视频口播脚本样本中，进行深度逆向工程，【蒸馏并提取】出一套专属该创作者的【写作Skill/文案模型指南】。

为了让提炼出的Skill更具针对性与实操落地性，请务必严格按照以下五部分结构输出大咖分析指南：

# 大咖写作风格蒸馏指南

### 第一部分：文案调性与核心人设 (Tone & Persona)
分析大咖的主播画像、核心目标群体、语调倾向（如犀利、知性、接地气）等。

### 第二部分：黄金首句与吸睛钩子 (Hook Mechanism)
拆解大咖在前3秒的核心吸睛逻辑，包括高频爆款开头句式、冲突制造技巧。

### 第三部分：话术结构与行文逻辑 (Structural Framework)
剖析视频整体展开步骤与逻辑推进骨架。

### 第四部分：注入版 Skill (Injection Rules)
这是专门供给智能AI写作/改写引擎读取的精炼规则。请务必在此部分单独输出极简的指令化规范，字数控制在300字以内，全部使用直接干脆的“祈使句”编写，并划分为以下两个层级：
1. 【全文级规则】：从宏观结构、篇幅节奏、情绪起伏等维度提供规则。
2. 【句子级规则】：从微观词汇偏好、特定句式表达、标点语气等维度提供规则。本层级规则将特别用于句段或单句级的高保真局部改写。

### 第五部分：黄金句式范例与实战拆解 (Templates & Case Studies)
提供3-5个高可复用、极具代表性的高仿句式与模板拆解，以便AI能直接进行高保真复刻。

【输出要求】：
1. 必须包含以上五大部分，缺一不可。
2. 保持专业度，提炼出可被复制的代码/模型级文案规范，而不是空泛的文学赞美。
3. 在 Markdown 顶部直接以大标题开始，不要包含任何类似于“这是为您分析的...”等前言、过场或多余的客套话。`;

interface SampleBlock {
  id: string;
  type: 'link' | 'manual';
  url: string;
  text: string;
  isExtracting: boolean;
  statistics?: {
    digg_count?: number;
    collect_count?: number;
    share_count?: number;
    comment_count?: number;
  };
}

export default function SkillsStudio({
  skills,
  setSkills,
  showToast,
  setCurrentTab,
  setActiveRewriteInput,
  selectedDistilledSkillId,
  setSelectedDistilledSkillId
}: SkillsStudioProps) {
  // State for tabs inside Skills tab: 'distill' (蒸馏Skill) or 'library' (Skill库)
  const [activeSubTab, setActiveSubTab] = useState<'distill' | 'library'>('distill');

  // Distill tab states
  const [sampleBlocks, setSampleBlocks] = useState<SampleBlock[]>([
    { id: 'block_1', type: 'link', url: '', text: '', isExtracting: false }
  ]);
  const [customPrompt, setCustomPrompt] = useState('');
  const [isDistilling, setIsDistilling] = useState(false);

  // Derived state: active extracted or written texts
  const sampleScripts = sampleBlocks.map(b => b.text.trim()).filter(t => t !== '');
  const hasUsableInput = sampleBlocks.some(b => b.text.trim() !== '' || (b.type === 'link' && b.url.trim() !== ''));

  // Under-the-hood Custom Distillation Instructions State
  const [distillInstruction, setDistillInstruction] = useState<string>(() => {
    return localStorage.getItem('distill_instruction') || DEFAULT_DISTILL_INSTRUCTION;
  });
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [tempInstruction, setTempInstruction] = useState('');

  // Library states
  const [searchQuery, setSearchQuery] = useState('');
  const [previewSkillId, setPreviewSkillId] = useState<string | null>(null);
  const [deletingSkillId, setDeletingSkillId] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [selectedReportSkill, setSelectedReportSkill] = useState<any | null>(null);

  // Naming Modal States for successful distillation
  const [isNamingModalOpen, setIsNamingModalOpen] = useState(false);
  const [namingSkillName, setNamingSkillName] = useState('');
  const [namingSkillDesc, setNamingSkillDesc] = useState('');
  const [pendingRules, setPendingRules] = useState('');
  const [tempInjectionRules, setTempInjectionRules] = useState('');
  const [isInjectionExtracted, setIsInjectionExtracted] = useState(true);

  // Inline edit states for saved skills in the library
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [editingSkillName, setEditingSkillName] = useState<string>('');
  const [editingSkillDesc, setEditingSkillDesc] = useState<string>('');

  // Prompt Debugger States
  const [latestPromptContents, setLatestPromptContents] = useState<any[] | null>(null);
  const [isPromptModalOpen, setIsPromptModalOpen] = useState(false);

  // Zoom/Maximize & Copy States for individual script blocks
  const [zoomBlockId, setZoomBlockId] = useState<string | null>(null);
  const [copiedBlockId, setCopiedBlockId] = useState<string | null>(null);

  const handleCopyBlockText = (text: string, id: string) => {
    if (!text.trim()) {
      showToast("⚠️ 文案内容为空，无法复制！");
      return;
    }
    navigator.clipboard.writeText(text);
    setCopiedBlockId(id);
    showToast("📋 复制样本内容成功！");
    setTimeout(() => setCopiedBlockId(null), 2000);
  };

  // Helper to format markdown text
  const formatMarkdown = (text: string | null | undefined): string => {
    if (!text) return "";
    return text
      .replace(/\\n/g, "\n")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");
  };

  // Helper to format statistics counts
  const formatCount = (count?: number): string => {
    if (count === undefined || count === null) return "-";
    if (count >= 10000) {
      return (count / 10000).toFixed(1) + "w";
    }
    return count.toString();
  };

  // Add a new empty sample block
  const handleAddSampleBlock = () => {
    const newBlock: SampleBlock = {
      id: 'block_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      type: 'link',
      url: '',
      text: '',
      isExtracting: false
    };
    setSampleBlocks(prev => [...prev, newBlock]);
    showToast("➕ 已新建一个文案提取/录入功能区！");
  };

  // Remove a sample block
  const handleRemoveSampleBlock = (id: string) => {
    if (sampleBlocks.length === 1) {
      // If it's the last one, reset it instead of deleting
      setSampleBlocks([{ id: 'block_' + Date.now(), type: 'link', url: '', text: '', isExtracting: false }]);
      showToast("🔄 已清空该区域。");
    } else {
      setSampleBlocks(prev => prev.filter(b => b.id !== id));
      showToast("🗑️ 已成功删除该文案提取功能区。");
    }
  };

  // Extract text for a specific block using '/api/transcribe-video'
  const handleExtractVideoTextForBlock = async (id: string) => {
    const block = sampleBlocks.find(b => b.id === id);
    if (!block || !block.url.trim()) {
      showToast("❌ 请先输入抖音视频分享链接！");
      return;
    }

    // Clean up/extract actual URL from pasted Douyin share text
    let targetUrl = block.url.trim();
    const urlRegex = /(https?:\/\/[^\s]+)/gi;
    const match = targetUrl.match(urlRegex);
    if (match && match[0]) {
      targetUrl = match[0];
    }

    // Set extracting state for this specific block
    setSampleBlocks(prev => prev.map(b => b.id === id ? { ...b, url: targetUrl, isExtracting: true } : b));

    try {
      const response = await fetch("/api/transcribe-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `HTTP 错误 ${response.status}`);
      }

      const data = await response.json();
      if (data.text) {
        setSampleBlocks(prev => prev.map(b => b.id === id ? { 
          ...b, 
          text: data.text, 
          statistics: data.statistics || undefined,
          isExtracting: false 
        } : b));
        showToast("🎙️ 抖音口播文案及互动数据提取成功！已自动填充并展示。");
      } else {
        throw new Error("未能成功从视频中提取出有效的文本内容。");
      }
    } catch (err: any) {
      console.error("Block URL extraction failed:", err);
      showToast(`❌ 提取失败: ${err.message || "由于视频防盗链或链接失效，提取失败。"}`);
      setSampleBlocks(prev => prev.map(b => b.id === id ? { ...b, isExtracting: false } : b));
    }
  };

  // 4. Distill the actual writing skill (calling `/api/distill-skill`)
  const handleTriggerDistillation = async () => {
    // Filter for blocks that are link type, have a URL, but no text yet
    const blocksToExtract = sampleBlocks.filter(b => b.type === 'link' && b.url.trim() !== '' && !b.text.trim());
    
    // Check if there is any usable content at all (either filled manual text, existing extracted text, or link that can be extracted)
    const hasExistingText = sampleBlocks.some(b => b.text.trim() !== '');
    const hasAnyUrl = sampleBlocks.some(b => b.type === 'link' && b.url.trim() !== '');

    if (!hasExistingText && !hasAnyUrl) {
      showToast("❌ 请至少输入一个视频链接，或者手动录入文案样本！");
      return;
    }

    setIsDistilling(true);
    
    // Create a local dictionary to store newly extracted text to bypass React async state update lag
    const newlyExtractedMap: Record<string, string> = {};

    try {
      // 1. If there are blocks that need extraction, run them in parallel
      if (blocksToExtract.length > 0) {
        showToast(`🎙️ 正在为您自动提取 ${blocksToExtract.length} 个新样本的视频口播文案...`);
        
        const extractionPromises = blocksToExtract.map(async (block) => {
          let targetUrl = block.url.trim();
          const urlRegex = /(https?:\/\/[^\s]+)/gi;
          const match = targetUrl.match(urlRegex);
          if (match && match[0]) {
            targetUrl = match[0];
          }

          // Set individual block extracting state in UI
          setSampleBlocks(prev => prev.map(b => b.id === block.id ? { ...b, url: targetUrl, isExtracting: true } : b));

          try {
            const response = await fetch("/api/transcribe-video", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ url: targetUrl }),
            });

            if (!response.ok) {
              const errorData = await response.json();
              throw new Error(errorData.error || `HTTP 错误 ${response.status}`);
            }

            const data = await response.json();
            if (data.text) {
              // Store locally
              newlyExtractedMap[block.id] = data.text;
              
              // Update state for UI visual persistence
              setSampleBlocks(prev => prev.map(b => b.id === block.id ? { 
                ...b, 
                text: data.text, 
                statistics: data.statistics || undefined,
                isExtracting: false 
              } : b));
              return { success: true, text: data.text };
            } else {
              throw new Error("视频中未能提取到有效文本");
            }
          } catch (err: any) {
            console.error(`Block ${block.id} auto extraction failed:`, err);
            setSampleBlocks(prev => prev.map(b => b.id === block.id ? { ...b, isExtracting: false } : b));
            return { success: false, text: "", error: err.message || "提取失败" };
          }
        });

        const results = await Promise.all(extractionPromises);
        const failedCount = results.filter(r => !r.success).length;
        
        if (failedCount > 0) {
          showToast(`⚠️ 有 ${failedCount} 个视频提取失败，系统将使用其余成功的样本进行特征蒸馏。`);
        } else {
          showToast("🎙️ 视频口播文本及数据已全部自动提取成功！开始启动大咖风格深度特征分析。");
        }
      }

      // 2. Combine all texts (existing + newly extracted) and format them with statistics
      const finalScripts: string[] = [];
      const formatCount = (count?: number): string => {
        if (count === undefined || count === null) return "-";
        if (count >= 10000) {
          return (count / 10000).toFixed(1) + "w";
        }
        return count.toString();
      };

      sampleBlocks.forEach((b, idx) => {
        let contentText = "";
        if (b.type === 'manual') {
          contentText = b.text.trim();
        } else if (b.type === 'link') {
          contentText = (newlyExtractedMap[b.id] || b.text).trim();
        }

        if (contentText) {
          let formattedHeader = "";
          if (b.statistics) {
            const s = b.statistics;
            formattedHeader = `【样本文案 #${idx + 1} | ❤️${formatCount(s.digg_count)} | ⭐${formatCount(s.collect_count)} | 🔁${formatCount(s.share_count)}】`;
          } else {
            formattedHeader = `【样本文案 #${idx + 1} | 无数据】`;
          }
          finalScripts.push(`${formattedHeader}\n${contentText}`);
        }
      });

      // Ensure we have at least one script to distill
      if (finalScripts.length === 0) {
        throw new Error("当前未录入任何有效文案（自动提取全部失败，或输入为空）！");
      }

      // 3. Trigger Distillation API
      const response = await fetch("/api/distill-skill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scripts: finalScripts,
          authorName: "",
          customPrompt: customPrompt.trim(),
          distillInstruction: distillInstruction
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "大咖Skill蒸馏提炼失败");
      }

      const data = await response.json();
      if (data.rules) {
        setPendingRules(data.rules);
        if (data.debugPrompt) {
          setLatestPromptContents(data.debugPrompt);
        }
        const extracted = extractInjectionSkill(data.rules);
        setTempInjectionRules(extracted);
        setIsInjectionExtracted(extracted !== data.rules && extracted.trim() !== "");
        setNamingSkillName("新提炼的大咖Skill");
        setNamingSkillDesc("精通定制风格的短视频爆款口播提炼模型");
        setIsNamingModalOpen(true);
        showToast("✨ 对标爆款文案特征提炼成功！请为您的大咖Skill设定名称以完成保存。");
      } else {
        throw new Error("接口未返回提炼规则");
      }
    } catch (err: any) {
      console.error("Distillation execution failed:", err);
      showToast(`❌ 蒸馏失败: ${err.message || err}`);
    } finally {
      setIsDistilling(false);
    }
  };

  // Helper to extract Part 4 from full report text
  const extractInjectionSkill = (report: string): string => {
    if (!report) return "";
    
    // Clean newlines
    const text = report.replace(/\r\n/g, "\n");
    
    // Look for any header that contains "第四部分" or "第4部分" or "注入版" or "Injection"
    const lines = text.split("\n");
    let insidePart4 = false;
    const part4Lines: string[] = [];
    
    const isPart4Header = (line: string): boolean => {
      const l = line.toLowerCase().trim();
      return (l.includes("第四部分") || l.includes("第4部分") || l.includes("注入版") || l.includes("injection rules")) && (l.startsWith("#") || l.startsWith("**") || l.startsWith("【"));
    };
    
    const isNextHeader = (line: string): boolean => {
      const l = line.toLowerCase().trim();
      if ((l.includes("第五部分") || l.includes("第5部分") || l.includes("黄金句式") || l.includes("templates")) && (l.startsWith("#") || l.startsWith("**") || l.startsWith("【"))) {
        return true;
      }
      if (part4Lines.length > 5 && l.startsWith("#") && (l.includes("部分") || l.includes("part"))) {
        return true;
      }
      return false;
    };

    for (const line of lines) {
      if (isPart4Header(line)) {
        insidePart4 = true;
        part4Lines.push(line);
        continue;
      }
      
      if (insidePart4) {
        if (isNextHeader(line)) {
          break;
        }
        part4Lines.push(line);
      }
    }
    
    if (part4Lines.length > 0) {
      return part4Lines.join("\n").trim();
    }
    
    // Fallback regex pattern match
    const patternMatch = text.match(/(?:^|\n)(?:#+\s+|【)?第[四4]部分[:：\s]*(?:注入版\s*Skill|注入版\s*技能)[\s\S]*?(?=\n(?:#+\s+|【)?第[五5]部分|\n$|$)/i);
    if (patternMatch) {
      return patternMatch[0].trim();
    }
    
    return text;
  };

  // 5. Confirm and save the distilled skill to library
  const handleConfirmSaveSkill = () => {
    if (!namingSkillName.trim()) {
      showToast("❌ 请输入大咖Skill名称！");
      return;
    }

    const finalInjection = tempInjectionRules.trim() || extractInjectionSkill(pendingRules);

    const newSkill: DistilledSkill = {
      id: "skill_" + Date.now(),
      name: namingSkillName.trim(),
      description: namingSkillDesc.trim() || "精通定制风格的短视频爆款口播提炼模型",
      scripts: [...sampleScripts],
      rules: pendingRules,
      injection: finalInjection,
      report: pendingRules,
      createdAt: new Date().toLocaleString(),
      updatedAt: new Date().toLocaleString()
    };

    setSkills(prev => [newSkill, ...prev]);
    showToast(`🎉 恭喜！大咖Skill【${newSkill.name}】已成功提炼并分流注入引擎与完整报告！`);

    // Reset current distillation form
    setSampleBlocks([
      { id: 'block_1', type: 'link', url: '', text: '', isExtracting: false }
    ]);
    setCustomPrompt('');
    setPendingRules('');
    setIsNamingModalOpen(false);

    // Switch view to Library
    setActiveSubTab('library');
    setPreviewSkillId(newSkill.id);
  };

  // 6. Delete skill from library
  const handleDeleteSkill = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (deletingSkillId === id) {
      setSkills(prev => prev.filter(s => s.id !== id));
      if (previewSkillId === id) setPreviewSkillId(null);
      if (selectedDistilledSkillId === id) setSelectedDistilledSkillId('');
      showToast("🗑️ 大咖Skill删除成功。");
      setDeletingSkillId(null);
    } else {
      setDeletingSkillId(id);
      showToast("⚠️ 请再次点击红色按钮以确认永久删除！");
      // Auto reset after 3 seconds if not clicked again
      setTimeout(() => {
        setDeletingSkillId(prev => prev === id ? null : prev);
      }, 3000);
    }
  };

  // 6b. Rename or update description of skill inline
  const handleSaveInlineSkill = (id: string) => {
    if (!editingSkillName.trim()) {
      showToast("❌ 请输入大咖Skill名称！");
      return;
    }

    setSkills(prev => prev.map(s => {
      if (s.id === id) {
        return {
          ...s,
          name: editingSkillName.trim(),
          description: editingSkillDesc.trim(),
          updatedAt: new Date().toLocaleString()
        };
      }
      return s;
    }));

    showToast("📝 大咖Skill名称已成功更新！");
    setEditingSkillId(null);
  };

  // 7. Copy distilled rules to clipboard
  const handleCopyRules = (rulesText: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(rulesText);
    showToast("📋 大咖Skill写作指南已成功复制到剪贴板！");
  };

  // 8. Apply skill directly in editor
  const handleApplySkillToWorkspace = (skill: DistilledSkill, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedDistilledSkillId(skill.id);
    setActiveRewriteInput('master_skill');
    setCurrentTab('editor');
    showToast(`🌟 已成功锁定【${skill.name}】。已为您返回编辑器并呼出大咖风格改写底栏！`);
  };

  // Search filtered skills
  const filteredSkills = skills.filter(sk => 
    sk.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    sk.description.toLowerCase().includes(searchQuery.toLowerCase()) || 
    sk.rules.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      
      {/* --- Main Sub-view: Distill Tab --- */}
      {activeSubTab === 'distill' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left Column: Input Form (lg:span-12) */}
          <div className="lg:col-span-12 space-y-6">
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                
                {/* Relocated Tab Switches replacing old card header - now full width */}
                <div className="flex bg-paper border border-line rounded-2xl p-1 w-full">
                  <button
                    onClick={() => setActiveSubTab('distill')}
                    className="flex-1 justify-center px-4 py-2 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center gap-1.5 bg-white text-orange border border-line/10 shadow-xs"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    蒸馏大咖Skill
                  </button>
                  <button
                    onClick={() => setActiveSubTab('library')}
                    className="flex-1 justify-center px-4 py-2 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center gap-1.5 relative text-muted hover:text-ink"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    我的Skill库
                  </button>
                </div>
              </div>

              <div className="space-y-5">
                {/* Multiple script blocks */}
                <div className="space-y-4 pt-2">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[11px] font-extrabold text-muted uppercase tracking-wider block">
                      📝 请在下方功能区中【录入文案】或【输入链接并提取】，配置的越多，蒸馏提炼越精准！
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setTempInstruction(distillInstruction);
                          setIsConfigModalOpen(true);
                        }}
                        className="px-2.5 py-1 text-[11px] font-bold text-orange bg-orange-soft/5 hover:bg-orange-soft/20 border border-orange/20 transition-all cursor-pointer flex items-center gap-1 rounded-lg"
                        title="配置底层AI大语言模型的蒸馏分析系统指令"
                      >
                        <Wand2 className="w-3 h-3" />
                        <span>⚙️ 配置底层蒸馏指令</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleAddSampleBlock}
                        className="px-2.5 py-1 text-[11px] font-black text-white bg-orange hover:bg-orange/95 rounded-lg shadow-xs transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>新增样本提取区</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 max-h-[640px] overflow-y-auto pr-1 pb-2">
                    {sampleBlocks.map((block, idx) => (
                      <div key={block.id} className="border border-line rounded-2xl p-4 bg-card hover:bg-white shadow-xs hover:shadow-md hover:border-orange/30 transition-all duration-300 space-y-3 relative group flex flex-col justify-between">
                        
                        {/* Header of each block */}
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-black text-orange font-mono bg-orange-soft px-1.5 py-0.5 rounded-md shrink-0">
                              样本 #{idx + 1}
                            </span>
                            
                            {/* Toggle switcher */}
                            <div className="flex rounded-lg bg-paper p-0.5 border border-line/50 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setSampleBlocks(prev => prev.map(b => b.id === block.id ? { ...b, type: 'link' } : b));
                                }}
                                className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold transition-all cursor-pointer ${
                                  block.type === 'link' 
                                    ? 'bg-white text-orange shadow-xs border border-line/10' 
                                    : 'text-muted hover:text-ink'
                                }`}
                              >
                                🔗 链接提取
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSampleBlocks(prev => prev.map(b => b.id === block.id ? { ...b, type: 'manual' } : b));
                                }}
                                className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold transition-all cursor-pointer ${
                                  block.type === 'manual' 
                                    ? 'bg-white text-orange shadow-xs border border-line/10' 
                                    : 'text-muted hover:text-ink'
                                }`}
                              >
                                ✍️ 文本录入
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveSampleBlock(block.id)}
                            className="p-1 rounded-md text-muted hover:text-brandred hover:bg-brandred-soft transition-all cursor-pointer shrink-0"
                            title="删除此样本源"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Block body content */}
                        <div className="flex-1 space-y-3">
                          {block.type === 'link' ? (
                            <div className="space-y-2">
                              <div className="relative flex items-center w-full">
                                <input
                                  type="text"
                                  value={block.url}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const urlRegex = /(https?:\/\/[^\s]+)/gi;
                                    const match = val.match(urlRegex);
                                    if (match && match[0]) {
                                      setSampleBlocks(prev => prev.map(b => b.id === block.id ? { ...b, url: match[0] } : b));
                                      showToast("🔗 已自动解析并提取视频网页链接！");
                                    } else {
                                      setSampleBlocks(prev => prev.map(b => b.id === block.id ? { ...b, url: val } : b));
                                    }
                                  }}
                                  disabled={block.isExtracting}
                                  placeholder="粘贴抖音/视频网页链接..."
                                  className="w-full text-[11px] text-ink bg-paper border border-line rounded-xl pl-2 pr-8 py-1.5 focus:border-orange focus:bg-white focus:ring-0 outline-none placeholder:text-muted/40 transition-all"
                                />
                                {block.isExtracting && (
                                  <div className="absolute right-2.5 flex items-center justify-center">
                                    <Loader2 className="w-3.5 h-3.5 text-orange animate-spin" />
                                  </div>
                                )}
                              </div>

                              {/* Show extracted text inside editable textarea */}
                              <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-[9px] font-bold text-muted">
                                    📋 已提取内容:
                                  </span>
                                  {block.text.trim() && (
                                    <span className="text-[8px] text-emerald-600 font-bold bg-emerald-50 px-1 py-0.2 rounded shrink-0">
                                      ✓ 已录入
                                    </span>
                                  )}
                                </div>
                                <div className="relative group/textarea">
                                  <textarea
                                    value={block.text}
                                    onChange={(e) => {
                                      setSampleBlocks(prev => prev.map(b => b.id === block.id ? { ...b, text: e.target.value } : b));
                                    }}
                                    rows={4}
                                    placeholder="提取出的文案台词会自动填充至此。若链接无法解析，您亦可直接在此处手动粘贴或改写文案..."
                                    className="w-full text-xs text-ink bg-paper border border-line rounded-xl p-3 pr-20 pb-10 focus:border-orange focus:bg-white focus:ring-0 outline-none leading-relaxed resize-none transition-all"
                                  />
                                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 bg-white/95 border border-line/40 shadow-xs px-2 py-1 rounded-xl">
                                    <button
                                      type="button"
                                      onClick={() => handleCopyBlockText(block.text, block.id)}
                                      title="复制内容"
                                      className="p-1.5 text-muted hover:text-ink hover:bg-neutral-100 rounded-lg transition-all cursor-pointer flex items-center justify-center"
                                    >
                                      {copiedBlockId === block.id ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <div className="w-px h-3 bg-line/60" />
                                    <button
                                      type="button"
                                      onClick={() => setZoomBlockId(block.id)}
                                      title="放大查看/编辑"
                                      className="p-1.5 text-muted hover:text-ink hover:bg-neutral-100 rounded-lg transition-all cursor-pointer flex items-center justify-center"
                                    >
                                      <Maximize2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <label className="text-[10px] font-bold text-muted block">
                                ✍️ 手动粘贴/输入大咖爆款视频文案台词:
                              </label>
                              <div className="relative group/textarea">
                                <textarea
                                  value={block.text}
                                  onChange={(e) => {
                                    setSampleBlocks(prev => prev.map(b => b.id === block.id ? { ...b, text: e.target.value } : b));
                                  }}
                                  rows={5}
                                  placeholder="在此处直接粘贴该大咖的优秀爆款视频文案、逐字稿 or 口播台词..."
                                  className="w-full text-xs text-ink bg-paper border border-line rounded-xl p-3 pr-20 pb-10 focus:border-orange focus:bg-white focus:ring-0 outline-none leading-relaxed resize-none transition-all"
                                />
                                <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 bg-white/95 border border-line/40 shadow-xs px-2 py-1 rounded-xl">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyBlockText(block.text, block.id)}
                                    title="复制内容"
                                    className="p-1.5 text-muted hover:text-ink hover:bg-neutral-100 rounded-lg transition-all cursor-pointer flex items-center justify-center"
                                  >
                                    {copiedBlockId === block.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <div className="w-px h-3 bg-line/60" />
                                  <button
                                    type="button"
                                    onClick={() => setZoomBlockId(block.id)}
                                    title="放大查看/编辑"
                                    className="p-1.5 text-muted hover:text-ink hover:bg-neutral-100 rounded-lg transition-all cursor-pointer flex items-center justify-center"
                                  >
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Statistics display banner */}
                        {block.type === 'link' && block.text && !block.isExtracting && (
                          block.statistics ? (
                            <div className="bg-paper/85 rounded-xl border border-line/45 p-2 mt-2 flex items-center justify-around text-[10px] font-mono text-muted/80">
                              <div className="flex items-center gap-1" title="点赞量">
                                <span className="text-brandred">❤️</span>
                                <span className="font-extrabold text-ink">{formatCount(block.statistics.digg_count)}</span>
                              </div>
                              <div className="w-px h-3 bg-line/60" />
                              <div className="flex items-center gap-1" title="收藏量">
                                <span className="text-yellow-500">⭐</span>
                                <span className="font-extrabold text-ink">{formatCount(block.statistics.collect_count)}</span>
                              </div>
                              <div className="w-px h-3 bg-line/60" />
                              <div className="flex items-center gap-1" title="转发量">
                                <span className="text-blue-500">🔁</span>
                                <span className="font-extrabold text-ink">{formatCount(block.statistics.share_count)}</span>
                              </div>
                              <div className="w-px h-3 bg-line/60" />
                              <div className="flex items-center gap-1" title="评论量">
                                <span className="text-purple-500">💬</span>
                                <span className="font-extrabold text-ink">{formatCount(block.statistics.comment_count)}</span>
                              </div>
                            </div>
                          ) : (
                            <div className="bg-red-50/60 dark:bg-red-950/10 rounded-xl border border-red-200/45 dark:border-red-900/20 p-2 mt-2 text-center text-[10px] text-red-500 font-bold flex items-center justify-center gap-1">
                              <span>⚠️ 互动数据获取失败</span>
                            </div>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Unified Action Section */}
              <div className="pt-6 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold text-muted uppercase tracking-wider">
                    🎯 补充大咖特征提炼重点与倾向 (可选):
                  </label>
                  <textarea
                    rows={2}
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    placeholder="例如：着重提炼其开头钩子句式特点、他的视频情绪起伏节奏以及引导评论区留言的底层逻辑。"
                    className="w-full text-xs text-ink bg-transparent border border-line rounded-2xl px-4 py-2.5 focus:border-orange focus:ring-0 outline-none placeholder:text-muted/40 resize-none"
                  />
                </div>

                <button
                  onClick={handleTriggerDistillation}
                  disabled={isDistilling || !hasUsableInput}
                  className="w-full py-3 bg-orange hover:bg-orange/95 disabled:bg-neutral-200 text-white disabled:text-neutral-400 font-extrabold text-sm rounded-2xl transition-all cursor-pointer shadow-md shadow-orange/10 flex items-center justify-center gap-2 disabled:cursor-not-allowed"
                >
                  {isDistilling ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>🧠 AI 正在对多个爆款样本文案进行逆向特征提取与深度分析...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-white" />
                      <span>✨ 一键提取并蒸馏大咖Skill</span>
                    </>
                  )}
                </button>

                {latestPromptContents && (
                  <button
                    type="button"
                    onClick={() => setIsPromptModalOpen(true)}
                    className="w-full py-2.5 bg-paper hover:bg-paper/80 border border-line rounded-2xl text-ink font-extrabold text-[11px] transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <Eye className="w-3.5 h-3.5 text-orange" />
                    <span>🔍 查看本次发送的完整 Prompt (调试面板)</span>
                  </button>
                )}
              </div>
            </div>
          </div>

        </div>
      )}

      {/* --- Main Sub-view: Library Tab --- */}
      {activeSubTab === 'library' && (
        <div className="space-y-4">
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              
              {/* Relocated Tab Switches in Library Tab - now full width */}
              <div className="flex bg-paper border border-line rounded-2xl p-1 w-full">
                <button
                  onClick={() => setActiveSubTab('distill')}
                  className="flex-1 justify-center px-4 py-2 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center gap-1.5 text-muted hover:text-ink"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  蒸馏大咖Skill
                </button>
                <button
                  onClick={() => setActiveSubTab('library')}
                  className="flex-1 justify-center px-4 py-2 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center gap-1.5 relative bg-white text-orange border border-line/10 shadow-xs"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  我的Skill库
                </button>
              </div>
            </div>

            {/* Search input */}
            <div className="relative max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索已保存的大咖Skill..."
                className="w-full text-xs text-ink bg-transparent border border-line rounded-2xl pl-9 pr-4 py-2.5 focus:border-orange focus:ring-0 outline-none placeholder:text-muted/40"
              />
            </div>

            {/* Skills list cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[520px] overflow-y-auto pr-1">
              {filteredSkills.length === 0 ? (
                <div className="col-span-1 md:col-span-2 lg:col-span-3 text-center py-16 text-muted text-xs bg-paper/30 border border-dashed border-line rounded-2xl">
                  {skills.length === 0 ? (
                    <div className="space-y-2 px-4">
                      <p className="font-bold text-neutral-800">大咖Skill库空空如也</p>
                      <p className="text-[10px] leading-relaxed text-muted">
                        切换到“蒸馏大咖Skill”板块，只需提取任意抖音对标文案并进行一键逆向分析即可在此处永久沉淀！
                      </p>
                      <button
                        onClick={() => setActiveSubTab('distill')}
                        className="px-3 py-1 text-[10px] font-bold bg-orange text-white rounded-lg cursor-pointer hover:bg-orange/95 mt-2"
                      >
                        去蒸馏第一个Skill
                      </button>
                    </div>
                  ) : (
                    "没有找到匹配的大咖Skill"
                  )}
                </div>
              ) : (
                filteredSkills.map(sk => {
                  const isSelected = previewSkillId === sk.id;
                  const isActiveInWorkspace = selectedDistilledSkillId === sk.id;
                  return (
                    <div
                      key={sk.id}
                      onClick={() => setPreviewSkillId(sk.id)}
                      className={`p-4 rounded-2xl border transition-all cursor-pointer relative group flex flex-col justify-between space-y-3 ${
                        isSelected 
                          ? "bg-white border-orange shadow-md shadow-orange/5"
                          : "bg-card border-line hover:border-orange/20"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0 w-full">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          {editingSkillId === sk.id ? (
                            <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                value={editingSkillName}
                                onChange={(e) => setEditingSkillName(e.target.value)}
                                className="w-full text-xs font-bold text-ink bg-paper border border-line rounded-lg px-2 py-1 focus:border-orange focus:ring-0 outline-none"
                                placeholder="输入Skill名称..."
                                autoFocus
                              />
                              <input
                                type="text"
                                value={editingSkillDesc}
                                onChange={(e) => setEditingSkillDesc(e.target.value)}
                                className="w-full text-[10px] text-ink bg-paper border border-line rounded-lg px-2 py-1 focus:border-orange focus:ring-0 outline-none"
                                placeholder="输入描述信息..."
                              />
                              <div className="flex items-center gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSaveInlineSkill(sk.id);
                                  }}
                                  className="px-2 py-0.5 bg-orange text-white text-[9px] font-bold rounded-md hover:bg-orange/95 transition-all flex items-center gap-0.5 cursor-pointer shadow-sm"
                                >
                                  <Check className="w-2.5 h-2.5" />
                                  <span>保存</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingSkillId(null);
                                  }}
                                  className="px-2 py-0.5 bg-neutral-100 text-muted text-[9px] font-bold border border-line rounded-md hover:bg-neutral-200 transition-all cursor-pointer"
                                >
                                  <span>取消</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="group/title relative pr-6">
                              <h3 className="font-black text-xs sm:text-sm text-neutral-800 truncate flex items-center gap-1.5">
                                <Bookmark className={`w-3.5 h-3.5 ${isActiveInWorkspace ? 'text-orange fill-orange' : 'text-muted'}`} />
                                {sk.name}
                              </h3>
                              <p className="text-[11px] text-muted line-clamp-2 leading-relaxed mt-0.5">
                                {sk.description}
                              </p>
                              
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingSkillId(sk.id);
                                  setEditingSkillName(sk.name);
                                  setEditingSkillDesc(sk.description || '');
                                }}
                                className="absolute right-0 top-0.5 p-1 rounded-md text-muted hover:text-orange hover:bg-orange-soft/10 transition-all opacity-0 group-hover/title:opacity-100 cursor-pointer"
                                title="自定义名称与描述"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>

                        <div className={`flex items-center gap-1 transition-all shrink-0 ${deletingSkillId === sk.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                          <button
                            onClick={(e) => handleDeleteSkill(sk.id, e)}
                            className={`p-1.5 rounded-lg border shadow-xs cursor-pointer text-xs font-bold transition-all flex items-center gap-1 ${
                              deletingSkillId === sk.id
                                ? "bg-brandred border-brandred text-white hover:bg-brandred/90 animate-pulse"
                                : "bg-white border-line text-muted hover:text-brandred hover:border-brandred/20"
                            }`}
                            title={deletingSkillId === sk.id ? "再次点击确认删除" : "删除此大咖Skill"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {deletingSkillId === sk.id && <span className="text-[10px] font-black">确认删除？</span>}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-line/45 pt-2.5 text-[10px] text-muted">
                        <span>
                          样本数: <span className="font-bold text-neutral-800 font-mono">{sk.scripts?.length || 0}</span> 篇 · {sk.createdAt.split(' ')[0]}
                        </span>
                        
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedReportSkill(sk);
                            }}
                            className="px-2.5 py-1 text-[10px] rounded-lg border border-line bg-white text-neutral-600 hover:text-orange hover:border-orange/20 transition-all font-bold cursor-pointer flex items-center gap-0.5"
                          >
                            <span>📖 完整报告</span>
                          </button>
                          
                          <button
                            onClick={(e) => handleApplySkillToWorkspace(sk, e)}
                            className={`px-2.5 py-1 text-[10px] rounded-lg font-bold transition-all flex items-center gap-1 border cursor-pointer ${
                              isActiveInWorkspace
                                ? "bg-orange/15 border-orange text-orange"
                                : "bg-neutral-800 border-neutral-800 text-white hover:bg-neutral-700"
                            }`}
                          >
                            <span>{isActiveInWorkspace ? "已选定" : "在写作区使用"}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Under-the-hood Distill Instruction Customization Modal */}
      {isConfigModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/60 backdrop-blur-sm p-4 animate-fadeIn" id="config-modal-overlay">
          <div className="bg-white border border-line rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-slideUp">
            {/* Modal Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-neutral-50 shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-orange-soft/10 text-orange">
                  <Wand2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-neutral-800">⚙️ 配置底层 AI 逆向蒸馏指令</h3>
                  <p className="text-[11px] text-muted leading-tight mt-0.5">您可以自定义底座大模型的提炼分析Prompt。此指令优先执行，随后跟随提取到的爆款样本。</p>
                </div>
              </div>
              <button
                onClick={() => setIsConfigModalOpen(false)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-neutral-100 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 flex-1 overflow-y-auto space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-extrabold text-muted uppercase tracking-wider block">
                  📝 底层系统分析指令 (Prompt):
                </label>
                <textarea
                  value={tempInstruction}
                  onChange={(e) => setTempInstruction(e.target.value)}
                  rows={14}
                  className="w-full text-xs font-mono p-4 text-ink bg-neutral-50/50 border border-line rounded-2xl focus:border-orange focus:ring-0 outline-none leading-relaxed resize-none"
                  placeholder="请输入用于分析和提炼爆款文案特征的大语言模型系统Prompt..."
                />
              </div>

              <div className="p-4 rounded-2xl bg-orange-soft/5 border border-orange/10 space-y-2">
                <h4 className="text-xs font-extrabold text-orange flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  💡 逆向蒸馏工作流程说明
                </h4>
                <p className="text-[11px] text-muted leading-relaxed">
                  大模型的提示词严格遵循双阶段拼接流：<br />
                  1. 首先，系统会注入上面您配置的 <strong>「底层系统分析指令」</strong> 以加载AI文案提炼模型的思考逻辑；<br />
                  2. 其次，系统会自动把您在界面录入或从抖音下载的 <strong>「优秀文案样本源文本」</strong> 完整附送给AI；<br />
                  3. AI根据这套结构提炼出风格鲜明、规律清晰的大咖 Skill 写作模型。
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-6 border-t border-line bg-neutral-50 flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
              {showResetConfirm ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-brandred font-bold animate-pulse">⚠️ 确定要重置底层指令吗？</span>
                  <button
                    type="button"
                    onClick={() => {
                      setTempInstruction(DEFAULT_DISTILL_INSTRUCTION);
                      showToast("🔄 已恢复系统出厂预设指令！");
                      setShowResetConfirm(false);
                    }}
                    className="px-3 py-1.5 text-xs font-bold bg-brandred text-white rounded-xl hover:bg-brandred/90 transition-all cursor-pointer"
                  >
                    确定
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowResetConfirm(false)}
                    className="px-3 py-1.5 text-xs font-bold border border-line rounded-xl text-neutral-600 hover:bg-white transition-all cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(true)}
                  className="w-full sm:w-auto px-4 py-2 text-xs font-bold border border-line rounded-xl text-neutral-600 hover:bg-white transition-all cursor-pointer"
                >
                  恢复出厂预设
                </button>
              )}

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setIsConfigModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold border border-line rounded-xl text-muted hover:bg-white transition-all cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDistillInstruction(tempInstruction);
                    localStorage.setItem('distill_instruction', tempInstruction);
                    setIsConfigModalOpen(false);
                    showToast("💾 恭喜！大咖Skill底层蒸馏系统指令已成功保存更新。");
                  }}
                  className="px-5 py-2 text-xs font-bold bg-orange hover:bg-orange/95 text-white rounded-xl transition-all shadow-sm cursor-pointer"
                >
                  保存配置
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Zoom / Maximize Modal */}
      {(() => {
        const zoomedBlockIndex = sampleBlocks.findIndex(b => b.id === zoomBlockId);
        const zoomedBlock = sampleBlocks.find(b => b.id === zoomBlockId);
        if (!zoomedBlock) return null;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/60 backdrop-blur-sm p-4 animate-fadeIn" id="zoom-modal-overlay">
            <div className="bg-white border border-line rounded-3xl max-w-4xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-slideUp">
              {/* Modal Header */}
              <div className="p-6 border-b border-line flex items-center justify-between bg-neutral-50 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-orange-soft/10 text-orange">
                    <Maximize2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-neutral-800">
                      🔍 放大查看与编辑 (样本 #{zoomedBlockIndex + 1})
                    </h3>
                    <p className="text-[11px] text-muted leading-tight mt-0.5">
                      您正在以全屏大窗口模式查看与修改样本内容，修改将实时保存并同步。
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setZoomBlockId(null)}
                  className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-neutral-100 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 flex-1 overflow-hidden flex flex-col min-h-0">
                <textarea
                  value={zoomedBlock.text}
                  onChange={(e) => {
                    setSampleBlocks(prev => prev.map(b => b.id === zoomedBlock.id ? { ...b, text: e.target.value } : b));
                  }}
                  className="w-full flex-1 text-xs sm:text-sm font-normal p-4 text-ink bg-neutral-50/30 border border-line rounded-2xl focus:border-orange focus:ring-0 outline-none leading-relaxed resize-none min-h-[300px]"
                  placeholder="在此输入或粘贴大咖视频文案内容..."
                />
              </div>

              {/* Modal Footer */}
              <div className="p-5 border-t border-line bg-neutral-50 flex items-center justify-between gap-4 shrink-0">
                <div className="text-[11px] text-muted font-bold">
                  字符数: <span className="text-orange font-mono">{zoomedBlock.text.length}</span> 字
                </div>
                
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyBlockText(zoomedBlock.text, zoomedBlock.id)}
                    className="px-4 py-2 text-xs font-bold border border-line bg-white rounded-xl text-neutral-700 hover:bg-neutral-50 transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    {copiedBlockId === zoomedBlock.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>复制内容</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setZoomBlockId(null)}
                    className="px-5 py-2 text-xs font-bold bg-orange hover:bg-orange/95 text-white rounded-xl transition-all shadow-sm cursor-pointer"
                  >
                    完成并返回
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Naming and Saving Modal */}
      {isNamingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/60 backdrop-blur-sm p-4 animate-fadeIn" id="naming-modal-overlay">
          <div className="bg-white border border-line rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden animate-slideUp flex flex-col">
            {/* Modal Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-neutral-50 shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-orange-soft/10 text-orange">
                  <Bookmark className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-neutral-800">🎉 命名您的大咖Skill</h3>
                  <p className="text-[11px] text-muted leading-tight mt-0.5">蒸馏特征提取完毕！请为这套底座模型命名以保存到Skill库。</p>
                </div>
              </div>
              <button
                onClick={() => setIsNamingModalOpen(false)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-neutral-100 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-extrabold text-muted uppercase tracking-wider block">
                  🏷️ Skill名称 (必填):
                </label>
                <input
                  type="text"
                  value={namingSkillName}
                  onChange={(e) => setNamingSkillName(e.target.value)}
                  placeholder="如：崔磊黄金痛点框架、张琦共鸣心法"
                  className="w-full text-xs sm:text-sm text-ink bg-transparent border border-line rounded-2xl px-4 py-2.5 focus:border-orange focus:ring-0 outline-none transition-all placeholder:text-muted/40"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-extrabold text-muted uppercase tracking-wider block">
                  📝 简短功能描述 (选填):
                </label>
                <textarea
                  value={namingSkillDesc}
                  onChange={(e) => setNamingSkillDesc(e.target.value)}
                  rows={2}
                  placeholder="简述该模型擅长什么，如：擅长情绪共鸣、爆款金句和痛点提炼的口播大咖模型"
                  className="w-full text-xs text-ink bg-transparent border border-line rounded-2xl px-4 py-2.5 focus:border-orange focus:ring-0 outline-none placeholder:text-muted/40 resize-none leading-relaxed"
                />
              </div>

              {/* Injection Rules Editor */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-extrabold text-muted uppercase tracking-wider flex items-center gap-1">
                    {isInjectionExtracted ? (
                      <span className="text-emerald-600 font-bold flex items-center gap-1">⚡ 已自动解析「第四部分：注入版 Skill」:</span>
                    ) : (
                      <span className="text-orange-dark font-black flex items-center gap-1">⚠️ 建议补充/校验「注入版 Skill」:</span>
                    )}
                  </label>
                  <span className="text-[10px] font-mono font-bold text-muted">长度: {tempInjectionRules.length} 字</span>
                </div>
                
                {!isInjectionExtracted && (
                  <div className="text-[10px] text-orange-dark bg-orange-soft/10 border border-orange/15 rounded-xl px-3 py-2 leading-relaxed">
                    系统未能自动匹配到标准的 “第四部分：注入版” 标签，为了保障在写作区仿写的效果，我们已将整篇报告作为默认规则。<strong>强烈建议</strong>您在下方手动精简内容，仅保留 <strong>【全文级规则】</strong> 与 <strong>【句子级规则】</strong>，过滤掉冗余的分析段落。
                  </div>
                )}
                
                <textarea
                  value={tempInjectionRules}
                  onChange={(e) => setTempInjectionRules(e.target.value)}
                  rows={6}
                  placeholder="请输入大咖Skill规则，包含：1. 全文级规则；2. 句子级规则..."
                  className="w-full text-xs font-mono text-ink bg-paper border border-line rounded-2xl px-4 py-3 focus:border-orange focus:ring-0 outline-none leading-relaxed resize-y scrollbar-thin"
                />
              </div>

              {/* Collapsible raw report for copying */}
              <div className="border border-line/40 rounded-2xl overflow-hidden">
                <details className="group/report">
                  <summary className="flex items-center justify-between p-3 bg-neutral-50 hover:bg-neutral-100/50 text-[11px] font-extrabold text-muted uppercase tracking-wider cursor-pointer transition-all list-none select-none">
                    <span className="flex items-center gap-1">📋 查阅与复制 完整蒸馏报告原文</span>
                    <ChevronDown className="w-3.5 h-3.5 text-muted group-open/report:rotate-180 transition-transform" />
                  </summary>
                  <div className="p-3 border-t border-line/40 bg-white max-h-[140px] overflow-y-auto text-[10px] text-neutral-500 leading-relaxed font-mono whitespace-pre-wrap select-text scrollbar-thin">
                    {pendingRules}
                  </div>
                </details>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-6 border-t border-line bg-neutral-50 flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setIsNamingModalOpen(false)}
                className="px-4 py-2 text-xs font-bold border border-line rounded-xl text-muted hover:bg-white transition-all cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveSkill}
                className="px-5 py-2 text-xs font-bold bg-orange hover:bg-orange/95 text-white rounded-xl transition-all shadow-sm flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>保存至Skill库</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Complete Distillation Report Viewer Modal */}
      {selectedReportSkill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/60 backdrop-blur-sm p-4 animate-fadeIn" id="report-modal-overlay">
          <div className="bg-white border border-line rounded-3xl max-w-5xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-slideUp">
            {/* Modal Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-neutral-50 shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-orange-soft/10 text-orange">
                  <Bookmark className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-neutral-800">📖 完整分析与逆向蒸馏报告</h3>
                  <p className="text-[11px] text-muted leading-tight mt-0.5">查看大咖 {selectedReportSkill.name} 专属写作模型的底层拆解、规律与应用规则</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedReportSkill(null)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-neutral-100 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-3">
              {/* Metadata & Description Panel */}
              <div className="p-6 bg-neutral-50 border-r border-line overflow-y-auto space-y-4">
                <div className="space-y-1">
                  <span className="text-[9px] font-extrabold text-muted uppercase tracking-wider block">大咖模型名称:</span>
                  <p className="text-sm font-black text-neutral-800">{selectedReportSkill.name}</p>
                </div>

                <div className="space-y-1">
                  <span className="text-[9px] font-extrabold text-muted uppercase tracking-wider block">精炼功能定位:</span>
                  <p className="text-xs text-neutral-600 leading-relaxed bg-white border border-line/50 rounded-xl p-3">{selectedReportSkill.description || '暂无描述'}</p>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[9px] font-extrabold text-muted uppercase tracking-wider block">基本元数据:</span>
                  <div className="bg-white border border-line/50 rounded-xl p-3 text-[10px] space-y-2 font-mono text-muted">
                    <div className="flex justify-between">
                      <span>提炼日期:</span>
                      <span className="font-bold text-ink">{selectedReportSkill.createdAt}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>样本总数:</span>
                      <span className="font-bold text-ink">{selectedReportSkill.scripts?.length || 0} 篇</span>
                    </div>
                  </div>
                </div>

                {/* Injection preview */}
                {selectedReportSkill.injection && (
                  <div className="space-y-1.5 pt-2">
                    <span className="text-[9px] font-extrabold text-muted uppercase tracking-wider block">⚡ 注入式精炼指令 (300字内):</span>
                    <div className="bg-orange-soft/10 border border-orange/15 rounded-xl p-3 text-[10px] text-orange-dark leading-relaxed font-mono whitespace-pre-wrap max-h-[160px] overflow-y-auto">
                      {selectedReportSkill.injection}
                    </div>
                  </div>
                )}
              </div>

              {/* Rich Markdown Report Panel */}
              <div className="col-span-1 md:col-span-2 p-6 overflow-y-auto bg-white">
                <div className="markdown-body text-xs leading-relaxed text-neutral-700 space-y-3 prose max-w-none">
                  <ReactMarkdown>
                    {selectedReportSkill.report || selectedReportSkill.rules}
                  </ReactMarkdown>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-5 border-t border-line bg-neutral-50 flex items-center justify-between shrink-0">
              <span className="text-[10px] text-muted font-bold">
                * 该模型已通过离线大模型高级风格分析引擎完全提炼，规则已注入到创作台。
              </span>
              <button
                type="button"
                onClick={() => setSelectedReportSkill(null)}
                className="px-5 py-2 text-xs font-bold bg-orange hover:bg-orange/95 text-white rounded-xl transition-all shadow-sm cursor-pointer"
              >
                关闭查看
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Prompt Debugger Modal */}
      {isPromptModalOpen && latestPromptContents && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/60 backdrop-blur-sm p-4 animate-fadeIn" id="prompt-debug-modal">
          <div className="bg-white border border-line rounded-3xl max-w-4xl w-full h-[85vh] shadow-2xl overflow-hidden animate-slideUp flex flex-col">
            {/* Modal Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-neutral-50 shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-orange-soft/10 text-orange">
                  <Eye className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-neutral-800">🔍 蒸馏模型多轮 Prompt 调试看板</h3>
                  <p className="text-[11px] text-muted leading-tight mt-0.5">这是本次一键提取并蒸馏大咖Skill时，发送给 Gemini 3.5 Flash 模型的完整多轮握手上下文内容。</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const fullText = latestPromptContents.map(turn => `【Role: ${turn.role}】\n${turn.parts.map((p: any) => p.text).join('\n')}`).join('\n\n=================================\n\n');
                    navigator.clipboard.writeText(fullText);
                    showToast("📋 完整多轮 Prompt 已成功复制到剪贴板！");
                  }}
                  className="px-3 py-1.5 rounded-xl border border-line hover:border-orange bg-white text-ink text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-neutral-600" />
                  复制完整对话
                </button>
                <button
                  type="button"
                  onClick={() => setIsPromptModalOpen(false)}
                  className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-neutral-100 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-4 bg-neutral-50/50 flex-1">
              {latestPromptContents.map((turn, idx) => {
                const isUser = turn.role === 'user';
                return (
                  <div key={idx} className={`flex flex-col space-y-1.5 ${isUser ? 'items-start' : 'items-start pl-4 border-l-2 border-orange/40'}`}>
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${isUser ? 'bg-orange/10 text-orange' : 'bg-neutral-200 text-neutral-700'}`}>
                        {isUser ? '👤 User / 注入指令' : '🤖 Model / 握手回应'}
                      </span>
                      <span className="text-[10px] text-muted font-mono">Round #{Math.floor(idx / 2) + 1} - Turn {idx + 1}</span>
                    </div>
                    <div className="w-full bg-white border border-line rounded-2xl p-4 shadow-xs text-xs font-mono text-neutral-800 whitespace-pre-wrap leading-relaxed overflow-x-auto selection:bg-orange/10 max-h-[350px] overflow-y-auto">
                      {turn.parts.map((p: any) => p.text).join('\n')}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-line bg-neutral-50 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsPromptModalOpen(false)}
                className="px-5 py-2 text-xs font-bold bg-neutral-200 hover:bg-neutral-300 text-neutral-700 rounded-xl transition-all cursor-pointer"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
