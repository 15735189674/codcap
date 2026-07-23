import { useState, useEffect, useRef } from 'react';
import { 
  Video, Upload, Mic, Play, Square, RefreshCw, Sparkles, Check, 
  Trash2, Copy, Download, AlertCircle, Clock, ExternalLink, ArrowRight, UserPlus, Settings,
  Edit3, ChevronRight, ChevronLeft, Pause, Bookmark, X, Loader2, FileText, AlignLeft, BookOpen, Volume2,
  Send, Image, Paperclip, Shield, XCircle, Activity, Search
} from 'lucide-react';

interface AvatarStudioProps {
  currentScriptText: string;
  showToast: (msg: string) => void;
  setCurrentTab: (tab: 'editor' | 'cases' | 'ideas' | 'avatar' | 'knowledge') => void;
  currentTab?: 'editor' | 'cases' | 'ideas' | 'avatar' | 'knowledge';
}

interface VoiceCloneTask {
  id: string;
  time: string;
  scriptText: string;
  cloneVoiceFileName: string;
  emotionVoiceFileName?: string;
  status: 'generating' | 'success' | 'failed';
  audioBase64?: string;
  audioUrl?: string;
  error?: string;
}

function shrinkBase64Image(base64Str: string, maxWidth = 120, maxHeight = 120): Promise<string> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.src = base64Str;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      } else {
        resolve(base64Str);
      }
    };
    img.onerror = () => {
      resolve(base64Str);
    };
  });
}

interface HistoryTask {
  taskId: string;
  rhTaskId?: string;
  runningHubTaskId?: string;
  outputUrl?: string;
  fileUrl?: string;
  avatarName: string;
  avatarUrl: string;
  mode: 'tts' | 'audio';
  prompt: string;
  status: 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'FAILED';
  progress?: number;
  error?: string;
  videoUrl?: string;
  createdAt: string;
  audioStatus?: 'pending' | 'synthesizing' | 'success' | 'failed';
  audioProgress?: number;
  maxSideSize?: number;
  instanceType?: 'default' | 'plus';
  knowledgeVideo?: {
    taskId?: string;
    backendTaskId?: string;
    status: 'idle' | 'submitting' | 'running' | 'success' | 'failed' | 'queued' | 'style_review' | 'completed';
    progress?: number;
    message?: string;
    error?: string;
    outputs?: any;
    previewVideoUrl?: string;
    finalVideoUrl?: string;
    videoUrl?: string;
    srtUrl?: string;
    storyboardUrl?: string;
    captionsUrl?: string;
    directorPlanUrl?: string;
    statusUrl?: string;
    eventsUrl?: string;
    sourceTaskId?: string;
    lastUpdated?: number;
    styleSpecId?: string;
    styleSpecMarkdown?: string;
    renderResolution?: string;
    renderProfile?: 'preview' | 'final';
    previewMaxLongSide?: number;
    renderMaxLongSide?: number;
    geminiCaptions?: any[];
    captions?: any[];
  };
  autoKnowledgeSpec?: {
    styleSpecId: string;
    styleSpecMarkdown?: string;
    renderProfile: 'preview' | 'final';
    renderMaxLongSide: number;
    renderResolution?: string;
    triggered?: boolean;
  };
}

interface VoicePreset {
  id: string;
  name: string;
  base64: string;
  size: string;
  hashId: string;
  type: 'clone' | 'emotion';
  createdAt: number;
}

const DB_NAME = "AvatarStudioDB_v2";
const STORE_NAME = "voicePresets";
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (e: any) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = (e: any) => resolve(e.target.result);
    request.onerror = (e: any) => reject(e.target.error);
  });
}

async function getLocalPresets(): Promise<VoicePreset[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readonly");
      const store = transaction.objectStore(STORE_NAME);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error("IndexedDB get error:", err);
    return [];
  }
}

async function saveLocalPreset(preset: VoicePreset): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put(preset);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function deleteLocalPreset(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

const PRESET_AVATARS = [
  {
    id: "avatar-1",
    name: "李老师 (专业名师)",
    gender: "female",
    url: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?q=80&w=640&auto=format&fit=crop",
    desc: "形象优雅睿智，手势平稳，适合知识干货、财经、职场类口播。"
  },
  {
    id: "avatar-2",
    name: "陈总 (商务领袖)",
    gender: "male",
    url: "https://images.unsplash.com/photo-1560250097-0b93528c311a?q=80&w=640&auto=format&fit=crop",
    desc: "西装笔挺，沉稳庄重，适合企业高管宣传、中高端商业解说。"
  },
  {
    id: "avatar-3",
    name: "艾米 (科技主播)",
    gender: "female",
    url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=640&auto=format&fit=crop",
    desc: "亲和力极佳，表情生动。适合AI工具教程、数码评测及自媒体起号。"
  },
  {
    id: "avatar-4",
    name: "小杰 (时尚主播)",
    gender: "male",
    url: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?q=80&w=640&auto=format&fit=crop",
    desc: "休闲随性，活力帅气。适合日常好物推荐、穿搭带货、生活观点叙述。"
  }
];

const PRESET_PROMPTS = [
  "她一边播报一边保持面部微笑，眼神直视镜头，自然眨眼，配合舒缓的手部动作。",
  "他用坚定、自信且具说服力的表情面对观众，语气轻重有致，伴随适度的讲解手势。",
  "她双手合十向镜头微点头致意，随后带着灿烂热情的笑容进行活力播报。",
  "他微笑着轻轻向前伸手，展示出极强的信息分享与交流诚意，神情非常自然。"
];

function getKnowledgeApiBase(): string {
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return "";
}

function unwrapResponse(data: any): any {
  if (!data) return {};
  if (data.data && typeof data.data === 'object') {
    return { ...data, ...data.data };
  }
  return data;
}

function formatRunningHubError(data: any, fallback: string): string {
  if (!data) return fallback;
  if (typeof data !== 'object') {
    return String(data);
  }
  
  // If the data object indicates failure but all error fields are empty
  const hasEmptyErrorFields = 
    ('errorCode' in data && (data.errorCode === "" || data.errorCode === null)) &&
    ('errorMessage' in data && (data.errorMessage === "" || data.errorMessage === null)) &&
    ('failedReason' in data && (data.failedReason === null || (typeof data.failedReason === 'object' && Object.keys(data.failedReason).length === 0)));

  if (hasEmptyErrorFields) {
    return "云端任务未返回具体失败原因，通常是由于算力排队超时，或由于大尺寸（如 1024px/1280px）在标准算力下因显存不足（OOM）导致异常中断。建议您选择【720（默认）】尺寸，或切换为上方配置中的【✨ Plus 高端算力】重试！";
  }
  
  const errMsg = data.errorMessage || data.message || data.error;
  
  let failedMsg = "";
  if (data.failedReason) {
    if (typeof data.failedReason === 'object') {
      failedMsg = data.failedReason.message || data.failedReason.reason || data.failedReason.error || "";
    } else if (typeof data.failedReason === 'string') {
      failedMsg = data.failedReason;
    }
  }

  const errCode = data.errorCode || (data.failedReason && data.failedReason.code);

  const parts: string[] = [];
  if (errMsg) parts.push(String(errMsg));
  if (failedMsg && failedMsg !== errMsg) parts.push(String(failedMsg));
  if (errCode) parts.push(`(错误码: ${errCode})`);

  if (parts.length > 0) {
    return parts.join(" ");
  }

  return fallback;
}

function mapRunningHubStatus(rhStatus: string): 'SUCCESS' | 'FAILED' | 'RUNNING' {
  const s = String(rhStatus || '').toLowerCase().trim();
  if (['success', 'succeeded', 'completed', 'done', 'success', '成功'].includes(s)) {
    return 'SUCCESS';
  }
  if (['failed', 'error', 'failed', '失败'].includes(s)) {
    return 'FAILED';
  }
  if (['running', 'processing', 'queued', 'pending', 'generating', 'run'].includes(s)) {
    return 'RUNNING';
  }
  return 'RUNNING';
}

function extractVideoUrlFromRunningHubResponse(data: any): string | null {
  if (!data) return null;
  // 1. Check in results array
  if (Array.isArray(data.results)) {
    const videoOutput = data.results.find((r: any) => 
      r.outputType === 'mp4' || 
      (r.url && r.url.toLowerCase().endsWith('.mp4')) || 
      r.type === 'video'
    );
    if (videoOutput && videoOutput.url) return videoOutput.url;
    if (data.results[0] && data.results[0].url) return data.results[0].url;
  }
  // 2. Direct fields
  if (data.videoUrl) return data.videoUrl;
  if (data.outputUrl) return data.outputUrl;
  if (data.fileUrl) return data.fileUrl;
  if (data.url) return data.url;
  
  // 3. Nested fields
  if (data.data) {
    if (data.data.videoUrl) return data.data.videoUrl;
    if (data.data.outputUrl) return data.data.outputUrl;
    if (data.data.fileUrl) return data.data.fileUrl;
    if (data.data.url) return data.data.url;
    if (Array.isArray(data.data.results)) {
      const videoOutput = data.data.results.find((r: any) => 
        r.outputType === 'mp4' || 
        (r.url && r.url.toLowerCase().endsWith('.mp4')) || 
        r.type === 'video'
      );
      if (videoOutput && videoOutput.url) return videoOutput.url;
      if (data.data.results[0] && data.data.results[0].url) return data.data.results[0].url;
    }
  }
  return null;
}

function mapResolutionToBackend(res: string): string {
  const lower = res.toLowerCase();
  if (lower.includes('420')) return 'preview_420p';
  if (lower.includes('1920')) return '1920p';
  if (lower.includes('2k')) return '2k_2048';
  if (lower.includes('4k')) return '4k_3840';
  return 'preview_420p';
}

function getSpecDisplayName(id: string, fallbackName?: string): string {
  if (id === 'knowledge_speech_v1') return '标准口播知识版';
  if (id === 'clean_orange_v1') return '清爽橙色知识版';
  
  if (fallbackName && fallbackName !== id && !fallbackName.includes('defaultSpecId') && !fallbackName.includes('specs') && !fallbackName.includes('_v1')) {
    return fallbackName;
  }
  return id;
}

const formatMs = (ms: number) => {
  if (typeof ms !== 'number' || isNaN(ms)) return '00:00';
  const totalSeconds = ms / 1000;
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const tenths = Math.floor((ms % 1000) / 100);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${tenths}`;
};

const formatSec = (seconds: number) => {
  if (typeof seconds !== 'number' || isNaN(seconds)) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${tenths}`;
};

const isAvatarSourceVideo = (url: string | null | undefined, task?: any) => {
  if (!url) return false;
  const lUrl = url.toLowerCase().trim();
  if (task) {
    const parentUrls = [
      task.videoUrl,
      task.outputUrl,
      task.downloadUrl,
      task.finalVideoUrl,
      ...(task.outputs ? [
        task.outputs.videoUrl,
        task.outputs.previewVideoUrl,
        task.outputs.finalVideoUrl
      ] : [])
    ].filter(Boolean).map(u => u.toLowerCase().trim());
    if (parentUrls.includes(lUrl)) {
      return true;
    }
  }
  return false;
};

const getKnowledgeVideoUrl = (kTask: any, task?: any): string | null => {
  if (!kTask) return null;
  const urls = [
    kTask.previewVideoUrl,
    kTask.finalVideoUrl,
    kTask.videoUrl,
    ...(kTask.outputs ? [
      kTask.outputs.previewVideoUrl,
      kTask.outputs.finalVideoUrl,
      kTask.outputs.videoUrl
    ] : [])
  ].filter(Boolean);
  
  for (const url of urls) {
    if (!isAvatarSourceVideo(url, task)) {
      return url;
    }
  }
  return null;
};

export default function AvatarStudio({ currentScriptText, showToast, setCurrentTab, currentTab = 'avatar' }: AvatarStudioProps) {
  // Config state
  const [avatarSubTab, setAvatarSubTab] = useState<'audio' | 'human' | 'edit'>('audio');
  const [selectedAvatarId, setSelectedAvatarId] = useState<string>("custom");
  const [customAvatarBase64, setCustomAvatarBase64] = useState<string | null>(null);
  const [isDraggingAvatar, setIsDraggingAvatar] = useState<boolean>(false);
  
  const [audioMode, setAudioMode] = useState<'tts' | 'audio'>('tts');
  const [scriptText, setScriptText] = useState<string>("");

  // Video transcription / text extraction states
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [transcribingState, setTranscribingState] = useState<'idle' | 'downloading' | 'transcribing' | 'success' | 'error'>('idle');
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [transcribeProgress, setTranscribeProgress] = useState<number>(0);
  const [transcribeError, setTranscribeError] = useState<string>('');
  
  // Voice Cloning State
  const [cloneVoiceBase64, setCloneVoiceBase64] = useState<string | null>(null);
  const [cloneVoiceFileName, setCloneVoiceFileName] = useState<string | null>(null);
  const [cloneVoiceFileSize, setCloneVoiceFileSize] = useState<string | null>(null);
  const [cloneVoiceHashId, setCloneVoiceHashId] = useState<string | null>(null);

  const [emotionVoiceBase64, setEmotionVoiceBase64] = useState<string | null>(null);
  const [emotionVoiceFileName, setEmotionVoiceFileName] = useState<string | null>(null);
  const [emotionVoiceFileSize, setEmotionVoiceFileSize] = useState<string | null>(null);
  const [emotionVoiceHashId, setEmotionVoiceHashId] = useState<string | null>(null);

  const [synthesizingVoice, setSynthesizingVoice] = useState<boolean>(false);
  
  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  
  // Recording state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const timerIntervalRef = useRef<any>(null);

  // Prompt state
  const [promptText, setPromptText] = useState<string>(PRESET_PROMPTS[0]);

  // Max long side size (defaults to 720)
  const [maxSideSize, setMaxSideSize] = useState<number>(720);

  // Compute Node Instance Type ('default' = Standard 24GB VRAM, 'plus' = Pro 48GB VRAM)
  const [instanceType, setInstanceType] = useState<'default' | 'plus'>('default');

  // Current generation status
  const [activeTaskId, setActiveTaskId] = useState<string | null>(() => {
    return localStorage.getItem("seven_avatar_active_task_id");
  });
  const [activeTaskStatus, setActiveTaskStatus] = useState<'QUEUED' | 'RUNNING' | 'SUCCESS' | 'FAILED' | null>(null);
  const [activeTaskError, setActiveTaskError] = useState<string | null>(null);
  const [activeTaskVideoUrl, setActiveTaskVideoUrl] = useState<string | null>(null);
  const [generationLoading, setGenerationLoading] = useState<boolean>(false);
  const [knowledgeLoading, setKnowledgeLoading] = useState<boolean>(false);
  const [pollingProgress, setPollingProgress] = useState<number>(0); // Mock/estimated ComfyUI step progress

  // Knowledge Video Generation state
  const [knowledgeTask, setKnowledgeTask] = useState<{
    status: 'idle' | 'submitting' | 'running' | 'success' | 'failed' | 'queued' | 'style_review' | 'completed';
    taskId?: string;
    progress?: number;
    message?: string;
    previewVideoUrl?: string;
    finalVideoUrl?: string;
    captionsUrl?: string;
    srtUrl?: string;
    storyboardUrl?: string;
    error?: string;
    outputs?: any;
    [key: string]: any;
  }>({
    status: 'idle'
  });

  // Knowledge Video Generation tasks mapped by parent video taskId
  const [knowledgeTasks, setKnowledgeTasks] = useState<Record<string, {
    status: 'idle' | 'submitting' | 'running' | 'success' | 'failed' | 'queued' | 'style_review' | 'completed';
    taskId?: string;
    progress?: number;
    message?: string;
    previewVideoUrl?: string;
    finalVideoUrl?: string;
    captionsUrl?: string;
    srtUrl?: string;
    storyboardUrl?: string;
    error?: string;
    outputs?: any;
    [key: string]: any;
  }>>(() => {
    const saved = localStorage.getItem("seven_avatar_knowledge_tasks");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Failed to parse saved knowledge tasks:", e);
      }
    }
    return {};
  });

  const [workbenchCurrentTime, setWorkbenchCurrentTime] = useState<number>(0);
  const [workbenchDuration, setWorkbenchDuration] = useState<number>(0);
  const [workbenchPlan, setWorkbenchPlan] = useState<any>(null);
  const [workbenchPlanLoading, setWorkbenchPlanLoading] = useState<boolean>(false);
  const workbenchVideoRef = useRef<HTMLVideoElement | null>(null);
  const [workbenchIsPlaying, setWorkbenchIsPlaying] = useState<boolean>(true);
  const [previewKTaskId, setPreviewKTaskId] = useState<string | null>(null);
  const [selectedKnowledgeTask, setSelectedKnowledgeTask] = useState<any | null>(null);
  const [isKMonitorCleared, setIsKMonitorCleared] = useState<boolean>(false);

  // Helper function to resolve the correct video URL according to required priority fallback order
  const resolveKnowledgeVideoUrl = (task: any): string => {
    if (!task) return "";
    const kTask = task.knowledgeVideo || task;
    const url = getKnowledgeVideoUrl(kTask, task);
    return url || "";
  };

  // Design specs states
  const [specs, setSpecs] = useState<any[]>([]);
  const [selectedSpecId, setSelectedSpecId] = useState<string>("knowledge_speech_v1");
  const [styleSpecMarkdown, setStyleSpecMarkdown] = useState<string>("");
  const [knowledgeResolution, setKnowledgeResolution] = useState<'420p' | '1920P' | '2K' | '4K'>('420p');
  const [selectedCategory, setSelectedCategory] = useState<'landscape' | 'portrait'>('landscape');
  const [requireStyleReview, setRequireStyleReview] = useState<boolean>(false);
  const [stylePreviewImageCount, setStylePreviewImageCount] = useState<number>(3);
  const [confirmingStyle, setConfirmingStyle] = useState<boolean>(false);

  // Custom video upload states
  const [videoSourceType, setVideoSourceType] = useState<'avatar' | 'upload'>(() => {
    return (localStorage.getItem("seven_avatar_knowledge_video_source_type") as 'avatar' | 'upload') || 'avatar';
  });
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(() => {
    return localStorage.getItem("seven_avatar_knowledge_uploaded_video_url");
  });
  const [uploadedVideoFilename, setUploadedVideoFilename] = useState<string | null>(() => {
    return localStorage.getItem("seven_avatar_knowledge_uploaded_video_filename");
  });
  const [uploadedSrtUrl, setUploadedSrtUrl] = useState<string | null>(() => {
    return localStorage.getItem("seven_avatar_knowledge_uploaded_srt_url");
  });
  const [uploadedSrtFilename, setUploadedSrtFilename] = useState<string | null>(() => {
    return localStorage.getItem("seven_avatar_knowledge_uploaded_srt_filename");
  });
  const [uploadedSrtCaptions, setUploadedSrtCaptionsState] = useState<any[] | null>(() => {
    const saved = localStorage.getItem("seven_avatar_knowledge_uploaded_srt_captions");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Failed to parse saved uploaded SRT captions:", e);
      }
    }
    return null;
  });
  const uploadedSrtCaptionsRef = useRef<any[] | null>(null);
  const setUploadedSrtCaptions = (val: any[] | null) => {
    setUploadedSrtCaptionsState(val);
    uploadedSrtCaptionsRef.current = val;
    if (val) {
      localStorage.setItem("seven_avatar_knowledge_uploaded_srt_captions", JSON.stringify(val));
    } else {
      localStorage.removeItem("seven_avatar_knowledge_uploaded_srt_captions");
    }
  };

  useEffect(() => {
    uploadedSrtCaptionsRef.current = uploadedSrtCaptions;
  }, [uploadedSrtCaptions]);

  const [isTranscribingUploadedVideo, setIsTranscribingUploadedVideoState] = useState<boolean>(false);
  const isTranscribingUploadedVideoRef = useRef<boolean>(false);
  const setIsTranscribingUploadedVideo = (val: boolean) => {
    setIsTranscribingUploadedVideoState(val);
    isTranscribingUploadedVideoRef.current = val;
  };

  const [uploadedVideoTranscriptionError, setUploadedVideoTranscriptionErrorState] = useState<string>('');
  const uploadedVideoTranscriptionErrorRef = useRef<string>('');
  const setUploadedVideoTranscriptionError = (val: string) => {
    setUploadedVideoTranscriptionErrorState(val);
    uploadedVideoTranscriptionErrorRef.current = val;
  };

  const [transcriptionStatus, setTranscriptionStatus] = useState<{ available: boolean; status: string } | null>(null);
  const [isInstallingTranscription, setIsInstallingTranscription] = useState<boolean>(false);

  const fetchTranscriptionStatus = async () => {
    try {
      const res = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/transcription/status`);
      if (res.ok) {
        const data = await res.json();
        setTranscriptionStatus({
          available: data.available,
          status: data.status || (data.available ? "installed" : "not_installed")
        });
      }
    } catch (err) {
      console.error("Failed to check transcription status:", err);
    }
  };

  const handleInstallTranscription = async () => {
    setIsInstallingTranscription(true);
    try {
      showToast("正在一键修复音频文案识别组件...");
      const res = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/transcription/install`, {
        method: "POST"
      });
      if (res.ok) {
        showToast("✅ 音频文案识别组件修复成功！");
        await fetchTranscriptionStatus();
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(`❌ 修复失败: ${data.error || "服务器返回错误"}`);
      }
    } catch (err: any) {
      showToast(`❌ 修复失败: ${err.message || err}`);
    } finally {
      setIsInstallingTranscription(false);
    }
  };

  useEffect(() => {
    fetchTranscriptionStatus();
  }, []);

  const [isMediaUploading, setIsMediaUploading] = useState<boolean>(false);

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(reader.result as string);
      };
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(file);
    });
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsMediaUploading(true);
    try {
      const base64 = await fileToBase64(file);
      const res = await fetch("/api/upload-media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64, filename: file.name })
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      const data = await res.json();
      setUploadedVideoUrl(data.url);
      setUploadedVideoFilename(file.name);
      showToast("✅ 视频上传并保存成功！");
      // Start auto transcribing video content immediately after upload completes
      startTranscribingUploadedVideo(data.url);
    } catch (err: any) {
      console.error(err);
      showToast(`❌ 视频上传失败: ${err.message || err}`);
    } finally {
      setIsMediaUploading(false);
    }
  };

  const handleSrtUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = parseSRT(text);
        if (parsed.length === 0) {
          showToast("⚠️ 未能解析出有效的字幕。请确保字幕格式为标准的 SRT 格式。");
          return;
        }
        setUploadedSrtCaptions(parsed);
        setUploadedSrtFilename(file.name);
        setUploadedSrtUrl("uploaded-local-srt");
        showToast(`✅ 字幕解析成功！共加载了 ${parsed.length} 条字幕。`);
      } catch (err: any) {
        showToast(`❌ 字幕解析失败: ${err.message || err}`);
      }
    };
    reader.readAsText(file);
  };

  const parseSRT = (srtText: string): { text: string; startMs: number; endMs: number }[] => {
    const parts = srtText.trim().split(/\r?\n\r?\n/);
    const captions: { text: string; startMs: number; endMs: number }[] = [];

    for (const part of parts) {
      const lines = part.split(/\r?\n/);
      if (lines.length >= 2) {
        const timeLineIndex = lines.findIndex(l => l.includes("-->"));
        if (timeLineIndex !== -1) {
          const timeLine = lines[timeLineIndex];
          const textLines = lines.slice(timeLineIndex + 1);
          const text = textLines.join(" ").trim();
          
          const [startStr, endStr] = timeLine.split("-->").map(s => s.trim());
          const startMs = parseSRTTimeToMs(startStr);
          const endMs = parseSRTTimeToMs(endStr);
          
          if (text && !isNaN(startMs) && !isNaN(endMs)) {
            captions.push({ text, startMs, endMs });
          }
        }
      }
    }
    return captions;
  };

  const parseSRTTimeToMs = (timeStr: string): number => {
    const regex = /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/;
    const match = timeStr.match(regex);
    if (!match) return 0;
    const hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    const seconds = parseInt(match[3], 10);
    const ms = parseInt(match[4], 10);
    return hours * 3600000 + minutes * 60000 + seconds * 1000 + ms;
  };

  const formatMsToSRTTime = (ms: number): string => {
    const hours = Math.floor(ms / 3600000);
    const minutes = Math.floor((ms % 3600000) / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    const milliseconds = Math.floor(ms % 1000);

    const pad = (num: number, size: number) => {
      let s = num + "";
      while (s.length < size) s = "0" + s;
      return s;
    };

    return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)},${pad(milliseconds, 3)}`;
  };

  const captionsToSRT = (captions: any[]): string => {
    return captions.map((cap, i) => {
      const index = i + 1;
      const start = formatMsToSRTTime(cap.startMs || 0);
      const end = formatMsToSRTTime(cap.endMs || 0);
      const text = cap.text || "";
      return `${index}\n${start} --> ${end}\n${text}`;
    }).join("\n\n") + "\n";
  };

  const cleanAndTranslateTimelineEvent = (evt: any) => {
    if (!evt) return null;
    
    let title = evt.title || "";
    let message = evt.message || "";
    let detail = evt.detail || "";
    
    const containsTechTranscription = (str: string) => {
      const lower = str.toLowerCase();
      return lower.includes('transcription') || lower.includes('transcribe') || lower.includes('asr');
    };

    if (containsTechTranscription(title) || containsTechTranscription(message) || containsTechTranscription(detail)) {
      const hasChinese = (str: string) => /[\u4e00-\u9fa5]/.test(str);
      
      if (!hasChinese(title) && !hasChinese(message)) {
        const lowerT = title.toLowerCase();
        if (lowerT.includes('done') || lowerT.includes('finish') || lowerT.includes('completed') || lowerT.includes('success')) {
          title = "音频文案已识别";
          message = "音频文案识别已完成";
        } else {
          title = "正在识别音频文案";
          message = "正在分析视频音轨并提取文案...";
        }
        detail = "";
      } else {
        const cleanTechWords = (str: string) => {
          return str
            .replace(/transcription_done/gi, "音频文案已识别")
            .replace(/transcription/gi, "音频文案识别")
            .replace(/transcribe/gi, "识别音频")
            .replace(/asr/gi, "音频识别")
            .replace(/[a-zA-Z0-9_-]+\.py/gi, "")
            .replace(/http[s]?:\/\/[^\s]+/gi, "")
            .trim();
        };
        title = cleanTechWords(title);
        message = cleanTechWords(message);
        detail = cleanTechWords(detail);
      }
    }

    title = title.replace(/后端合成流程/g, "视频制作流程").replace(/后端合成/g, "视频制作");
    message = message.replace(/后端合成流程/g, "视频制作流程").replace(/后端合成/g, "视频制作");
    detail = detail.replace(/后端合成流程/g, "视频制作流程").replace(/后端合成/g, "视频制作");

    const isTechnical = (val: string) => {
      if (!val) return false;
      const lower = val.toLowerCase();
      
      const hasChinese = /[\u4e00-\u9fa5]/.test(val);
      if (hasChinese) {
        return false;
      }
      
      if (lower.includes('http://') || lower.includes('https://') || lower.includes('/') || lower.includes('.com') || lower.includes('.cn') || lower.includes('.net') || lower.includes('.org')) return true;
      
      const uuidRegex = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
      if (uuidRegex.test(val)) return true;
      
      const technicalKeywords = [
        'cancel_requested', 'canceled', 'failed', 'taskid', 'eventsurl', 'events_url', 'api', 'http', 'localhost',
        'url', 'model', 'guidance', 'engine', 'payload', 'schema', 'backend', 'renderprofile', 'style_review',
        'remotion', 'github', 'whisper', 'python', 'docker', 'pm2', 'bash', 'sh'
      ];
      for (const kw of technicalKeywords) {
        if (lower.includes(kw)) {
          return true;
        }
      }
      
      const hasOnlyEnglishAndSymbols = /^[a-zA-Z0-9\s_.\-/:?=&%#+]*$/.test(val);
      if (hasOnlyEnglishAndSymbols && val.trim().length > 0) {
        return true;
      }
      
      return false;
    };

    if (isTechnical(title)) title = "";
    if (isTechnical(message)) message = "";
    if (isTechnical(detail)) detail = "";

    if (!title && !message) return null;

    return { title, message, detail };
  };

  const startTranscribingUploadedVideo = async (url: string) => {
    setIsTranscribingUploadedVideo(true);
    setUploadedVideoTranscriptionError("");
    try {
      showToast("🎙️ 正在自动生成视频字幕与时间轴...");
      const analyzeRes = await fetch("/api/knowledge-video/analyze-v2", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ videoUrl: url })
      });

      if (!analyzeRes.ok) {
        const errData = await analyzeRes.json().catch(() => ({}));
        throw new Error(errData.error || "音频文案识别失败，请重新上传或稍后重试");
      }

      const analyzedJson = await analyzeRes.json();
      if (analyzedJson && analyzedJson.captions && analyzedJson.captions.length > 0) {
        setUploadedSrtCaptions(analyzedJson.captions);
        setUploadedSrtFilename("自动识别字幕.srt");
        setUploadedSrtUrl("uploaded-local-srt");
        showToast("🎙️ 视频字幕自动识别并加载完成！");
      } else {
        throw new Error("未能识别出有效的音频字幕。");
      }
    } catch (err: any) {
      console.error("Auto transcription failed:", err);
      const errMsg = "音频文案识别失败，请重新上传或稍后重试";
      setUploadedVideoTranscriptionError(errMsg);
      showToast(`❌ ${errMsg}`);
    } finally {
      setIsTranscribingUploadedVideo(false);
    }
  };

  const createHistoryTaskForUploadedVideo = (url: string, filename: string): string => {
    const customTaskId = "uploaded_" + Date.now();
    const newTask: HistoryTask = {
      taskId: customTaskId,
      avatarName: filename || "自定义上传视频",
      avatarUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=120&auto=format&fit=crop&q=60",
      mode: 'audio',
      prompt: "本地上传视频生成知识讲解版",
      status: 'SUCCESS',
      progress: 100,
      videoUrl: url,
      createdAt: new Date().toLocaleString(),
    };
    const updatedHistory = [newTask, ...historyTasks];
    saveHistory(updatedHistory);
    return customTaskId;
  };

  const handleCategoryChange = (category: 'landscape' | 'portrait') => {
    setSelectedCategory(category);
    const filtered = specs.filter(s => {
      const cat = s.category || 'landscape';
      return cat === category;
    });
    if (filtered.length > 0) {
      const target = filtered[0];
      setSelectedSpecId(target.id);
      setStyleSpecMarkdown(target.markdown || "");
    }
  };

  const activeEventSourceRef = useRef<EventSource | null>(null);
  const activePollIntervalRef = useRef<any>(null);
  const canceledTasksRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return () => {
      if (activeEventSourceRef.current) {
        activeEventSourceRef.current.close();
      }
      if (activePollIntervalRef.current) {
        clearInterval(activePollIntervalRef.current);
      }
    };
  }, []);

  const getRunningTaskId = (): string | null => {
    if (selectedKnowledgeTask) {
      const liveSelectedTask = historyTasks.find(t => t.taskId === selectedKnowledgeTask.taskId) || selectedKnowledgeTask;
      const liveKTask = getCanonicalKTask(liveSelectedTask);
      const kVideoStatus = (liveSelectedTask?.knowledgeVideo?.status || '').toLowerCase();
      const kTaskStatus = (liveKTask?.status || '').toLowerCase();

      const isRunningK = ['queued', 'running', 'submitting', 'style_review'].includes(kVideoStatus) || 
                         ['queued', 'running', 'submitting', 'style_review'].includes(kTaskStatus);
      if (isRunningK) {
        return liveSelectedTask.taskId;
      }
    }
    return null;
  };

  const handleTaskCanceled = (taskId: string, aiMsgId?: string, backendTaskData?: any) => {
    if (activeEventSourceRef.current) {
      activeEventSourceRef.current.close();
      activeEventSourceRef.current = null;
    }
    if (activePollIntervalRef.current) {
      clearInterval(activePollIntervalRef.current);
      activePollIntervalRef.current = null;
    }

    const rawStatus = (backendTaskData?.status || 'canceled').toLowerCase();
    let displayMsg = '已关闭当前执行';
    let isCanceled = true;
    let targetStatus: 'failed' | 'success' = 'failed';

    if (rawStatus === 'failed') {
      displayMsg = '生成失败';
      isCanceled = false;
      targetStatus = 'failed';
    } else if (rawStatus === 'success' || rawStatus === 'completed') {
      displayMsg = '生成完成';
      isCanceled = false;
      targetStatus = 'success';
    } else {
      displayMsg = '已关闭当前执行';
      isCanceled = true;
      targetStatus = 'failed';
    }

    if (isCanceled) {
      canceledTasksRef.current.add(taskId);
    }

    let events = backendTaskData?.events || [];
    const hasCancelEvent = events.some((e: any) => 
      (e.title && (e.title.includes('取消') || e.title.toLowerCase().includes('cancel'))) ||
      (e.message && (e.message.includes('取消') || e.message.toLowerCase().includes('cancel')))
    );

    if (isCanceled && !hasCancelEvent) {
      events = [
        ...events,
        {
          title: "收到关闭指令",
          message: "用户已手动请求中止合成任务",
          detail: "cancel_requested"
        },
        {
          title: "任务执行已关闭",
          message: "视频制作流程已成功中止",
          detail: "canceled"
        }
      ];
    }

    const fields = {
      status: targetStatus,
      isCanceled: isCanceled,
      message: displayMsg,
      progress: backendTaskData?.progress || 0,
      events,
      outputs: backendTaskData?.outputs || {},
      previewVideoUrl: backendTaskData?.outputs?.previewVideoUrl || backendTaskData?.previewVideoUrl,
      finalVideoUrl: backendTaskData?.outputs?.finalVideoUrl || backendTaskData?.finalVideoUrl,
      srtUrl: backendTaskData?.outputs?.srtUrl || backendTaskData?.srtUrl,
      workbenchUrl: backendTaskData?.outputs?.workbenchUrl || backendTaskData?.workbenchUrl || backendTaskData?.outputs?.url || backendTaskData?.url
    };

    setKnowledgeTasks(prev => {
      const updated = { ...prev };
      const currentTask = updated[activeTaskId || 'current'] || {};
      updated[activeTaskId || 'current'] = {
        ...currentTask,
        ...fields
      };
      if (taskId) {
        const tTask = updated[taskId] || {};
        updated[taskId] = {
          ...tTask,
          ...fields
        };
      }
      return updated;
    });

    setKnowledgeTask(prev => ({
      ...prev,
      ...fields
    }));

    if (activeTaskId) {
      updateHistoryTaskKnowledgeVideo(activeTaskId, fields);
    }

    setChatMessages(prev => prev.map(m => {
      if (m.taskId === taskId) {
        return {
          ...m,
          text: displayMsg,
          isPending: false,
          pendingText: undefined,
          events: events
        };
      }
      if (aiMsgId && m.id === aiMsgId) {
        return {
          ...m,
          text: displayMsg,
          isPending: false,
          pendingText: undefined,
          events: events,
          taskId: taskId
        };
      }
      return m;
    }));
  };

  useEffect(() => {
    const fetchSpecs = async () => {
      try {
        let data;
        const proxyRes = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/specs`);
        if (proxyRes.ok) {
          data = await proxyRes.json();
        }

        if (data) {
          let specList: any[] = [];
          
          // Unpack 'specs' if it resides inside data under a 'specs' key
          let rawSpecs = data;
          if (data && typeof data === 'object' && !Array.isArray(data) && 'specs' in data) {
            rawSpecs = data.specs;
          }
          
          if (Array.isArray(rawSpecs)) {
            specList = rawSpecs;
          } else if (rawSpecs && typeof rawSpecs === 'object') {
            specList = Object.entries(rawSpecs).map(([id, val]: [string, any]) => {
              if (typeof val === 'string') {
                return { id, name: id, markdown: val, category: 'landscape' };
              }
              return { 
                id, 
                name: val.name || id, 
                markdown: val.markdown || "", 
                category: val.category || 'landscape' 
              };
            });
          }
          
          // Filter out any key/object named defaultSpecId, specs, styleSpecId, etc.
          specList = specList.filter(
            (item) =>
              item &&
              item.id &&
              item.id !== "defaultSpecId" &&
              item.id !== "specs" &&
              item.id !== "styleSpecId" &&
              item.id !== "styleSpecMarkdown"
          );
          
          setSpecs(specList);

          // Update styleSpecMarkdown and category if selectedSpecId is present
          const currentSpec = specList.find(s => s.id === "knowledge_speech_v1") || specList[0];
          if (currentSpec) {
            setSelectedSpecId(currentSpec.id);
            setStyleSpecMarkdown(currentSpec.markdown || "");
            const specCat = currentSpec.category || "landscape";
            setSelectedCategory(specCat === "portrait" ? "portrait" : "landscape");
          }
        }
      } catch (err) {
        console.error("Failed to load design specs:", err);
      }
    };

    fetchSpecs();
  }, []);

  // History states
  const [historyTasks, setHistoryTasks] = useState<HistoryTask[]>([]);
  const [voiceCloneTasks, setVoiceCloneTasks] = useState<VoiceCloneTask[]>([]);

  // Audio Playback states for Voice Cloning tasks
  const [playingTaskId, setPlayingTaskId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Local Presets State
  const [localPresets, setLocalPresets] = useState<VoicePreset[]>([]);
  const [namingPresetType, setNamingPresetType] = useState<'clone' | 'emotion' | null>(null);
  const [presetCustomName, setPresetCustomName] = useState<string>('');
  const [isPresetLibraryOpen, setIsPresetLibraryOpen] = useState(false);
  const [presetLibraryTarget, setPresetLibraryTarget] = useState<'clone' | 'emotion' | null>(null);
  const [presetLibrarySearch, setPresetLibrarySearch] = useState('');
  const [presetLibraryTab, setPresetLibraryTab] = useState<'all' | 'clone' | 'emotion'>('all');

  useEffect(() => {
    getLocalPresets().then(data => {
      setLocalPresets(data || []);
    });
  }, []);

  function getLatestKnowledgeVideo() {
    if (!historyTasks) return null;
    const found = [...historyTasks].reverse().find(t => 
      t.knowledgeVideo && 
      t.knowledgeVideo.status === 'success' && 
      (t.knowledgeVideo.previewVideoUrl || t.knowledgeVideo.finalVideoUrl || (t.knowledgeVideo.outputs && (t.knowledgeVideo.outputs.previewVideoUrl || t.knowledgeVideo.outputs.finalVideoUrl)))
    );
    return found ? found.knowledgeVideo : null;
  }

  const findMatchingHistoryTask = (tasks: HistoryTask[], pollData: any, currentParentId: string): HistoryTask | undefined => {
    // 1. Try matching with sourceTaskId
    if (pollData.sourceTaskId) {
      const found = tasks.find(t => t.taskId === pollData.sourceTaskId);
      if (found) return found;
    }
    // 2. Try matching with currentParentId (the task we used to trigger the poll)
    if (currentParentId) {
      const found = tasks.find(t => t.taskId === currentParentId);
      if (found) return found;
    }
    // 3. Try matching by createdAt/timestamp close time (within 5 minutes, i.e., 300,000 ms)
    if (pollData.createdAt || pollData.timestamp) {
      const pollTime = new Date(pollData.createdAt || pollData.timestamp).getTime();
      if (!isNaN(pollTime)) {
        // Find the task with the closest createdAt time
        let closestTask: HistoryTask | undefined = undefined;
        let minDiff = Infinity;
        for (const t of tasks) {
          const taskTime = new Date(t.createdAt).getTime();
          if (!isNaN(taskTime)) {
            const diff = Math.abs(taskTime - pollTime);
            if (diff < minDiff && diff < 5 * 60 * 1000) { // within 5 minutes
              minDiff = diff;
              closestTask = t;
            }
          }
        }
        if (closestTask) return closestTask;
      }
    }
    return undefined;
  };

  const getCanonicalKTask = (task: HistoryTask): any => {
    if (!task) return { status: 'idle' };

    const parentKVideo = task.knowledgeVideo;
    const cachedKTask = knowledgeTasks[task.taskId];

    const parentVideoCompleted = task.status === 'SUCCESS' && !!(task.videoUrl || task.outputUrl || task.fileUrl);

    // Rule 5: If task lacks taskId, it cannot be failed or running on backend. Force state to idle or waiting_avatar
    const normalizeStateForNoTaskId = (kVideo: any) => {
      if (!kVideo) return { status: 'idle' };
      const hasTaskId = !!(kVideo.taskId || kVideo.backendTaskId);
      
      let cleanKVideo = { ...kVideo };
      // If the URLs stored inside are actually avatar source URLs, we must clean them!
      if (isAvatarSourceVideo(cleanKVideo.previewVideoUrl, task) || 
          isAvatarSourceVideo(cleanKVideo.finalVideoUrl, task) || 
          isAvatarSourceVideo(cleanKVideo.videoUrl, task)) {
        cleanKVideo.previewVideoUrl = undefined;
        cleanKVideo.finalVideoUrl = undefined;
        cleanKVideo.videoUrl = undefined;
      }
      if (cleanKVideo.outputs) {
        if (isAvatarSourceVideo(cleanKVideo.outputs.previewVideoUrl, task) || 
            isAvatarSourceVideo(cleanKVideo.outputs.finalVideoUrl, task) || 
            isAvatarSourceVideo(cleanKVideo.outputs.videoUrl, task)) {
          cleanKVideo.outputs = undefined;
        }
      }

      const kVideoUrl = getKnowledgeVideoUrl(cleanKVideo, task);
      const hasVideoUrl = !!kVideoUrl;

      if (!hasTaskId && !hasVideoUrl) {
        if (cleanKVideo.status === 'submitting' || cleanKVideo.status === 'failed') {
          return cleanKVideo;
        }
        // If it shows failed/submitting/running etc but has no taskId, it is not actually started
        return {
          ...cleanKVideo,
          status: 'idle',
          error: undefined,
          message: undefined
        };
      }
      return cleanKVideo;
    };

    // Rule 6 recovery check helper: if task shows failed but lacks taskId or real backend error, and parent video succeeded, recover to idle
    const shouldRecover = (kVideo: any) => {
      if (!kVideo) return false;
      if (kVideo.status === 'failed' || kVideo.status === 'error') {
        const hasRealTaskId = !!(kVideo.taskId || kVideo.backendTaskId);
        const hasRealError = !!(kVideo.error || kVideo.message);
        if (hasRealError) {
          return false;
        }
        if (hasRealTaskId) {
          return false;
        }
        return parentVideoCompleted;
      }
      return false;
    };

    const isFinished = (kVideo: any) => {
      if (!kVideo) return false;
      const statusStr = (kVideo.status || '').toLowerCase().trim();
      const hasTaskId = !!(kVideo.taskId || kVideo.backendTaskId);
      if (!(statusStr === 'success' || statusStr === 'completed') || !hasTaskId) {
        return false;
      }
      const kVideoUrl = getKnowledgeVideoUrl(kVideo, task);
      return !!kVideoUrl;
    };

    // 1. Check parentKVideo first as the sole source of truth
    if (parentKVideo) {
      const normalizedKVideo = normalizeStateForNoTaskId(parentKVideo);
      if (shouldRecover(normalizedKVideo)) {
        return { status: 'idle' };
      }
      if (isFinished(normalizedKVideo)) {
        const normalized = { ...normalizedKVideo };
        normalized.status = 'completed';
        normalized.progress = 100;
        return normalized;
      }
      return normalizedKVideo;
    }

    // 2. Check cachedKTask next
    if (cachedKTask) {
      const normalizedKVideo = normalizeStateForNoTaskId(cachedKTask);
      if (shouldRecover(normalizedKVideo)) {
        return { status: 'idle' };
      }
      if (isFinished(normalizedKVideo)) {
        const normalized = { ...normalizedKVideo };
        normalized.status = 'completed';
        normalized.progress = 100;
        return normalized;
      }
      return normalizedKVideo;
    }

    return { status: 'idle' };
  };

  const getScriptFromCaptions = (captions: any[] | string | undefined): string => {
    if (!captions) return "";
    if (typeof captions === 'string') return captions;
    if (Array.isArray(captions)) {
      return captions
        .map(item => {
          if (!item) return "";
          if (typeof item === 'string') return item;
          if (typeof item === 'object') {
            return (item.text || item.content || "").trim();
          }
          return "";
        })
        .filter(text => text.length > 0)
        .join("\n");
    }
    return "";
  };

  const getSourceScriptTextForTask = (task: HistoryTask | null | undefined, captions: any[] | string | undefined): string => {
    // 1. Prioritize original spoken prompt text
    if (task?.prompt && !task.prompt.startsWith("本地上传视频")) {
      return task.prompt;
    }
    // 2. Fall back to existing correct captions/subtitles text
    const captionsText = getScriptFromCaptions(captions);
    if (captionsText) {
      return captionsText;
    }
    return "";
  };

  interface ChatAttachment {
    url: string;
    name: string;
    mimeType: string;
    kind?: string;
    size?: number;
  }

  interface ChatMessage {
    id: string;
    sender: 'user' | 'assistant';
    text: string;
    time: string;
    attachments?: ChatAttachment[];
    videoUrl?: string;
    imageUrl?: string;
    isPending?: boolean;
    pendingText?: string;
    workbenchUrl?: string;
    showWorkbench?: boolean;
    isStyleReview?: boolean;
    stylePreviewImages?: string[];
    taskId?: string;
    events?: any[];
  }

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => {
    const saved = localStorage.getItem("seven_avatar_knowledge_chat_messages");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.length > 0) {
          return parsed;
        }
      } catch (e) {
        console.error("Failed to parse saved chat messages:", e);
      }
    }
    return [{
      id: 'welcome-general',
      sender: 'assistant',
      text: '请上传视频即可开始制作；图片、字幕或其他文件可作为补充素材上传。',
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    }];
  });
  const [chatInput, setChatInput] = useState<string>('');
  const [videoIsLandscape, setVideoIsLandscape] = useState<boolean>(true);

  const [stagedFiles, setStagedFiles] = useState<ChatAttachment[]>(() => {
    const saved = localStorage.getItem("seven_avatar_knowledge_staged_files");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Failed to parse saved staged files:", e);
      }
    }
    return [];
  });
  const [isUploadingFile, setIsUploadingFile] = useState<boolean>(false);
  const [lastBroughtInVideoId, setLastBroughtInVideoId] = useState<string | null>(() => {
    return localStorage.getItem("seven_avatar_last_brought_in_video_id");
  });
  const [localPermissionEnabled, setLocalPermissionEnabled] = useState<boolean>(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const lastDirectClickTimeRef = useRef<number>(0);
  const submittingKnowledgeTaskIdsRef = useRef<Set<string>>(new Set());

  const [isVoiceSidebarExpanded, setIsVoiceSidebarExpanded] = useState<boolean>(true);
  const [isHistorySidebarExpanded, setIsHistorySidebarExpanded] = useState<boolean>(true);
  const [isKnowledgeSidebarExpanded, setIsKnowledgeSidebarExpanded] = useState<boolean>(true);

  // Fetch local permissions
  useEffect(() => {
    const fetchPermissions = async () => {
      try {
        const res = await fetch(`${getKnowledgeApiBase()}/api/local-app/permissions`);
        if (res.ok) {
          const data = await res.json();
          setLocalPermissionEnabled(data.mode === "trusted-session");
        }
      } catch (err) {
        console.error("Failed to fetch permissions:", err);
      }
    };
    if (currentTab === 'knowledge') {
      fetchPermissions();
    }
  }, [currentTab]);

  const handleToggleLocalPermission = async (enabled: boolean) => {
    setLocalPermissionEnabled(enabled);
    try {
      let payload;
      if (enabled) {
        payload = {
          mode: "trusted-session",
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
      } else {
        payload = {
          mode: "off",
          enabled: false
        };
      }
      const res = await fetch(`${getKnowledgeApiBase()}/api/local-app/permissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        throw new Error(`HTTP error ${res.status}`);
      }
      showToast(enabled ? "✅ 高级本地授权已开启" : "🔒 高级本地授权已关闭");
    } catch (err: any) {
      console.error("Failed to update permissions:", err);
      showToast(`❌ 更新授权状态失败: ${err.message || err}`);
      setLocalPermissionEnabled(!enabled); // Rollback
    }
  };

  const [dangerousActions, setDangerousActions] = useState<any[]>([]);
  const [localAssistantConnected, setLocalAssistantConnected] = useState<boolean>(false);

  // Poll dangerous actions every 4 seconds
  useEffect(() => {
    if (currentTab !== 'knowledge') return;

    const poll = async () => {
      try {
        const res = await fetch(`${getKnowledgeApiBase()}/api/local-app/dangerous-actions`);
        if (res.ok) {
          const data = await res.json();
          const pending = (data.actions || []).filter((a: any) => a.status === 'pending');
          setDangerousActions(pending);
          setLocalAssistantConnected(true);
        } else {
          setLocalAssistantConnected(false);
        }
      } catch (e) {
        console.error("Failed to poll dangerous actions:", e);
        setLocalAssistantConnected(false);
      }
    };

    poll();
    const interval = setInterval(poll, 4000);
    return () => clearInterval(interval);
  }, [currentTab]);

  const getActionTypeLabel = (type: string) => {
    switch (type) {
      case 'system_command': return '系统命令';
      case 'delete_path': return '删除本地文件';
      case 'system_software_install': return '安装系统软件';
      case 'private_data_upload': return '上传本地资料';
      default: return type || '其他操作';
    }
  };

  const handleDangerousActionResolve = async (actionId: string, approve: boolean) => {
    const actionPath = `${getKnowledgeApiBase()}/api/local-app/dangerous-actions/${actionId}/${approve ? 'approve' : 'reject'}`;

    try {
      const res = await fetch(actionPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      showToast(approve ? "✅ 已确认执行该操作" : "🔒 已拒绝该操作");
      
      // Refresh list immediately
      const refreshUrl = `${getKnowledgeApiBase()}/api/local-app/dangerous-actions`;
      const refreshRes = await fetch(refreshUrl);
      if (refreshRes.ok) {
        const data = await refreshRes.json();
        const pending = (data.actions || []).filter((a: any) => a.status === 'pending');
        setDangerousActions(pending);
      }
    } catch (err: any) {
      console.error("Failed to resolve dangerous action:", err);
      showToast(`❌ 操作提交失败: ${err.message || err}`);
    }
  };

  const renderDangerousActionsModal = () => {
    if (dangerousActions.length === 0) return null;
    const action = dangerousActions[0];
    return (
      <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200 text-left">
        <div className="bg-card dark:bg-zinc-900 border border-line rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200 relative">
          
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-orange/10 text-orange shrink-0">
              <Shield className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-ink">需要您确认的本地操作</h3>
              <p className="text-[11px] text-muted leading-relaxed mt-1">
                视频助手需要执行一次超出当前视频工作区的本地操作。请确认内容无误后再继续。
              </p>
            </div>
          </div>

          <div className="bg-paper/50 dark:bg-zinc-800/50 border border-line rounded-xl p-4 space-y-3.5 text-xs">
            <div className="flex items-start gap-2">
              <span className="text-muted font-bold w-20 shrink-0">操作类型</span>
              <span className="text-ink font-bold flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-orange animate-pulse" />
                {getActionTypeLabel(action.actionType)}
              </span>
            </div>

            <div className="flex items-start gap-2">
              <span className="text-muted font-bold w-20 shrink-0">需要原因</span>
              <span className="text-ink leading-relaxed font-sans">{action.reason}</span>
            </div>

            {action.command && (
              <div className="flex items-start gap-2">
                <span className="text-muted font-bold w-20 shrink-0">将执行的命令</span>
                <div className="flex-1 bg-black/5 dark:bg-black/40 border border-line/50 rounded-lg p-2 font-mono text-[11px] text-orange dark:text-orange/90 leading-tight break-all">
                  {action.command} {action.args && action.args.length > 0 ? action.args.join(' ') : ''}
                </div>
              </div>
            )}

            {action.target && (
              <div className="flex items-start gap-2">
                <span className="text-muted font-bold w-20 shrink-0">影响路径</span>
                <span className="text-ink font-mono text-[11px] leading-tight break-all">{action.target}</span>
              </div>
            )}

            <div className="flex items-start gap-2">
              <span className="text-muted font-bold w-20 shrink-0">创建时间</span>
              <span className="text-muted font-sans font-medium">
                {action.createdAt ? new Date(action.createdAt).toLocaleString('zh-CN', {
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit'
                }) : '-'}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line/40">
            <button
              type="button"
              onClick={() => handleDangerousActionResolve(action.id, false)}
              className="px-4 py-2 text-xs text-muted hover:text-ink hover:bg-paper dark:hover:bg-zinc-800 rounded-xl transition-all cursor-pointer font-bold border border-line"
            >
              拒绝
            </button>
            <button
              type="button"
              onClick={() => handleDangerousActionResolve(action.id, true)}
              className="px-5 py-2 text-xs bg-orange hover:bg-orange/90 text-white rounded-xl shadow-md shadow-orange/10 font-bold transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer"
            >
              确认执行
            </button>
          </div>

        </div>
      </div>
    );
  };

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages]);

  // Persist knowledge states to localStorage
  useEffect(() => {
    localStorage.setItem("seven_avatar_knowledge_chat_messages", JSON.stringify(chatMessages));
  }, [chatMessages]);

  useEffect(() => {
    localStorage.setItem("seven_avatar_knowledge_staged_files", JSON.stringify(stagedFiles));
  }, [stagedFiles]);

  useEffect(() => {
    localStorage.setItem("seven_avatar_knowledge_video_source_type", videoSourceType);
  }, [videoSourceType]);

  useEffect(() => {
    if (uploadedVideoUrl) {
      localStorage.setItem("seven_avatar_knowledge_uploaded_video_url", uploadedVideoUrl);
    } else {
      localStorage.removeItem("seven_avatar_knowledge_uploaded_video_url");
    }
  }, [uploadedVideoUrl]);

  useEffect(() => {
    if (uploadedVideoFilename) {
      localStorage.setItem("seven_avatar_knowledge_uploaded_video_filename", uploadedVideoFilename);
    } else {
      localStorage.removeItem("seven_avatar_knowledge_uploaded_video_filename");
    }
  }, [uploadedVideoFilename]);

  useEffect(() => {
    if (uploadedSrtUrl) {
      localStorage.setItem("seven_avatar_knowledge_uploaded_srt_url", uploadedSrtUrl);
    } else {
      localStorage.removeItem("seven_avatar_knowledge_uploaded_srt_url");
    }
  }, [uploadedSrtUrl]);

  useEffect(() => {
    if (uploadedSrtFilename) {
      localStorage.setItem("seven_avatar_knowledge_uploaded_srt_filename", uploadedSrtFilename);
    } else {
      localStorage.removeItem("seven_avatar_knowledge_uploaded_srt_filename");
    }
  }, [uploadedSrtFilename]);

  useEffect(() => {
    if (uploadedSrtCaptions) {
      localStorage.setItem("seven_avatar_knowledge_uploaded_srt_captions", JSON.stringify(uploadedSrtCaptions));
    } else {
      localStorage.removeItem("seven_avatar_knowledge_uploaded_srt_captions");
    }
  }, [uploadedSrtCaptions]);

  useEffect(() => {
    localStorage.setItem("seven_avatar_knowledge_tasks", JSON.stringify(knowledgeTasks));
  }, [knowledgeTasks]);

  useEffect(() => {
    if (activeTaskId) {
      localStorage.setItem("seven_avatar_active_task_id", activeTaskId);
    } else {
      localStorage.removeItem("seven_avatar_active_task_id");
    }
  }, [activeTaskId]);

  useEffect(() => {
    if (lastBroughtInVideoId) {
      localStorage.setItem("seven_avatar_last_brought_in_video_id", lastBroughtInVideoId);
    } else {
      localStorage.removeItem("seven_avatar_last_brought_in_video_id");
    }
  }, [lastBroughtInVideoId]);

  // Sync / carry over digital human video context and history
  useEffect(() => {
    if (currentTab === 'knowledge') {
      const targetTask = activeTaskId ? historyTasks.find(t => t.taskId === activeTaskId) : null;
      const activeKTask = targetTask
        ? getCanonicalKTask(targetTask)
        : { status: 'idle' } as any;

      const activePreviewUrl = (activeKTask && (activeKTask.status === 'success' || activeKTask.status === 'completed'))
        ? getKnowledgeVideoUrl(activeKTask, targetTask)
        : null;

      const isRunning = activeKTask && (activeKTask.status === 'running' || activeKTask.status === 'submitting' || activeKTask.status === 'queued');

      if (activeTaskId) {
        if (lastBroughtInVideoId !== activeTaskId) {
          setLastBroughtInVideoId(activeTaskId);
          const welcomeMsg: ChatMessage = {
            id: 'welcome-avatar',
            sender: 'assistant',
            text: '已带入口播视频，可以发送修改要求或开始生成知识讲解版视频。',
            time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
          };

          const msgs = [welcomeMsg];
          if (activePreviewUrl) {
            msgs.push({
              id: 'welcome-history-video',
              sender: 'assistant',
              text: '这是为您生成的最新一版知识讲解版视频：',
              time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
              videoUrl: activePreviewUrl
            });
          }

          if (isRunning) {
            const runningMsgId = 'running-sync-' + activeKTask.taskId;
            msgs.push({
              id: runningMsgId,
              sender: 'assistant',
              text: `⚙️ 正在为您生成视频... (进度: ${activeKTask.progress || 0}%)`,
              time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
              isPending: true,
              pendingText: "正在视频合成..."
            });
            setChatMessages(msgs);
            pollTaskStatus(activeKTask.taskId, runningMsgId);
          } else {
            setChatMessages(msgs);
          }
        }
      } else {
        if (chatMessages.length === 0 || (chatMessages.length === 1 && chatMessages[0].id === 'welcome-avatar')) {
          setLastBroughtInVideoId(null);
          const welcomeMsg: ChatMessage = {
            id: 'welcome-general',
            sender: 'assistant',
            text: '请上传视频即可开始制作；图片、字幕或其他文件可作为补充素材上传。',
            time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
          };

          const msgs = [welcomeMsg];
          if (activePreviewUrl) {
            msgs.push({
              id: 'welcome-history-video-general',
              sender: 'assistant',
              text: '这是为您生成的最新一版知识讲解版视频：',
              time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
              videoUrl: activePreviewUrl
            });
          }

          if (isRunning) {
            const runningMsgId = 'running-sync-' + (activeKTask.taskId || 'current');
            msgs.push({
              id: runningMsgId,
              sender: 'assistant',
              text: `⚙️ 正在为您生成视频... (进度: ${activeKTask.progress || 0}%)`,
              time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
              isPending: true,
              pendingText: "正在视频合成..."
            });
            setChatMessages(msgs);
            pollTaskStatus(activeKTask.taskId || 'current', runningMsgId);
          } else {
            setChatMessages(msgs);
          }
        }
      }
    }
  }, [currentTab, activeTaskId, activeTaskVideoUrl, historyTasks, knowledgeTasks]);

  // Upload files handler
  const uploadFilesToBackend = async (files: File[]) => {
    setIsUploadingFile(true);
    try {
      const uploadPromises = files.map(async (file) => {
        const base64 = await fileToBase64(file);
        const res = await fetch("/api/upload-media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ base64, filename: file.name })
        });
        if (!res.ok) {
          throw new Error(`上传失败 (HTTP ${res.status})`);
        }
        const data = await res.json();
        return {
          name: file.name,
          url: window.location.origin + data.url,
          mimeType: file.type || 'application/octet-stream'
        };
      });

      const uploadedResults = await Promise.all(uploadPromises);
      setStagedFiles(prev => [...prev, ...uploadedResults]);
      showToast("📎 附件上传成功！");
    } catch (err: any) {
      console.error("Upload failed:", err);
      showToast(`❌ 附件上传失败: ${err.message || err}`);
    } finally {
      setIsUploadingFile(false);
    }
  };

  // Poll task status in background with EventSource / 2-second fallback
  const pollTaskStatus = (taskId: string, aiMsgId: string, eventsUrl?: string) => {
    // 1. Clean up existing EventSource or Polling Interval
    if (activeEventSourceRef.current) {
      activeEventSourceRef.current.close();
      activeEventSourceRef.current = null;
    }
    if (activePollIntervalRef.current) {
      clearInterval(activePollIntervalRef.current);
      activePollIntervalRef.current = null;
    }

    // Helper to process task data updates
    const processTaskUpdate = (taskData: any) => {
      if (canceledTasksRef.current.has(taskId) || taskData.isCanceled || taskData.status === 'canceled' || taskData.message === '已关闭当前执行') {
        handleTaskCanceled(taskId, aiMsgId);
        return true; // Finished
      }

      const status = taskData.status || 'running';
      const progress = taskData.progress || 0;
      const message = taskData.message || '正在合成';
      const outputs = taskData.outputs || {};
      const events = taskData.events || [];

      const parentTask = activeTaskId ? historyTasks.find(t => t.taskId === activeTaskId) : null;
      let cleanPreviewUrl = outputs.previewVideoUrl || taskData.previewVideoUrl;
      let cleanFinalUrl = outputs.finalVideoUrl || taskData.finalVideoUrl;

      if (isAvatarSourceVideo(cleanPreviewUrl, parentTask)) {
        cleanPreviewUrl = undefined;
      }
      if (isAvatarSourceVideo(cleanFinalUrl, parentTask)) {
        cleanFinalUrl = undefined;
      }

      const fields = {
        status,
        progress,
        message,
        taskId,
        previewVideoUrl: cleanPreviewUrl,
        finalVideoUrl: cleanFinalUrl,
        srtUrl: outputs.srtUrl || taskData.srtUrl,
        captionsUrl: outputs.captionsUrl || taskData.captionsUrl || outputs.srtUrl || taskData.srtUrl || outputs.vttUrl || taskData.vttUrl || taskData.srtUrl,
        workbenchUrl: outputs.workbenchUrl || taskData.workbenchUrl || outputs.url || taskData.url,
        outputs,
        events,
        eventsUrl: eventsUrl || taskData.eventsUrl
      };

      setKnowledgeTasks(prev => ({
        ...prev,
        [activeTaskId || 'current']: {
          ...(prev[activeTaskId || 'current'] || {}),
          ...fields
        }
      }));
      setKnowledgeTask(prev => ({
        ...prev,
        ...fields
      }));
      if (activeTaskId) {
        updateHistoryTaskKnowledgeVideo(activeTaskId, fields);
      }

      if (status === 'success' || status === 'completed') {
        if (activeEventSourceRef.current) {
          activeEventSourceRef.current.close();
          activeEventSourceRef.current = null;
        }
        if (activePollIntervalRef.current) {
          clearInterval(activePollIntervalRef.current);
          activePollIntervalRef.current = null;
        }
        const videoUrl = cleanPreviewUrl || cleanFinalUrl;
        const images = outputs.stylePreviewImages || taskData.stylePreviewImages || [];
        setChatMessages(prev => prev.map(m => m.id === aiMsgId ? {
          ...m,
          text: `✨ 视频制作完成！您可以直接预览或下载。`,
          videoUrl: videoUrl,
          imageUrl: images.length > 0 ? images[0] : undefined,
          isPending: false,
          events: events,
          workbenchUrl: outputs.workbenchUrl || taskData.workbenchUrl || outputs.url || taskData.url,
          attachments: []
        } : m));
        showToast("🎉 知识讲解版视频生成成功！");
        return true;
      } else if (status === 'style_review') {
        if (activeEventSourceRef.current) {
          activeEventSourceRef.current.close();
          activeEventSourceRef.current = null;
        }
        if (activePollIntervalRef.current) {
          clearInterval(activePollIntervalRef.current);
          activePollIntervalRef.current = null;
        }
        const images = outputs.stylePreviewImages || taskData.stylePreviewImages || outputs.stylePreviewImageUrls || taskData.stylePreviewImageUrls || [];
        setChatMessages(prev => prev.map(m => m.id === aiMsgId ? {
          ...m,
          text: `🎨 画风效果图已生成。请在下方确认风格方案以开始合成最终视频。`,
          isPending: false,
          stylePreviewImages: images,
          isStyleReview: true,
          taskId: taskId,
          events: events
        } : m));
        showToast("🎨 风格预览已生成，请在对话流中审核并确认");
        return true;
      } else if (status === 'failed') {
        if (activeEventSourceRef.current) {
          activeEventSourceRef.current.close();
          activeEventSourceRef.current = null;
        }
        if (activePollIntervalRef.current) {
          clearInterval(activePollIntervalRef.current);
          activePollIntervalRef.current = null;
        }
        setChatMessages(prev => prev.map(m => m.id === aiMsgId ? {
          ...m,
          text: `❌ 视频生成失败: ${taskData.error || message}`,
          isPending: false,
          events: events
        } : m));
        return true;
      } else {
        // Still running
        setChatMessages(prev => prev.map(m => m.id === aiMsgId ? {
          ...m,
          text: `⚙️ 正在为您生成视频... (进度: ${progress}%)`,
          isPending: true,
          pendingText: "正在视频合成...",
          taskId: taskId,
          events: events
        } : m));
        return false;
      }
    };

    // Try EventSource if eventsUrl is provided
    if (eventsUrl && typeof EventSource !== 'undefined') {
      try {
        console.log(`Connecting to EventSource: ${eventsUrl}`);
        const es = new EventSource(eventsUrl);
        activeEventSourceRef.current = es;

        es.onmessage = (event) => {
          try {
            const taskData = JSON.parse(event.data);
            const isFinished = processTaskUpdate(taskData);
            if (isFinished) {
              es.close();
              activeEventSourceRef.current = null;
            }
          } catch (err) {
            console.error("Failed to parse EventSource message:", err);
          }
        };

        es.onerror = (err) => {
          console.warn("EventSource error, falling back to 2-second polling:", err);
          es.close();
          activeEventSourceRef.current = null;
          startPollingFallback();
        };
      } catch (err) {
        console.warn("Failed to create EventSource, falling back to 2-second polling:", err);
        startPollingFallback();
      }
    } else {
      startPollingFallback();
    }

    function startPollingFallback() {
      if (activePollIntervalRef.current) {
        clearInterval(activePollIntervalRef.current);
      }

      let pollCount = 0;
      activePollIntervalRef.current = setInterval(async () => {
        if (canceledTasksRef.current.has(taskId)) {
          clearInterval(activePollIntervalRef.current);
          activePollIntervalRef.current = null;
          handleTaskCanceled(taskId, aiMsgId);
          return;
        }

        try {
          const res = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/task/${taskId}`);

          if (!res.ok) {
            pollCount++;
            if (pollCount > 30) {
              clearInterval(activePollIntervalRef.current);
              activePollIntervalRef.current = null;
              setChatMessages(prev => prev.map(m => m.id === aiMsgId ? {
                ...m,
                text: m.text + "\n\n❌ 状态查询失败过多，轮询终止。",
                isPending: false
              } : m));
            }
            return;
          }

          const pollData = await res.json();
          const isFinished = processTaskUpdate(pollData);
          if (isFinished) {
            clearInterval(activePollIntervalRef.current);
            activePollIntervalRef.current = null;
          }
        } catch (err) {
          console.error("Polling error in chat:", err);
        }
      }, 2000); // Poll every 2 seconds as requested
    }
  };

  const handleSendChatMessage = async (overrideText?: any, overrideTaskId?: string) => {
    const isOverride = typeof overrideText === 'string';
    const textToSend = (isOverride ? overrideText : chatInput).trim();
    if (!textToSend && stagedFiles.length === 0) return;

    if (!isOverride) {
      setChatInput('');
    }
    const attachmentsToSend = [...stagedFiles];
    if (!isOverride) {
      setStagedFiles([]);
    }

    const userMsgId = Math.random().toString();
    const userMsg: ChatMessage = {
      id: userMsgId,
      sender: 'user',
      text: textToSend || `发送了 ${attachmentsToSend.length} 个附件`,
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      attachments: attachmentsToSend
    };

    setChatMessages(prev => [...prev, userMsg]);

    const aiMsgId = Math.random().toString();
    const pendingAiMsg: ChatMessage = {
      id: aiMsgId,
      sender: 'assistant',
      text: '正在思考并处理您的请求...',
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      isPending: true,
      pendingText: "正在思考..."
    };
    setChatMessages(prev => [...prev, pendingAiMsg]);

    // Requirement 6: If there's a running task, POST to /guidance instead of /chat to guide it dynamically
    const runningTaskId = getRunningTaskId();
    if (runningTaskId) {
      try {
        console.log(`Dynamic Guidance: routing message to running task ${runningTaskId}`);
        const response = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/task/${runningTaskId}/guidance`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: textToSend })
        });

        if (!response.ok) {
          const errText = await response.text();
          throw new Error(errText || `发送指引失败 (HTTP ${response.status})`);
        }

        const data = await response.json();
        setChatMessages(prev => prev.map(m => m.id === aiMsgId ? {
          ...m,
          text: `💡 已收到您的新指令：“${textToSend}”，已成功发送至生成引擎并实时微调生成中。请参考下方的实时“执行动态”时间线：`,
          isPending: true,
          pendingText: "正在实时引导合成...",
          taskId: runningTaskId
        } : m));

        pollTaskStatus(runningTaskId, aiMsgId, data.eventsUrl || knowledgeTasks[runningTaskId]?.eventsUrl);
        return;
      } catch (err: any) {
        console.error("Guidance error:", err);
        setChatMessages(prev => prev.map(m => m.id === aiMsgId ? {
          ...m,
          text: `❌ 发送指引失败: ${err.message || err}`,
          isPending: false
        } : m));
        return;
      }
    }

    const targetTask = activeTaskId ? historyTasks.find(t => t.taskId === activeTaskId) : null;
    const currentKTask = targetTask
      ? getCanonicalKTask(targetTask)
      : { status: 'idle' } as any;

    const kTaskId = overrideTaskId || currentKTask?.taskId || currentKTask?.outputs?.taskId;
    const parentTaskId = targetTask?.taskId;
    const sourceTaskId = targetTask?.taskId;
    const sourceVideoUrl = activeTaskVideoUrl || targetTask?.videoUrl;
    const captionsUrl = currentKTask?.captionsUrl || currentKTask?.srtUrl || (currentKTask?.outputs?.captionsUrl || currentKTask?.outputs?.srtUrl);
    const srtUrl = currentKTask?.srtUrl || currentKTask?.captionsUrl || (currentKTask?.outputs?.srtUrl || currentKTask?.outputs?.captionsUrl);

    // Only set generate to true if user explicitly requests generation or uploads a video
    const triggerKeywords = [
      "开始生成", "生成视频", "修改画面", "调整字幕", "重新生成", "重新制作", 
      "一键生成", "合成视频", "生成成片", "合成成片", "制作视频", "生成知识版",
      "生成知识讲解版", "微调视频", "渲染视频", "合成画面", "画面微调"
    ];
    const isGenerationRequested = triggerKeywords.some(kw => textToSend.includes(kw));
    const hasVideoAttachment = attachmentsToSend.some(att => att.mimeType.startsWith('video'));
    const generate = isGenerationRequested || hasVideoAttachment;

    const sourceScriptText = getSourceScriptTextForTask(targetTask, currentKTask?.outputs?.captions || currentKTask?.captions);

    const payload: any = {
      message: textToSend,
      renderResolution: "preview_420p",
      attachments: attachmentsToSend,
      generate: kTaskId ? true : generate,
      taskId: kTaskId,
      parentTaskId: parentTaskId,
      sourceTaskId: sourceTaskId,
      sourceVideoUrl: sourceVideoUrl,
      captionsUrl: captionsUrl,
      srtUrl: srtUrl,
      sourceScriptText: sourceScriptText,
      knowledgeVideo: currentKTask
    };

    if (kTaskId) {
      payload.mode = "agent";
      payload.parentTaskId = kTaskId;
    }

    try {
      const response = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || `服务器返回错误 (HTTP ${response.status})`);
      }

      const data = await response.json();
      const reply = data.reply || '';
      const responseTaskId = data.taskId;

      const responseWorkbenchUrl = data.workbenchUrl || data.url || 
                                    (data.messages && data.messages.find((m: any) => m.type === 'workbench' || m.status === 'workbench')?.workbenchUrl) || 
                                    (data.messages && data.messages.find((m: any) => m.type === 'workbench' || m.status === 'workbench')?.url);

      const isWorkbench = data.status === 'workbench' || 
                          (data.messages && data.messages.some((m: any) => m.type === 'workbench' || m.status === 'workbench')) ||
                          !!responseWorkbenchUrl ||
                          textToSend.includes("工作台") ||
                          textToSend.includes("Remotion");

      setChatMessages(prev => prev.map(m => m.id === aiMsgId ? {
        ...m,
        text: reply || (isWorkbench ? '💻 已为您开启视频工作台：' : '已收到您的请求'),
        isPending: isWorkbench ? false : !!responseTaskId,
        pendingText: responseTaskId ? "正在视频合成..." : undefined,
        workbenchUrl: responseWorkbenchUrl,
        showWorkbench: isWorkbench,
        taskId: responseTaskId
      } : m));

      if (responseTaskId && !isWorkbench) {
        setKnowledgeTasks(prev => ({
          ...prev,
          [activeTaskId || 'current']: {
            status: 'running',
            taskId: responseTaskId,
            progress: 0,
            message: '正在拼命生成视频，请稍候...',
            eventsUrl: data.eventsUrl
          }
        }));

        pollTaskStatus(responseTaskId, aiMsgId, data.eventsUrl);
      }
    } catch (err: any) {
      console.error("Chat error:", err);
      setChatMessages(prev => prev.map(m => m.id === aiMsgId ? {
        ...m,
        text: `❌ 发生错误: ${err.message || err}`,
        isPending: false
      } : m));
    }
  };

  const handleOpenWorkbench = async (msgKTaskId?: string, msgWorkbenchUrl?: string) => {
    const targetTask = activeTaskId ? historyTasks.find(t => t.taskId === activeTaskId) : null;
    const currentKTask = targetTask
      ? getCanonicalKTask(targetTask)
      : { status: 'idle' } as any;

    const kTaskId = msgKTaskId || currentKTask?.taskId || currentKTask?.outputs?.taskId;
    const workbenchUrl = msgWorkbenchUrl || currentKTask?.workbenchUrl || currentKTask?.outputs?.workbenchUrl || currentKTask?.outputs?.url;

    if (workbenchUrl) {
      window.open(workbenchUrl, '_blank', 'noopener,noreferrer');
      showToast("💻 已打开视频工作台");
    } else {
      if (!kTaskId) {
        showToast("❌ 暂无关联的视频任务，无法调用工作台");
        return;
      }
      showToast("⚙️ 正在为您调用并打开视频工作台...");
      try {
        const parentTaskId = targetTask?.taskId;
        const sourceTaskId = targetTask?.taskId;
        const sourceVideoUrl = activeTaskVideoUrl || targetTask?.videoUrl;
        const captionsUrl = currentKTask?.captionsUrl || currentKTask?.srtUrl || (currentKTask?.outputs?.captionsUrl || currentKTask?.outputs?.srtUrl);
        const srtUrl = currentKTask?.srtUrl || currentKTask?.captionsUrl || (currentKTask?.outputs?.srtUrl || currentKTask?.outputs?.captionsUrl);

        const sourceScriptText = getSourceScriptTextForTask(targetTask, currentKTask?.outputs?.captions || currentKTask?.captions);

        const payload: any = {
          message: "调用工作台",
          renderResolution: "preview_420p",
          attachments: [],
          generate: false,
          taskId: kTaskId,
          parentTaskId: parentTaskId,
          sourceTaskId: sourceTaskId,
          sourceVideoUrl: sourceVideoUrl,
          captionsUrl: captionsUrl,
          srtUrl: srtUrl,
          sourceScriptText: sourceScriptText,
          knowledgeVideo: currentKTask
        };

        const response = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });

        if (!response.ok) {
          throw new Error(`服务器返回错误 (HTTP ${response.status})`);
        }

        const data = await response.json();
        const responseWorkbenchUrl = data.workbenchUrl || data.url || 
                                      (data.messages && data.messages.find((m: any) => m.type === 'workbench' || m.status === 'workbench')?.workbenchUrl) || 
                                      (data.messages && data.messages.find((m: any) => m.type === 'workbench' || m.status === 'workbench')?.url);

        if (responseWorkbenchUrl) {
          window.open(responseWorkbenchUrl, '_blank', 'noopener,noreferrer');
          showToast("💻 已打开视频工作台");
        } else {
          showToast("❌ 无法获取视频工作台链接，请重试");
        }
      } catch (err: any) {
        console.error("Silent open workbench failed:", err);
        showToast(`❌ 无法调用视频工作台: ${err.message || err}`);
      }
    }
  };

  const triggerFileInput = (acceptType: string) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = acceptType;
    input.multiple = true;
    input.onchange = async (e: any) => {
      const files = Array.from(e.target.files || []) as File[];
      if (files.length > 0) {
        await uploadFilesToBackend(files);
      }
    };
    input.click();
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    const filesToUpload: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          const timestamp = Date.now();
          const customFile = new File([file], `粘贴截图_${timestamp}_${i}.png`, { type: file.type });
          filesToUpload.push(customFile);
        }
      }
    }

    if (filesToUpload.length > 0) {
      e.preventDefault();
      showToast("📸 正在处理粘贴的截图...");
      await uploadFilesToBackend(filesToUpload);
    }
  };

  // Sync selected task ID on the knowledge tab to ensure correct task loading
  useEffect(() => {
    if (currentTab === 'knowledge' && videoSourceType === 'avatar' && historyTasks.length > 0) {
      let currentTask = activeTaskId ? historyTasks.find(t => t.taskId === activeTaskId) : null;
      
      const isCurrentTaskValid = currentTask && (
        (currentTask.knowledgeVideo?.status === 'success' && 
          (currentTask.knowledgeVideo?.outputs?.directorPlanUrl || currentTask.knowledgeVideo?.directorPlanUrl)
        ) || (currentTask.knowledgeVideo && currentTask.knowledgeVideo.status !== 'idle' && currentTask.knowledgeVideo.status !== 'failed')
      );

      if (!activeTaskId || !isCurrentTaskValid) {
        const bestTask = [...historyTasks].find(t => {
          const kv = t.knowledgeVideo;
          if (!kv || kv.status !== 'success') return false;
          const hasPreview = kv.previewVideoUrl || kv.finalVideoUrl || kv.outputs?.previewVideoUrl || kv.outputs?.finalVideoUrl;
          const hasPlan = kv.directorPlanUrl || kv.outputs?.directorPlanUrl;
          return !!(hasPreview && hasPlan);
        });

        if (bestTask) {
          if (activeTaskId !== bestTask.taskId) {
            setActiveTaskId(bestTask.taskId);
            if (bestTask.knowledgeVideo) {
              setKnowledgeTask(bestTask.knowledgeVideo);
            }
          }
        } else if (!activeTaskId) {
          setActiveTaskId(historyTasks[0].taskId);
          if (historyTasks[0].knowledgeVideo) {
            setKnowledgeTask(historyTasks[0].knowledgeVideo);
          }
        }
      }
    }
  }, [currentTab, activeTaskId, historyTasks, videoSourceType]);

  useEffect(() => {
    const activeHistoryTask = activeTaskId ? historyTasks.find(t => t.taskId === activeTaskId) : historyTasks[0];
    const targetTask = activeHistoryTask;
    const activeK = targetTask 
      ? getCanonicalKTask(targetTask)
      : { status: 'idle' } as any;
    const url = activeK?.outputs?.directorPlanUrl || activeK?.directorPlanUrl;
    
    if (currentTab === 'knowledge' && url) {
      let isMounted = true;
      setWorkbenchPlanLoading(true);
      fetch(url)
        .then(res => {
          if (!res.ok) throw new Error("Failed to load plan JSON");
          return res.json();
        })
        .then(data => {
          if (isMounted) {
            setWorkbenchPlan(data);
            setWorkbenchPlanLoading(false);
          }
        })
        .catch(err => {
          console.warn("Error fetching director plan JSON:", err);
          if (isMounted) {
            setWorkbenchPlanLoading(false);
          }
        });
      return () => {
        isMounted = false;
      };
    } else {
      setWorkbenchPlan(null);
    }
  }, [currentTab, knowledgeTask, knowledgeTasks, historyTasks, activeTaskId]);

  const handleSavePreset = async (type: 'clone' | 'emotion') => {
    const base64 = type === 'clone' ? cloneVoiceBase64 : emotionVoiceBase64;
    const name = type === 'clone' ? cloneVoiceFileName : emotionVoiceFileName;

    if (!base64 || !name) {
      showToast("❌ 没有可保存的音频内容");
      return;
    }

    // Default to the filename without its extension
    const defaultName = name.replace(/\.[^/.]+$/, "");
    setPresetCustomName(defaultName);
    setNamingPresetType(type);
  };

  const handleConfirmSavePreset = async () => {
    if (!namingPresetType) return;
    const type = namingPresetType;
    const trimmedName = presetCustomName.trim();
    if (!trimmedName) {
      showToast("❌ 预设名称不能为空");
      return;
    }

    const base64 = type === 'clone' ? cloneVoiceBase64 : emotionVoiceBase64;
    const size = type === 'clone' ? cloneVoiceFileSize : emotionVoiceFileSize;
    const hashId = type === 'clone' ? cloneVoiceHashId : emotionVoiceHashId;

    if (!base64) {
      showToast("❌ 没有可保存的音频内容");
      return;
    }

    const exists = localPresets.some(p => p.name === trimmedName && p.type === type);
    if (exists) {
      showToast(`⚠️ 预设 "${trimmedName}" 已存在`);
      return;
    }

    const newPreset: VoicePreset = {
      id: Math.random().toString(36).substring(2, 11),
      name: trimmedName,
      base64,
      size: size || "0.00 MB",
      hashId: hashId || (Math.random().toString(16).substring(2, 10) + ".mp3"),
      type,
      createdAt: Date.now()
    };

    try {
      await saveLocalPreset(newPreset);
      setLocalPresets(prev => [newPreset, ...prev]);
      showToast(`✨ 已成功保存本地预设："${trimmedName}"`);
      setNamingPresetType(null);
      setPresetCustomName('');
    } catch (err) {
      console.error("Save preset error:", err);
      showToast("❌ 保存预设失败，可能浏览器存储空间不足");
    }
  };

  const handleVideoUrlChange = (val: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/gi;
    const match = val.match(urlRegex);
    if (match && match[0]) {
      setVideoUrl(match[0]);
      showToast("🔗 已自动解析并提取视频网页链接！");
    } else {
      setVideoUrl(val);
    }
  };

  const handleExtractTranscript = async () => {
    if (!videoUrl.trim()) {
      showToast("❌ 请先粘贴或输入视频链接！");
      return;
    }

    setTranscribingState('downloading');
    setTranscribeError("");
    setDownloadProgress(0);
    setTranscribeProgress(0);

    // Phase 1: Animate download progress smoothly
    let downloadVal = 0;
    const downloadInterval = setInterval(() => {
      downloadVal += Math.floor(Math.random() * 15) + 5;
      if (downloadVal >= 100) {
        downloadVal = 100;
        clearInterval(downloadInterval);
        setTranscribingState('transcribing');
        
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
        
        (window as any)._avatarTranscribeInterval = transcribeInterval;
      }
      setDownloadProgress(downloadVal);
    }, 150);

    try {
      const response = await fetch("/api/transcribe-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: videoUrl.trim() }),
      });

      clearInterval(downloadInterval);
      if ((window as any)._avatarTranscribeInterval) {
        clearInterval((window as any)._avatarTranscribeInterval);
      }

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `HTTP 错误 ${response.status}`);
      }

      const data = await response.json();
      const text = data.text;

      setDownloadProgress(100);
      setTranscribingState('success');
      setScriptText(text);
      showToast("🎙️ 对标口播提取成功！已自动填入下方改词框中。");
    } catch (err: any) {
      console.error("Transcription failed in AvatarStudio:", err);
      clearInterval(downloadInterval);
      if ((window as any)._avatarTranscribeInterval) {
        clearInterval((window as any)._avatarTranscribeInterval);
      }
      setTranscribingState('error');
      setTranscribeError(err.message || "提取失败。由于视频防盗链或链接失效，请确认链接可直接访问。");
      showToast("❌ 提取文案失败");
    }
  };

  const handleSelectPreset = (preset: VoicePreset) => {
    if (preset.type === 'clone') {
      setCloneVoiceBase64(preset.base64);
      setCloneVoiceFileName(preset.name);
      setCloneVoiceFileSize(preset.size);
      setCloneVoiceHashId(preset.hashId);
      showToast(`🎙️ 已载入克隆音色预设："${preset.name}"`);
    } else {
      setEmotionVoiceBase64(preset.base64);
      setEmotionVoiceFileName(preset.name);
      setEmotionVoiceFileSize(preset.size);
      setEmotionVoiceHashId(preset.hashId);
      showToast(`🎙️ 已载入情绪参考预设："${preset.name}"`);
    }
  };

  const handleDeletePreset = async (id: string, name: string, e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent choosing when clicking delete
    try {
      await deleteLocalPreset(id);
      setLocalPresets(prev => prev.filter(p => p.id !== id));
      showToast(`🗑️ 已删除本地预设："${name}"`);
    } catch (err) {
      console.error("Delete preset error:", err);
      showToast("❌ 删除预设失败");
    }
  };

  // Helper to play/pause voice tasks
  const handlePlayPause = (audioUrlOrBase64: string, taskId: string) => {
    if (playingTaskId === taskId) {
      if (audioRef.current) {
        if (isPlaying) {
          audioRef.current.pause();
          setIsPlaying(false);
        } else {
          audioRef.current.play().catch(e => console.log("Play failed:", e));
          setIsPlaying(true);
        }
      }
    } else {
      // Stop currently playing audio if any
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }

      const audioObj = new Audio(audioUrlOrBase64);
      audioRef.current = audioObj;
      setPlayingTaskId(taskId);
      setIsPlaying(true);

      audioObj.addEventListener('ended', () => {
        setPlayingTaskId(null);
        setIsPlaying(false);
      });

      audioObj.play().catch(e => {
        console.log("Play failed:", e);
        setPlayingTaskId(null);
        setIsPlaying(false);
      });
    }
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  // Local persistence for history log and voice clone tasks
  useEffect(() => {
    let saved = localStorage.getItem("seven_avatar_tasks_history");
    if (!saved) {
      saved = localStorage.getItem("runninghub_avatar_tasks_v2");
    }
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as HistoryTask[];
        
        const calibratedParsed = parsed.map(task => {
          if (task.knowledgeVideo) {
            const kVideo = task.knowledgeVideo;
            const statusStr = (kVideo.status || '').toLowerCase().trim();
            const hasTaskId = !!(kVideo.taskId || kVideo.backendTaskId);
            const isCompletedStatus = statusStr === 'success' || statusStr === 'completed';
            
            // Check if active video URL is from avatar source
            const activeUrl = kVideo.previewVideoUrl || kVideo.finalVideoUrl || kVideo.videoUrl || (kVideo.outputs && (kVideo.outputs.previewVideoUrl || kVideo.outputs.finalVideoUrl || kVideo.outputs.videoUrl));
            const hasAvatarSource = isAvatarSourceVideo(activeUrl, task);

            if (isCompletedStatus && (!hasTaskId || hasAvatarSource)) {
              // Auto downgrade to idle state and clear wrong video URLs
              return {
                ...task,
                knowledgeVideo: {
                  status: 'idle' as const,
                  progress: 0,
                  previewVideoUrl: undefined,
                  finalVideoUrl: undefined,
                  videoUrl: undefined,
                  outputs: undefined
                }
              };
            } else if (isCompletedStatus && hasTaskId) {
              return {
                ...task,
                knowledgeVideo: {
                  ...kVideo,
                  status: 'completed' as const,
                  progress: 100
                }
              };
            } else {
              const isPending = statusStr === 'running' || statusStr === 'generating' || statusStr === 'submitting' || statusStr === 'queued';
              if (isPending) {
                // Keep it pending so that the parallel polling effect can poll it!
              } else if (!hasTaskId && statusStr !== 'idle' && statusStr !== 'failed') {
                return {
                  ...task,
                  knowledgeVideo: {
                    ...kVideo,
                    status: 'idle' as const,
                    progress: 0,
                    previewVideoUrl: undefined,
                    finalVideoUrl: undefined,
                    videoUrl: undefined,
                    outputs: undefined
                  }
                };
              }
            }
          }
          return task;
        });

        // --- 30-Day Auto Cleanup Rule ---
        const now = new Date();
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        
        const getTaskTime = (task: any): Date | null => {
          if (task.updatedAt) {
            const d = new Date(task.updatedAt);
            if (!isNaN(d.getTime())) return d;
          }
          if (task.createdAt) {
            const d = new Date(task.createdAt);
            if (!isNaN(d.getTime())) return d;
          }
          if (task.timestamp) {
            const d = new Date(task.timestamp);
            if (!isNaN(d.getTime())) return d;
          }
          if (task.date) {
            const d = new Date(task.date);
            if (!isNaN(d.getTime())) return d;
          }
          return null;
        };

        const cleanedParsed = calibratedParsed.filter(task => {
          const taskDate = getTaskTime(task);
          if (!taskDate) return true; // Keep if no time field found, don't delete by mistake
          return taskDate >= thirtyDaysAgo;
        });

        try {
          localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(cleanedParsed));
          localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(cleanedParsed));
        } catch (e) {
          console.error("Failed to save calibrated history tasks to localStorage:", e);
        }

        if (cleanedParsed.length !== parsed.length) {
          // Also clean up knowledgeTasks mapping to stay in sync
          const savedKTasks = localStorage.getItem("seven_avatar_knowledge_tasks");
          if (savedKTasks) {
            try {
              const kTasks = JSON.parse(savedKTasks);
              const cleanedKTasks: Record<string, any> = {};
              const remainingTaskIds = new Set(cleanedParsed.map(t => t.taskId));
              for (const key of Object.keys(kTasks)) {
                if (remainingTaskIds.has(key)) {
                  cleanedKTasks[key] = kTasks[key];
                }
              }
              localStorage.setItem("seven_avatar_knowledge_tasks", JSON.stringify(cleanedKTasks));
              setKnowledgeTasks(cleanedKTasks);
            } catch (err) {
              console.error("Failed to clean knowledge tasks on load:", err);
            }
          }
        }

        const syncUnfinishedTasksOnLoad = async (tasksList: HistoryTask[]) => {
          const isFinalized = (status: string) => {
            const s = String(status || '').toLowerCase().trim();
            return ['success', 'completed', 'failed'].includes(s);
          };
          const isPendingStatus = (status: string) => {
            const s = String(status || '').toLowerCase().trim();
            return ['queued', 'running', 'generating', 'processing', 'pending', 'run'].includes(s);
          };

          const tasksToQuery = tasksList.filter(t => {
            const taskIdToQuery = t.taskId || t.rhTaskId || t.runningHubTaskId;
            if (!taskIdToQuery) return false;
            if (taskIdToQuery.startsWith('tts_temp_') || taskIdToQuery.startsWith('temp_')) return false;
            return isPendingStatus(t.status) || !isFinalized(t.status);
          });

          if (tasksToQuery.length === 0) return;

          console.log("Initial load: found unfinished/stuck tasks, syncing with RunningHub:", tasksToQuery);

          let updatedHistory = [...tasksList];
          let needsSave = false;

          await Promise.all(tasksToQuery.map(async (task) => {
            const taskIdToQuery = task.taskId || task.rhTaskId || task.runningHubTaskId;
            if (!taskIdToQuery) return;

            try {
              const res = await fetch("/api/runninghub/query", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ taskId: taskIdToQuery })
              });

              if (res.ok) {
                const contentType = res.headers.get("content-type");
                if (contentType && contentType.includes("application/json")) {
                  const rawData = await res.json();
                  const data = unwrapResponse(rawData);

                  if (data.status) {
                    const mappedStatus = mapRunningHubStatus(data.status);
                    const taskIndex = updatedHistory.findIndex(t => t.taskId === task.taskId);

                    if (taskIndex !== -1) {
                      if (mappedStatus === 'SUCCESS') {
                        const finalUrl = extractVideoUrlFromRunningHubResponse(data);
                        if (finalUrl) {
                          updatedHistory[taskIndex] = {
                            ...updatedHistory[taskIndex],
                            status: 'SUCCESS' as const,
                            progress: 100,
                            videoUrl: finalUrl,
                            outputUrl: finalUrl,
                            fileUrl: finalUrl
                          };
                          needsSave = true;

                          // Check if we need to automatically trigger knowledge video generation!
                          if (task.autoKnowledgeSpec && !task.autoKnowledgeSpec.triggered) {
                            updatedHistory[taskIndex].autoKnowledgeSpec = {
                              ...task.autoKnowledgeSpec,
                              triggered: true
                            };
                            triggerAutoKnowledgeVideo(task.taskId, finalUrl, task.autoKnowledgeSpec);
                          }
                        }
                      } else if (mappedStatus === 'FAILED') {
                        const errMsg = formatRunningHubError(data, "数字人视频生成失败");
                        updatedHistory[taskIndex] = {
                          ...updatedHistory[taskIndex],
                          status: 'FAILED' as const,
                          progress: 0,
                          error: errMsg
                        };
                        needsSave = true;
                      }
                    }
                  }
                }
              }
            } catch (err: any) {
              console.warn(`Initial sync error for task ${task.taskId} (transient, will poll later):`, err?.message || err);
            }
          }));

          if (needsSave) {
            saveHistory(updatedHistory);
          }
        };

        setHistoryTasks(cleanedParsed);
        setTimeout(() => {
          syncUnfinishedTasksOnLoad(cleanedParsed);
        }, 500);
        
        // Auto-sanitize existing large base64 avatar images in history
        const needsSanitize = cleanedParsed.some(t => t.avatarUrl && t.avatarUrl.startsWith("data:image") && t.avatarUrl.length > 20000);
        if (needsSanitize) {
          setTimeout(async () => {
            const sanitized = await Promise.all(cleanedParsed.map(async (t) => {
              if (t.avatarUrl && t.avatarUrl.startsWith("data:image") && t.avatarUrl.length > 20000) {
                try {
                  const small = await shrinkBase64Image(t.avatarUrl, 100, 100);
                  return { ...t, avatarUrl: small };
                } catch (err) {
                  console.error("Migration shrink failed:", err);
                  return t;
                }
              }
              return t;
            }));
            saveHistory(sanitized);
          }, 200);
        }
      } catch (e) {
        console.error(e);
      }
    }

    const savedVoice = localStorage.getItem("runninghub_voice_tasks");
    if (savedVoice) {
      try {
        setVoiceCloneTasks(JSON.parse(savedVoice));
      } catch (e) {
        console.error("Failed to parse saved voice tasks:", e);
      }
    }
  }, []);

  const saveHistory = (tasks: HistoryTask[]) => {
    setHistoryTasks(tasks);
    try {
      localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(tasks));
      localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(tasks));
    } catch (e) {
      console.error("Failed to save history tasks to localStorage (quota exceeded?):", e);
      if (tasks.length > 5) {
        const pruned = tasks.slice(0, 5);
        try {
          localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(pruned));
          localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(pruned));
          setHistoryTasks(pruned);
        } catch (innerError) {
          console.error("Failed to save pruned history tasks:", innerError);
          try {
            localStorage.setItem("seven_avatar_tasks_history", "[]");
            localStorage.setItem("runninghub_avatar_tasks_v2", "[]");
            setHistoryTasks([]);
          } catch (extremeError) {
            console.error("Extreme history reset failed:", extremeError);
          }
        }
      }
    }
  };

  const updateHistoryTaskKnowledgeVideo = (parentTaskId: string, fields: any) => {
    setHistoryTasks(prev => {
      let changed = false;
      const updated = prev.map(task => {
        if (task.taskId === parentTaskId) {
          const existingKV = task.knowledgeVideo || {};
          const hasChange = Object.keys(fields).some(k => existingKV[k] !== fields[k]);
          if (hasChange) {
            changed = true;
            return {
              ...task,
              knowledgeVideo: {
                ...existingKV,
                ...fields
              }
            };
          }
        }
        return task;
      });
      
      if (!changed) return prev;

      try {
        localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(updated));
        localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
      } catch (e) {
        console.error("Failed to save history on knowledge video update:", e);
      }
      return updated;
    });
  };

  const getIsLandscape = (url: string): Promise<boolean> => {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.src = url;
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        resolve(video.videoWidth > video.videoHeight);
      };
      video.onerror = () => {
        resolve(false);
      };
      setTimeout(() => {
        resolve(false);
      }, 3000);
    });
  };

  const startKnowledgeGenerationForAvatarTask = async (
    avatarTask: HistoryTask,
    config: {
      styleSpecId: string;
      styleSpecMarkdown?: string;
      renderProfile: 'preview' | 'final';
      renderMaxLongSide: number;
      renderResolution?: string;
    }
  ) => {
    const parentTaskId = avatarTask.taskId;
    setSelectedKnowledgeTask(avatarTask);
    
    // Check lock first
    if (submittingKnowledgeTaskIdsRef.current.has(parentTaskId)) {
      console.log(`[startKnowledge] Task ${parentTaskId} is already in submitting state, skipping.`);
      return;
    }
    submittingKnowledgeTaskIdsRef.current.add(parentTaskId);

    console.log(`[startKnowledge] Starting knowledge generation for task ${parentTaskId}`, config);

    // Helper to update state inside setHistoryTasks and localStorage
    const updateLocalKTask = (fields: any) => {
      setHistoryTasks(prev => {
        const idx = prev.findIndex(t => t.taskId === parentTaskId);
        if (idx === -1) return prev;
        
        const updated = [...prev];
        const currentTask = updated[idx];
        const updatedTask = {
          ...currentTask,
          knowledgeVideo: {
            ...(currentTask.knowledgeVideo || { status: 'idle' }),
            ...fields
          }
        };
        updated[idx] = updatedTask;
        
        // Save to localStorage
        try {
          localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(updated));
          localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
        } catch (e) {
          console.error("Failed to save history in updateLocalKTask:", e);
        }
        
        // Also update active selection states if they point to this parent task
        if (activeTaskId === parentTaskId) {
          setKnowledgeTask(updatedTask.knowledgeVideo);
        }
        
        return updated;
      });
    };

    // Update status to submitting first
    updateLocalKTask({
      status: 'submitting',
      message: '正在准备生成任务并深度解析内容 (可能需要 15-30 秒)...',
      error: undefined,
      styleSpecId: config.styleSpecId,
      styleSpecMarkdown: config.styleSpecMarkdown,
      renderResolution: config.renderResolution,
      renderProfile: config.renderProfile,
      previewMaxLongSide: config.renderProfile === 'preview' ? config.renderMaxLongSide : undefined,
      renderMaxLongSide: config.renderProfile === 'final' ? config.renderMaxLongSide : undefined
    });

    try {
      const videoUrl = getAvatarVideoUrl(avatarTask);
      if (!videoUrl) {
        throw new Error("无法读取到数字人视频地址，请等待视频生成成功后重试");
      }

      // Step 1: Extract/Analyze captions via analyze-v2 using Gemini 3.5 Flash
      let captions: any[] | undefined = undefined;
      
      // Try using cached geminiCaptions if available
      const existingKV = avatarTask.knowledgeVideo;
      if (existingKV?.geminiCaptions && existingKV.geminiCaptions.length > 0) {
        captions = existingKV.geminiCaptions;
      }

      if (!captions) {
        try {
          updateLocalKTask({
            status: 'submitting',
            message: '正在使用 Gemini 3.5 Flash 对最终数字人视频进行语音识别转字幕 (生成带时间戳字幕中)...',
          });

          const analyzeRes = await fetch("/api/knowledge-video/analyze-v2", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ videoUrl })
          });

          if (!analyzeRes.ok) {
            const errJson = await analyzeRes.json().catch(() => ({}));
            throw new Error(errJson.error || `语音识别接口返回状态码错误 (HTTP ${analyzeRes.status})`);
          }

          const analyzedJson = await analyzeRes.json();
          if (analyzedJson && analyzedJson.captions && analyzedJson.captions.length > 0) {
            captions = analyzedJson.captions.map((c: any) => ({
              startMs: typeof c.startMs === 'number' ? c.startMs : parseInt(c.startMs) || 0,
              endMs: typeof c.endMs === 'number' ? c.endMs : parseInt(c.endMs) || 0,
              text: (c.text || c.content || "").trim()
            })).filter((c: any) => c.text.length > 0);
          } else {
            throw new Error("识别结果中未包含有效的字幕信息");
          }
        } catch (err: any) {
          console.error("Gemini captions extraction failed:", err);
          throw new Error(`数字人视频语音转字幕识别失败: ${err.message || err}。请重新识别或重试。`);
        }
      }

      if (!captions || captions.length === 0) {
        throw new Error("Gemini 语音转字幕识别失败，未提取到有效字幕内容。请重新识别或重试。");
      }

      // Step 2: Call backend preview/rendering engine
      const payload: any = {
        mode: "agent",
        sourceVideoUrl: videoUrl,
        sourceTaskId: parentTaskId,
        styleSpecId: config.styleSpecId,
        geminiCaptions: captions,
        captions,
        renderProfile: config.renderProfile,
        styleSpecMarkdown: (config.styleSpecMarkdown && config.styleSpecMarkdown.trim()) || "",
        renderResolution: mapResolutionToBackend(config.renderResolution || '420p')
      };

      if (config.renderProfile === 'preview') {
        payload.previewMaxLongSide = config.renderMaxLongSide;
      } else {
        payload.renderMaxLongSide = config.renderMaxLongSide;
      }

      if (requireStyleReview) {
        payload.requireStyleReview = true;
        payload.stylePreviewImageCount = stylePreviewImageCount;
      }

      const response = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "知识版渲染引擎提交失败");
      }

      const data = await response.json();
      console.log(`[startKnowledge] Backend returned:`, data);

      const backendTaskId = data.taskId || data.task?.taskId;
      if (!backendTaskId) {
        throw new Error("生成服务任务 ID 异常");
      }

      const finalStatus = data.task?.status || data.status || 'running';
      const isReused = !!(data.reused || data.task?.reused);
      const isStatusCompleted = finalStatus === 'success' || finalStatus === 'completed' || isReused;

      const targetTask = historyTasks.find(t => t.taskId === parentTaskId);
      let cleanPreviewUrl = data.previewVideoUrl || data.task?.previewVideoUrl;
      let cleanFinalUrl = data.finalVideoUrl || data.task?.finalVideoUrl;

      if (isAvatarSourceVideo(cleanPreviewUrl, targetTask)) {
        cleanPreviewUrl = undefined;
      }
      if (isAvatarSourceVideo(cleanFinalUrl, targetTask)) {
        cleanFinalUrl = undefined;
      }

      const hasVideoUrl = !!(cleanPreviewUrl || cleanFinalUrl);
      const finalCompletedState = isStatusCompleted && hasVideoUrl;

      const statusUrl = data.statusUrl || data.task?.statusUrl;
      const eventsUrl = data.eventsUrl || data.task?.eventsUrl;

      updateLocalKTask({
        status: finalCompletedState ? 'completed' : (isStatusCompleted ? 'running' : finalStatus),
        taskId: backendTaskId,
        backendTaskId: backendTaskId,
        previewVideoUrl: cleanPreviewUrl,
        finalVideoUrl: cleanFinalUrl,
        statusUrl,
        eventsUrl,
        progress: finalCompletedState ? 100 : 0,
        message: finalCompletedState ? '知识讲解版视频生成成功！' : '任务已提交，后台渲染中...',
        error: undefined,
        geminiCaptions: captions,
        captions: captions
      });

      showToast("🚀 知识讲解视频任务已成功提交！");

    } catch (err: any) {
      console.error("[startKnowledge] Failed:", err);
      updateLocalKTask({
        status: 'failed',
        error: err.message || "提交生成知识讲解版视频失败，请重试。"
      });
      showToast(`❌ 提交生成失败: ${err.message || err}`);
    } finally {
      submittingKnowledgeTaskIdsRef.current.delete(parentTaskId);
    }
  };

  const triggerAutoKnowledgeVideo = async (
    parentTaskId: string,
    videoUrl: string,
    spec: {
      styleSpecId: string;
      styleSpecMarkdown?: string;
      renderProfile: 'preview' | 'final';
      renderMaxLongSide: number;
      renderResolution?: string;
    }
  ) => {
    let avatarTask = historyTasks.find(t => t.taskId === parentTaskId);
    if (!avatarTask) {
      avatarTask = {
        taskId: parentTaskId,
        avatarName: "数字人视频",
        avatarUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=120&auto=format&fit=crop&q=60",
        mode: 'audio',
        prompt: "自动触发生成",
        status: 'SUCCESS',
        progress: 100,
        videoUrl: videoUrl,
        createdAt: new Date().toLocaleString()
      };
    }
    await startKnowledgeGenerationForAvatarTask(avatarTask, spec);
  };

  const saveVoiceTasks = (tasks: VoiceCloneTask[]) => {
    setVoiceCloneTasks(tasks);
    try {
      localStorage.setItem("runninghub_voice_tasks", JSON.stringify(tasks));
    } catch (e) {
      console.error("Failed to save voice tasks to localStorage (quota exceeded?):", e);
      if (tasks.length > 5) {
        const pruned = tasks.slice(0, 5);
        try {
          localStorage.setItem("runninghub_voice_tasks", JSON.stringify(pruned));
          setVoiceCloneTasks(pruned);
        } catch (innerError) {
          console.error("Failed to save pruned voice tasks:", innerError);
        }
      }
    }
  };

  // Sync editor script initially if tts text is empty
  useEffect(() => {
    if (currentScriptText && !scriptText) {
      setScriptText(currentScriptText);
    }
  }, [currentScriptText]);

  // Recording Timer
  useEffect(() => {
    if (isRecording) {
      timerIntervalRef.current = setInterval(() => {
        setRecordingSeconds(prev => prev + 1);
      }, 1000);
    } else {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
      setRecordingSeconds(0);
    }
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [isRecording]);

  const historyTasksRef = useRef(historyTasks);
  const activeTaskIdRef = useRef(activeTaskId);
  const activeTempPollsRef = useRef<Set<string>>(new Set());

  const getVoiceTaskIdFromTempId = (tempId: string): string => {
    if (!tempId.startsWith('tts_temp_')) return '';
    const prefixRemoved = tempId.substring('tts_temp_'.length);
    const lastUnderscoreIndex = prefixRemoved.lastIndexOf('_');
    if (lastUnderscoreIndex === -1) return prefixRemoved;
    return prefixRemoved.substring(0, lastUnderscoreIndex);
  };

  useEffect(() => {
    historyTasksRef.current = historyTasks;
  }, [historyTasks]);

  useEffect(() => {
    activeTaskIdRef.current = activeTaskId;
  }, [activeTaskId]);

  const isEquivalent = (a: any, b: any) => {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return a.status === b.status &&
           a.progress === b.progress &&
           a.taskId === b.taskId &&
           a.backendTaskId === b.backendTaskId &&
           a.error === b.error &&
           a.message === b.message &&
           a.videoUrl === b.videoUrl &&
           a.previewVideoUrl === b.previewVideoUrl &&
           a.finalVideoUrl === b.finalVideoUrl;
  };

  // Polling running tasks progress concurrently in parallel
  useEffect(() => {
    const isFinalized = (status: string) => {
      const s = String(status || '').toLowerCase().trim();
      return ['success', 'completed', 'failed'].includes(s);
    };

    const isPendingStatus = (status: string) => {
      const s = String(status || '').toLowerCase().trim();
      return ['queued', 'running', 'generating', 'processing', 'pending', 'run'].includes(s);
    };

    let isMounted = true;

    const pollAndSync = async () => {
      const currentTasks = historyTasksRef.current;

      // Check and auto-resume any pending tts_temp_ tasks
      currentTasks.forEach(task => {
        if (task.taskId && task.taskId.startsWith('tts_temp_') && (task.status === 'QUEUED' || task.status === 'RUNNING')) {
          if (!activeTempPollsRef.current.has(task.taskId)) {
            const voiceTaskId = getVoiceTaskIdFromTempId(task.taskId);
            if (voiceTaskId) {
              activeTempPollsRef.current.add(task.taskId);
              console.log("🚀 pollAndSync detected un-polled tts_temp_ task, starting polling:", task.taskId, "voiceTaskId:", voiceTaskId);
              pollVoiceAndGenerateVideoBackground(
                voiceTaskId,
                task.taskId,
                task.avatarUrl,
                task.avatarName,
                task.prompt,
                task.maxSideSize || maxSideSize || 720,
                task.instanceType || instanceType || 'default',
                task.autoKnowledgeSpec
              );
            }
          }
        }
      });

      const tasksToPoll = currentTasks.filter(t => {
        const taskIdToQuery = t.taskId || t.rhTaskId || t.runningHubTaskId;
        if (!taskIdToQuery) return false;
        if (taskIdToQuery.startsWith('tts_temp_') || taskIdToQuery.startsWith('temp_')) return false;
        return isPendingStatus(t.status) || !isFinalized(t.status);
      });

      if (tasksToPoll.length === 0) return;

      for (const task of tasksToPoll) {
        if (!isMounted) break;

        const taskIdToQuery = task.taskId || task.rhTaskId || task.runningHubTaskId;
        if (!taskIdToQuery) continue;

        let currentProgress = task.progress || 5;

        try {
          const res = await fetch("/api/runninghub/query", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ taskId: taskIdToQuery })
          });

          if (res.ok && isMounted) {
            const contentType = res.headers.get("content-type");
            if (contentType && contentType.includes("application/json")) {
              const rawData = await res.json();
              const data = unwrapResponse(rawData);

              if (data.status) {
                const mappedStatus = mapRunningHubStatus(data.status);

                if (data.progress !== undefined && data.progress !== null) {
                  currentProgress = Math.max(currentProgress, Number(data.progress));
                } else {
                  if (currentProgress < 30) {
                    currentProgress = Math.min(30, currentProgress + 5);
                  } else if (currentProgress < 85) {
                    currentProgress = Math.min(85, currentProgress + 3);
                  } else if (currentProgress < 98) {
                    currentProgress = Math.min(98, currentProgress + 1);
                  }
                }

                if (mappedStatus === 'SUCCESS') {
                  const finalUrl = extractVideoUrlFromRunningHubResponse(data);

                  if (finalUrl) {
                    showToast(`🎉 数字人 [${task.avatarName}] 视频合成成功！`);

                    if (activeTaskId === task.taskId) {
                      setActiveTaskStatus('SUCCESS');
                      setActiveTaskVideoUrl(finalUrl);
                      setPollingProgress(100);
                    }

                    let shouldTriggerKnowledge = false;
                    let targetSpec: any = null;

                    setHistoryTasks(prev => {
                      const taskIndex = prev.findIndex(t => t.taskId === task.taskId);
                      if (taskIndex === -1) return prev;

                      const existingTask = prev[taskIndex];
                      const updatedTask = {
                        ...existingTask,
                        status: 'SUCCESS' as const,
                        progress: 100,
                        videoUrl: finalUrl,
                        outputUrl: finalUrl,
                        fileUrl: finalUrl
                      };

                      // Check if we need to auto-trigger knowledge generation
                      // Case A: autoKnowledgeSpec exists and is not triggered yet
                      let shouldTrigger = false;
                      let specToUse = null;

                      if (existingTask.autoKnowledgeSpec && !existingTask.autoKnowledgeSpec.triggered) {
                        shouldTrigger = true;
                        specToUse = { ...existingTask.autoKnowledgeSpec };
                        updatedTask.autoKnowledgeSpec = {
                          ...existingTask.autoKnowledgeSpec,
                          triggered: true
                        };
                      } 
                      // Case B: knowledgeVideo is explicitly set to ready/waiting/pending and has no taskId/backendTaskId
                      else {
                        const kv = existingTask.knowledgeVideo;
                        if (kv) {
                          const kvStatus = kv.status;
                          const hasTaskId = !!(kv.taskId || kv.backendTaskId);
                          const isIdleOrWaiting = kvStatus && ['ready', 'waiting', 'pending', 'submitting'].includes(kvStatus);
                          
                          if (isIdleOrWaiting && !hasTaskId) {
                            shouldTrigger = true;
                            specToUse = {
                              styleSpecId: kv.styleSpecId || existingTask.autoKnowledgeSpec?.styleSpecId || selectedSpecId,
                              styleSpecMarkdown: kv.styleSpecMarkdown || existingTask.autoKnowledgeSpec?.styleSpecMarkdown || styleSpecMarkdown,
                              renderProfile: (kv as any).renderProfile || existingTask.autoKnowledgeSpec?.renderProfile || 'preview',
                              renderMaxLongSide: (kv as any).renderMaxLongSide || existingTask.autoKnowledgeSpec?.renderMaxLongSide || 420,
                              renderResolution: kv.renderResolution || existingTask.autoKnowledgeSpec?.renderResolution || '420p',
                            };
                          }
                        }
                      }

                      if (shouldTrigger && specToUse) {
                        updatedTask.knowledgeVideo = {
                          ...(updatedTask.knowledgeVideo || {}),
                          status: 'submitting',
                          message: '正在提交生成...',
                          styleSpecId: specToUse.styleSpecId,
                          styleSpecMarkdown: specToUse.styleSpecMarkdown,
                          renderResolution: specToUse.renderResolution,
                          renderProfile: specToUse.renderProfile
                        };

                        setTimeout(() => {
                          startKnowledgeGenerationForAvatarTask(updatedTask, specToUse);
                          handleSelectHistoryTask(updatedTask);
                        }, 0);
                      }

                      const updated = [...prev];
                      updated[taskIndex] = updatedTask;
                      localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
                      localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(updated));

                      return updated;
                    });
                  } else {
                    // Status is success but no URL, wait for next poll
                    setHistoryTasks(prev => {
                      const taskIndex = prev.findIndex(t => t.taskId === task.taskId);
                      if (taskIndex === -1) return prev;

                      const updated = [...prev];
                      updated[taskIndex] = {
                        ...updated[taskIndex],
                        status: 'RUNNING' as const,
                        progress: currentProgress
                      };
                      localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
                      localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(updated));
                      return updated;
                    });
                  }
                } else if (mappedStatus === 'FAILED') {
                  const errMsg = formatRunningHubError(data, "数字人视频生成失败");
                  if (activeTaskId === task.taskId) {
                    setActiveTaskStatus('FAILED');
                    setActiveTaskError(errMsg);
                  }

                  setHistoryTasks(prev => {
                    const taskIndex = prev.findIndex(t => t.taskId === task.taskId);
                    if (taskIndex === -1) return prev;

                    const updated = [...prev];
                    updated[taskIndex] = {
                      ...updated[taskIndex],
                      status: 'FAILED' as const,
                      progress: 0,
                      error: errMsg
                    };
                    localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
                    localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(updated));
                    return updated;
                  });
                } else {
                  if (activeTaskId === task.taskId) {
                    setActiveTaskStatus('RUNNING');
                    setPollingProgress(currentProgress);
                  }

                  setHistoryTasks(prev => {
                    const taskIndex = prev.findIndex(t => t.taskId === task.taskId);
                    if (taskIndex === -1) return prev;

                    const updated = [...prev];
                    updated[taskIndex] = {
                      ...updated[taskIndex],
                      status: 'RUNNING' as const,
                      progress: currentProgress
                    };
                    localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
                    localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(updated));
                    return updated;
                  });
                }
              }
            }
          }
        } catch (err: any) {
          console.warn(`Error polling task ${task.taskId} (transient network issue, will retry):`, err?.message || err);
        }
      }
    };

    pollAndSync();
    const intervalId = setInterval(pollAndSync, 5000);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, []);

  // Centralized parallel polling for all active knowledge tasks
  useEffect(() => {
    let isMounted = true;

    const pollAll = async () => {
      const currentTasks = historyTasksRef.current;
      const tasksToPoll = currentTasks.filter(task => {
        const kTask = getCanonicalKTask(task);
        if (!kTask) return false;
        if (!kTask.taskId) return false; // Rule 7: Do not poll without a taskId!
        
        const status = (kTask.status || '').toLowerCase().trim();
        // Poll if it has a taskId and is not yet successfully completed or manually canceled
        return status !== 'completed' && status !== 'success' && status !== 'canceled';
      });

      if (tasksToPoll.length === 0) return;

      for (const task of tasksToPoll) {
        if (!isMounted) break;

        const kTask = getCanonicalKTask(task);
        if (!kTask) continue;

        const kTaskId = kTask.taskId;
        const statusUrl = kTask.statusUrl || kTask.url;
        const parentId = task.taskId;
        const sourceTaskId = kTask.sourceTaskId || parentId;
        const sourceTaskIdStr = sourceTaskId ? String(sourceTaskId) : '';

        let pollData: any = null;

        // 1. If we have taskId or statusUrl, try to poll it first
        if (kTaskId || statusUrl) {
          try {
            const rawUrl = statusUrl || `${getKnowledgeApiBase()}/api/knowledge-video/task/${kTaskId}`;
            const sUrl = rawUrl.startsWith('http') ? rawUrl : `${getKnowledgeApiBase()}${rawUrl}`;
            const response = await fetch(sUrl);
            if (response.ok) {
              const contentType = response.headers.get("content-type") || "";
              if (contentType.includes("application/json")) {
                pollData = await response.json();
              }
            }
          } catch (err) {
            console.warn(`Error fetching by taskId ${kTaskId}:`, err);
          }
        }

        // 2. Fallback to sourceTaskId query if single-task poll didn't yield a finished result (or we lacked taskId/statusUrl)
        const hasFinishedData = pollData && (
          (pollData.status || '').toLowerCase() === 'success' ||
          (pollData.status || '').toLowerCase() === 'completed' ||
          (pollData.progress || 0) >= 100 ||
          pollData.previewVideoUrl ||
          pollData.finalVideoUrl ||
          pollData.videoUrl ||
          (pollData.outputs && (pollData.outputs.previewVideoUrl || pollData.outputs.finalVideoUrl || pollData.outputs.videoUrl))
        );

        if (!hasFinishedData && sourceTaskIdStr) {
          let queryCompleted = false;
          try {
            const res = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/tasks?sourceTaskId=${sourceTaskIdStr}&limit=5`);
            if (res.ok) {
              const contentType = res.headers.get("content-type") || "";
              if (contentType.includes("application/json")) {
                const searchResult = await res.json();
                queryCompleted = true;
                // Find a successful task first, or fall back to the first task
                const matchedBackendTask = searchResult.tasks?.find((t: any) => {
                  const bStatus = (t.status || '').toLowerCase();
                  return bStatus === 'success' || bStatus === 'completed' || t.progress >= 100 || t.previewVideoUrl || t.finalVideoUrl || t.videoUrl;
                }) || searchResult.tasks?.[0];

                if (matchedBackendTask) {
                  pollData = matchedBackendTask;
                }
              }
            }
          } catch (err) {
            console.error(`Backup sourceTaskId query failed for sourceTaskId ${sourceTaskIdStr}:`, err);
          }

          if (queryCompleted && !pollData) {
            // Rule 6: Only mark as failed if the parent digital avatar task is already finished successfully!
            const parentTask = historyTasksRef.current.find(t => t.taskId === parentId);
            if (parentTask && parentTask.status === 'SUCCESS') {
              const fields = {
                status: 'failed',
                progress: 0,
                error: '未能在本地视频助手后台找到对应的知识任务',
                message: '生成异常，请重试',
                lastUpdated: Date.now()
              };
              updateHistoryTaskKnowledgeVideo(parentId, fields);
              setKnowledgeTasks((prev: any) => ({ ...prev, [parentId]: fields }));
            }
            continue;
          }
        }

        // If no poll data could be fetched, skip updating this task
        if (!pollData) continue;

        const backendStatus = (pollData.status || '').toLowerCase();
        const progress = pollData.progress || 0;
        const message = pollData.message || '正在排队或合成中...';
        const outputs = pollData.outputs || {};

        const matchedTask = findMatchingHistoryTask(historyTasksRef.current, pollData, parentId);
        const parentTaskObj = matchedTask || task;

        let cleanPreviewUrl = outputs.previewVideoUrl || pollData.previewVideoUrl;
        let cleanFinalUrl = outputs.finalVideoUrl || pollData.finalVideoUrl;
        let cleanVideoUrl = outputs.videoUrl || pollData.videoUrl || cleanPreviewUrl || cleanFinalUrl;

        if (isAvatarSourceVideo(cleanPreviewUrl, parentTaskObj)) {
          cleanPreviewUrl = undefined;
        }
        if (isAvatarSourceVideo(cleanFinalUrl, parentTaskObj)) {
          cleanFinalUrl = undefined;
        }
        if (isAvatarSourceVideo(cleanVideoUrl, parentTaskObj)) {
          cleanVideoUrl = undefined;
        }

        const srtUrl = outputs.srtUrl || pollData.srtUrl;
        const workbenchUrl = outputs.workbenchUrl || pollData.workbenchUrl || outputs.url;
        const agentPreviewImageUrl = outputs.agentPreviewImageUrl || pollData.agentPreviewImageUrl || outputs.imageUrl;

        const isBackendFailed = backendStatus === 'failed' || backendStatus === 'error';

        // Determine if finished / "已生成"
        const isFinished = 
          backendStatus === 'success' || backendStatus === 'completed';

        const fields: any = {
          progress: isFinished ? 100 : progress,
          message: isFinished ? '生成成功' : message,
          previewVideoUrl: cleanPreviewUrl,
          finalVideoUrl: cleanFinalUrl,
          videoUrl: cleanVideoUrl,
          srtUrl: srtUrl,
          captionsUrl: outputs.captionsUrl || pollData.captionsUrl || outputs.srtUrl || pollData.srtUrl || outputs.vttUrl || pollData.vttUrl || srtUrl,
          workbenchUrl: workbenchUrl,
          agentPreviewImageUrl: agentPreviewImageUrl,
          outputs,
          lastUpdated: Date.now(),
          taskId: pollData.taskId || kTaskId || sourceTaskId,
          backendTaskId: pollData.taskId || kTaskId || sourceTaskId
        };

        if (isFinished) {
          fields.status = backendStatus; // success or completed
        } else if (isBackendFailed) {
          fields.status = 'failed';
          fields.error = pollData.error || pollData.message || message || '生成失败';
          fields.message = pollData.message || '生成异常，请重试';
        } else if (backendStatus === 'style_review') {
          fields.status = 'style_review';
        } else {
          fields.status = 'running';
        }

        // 4. 匹配数字人任务时，优先用 sourceTaskId 匹配 avatarTask.id
        const targetParentId = matchedTask ? matchedTask.taskId : parentId;

        // Update task cache indexed by targetParentId
        setKnowledgeTasks((prev: any) => {
          const existing = (prev[targetParentId] || {}) as any;
          if (existing.status === 'completed' || existing.status === 'success') {
            if (isFinished && !existing.videoUrl && cleanVideoUrl) {
              return {
                ...prev,
                [targetParentId]: { ...existing, ...fields }
              };
            }
            return prev;
          }
          const hasChange = Object.keys(fields).some(k => existing[k] !== fields[k]);
          if (!hasChange) return prev;
          return {
            ...prev,
            [targetParentId]: {
              ...existing,
              ...fields
            }
          };
        });

        // Sync task fields to historyTasks
        updateHistoryTaskKnowledgeVideo(targetParentId, fields);

        if (isFinished) {
          showToast(`🎉 视频《${matchedTask?.avatarName || task.avatarName || '数字人'}》知识讲解版生成成功！`);
          if (targetParentId === activeTaskIdRef.current) {
            setActiveTaskVideoUrl(cleanVideoUrl || "");
            setActiveTaskStatus('SUCCESS');
            setKnowledgeTask(prev => {
              const updated = {
                ...prev,
                ...fields,
                status: fields.status
              };
              return isEquivalent(prev, updated) ? prev : updated;
            });
          }
        } else if (backendStatus === 'failed') {
          showToast(`❌ 视频《${matchedTask?.avatarName || task.avatarName || '数字人'}》知识讲解版生成失败`);
          if (targetParentId === activeTaskIdRef.current) {
            setKnowledgeTask(prev => {
              const updated = {
                ...prev,
                ...fields,
                status: 'failed'
              };
              return isEquivalent(prev, updated) ? prev : updated;
            });
          }
        } else if (targetParentId === activeTaskIdRef.current) {
          setKnowledgeTask(prev => {
            const updated = {
              ...prev,
              ...fields,
              status: fields.status
            };
            return isEquivalent(prev, updated) ? prev : updated;
          });
        }
      }
    };

    pollAll();

    const intervalId = setInterval(pollAll, 8000); // Polling every 8 seconds to prevent high frequency backend overload!

    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, []);

  // Synchronize knowledgeTask with the active task's knowledgeVideo from state
  useEffect(() => {
    if (activeTaskId) {
      const targetTask = historyTasks.find(t => t.taskId === activeTaskId);
      const currentKTask = targetTask ? getCanonicalKTask(targetTask) : null;
      if (currentKTask) {
        setKnowledgeTask(prev => isEquivalent(prev, currentKTask) ? prev : currentKTask);
      } else {
        setKnowledgeTask(prev => prev && prev.status === 'idle' ? prev : { status: 'idle' });
      }
    } else {
      setKnowledgeTask(prev => prev && prev.status === 'idle' ? prev : { status: 'idle' });
    }
  }, [activeTaskId, knowledgeTasks, historyTasks]);

  // Polling for voice clone tasks in parallel on the client-side
  useEffect(() => {
    const activeGenerating = voiceCloneTasks.filter(t => t.status === 'generating');
    if (activeGenerating.length === 0) return;

    const intervalId = setInterval(async () => {
      let needsSave = false;
      const updatedTasks = [...voiceCloneTasks];

      await Promise.all(activeGenerating.map(async (task) => {
        try {
          const res = await fetch("/api/runninghub/query", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ taskId: task.id })
          });

          if (res.ok) {
            const rawData = await res.json();
            const data = unwrapResponse(rawData);

            const taskIndex = updatedTasks.findIndex(t => t.id === task.id);
            if (taskIndex === -1) return;

            const mappedStatus = mapRunningHubStatus(data.status);

            if (mappedStatus === 'SUCCESS') {
              const results = data.results || [];
              const finalUrl = results[0]?.url || data.audioUrl || data.url || data.fileUrl;

              if (finalUrl) {
                updatedTasks[taskIndex] = {
                  ...updatedTasks[taskIndex],
                  status: 'success',
                  audioUrl: finalUrl,
                  audioBase64: finalUrl // Store direct URL instead of massive base64 to avoid quota/play failures
                };
                needsSave = true;
                showToast(`🎉 声音克隆任务合成成功！已同步至数字人播报。`);
                
                // Set as active audio for generation
                setAudioBase64(finalUrl);
                setAudioFileName(`云端克隆合成配音_${task.id}.mp3`);
                setAudioMode('audio');
              } else {
                updatedTasks[taskIndex] = {
                  ...updatedTasks[taskIndex],
                  status: 'failed',
                  error: "未返回有效的音频直链"
                };
                needsSave = true;
                showToast(`❌ 声音克隆任务合成失败: 未返回有效的音频直链`);
              }
            } else if (mappedStatus === 'FAILED') {
              const errMsg = formatRunningHubError(data, "云端声音克隆执行失败");
              updatedTasks[taskIndex] = {
                ...updatedTasks[taskIndex],
                status: 'failed',
                error: errMsg
              };
              needsSave = true;
              showToast(`❌ 声音克隆任务失败: ${errMsg}`);
            }
          }
        } catch (err: any) {
          console.warn(`Error polling voice task ${task.id} (transient network issue, will retry):`, err?.message || err);
        }
      }));

      if (needsSave) {
        saveVoiceTasks(updatedTasks);
      }
    }, 4000);

    return () => clearInterval(intervalId);
  }, [voiceCloneTasks]);

  // Avatar Selection & File Handler
  const processAvatarFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      showToast("❌ 请选择正确的图片文件");
      return;
    }

    console.log("================ [IMAGE_DIAGNOSTIC] USER UPLOADED ORIGINAL IMAGE ================");
    console.log(`文件名 (Filename): ${file.name}`);
    console.log(`文件大小 (File Size): ${file.size} bytes (${(file.size / 1024 / 1024).toFixed(2)} MB)`);
    console.log(`MIME 类型 (MIME Type): ${file.type}`);

    const reader = new FileReader();
    reader.onload = () => {
      const base64Str = reader.result as string;
      
      // Load image to get natural dimensions
      const img = new window.Image();
      img.onload = () => {
        console.log(`原始宽高 (Dimensions): ${img.naturalWidth} x ${img.naturalHeight}`);
        console.log(`最长边尺寸: ${Math.max(img.naturalWidth, img.naturalHeight)}px`);
        console.log(`[INFO] 实际上传到 RunningHub 的图片数据:`);
        console.log(`  - 上传前是否经过 canvas 压缩: 否 (直接使用原始 Base64 上传)`);
        console.log(`  - 上传前是否被强制转成 jpeg: 否 (保持原始上传类型)`);
        console.log(`  - 最终上传 Base64 字符串长度: ${base64Str.length} 字符`);
        console.log(`  - 最终上传文件大小估计: ${Math.round(base64Str.length * 0.75)} 字节`);
        console.log("=========================================================================");
      };
      img.src = base64Str;

      setCustomAvatarBase64(base64Str);
      setSelectedAvatarId("custom");
      showToast("📸 成功导入自定义模特人像！");
    };
    reader.readAsDataURL(file);
  };

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processAvatarFile(file);
    }
  };

  const handleAvatarDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingAvatar(true);
  };

  const handleAvatarDragLeave = () => {
    setIsDraggingAvatar(false);
  };

  const handleAvatarDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingAvatar(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processAvatarFile(file);
    }
  };

  // Audio Upload File Handler
  const handleAudioFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("audio/") && !file.name.endsWith(".mp3") && !file.name.endsWith(".wav") && !file.name.endsWith(".m4a")) {
      showToast("❌ 请上传标准的 MP3、WAV 或 M4A 音频文件");
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      showToast("❌ 音频文件过大，请保持在 15MB 以内");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setAudioBase64(reader.result as string);
      setAudioFileName(file.name);
      showToast(`🎵 音频 "${file.name}" 上传成功`);
    };
    reader.readAsDataURL(file);
  };

  // Live Micro Recording Handler
  const handleStartRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/mp3' });
        const url = URL.createObjectURL(blob);
        setRecordedAudioUrl(url);
        
        // Convert blob to base64
        const reader = new FileReader();
        reader.readAsDataURL(blob);
        reader.onloadend = () => {
          setAudioBase64(reader.result as string);
          setAudioFileName(`录音合成-${new Date().toLocaleTimeString()}.mp3`);
          showToast("🎤 录音录制成功！可以播放试听。");
        };

        // stop microphone track
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setAudioChunks([]);
      setRecordedAudioUrl(null);
    } catch (err: any) {
      console.error(err);
      showToast("❌ 麦克风访问失败，请确认是否授予了麦克风权限！如果在预览框中受限，请点击右上角在新标签页打开应用进行录制。");
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const [audioChunks, setAudioChunks] = useState<Blob[]>([]);

  // Reset Audio setup
  const clearAudioFile = () => {
    setAudioBase64(null);
    setAudioFileName(null);
    setRecordedAudioUrl(null);
    showToast("🧹 已清除音频配置");
  };

  // Custom Voice Synthesis (Cloning) call with task pipeline support
  const handleSynthesizeVoice = async (): Promise<string | null> => {
    if (!scriptText || !scriptText.trim()) {
      showToast("❌ 请输入改词配音的脚本台词文本");
      return null;
    }
    if (!cloneVoiceBase64) {
      showToast("❌ 请先上传您的原始音色素材文件");
      return null;
    }

    showToast("🚀 正在极速向云端提交音色克隆与配音任务...");

    try {
      const res = await fetch("/api/runninghub/synthesize-voice", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          scriptText: scriptText.trim(),
          cloneVoiceBase64,
          emotionVoiceBase64
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "配音合成失败");
      }

      const realTaskId = data.taskId;
      const timeStr = new Date().toTimeString().split(' ')[0];

      const newTask: VoiceCloneTask = {
        id: realTaskId,
        time: timeStr,
        scriptText: scriptText.trim(),
        cloneVoiceFileName: cloneVoiceFileName || "原始音色素材.mp3",
        emotionVoiceFileName: emotionVoiceBase64 ? (emotionVoiceFileName || "情绪特征样本.mp3") : undefined,
        status: 'generating'
      };

      // Add new task with real RunningHub ID to the pipeline
      setVoiceCloneTasks(prev => {
        const next = [newTask, ...prev];
        setTimeout(() => saveVoiceTasks(next), 0);
        return next;
      });
      
      showToast(`🚀 声音克隆任务提交成功，已加入列表！`);
      return realTaskId;
    } catch (err: any) {
      console.error("Synthesis submit error:", err);
      showToast(`❌ 任务提交失败: ${err.message || err}`);
      return null;
    }
  };

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
  const submitDirectVideoGeneration = async (
    audioData: string,
    avatarUrl: string,
    avatarName: string,
    targetInstanceType: 'default' | 'plus',
    autoKnowledgeSpec?: {
      styleSpecId: string;
      styleSpecMarkdown?: string;
      renderProfile: 'preview' | 'final';
      renderMaxLongSide: number;
      renderResolution?: string;
    }
  ) => {
    setActiveTaskError(null);
    setActiveTaskVideoUrl(null);
    setPollingProgress(5);
    setActiveTaskStatus('QUEUED');

    showToast("🚀 正在预处理音视频，打包与提交中...");
    
    console.log("================ [IMAGE_DIAGNOSTIC] DIRECT GENERATION SUBMIT PAYLOAD ================");
    console.log(`模特头像/Url数据长度: ${avatarUrl ? avatarUrl.length : 0} 字符`);
    console.log(`模特头像类型: ${avatarUrl && avatarUrl.startsWith("data:") ? "Base64 自定义图片" : "预设 URL 图片"}`);
    if (avatarUrl && avatarUrl.startsWith("data:")) {
      const matchMime = avatarUrl.match(/data:(image\/[a-zA-Z0-9+.-]+);base64/);
      console.log(`  - 实际上传 MIME 类型: ${matchMime ? matchMime[1] : "未知"}`);
      console.log(`  - 上传前是否经过 canvas 压缩: 否 (直接使用上传的原始 Base64 数据)`);
    }
    console.log(`最长边尺寸配置 (maxSideSize): ${maxSideSize || 720}`);
    console.log(`算力配置类型 (instanceType): ${targetInstanceType}`);
    console.log(`音频数据/Url长度: ${audioData ? audioData.length : 0} 字符`);
    console.log("==================================================================================");

    const payload = {
      avatarUrl,
      promptText: promptText,
      maxSideSize,
      instanceType: targetInstanceType,
      audioBase64: audioData
    };

    const response = await fetch("/api/runninghub/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      let errorMessage = `请求失败: HTTP ${response.status}`;
      try {
        const contentType = response.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          const errResult = await response.json();
          errorMessage = errResult.error || errorMessage;
        } else {
          const textResult = await response.text();
          if (textResult.includes("<title>")) {
            const match = textResult.match(/<title>(.*?)<\/title>/);
            if (match) {
              errorMessage = `服务器错误 (${response.status}): ${match[1]}`;
            } else {
              errorMessage = `服务器返回了非 JSON 格式 of HTML 错误页面 (HTTP ${response.status})`;
            }
          } else {
            errorMessage = textResult.substring(0, 200) || errorMessage;
          }
        }
      } catch (e) {
        console.error("Failed to parse error response:", e);
      }
      throw new Error(errorMessage);
    }

    const data = await response.json();
    const taskId = data.taskId;

    if (!taskId) {
      throw new Error("合成服务任务 ID 异常");
    }

    let historyAvatarUrl = avatarUrl;
    if (selectedAvatarId === "custom" && avatarUrl.startsWith("data:image")) {
      try {
        historyAvatarUrl = await shrinkBase64Image(avatarUrl, 100, 100);
      } catch (e) {
        console.error("Failed to shrink base64 for history log:", e);
      }
    }

    const newTask: HistoryTask = {
      taskId,
      avatarName,
      avatarUrl: historyAvatarUrl,
      mode: audioMode,
      prompt: promptText,
      status: 'QUEUED',
      progress: 5,
      createdAt: new Date().toISOString(),
      autoKnowledgeSpec,
      maxSideSize
    };

    saveHistory([newTask, ...historyTasks]);
    setActiveTaskId(taskId);
    setActiveTaskStatus('QUEUED');
    showToast("🎉 数字人生成任务已提交，开始排队生成...");
  };

  const pollVoiceAndGenerateVideoBackground = async (
    voiceTaskId: string,
    tempTaskId: string,
    avatarUrl: string,
    avatarName: string,
    prompt: string,
    targetMaxSide: number,
    targetInstanceType: 'default' | 'plus',
    autoKnowledgeSpec?: {
      styleSpecId: string;
      styleSpecMarkdown?: string;
      renderProfile: 'preview' | 'final';
      renderMaxLongSide: number;
      renderResolution?: string;
    }
  ) => {
    let attempts = 0;
    const maxAttempts = 200; // up to 600 seconds (10 minutes) max
    let successUrl = null;
    let voiceProgress = 5;

    while (attempts < maxAttempts) {
      await sleep(3000);
      attempts++;
      
      // Update fake/optimistic progress for the voice cloning phase
      voiceProgress = Math.min(95, voiceProgress + 5);
      setHistoryTasks(prev => {
        const updated = prev.map(t => {
          if (t.taskId === tempTaskId) {
            return {
              ...t,
              audioProgress: voiceProgress,
              audioStatus: 'synthesizing' as const
            };
          }
          return t;
        });
        localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
        return updated;
      });

      try {
        const res = await fetch("/api/runninghub/query", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskId: voiceTaskId })
        });

        if (res.ok) {
          const rawData = await res.json();
          const data = unwrapResponse(rawData);
          const mappedStatus = mapRunningHubStatus(data.status);

          if (mappedStatus === 'SUCCESS') {
            const results = data.results || [];
            successUrl = results[0]?.url || data.audioUrl || data.url || data.fileUrl;
            if (successUrl) {
              // Update the voice tasks list
              setVoiceCloneTasks(prev => {
                const idx = prev.findIndex(t => t.id === voiceTaskId);
                if (idx !== -1) {
                  const updated = [...prev];
                  updated[idx] = {
                    ...updated[idx],
                    status: 'success',
                    audioUrl: successUrl,
                    audioBase64: successUrl
                  };
                  setTimeout(() => saveVoiceTasks(updated), 0);
                  return updated;
                }
                return prev;
              });

              showToast("🎉 配音合成成功！正在无缝启动数字人视频生成...");
              break;
            } else {
              throw new Error("未返回有效的音频直链");
            }
          } else if (mappedStatus === 'FAILED') {
            const errMsg = formatRunningHubError(data, "云端声音克隆执行失败");
            
            // Update the voice task list
            setVoiceCloneTasks(prev => {
              const idx = prev.findIndex(t => t.id === voiceTaskId);
              if (idx !== -1) {
                const updated = [...prev];
                updated[idx] = {
                  ...updated[idx],
                  status: 'failed',
                  error: errMsg
                };
                setTimeout(() => saveVoiceTasks(updated), 0);
                return updated;
              }
              return prev;
            });
            
            throw new Error(errMsg);
          }
        }
      } catch (err: any) {
        console.error("Background voice polling failed:", err);
        const errMsg = err.message || "配音合成失败";
        
        // Update temp task to failed
        setHistoryTasks(prev => {
          const updated = prev.map(t => {
            if (t.taskId === tempTaskId) {
              return {
                ...t,
                status: 'FAILED' as const,
                error: errMsg,
                audioStatus: 'failed' as const
              };
            }
            return t;
          });
          localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
          return updated;
        });

        setActiveTaskId(prevActiveId => {
          if (prevActiveId === tempTaskId) {
            setActiveTaskStatus('FAILED');
            setActiveTaskError(errMsg);
          }
          return prevActiveId;
        });
        return;
      }
    }

    if (!successUrl) {
      const timeoutMsg = "配音合成超时";
      setHistoryTasks(prev => {
        const updated = prev.map(t => {
          if (t.taskId === tempTaskId) {
            return {
              ...t,
              status: 'FAILED' as const,
              error: timeoutMsg,
              audioStatus: 'failed' as const
            };
          }
          return t;
        });
        localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
        return updated;
      });

      setActiveTaskId(prevActiveId => {
        if (prevActiveId === tempTaskId) {
          setActiveTaskStatus('FAILED');
          setActiveTaskError(timeoutMsg);
        }
        return prevActiveId;
      });
      return;
    }

    // Voice clone succeeded, now submit the video task!
    try {
      console.log("================ [IMAGE_DIAGNOSTIC] BACKGROUND GENERATION SUBMIT PAYLOAD ================");
      console.log(`模特头像/Url数据长度: ${avatarUrl ? avatarUrl.length : 0} 字符`);
      console.log(`模特头像类型: ${avatarUrl && avatarUrl.startsWith("data:") ? "Base64 自定义图片" : "预设 URL 图片"}`);
      if (avatarUrl && avatarUrl.startsWith("data:")) {
        const matchMime = avatarUrl.match(/data:(image\/[a-zA-Z0-9+.-]+);base64/);
        console.log(`  - 实际上传 MIME 类型: ${matchMime ? matchMime[1] : "未知"}`);
        console.log(`  - 上传前是否经过 canvas 压缩: 否 (直接使用上传的原始 Base64 数据)`);
      }
      console.log(`最长边尺寸配置 (maxSideSize): ${targetMaxSide}`);
      console.log(`算力配置类型 (instanceType): ${targetInstanceType}`);
      console.log(`音频数据/Url长度: ${successUrl ? successUrl.length : 0} 字符`);
      console.log("=======================================================================================");

      const payload = {
        avatarUrl,
        promptText: prompt,
        maxSideSize: targetMaxSide,
        instanceType: targetInstanceType,
        audioBase64: successUrl
      };

      const response = await fetch("/api/runninghub/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error(`视频生成请求失败: HTTP ${response.status}`);
      }

      const data = await response.json();
      const realVideoTaskId = data.taskId;

      if (!realVideoTaskId) {
        throw new Error("合成服务任务 ID 异常");
      }

      // Convert tempTaskId to realVideoTaskId in our historyTasks!
      setHistoryTasks(prev => {
        const updated = prev.map(t => {
          if (t.taskId === tempTaskId) {
            return {
              ...t,
              taskId: realVideoTaskId, // Swap temp with real video ID
              status: 'QUEUED' as const,
              progress: 5,
              audioStatus: 'success' as const,
              autoKnowledgeSpec
            };
          }
          return t;
        });
        localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
        return updated;
      });

      // Update active viewing pointers if needed
      setActiveTaskId(prev => {
        if (prev === tempTaskId) {
          setActiveTaskStatus('QUEUED');
          setPollingProgress(5);
          return realVideoTaskId;
        }
        return prev;
      });

      showToast("🚀 数字人生成任务已提交，开始排队生成...");
    } catch (err: any) {
      console.error("Background video generate submit failed:", err);
      const errMsg = err.message || "视频生成提交错误";

      setHistoryTasks(prev => {
        const updated = prev.map(t => {
          if (t.taskId === tempTaskId) {
            return {
              ...t,
              status: 'FAILED' as const,
              error: errMsg
            };
          }
          return t;
        });
        localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
        return updated;
      });

      setActiveTaskId(prev => {
        if (prev === tempTaskId) {
          setActiveTaskStatus('FAILED');
          setActiveTaskError(errMsg);
        }
        return prev;
      });
    }
  };

  const getAvatarVideoUrl = (task: any): string | null => {
    if (!task) return null;
    const url = 
      task.videoUrl ||
      task.outputUrl ||
      task.fileUrl ||
      task.downloadUrl ||
      task.finalVideoUrl ||
      task.result?.videoUrl ||
      task.result?.outputUrl ||
      task.result?.fileUrl ||
      task.result?.downloadUrl;
    return url || null;
  };

  const handleGenerateKnowledgeDirectly = () => {
    const now = Date.now();
    if (now - lastDirectClickTimeRef.current < 1500) {
      showToast("⚠️ 请勿快速重复点击");
      return;
    }
    lastDirectClickTimeRef.current = now;

    let renderResolution: string = '420p';
    let renderProfile: 'preview' | 'final' = 'preview';
    let renderMaxLongSide: number = 420;

    if (knowledgeResolution === '1920P') {
      renderResolution = '1920P';
      renderProfile = 'final';
      renderMaxLongSide = 1920;
    } else if (knowledgeResolution === '2K') {
      renderResolution = '2K';
      renderProfile = 'final';
      renderMaxLongSide = 2048;
    } else if (knowledgeResolution === '4K') {
      renderResolution = '4K';
      renderProfile = 'final';
      renderMaxLongSide = 3840;
    }

    const resolutionSpec = {
      renderProfile,
      renderMaxLongSide,
      renderResolution,
    };

    handleGenerateDigitalHuman({
      styleSpecId: selectedSpecId,
      styleSpecMarkdown: styleSpecMarkdown,
      ...resolutionSpec,
    }, true);
  };

  // Submit Generation Task
  const handleGenerateDigitalHuman = async (
    autoKnowledgeSpec?: {
      styleSpecId: string;
      styleSpecMarkdown?: string;
      renderProfile: 'preview' | 'final';
      renderMaxLongSide: number;
      renderResolution?: string;
    },
    isKnowledgeTrigger?: boolean
  ) => {
    setSelectedKnowledgeTask(null);
    // Determine avatar parameter
    let avatarUrl = "";
    let avatarName = "";
    if (selectedAvatarId === "custom") {
      if (!customAvatarBase64) {
        showToast("❌ 请先上传自定义模特图片");
        return;
      }
      avatarUrl = customAvatarBase64;
      avatarName = "自定义模特";
    } else {
      const preset = PRESET_AVATARS.find(a => a.id === selectedAvatarId);
      if (!preset) return;
      avatarUrl = preset.url;
      avatarName = preset.name;
    }

    if (isKnowledgeTrigger) {
      setKnowledgeLoading(true);
    } else {
      setGenerationLoading(true);
    }

    try {
      if (audioMode === 'tts') {
        const trimmedScript = scriptText.trim();
        if (!trimmedScript) {
          showToast("❌ 请输入需要配音的口播文案脚本");
          setGenerationLoading(false);
          setKnowledgeLoading(false);
          return;
        }

        // Check if there's a successful or generating voice clone task for this script text
        const matchingSuccessTask = voiceCloneTasks.find(t => t.scriptText === trimmedScript && t.status === 'success');
        const matchingGeneratingTask = voiceCloneTasks.find(t => t.scriptText === trimmedScript && t.status === 'generating');

        if (matchingSuccessTask) {
          const finalAudioBase64 = matchingSuccessTask.audioUrl || matchingSuccessTask.audioBase64 || null;
          if (!finalAudioBase64) {
            showToast("❌ 未找到可用的配音，无法启动数字人视频生成。");
            setGenerationLoading(false);
            setKnowledgeLoading(false);
            return;
          }
          // Directly submit the video generation task
          await submitDirectVideoGeneration(finalAudioBase64, avatarUrl, avatarName, instanceType, autoKnowledgeSpec);
        } else {
          let voiceTaskId = "";
          if (matchingGeneratingTask) {
            voiceTaskId = matchingGeneratingTask.id;
            showToast("🎙️ 检测到已有一个对应的声音合成任务正在后台运行，我们将在此为您实时等待其完成后生成视频...");
          } else {
            showToast("🎙️ 检测到该脚本尚未合成配音，正在自动为您启动声音克隆与配音合成...");
            const submittedId = await handleSynthesizeVoice();
            if (!submittedId) {
              setGenerationLoading(false);
              setKnowledgeLoading(false);
              return;
            }
            voiceTaskId = submittedId;
          }

          // Create temporary task in history tasks
          let historyAvatarUrl = avatarUrl;
          if (selectedAvatarId === "custom" && avatarUrl.startsWith("data:image")) {
            try {
              historyAvatarUrl = await shrinkBase64Image(avatarUrl, 100, 100);
            } catch (e) {
              console.error("Failed to shrink base64 for history log:", e);
            }
          }

          const tempTaskId = `tts_temp_${voiceTaskId}_${Date.now()}`;
          const tempTask: HistoryTask = {
            taskId: tempTaskId,
            avatarName,
            avatarUrl: historyAvatarUrl,
            mode: 'tts',
            prompt: promptText,
            status: 'QUEUED',
            progress: 5,
            audioStatus: 'synthesizing',
            audioProgress: 5,
            createdAt: new Date().toISOString(),
            autoKnowledgeSpec,
            maxSideSize,
            instanceType
          };

          saveHistory([tempTask, ...historyTasks]);
          setActiveTaskId(tempTaskId);
          setActiveTaskStatus('QUEUED');
          setPollingProgress(5);

          // Turn off button loading immediately so they can click again!
          setGenerationLoading(false);
          setKnowledgeLoading(false);

          // Start the background process!
          pollVoiceAndGenerateVideoBackground(voiceTaskId, tempTaskId, avatarUrl, avatarName, promptText, maxSideSize, instanceType, autoKnowledgeSpec);
        }
      } else {
        // Direct audio mode
        if (!audioBase64) {
          showToast("❌ 请上传音频文件或开始在线录制您的原声配音");
          setGenerationLoading(false);
          setKnowledgeLoading(false);
          return;
        }
        await submitDirectVideoGeneration(audioBase64, avatarUrl, avatarName, instanceType, autoKnowledgeSpec);
      }
    } catch (err: any) {
      console.error("Generate error:", err);
      showToast(`❌ 提交失败: ${err.message || err}`);
    } finally {
      setGenerationLoading(false);
      setKnowledgeLoading(false);
    }
  };

  // Generate knowledge video preview manually
  const handleGenerateKnowledgePreview = async (
    overrideVideoUrl?: string,
    overrideTaskId?: string,
    overrideResolutionSpec?: {
      renderProfile: 'preview' | 'final';
      renderMaxLongSide: number;
      renderResolution?: string;
    },
    preventTabSwitch?: boolean
  ) => {
    let videoUrl = overrideVideoUrl;
    let taskId = overrideTaskId;

    if (!videoUrl && !taskId) {
      if (videoSourceType === 'upload') {
        if (!uploadedVideoUrl) {
          showToast("❌ 请先上传您的本地视频！");
          return;
        }
        if (isTranscribingUploadedVideoRef.current) {
          showToast("🎙️ 正在识别音频文案，等字幕准备好后再发送生成请求。");
          return;
        }
        if (uploadedVideoTranscriptionErrorRef.current) {
          showToast(`❌ ${uploadedVideoTranscriptionErrorRef.current}`);
          return;
        }
        if (!uploadedSrtCaptionsRef.current || uploadedSrtCaptionsRef.current.length === 0) {
          showToast("🎙️ 正在准备识别音频文案，请稍等...");
          startTranscribingUploadedVideo(uploadedVideoUrl);
          return;
        }
        // Check if we have already created a history task for this uploaded video URL
        const existingTask = [...historyTasks].find(t => t.videoUrl === uploadedVideoUrl);
        if (existingTask) {
          taskId = existingTask.taskId;
        } else {
          taskId = createHistoryTaskForUploadedVideo(uploadedVideoUrl, uploadedVideoFilename || "自定义上传视频");
        }
        videoUrl = uploadedVideoUrl;
      } else {
        videoUrl = activeTaskVideoUrl || undefined;
        taskId = activeTaskId || undefined;
      }
    }

    if (!videoUrl) {
      showToast("❌ 请先确保已经生成并成功加载口播数字人视频，或者选择上传本地视频！");
      return;
    }

    setIsKMonitorCleared(false);

    if (taskId) {
      setActiveTaskId(taskId);
    }
    if (!preventTabSwitch) {
      setCurrentTab('knowledge');
    }

    let avatarTask = historyTasks.find(t => t.taskId === taskId);
    if (!avatarTask && taskId) {
      avatarTask = {
        taskId: taskId,
        avatarName: uploadedVideoFilename || "自定义上传视频",
        avatarUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=120&auto=format&fit=crop&q=60",
        mode: 'audio',
        prompt: "本地上传视频生成知识讲解版",
        status: 'SUCCESS',
        progress: 100,
        videoUrl: videoUrl,
        createdAt: new Date().toLocaleString(),
        knowledgeVideo: {
          status: 'idle',
          outputs: {
            captions: uploadedSrtCaptionsRef.current || undefined
          }
        } as any
      };
    }

    if (!avatarTask) {
      showToast("❌ 无法定位当前的数字人任务，提交失败。");
      return;
    }

    // Determine config resolution
    let renderResolution: string = '420p';
    let renderProfile: 'preview' | 'final' = 'preview';
    let renderMaxLongSide: number = 420;

    if (overrideResolutionSpec) {
      renderProfile = overrideResolutionSpec.renderProfile;
      renderMaxLongSide = overrideResolutionSpec.renderMaxLongSide;
      renderResolution = overrideResolutionSpec.renderResolution || '420p';
    } else {
      renderResolution = knowledgeResolution;
      if (knowledgeResolution === '1920P') {
        renderProfile = 'final';
        renderMaxLongSide = 1920;
      } else if (knowledgeResolution === '2K') {
        renderProfile = 'final';
        renderMaxLongSide = 2048;
      } else if (knowledgeResolution === '4K') {
        renderProfile = 'final';
        renderMaxLongSide = 3840;
      }
    }

    const config = {
      styleSpecId: selectedSpecId,
      styleSpecMarkdown: styleSpecMarkdown,
      renderProfile,
      renderMaxLongSide,
      renderResolution
    };

    await startKnowledgeGenerationForAvatarTask(avatarTask, config);
  };

  // Confirm style and transition to standard generation
  const handleConfirmStyle = async (task: any, activeKTask: any) => {
    const kTaskId = activeKTask?.taskId;
    if (!kTaskId) {
      showToast("❌ 任务 ID 不存在，无法确认画风");
      return;
    }

    setConfirmingStyle(true);
    try {
      const response = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/task/${kTaskId}/confirm-style`, {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "确认画风失败");
      }

      showToast("✅ 风格已确认！正在为您开始生成最终的知识讲解视频...");
      
      const fields = {
        status: 'running' as const,
        message: '画风已确认，开始渲染最终视频...'
      };

      if (activeTaskId === task.taskId) {
        setKnowledgeTask(prev => ({
          ...prev,
          ...fields
        }));
      }

      setKnowledgeTasks(prev => ({
        ...prev,
        [task.taskId]: {
          ...(prev[task.taskId] || {}),
          ...fields
        }
      }));

      updateHistoryTaskKnowledgeVideo(task.taskId, fields);

    } catch (err: any) {
      console.error("Confirm style failed:", err);
      showToast(`❌ 确认画风失败: ${err.message || err}`);
    } finally {
      setConfirmingStyle(false);
    }
  };

  // Format recording seconds to MM:SS
  const formatSeconds = (sec: number): string => {
    const mins = Math.floor(sec / 60);
    const secs = sec % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  // Delete history task
  const handleDeleteHistoryTask = (taskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const filtered = historyTasks.filter(t => t.taskId !== taskId);
    saveHistory(filtered);
    showToast("🗑️ 任务记录已清除");
  };

  // Delete knowledge task only (does not delete digital human task)
  const handleDeleteKnowledgeTask = (taskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setHistoryTasks(prev => {
      const updated = prev.map(task => {
        if (task.taskId === taskId) {
          const { knowledgeVideo, ...rest } = task;
          return rest;
        }
        return task;
      });
      try {
        localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(updated));
        localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
      } catch (err) {
        console.error("Failed to save history on deleting knowledge task:", err);
      }
      return updated;
    });

    setKnowledgeTasks(prev => {
      const copy = { ...prev };
      delete copy[taskId];
      return copy;
    });

    if (activeTaskId === taskId) {
      setKnowledgeTask({ status: 'idle' });
    }

    showToast("🗑️ 知识讲解版任务记录已清除");
  };

  const handleClearAllKnowledgeTasks = () => {
    setHistoryTasks(prev => {
      const updated = prev.map(task => {
        const { knowledgeVideo, ...rest } = task;
        return rest;
      });
      try {
        localStorage.setItem("seven_avatar_tasks_history", JSON.stringify(updated));
        localStorage.setItem("runninghub_avatar_tasks_v2", JSON.stringify(updated));
      } catch (err) {
        console.error("Failed to save history on clearing knowledge tasks:", err);
      }
      return updated;
    });
    setKnowledgeTasks({});
    setKnowledgeTask({ status: 'idle' });
    setPreviewKTaskId(null);
    setIsKMonitorCleared(true);
    showToast("🧹 已清空所有知识讲解版任务记录");
  };

  const handleClearAllVoiceTasks = () => {
    saveVoiceTasks([]);
    showToast("🧹 已清空所有声音合成/克隆任务记录");
  };

  const handleGoToKnowledge = (task: HistoryTask) => {
    // 1. Select the history task
    handleSelectHistoryTask(task);
    setPreviewKTaskId(task.taskId);
    setVideoSourceType('avatar');
    
    // 2. Check if already generated
    const kTask: any = getCanonicalKTask(task);
    const kVideoUrl = getKnowledgeVideoUrl(kTask, task);
    const isGenerated = kTask && (kTask.status === 'success' || kTask.status === 'completed') && !!kVideoUrl;
    
    // 3. Set custom chat messages matching wait state
    const welcomeMsg: ChatMessage = {
      id: 'welcome-avatar',
      sender: 'assistant',
      text: '已带入口播视频，可以发送修改要求或开始生成知识讲解版视频。',
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    };
    
    const msgs = [welcomeMsg];
    
    if (isGenerated) {
      const activePreviewUrl = kVideoUrl;
                               
      const activeWorkbenchUrl = kTask.workbenchUrl || kTask.outputs?.workbenchUrl || kTask.outputs?.url;
                               
      if (activePreviewUrl) {
        msgs.push({
          id: 'welcome-history-video',
          sender: 'assistant',
          text: '这是为您生成的最新一版知识讲解版视频：',
          time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
          videoUrl: activePreviewUrl,
          workbenchUrl: activeWorkbenchUrl
        });
      }
      
      setChatMessages(msgs);
      setLastBroughtInVideoId(task.taskId);
      setCurrentTab('knowledge');
      showToast("📋 已带入已生成的知识讲解版视频与上下文。您可以发送微调修改指令！");
    } else {
      setChatMessages(msgs);
      setLastBroughtInVideoId(task.taskId);
      setCurrentTab('knowledge');
      showToast("📋 已带入口播视频，您可以发送修改要求或开始生成知识讲解版视频。");
    }
  };

  // Load old task directly into active viewer
  const handleSelectHistoryTask = (task: HistoryTask) => {
    setSelectedKnowledgeTask(null);
    if (task.status === 'SUCCESS' && task.videoUrl) {
      setActiveTaskVideoUrl(task.videoUrl);
      setActiveTaskStatus('SUCCESS');
      setActiveTaskId(task.taskId);
      setActiveTaskError(null);
      setPollingProgress(100);
      
      // Load knowledgeVideo if present, otherwise reset to idle
      const currentKTask = getCanonicalKTask(task);
      if (currentKTask) {
        setKnowledgeTask(currentKTask);
      } else {
        setKnowledgeTask({ status: 'idle' });
      }
      
      showToast(`🎬 已载入历史生成的数字人视频`);
    } else {
      // Re-poll or show state
      setActiveTaskId(task.taskId);
      setActiveTaskStatus(task.status);
      setActiveTaskError(task.error || null);
      setActiveTaskVideoUrl(undefined as any);
      setPollingProgress(task.progress || 5);
      
      const currentKTask = getCanonicalKTask(task);
      if (currentKTask) {
        setKnowledgeTask(currentKTask);
      } else {
        setKnowledgeTask({ status: 'idle' });
      }
      showToast(`📡 正在重新拉取任务进度`);
    }
  };

  // Helper to handle video/srt downloads securely
  const handleDownloadVideo = (url: string) => {
    try {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      const filename = url.substring(url.lastIndexOf('/') + 1) || 'download.mp4';
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast("📥 正在开始下载文件...");
    } catch (err) {
      console.error("Failed to download file:", err);
      window.open(url, '_blank');
    }
  };

  // Helper to copy links securely with fallback
  const handleCopyLink = (url: string) => {
    try {
      navigator.clipboard.writeText(url);
      showToast("📋 视频直链已成功复制到剪贴板！");
    } catch (err) {
      console.error("Clipboard copy failed, using fallback:", err);
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      showToast("📋 视频直链已复制到剪贴板！");
    }
  };

  const renderKnowledgeTaskBar = (targetTask: HistoryTask, activeKTask: any) => {
    const activePreviewUrl = (activeKTask && (activeKTask.status === 'success' || activeKTask.status === 'completed')) ? getKnowledgeVideoUrl(activeKTask, targetTask) : null;

    return (
      <div className="bg-card border border-line rounded-2xl shadow-sm p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-5 text-left">
          {/* Left: Video / Avatar Thumbnail */}
          <div className="flex items-center gap-4">
            <div className="h-16 w-12 rounded-lg overflow-hidden border border-line bg-muted flex-shrink-0 relative group">
              <img src={targetTask.avatarUrl} alt="Avatar" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <Video className="w-4 h-4 text-white" />
              </div>
            </div>
            
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black text-ink truncate">{targetTask.avatarName}</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1.5 ${
                  (activeKTask.status === 'success' || activeKTask.status === 'completed')
                    ? 'bg-green-soft text-green'
                    : activeKTask.status === 'submitting' || activeKTask.status === 'running' || activeKTask.status === 'queued'
                    ? 'bg-orange-soft text-orange animate-pulse'
                    : activeKTask.status === 'failed'
                    ? 'bg-red-500/10 text-red-500'
                    : 'bg-paper-dark text-muted'
                }`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${
                    (activeKTask.status === 'success' || activeKTask.status === 'completed')
                      ? 'bg-green'
                      : activeKTask.status === 'submitting' || activeKTask.status === 'running' || activeKTask.status === 'queued'
                      ? 'bg-orange animate-ping'
                      : activeKTask.status === 'failed'
                      ? 'bg-red-500'
                      : 'bg-muted'
                  }`} />
                  <span>
                    {(activeKTask.status === 'success' || activeKTask.status === 'completed')
                      ? '成功'
                      : activeKTask.status === 'submitting' || activeKTask.status === 'running' || activeKTask.status === 'queued'
                      ? `生成中 ${activeKTask.progress || 0}%`
                      : activeKTask.status === 'failed'
                      ? '失败'
                      : '未生成'}
                  </span>
                </span>
              </div>
              
              <div className="flex items-center gap-3 text-[10px] text-muted flex-wrap font-mono">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{targetTask.createdAt}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Middle: Message & Error info */}
          <div className="flex-1 min-w-0 bg-card border border-line rounded-xl p-3 flex flex-col justify-center">
            <span className="text-[9px] font-black text-muted tracking-wider uppercase font-mono block mb-1 text-left">
              {activeKTask.status === 'failed' ? '错误详情' : '状态消息'}
            </span>
            <p className={`text-xs font-medium truncate text-left ${activeKTask.status === 'failed' ? 'text-red-500 font-mono' : 'text-ink'}`}>
              {activeKTask.status === 'failed'
                ? (activeKTask.error || '未知合成错误，请点击右侧按钮重试')
                : (activeKTask.status === 'success' || activeKTask.status === 'completed')
                ? '该视频的知识讲解版已经成功生成，下方智能剪辑工作区已载入！'
                : activeKTask.status === 'submitting' || activeKTask.status === 'running' || activeKTask.status === 'queued'
                ? (activeKTask.message || '正在排队或合成中，请保持网页开启...')
                : '该口播数字人尚未生成知识讲解版，点击右侧按钮即可一键开始合成。'}
            </p>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {activeKTask.status === 'idle' || !activePreviewUrl ? (
              <button
                onClick={() => handleGenerateKnowledgePreview(targetTask.videoUrl, targetTask.taskId)}
                className="py-2.5 px-4 bg-gradient-to-r from-orange to-red-500 text-white font-black text-xs rounded-xl flex items-center gap-1.5 shadow-md hover:opacity-95 transition-all cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                <span>生成420p知识预览</span>
              </button>
            ) : activeKTask.status === 'submitting' || activeKTask.status === 'running' || activeKTask.status === 'queued' ? (
              <div className="flex flex-col items-center justify-center py-1 px-3 border border-orange/20 bg-orange/5 rounded-xl">
                <span className="text-[10px] text-orange font-mono font-bold animate-pulse">正在处理中...</span>
                <span className="text-xs text-ink font-black font-mono">{activeKTask.progress || 0}%</span>
              </div>
            ) : (
              <>
                <button
                  onClick={() => handleGenerateKnowledgePreview(targetTask.videoUrl, targetTask.taskId)}
                  className="py-2.5 px-3 bg-paper border border-line hover:bg-card text-ink font-black text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>重新生成</span>
                </button>
                <button
                  onClick={() => {
                    const el = document.getElementById('remotion-workbench-anchor');
                    if (el) {
                      el.scrollIntoView({ behavior: 'smooth' });
                    } else {
                      showToast("已处于编辑工作区");
                    }
                  }}
                  className="py-2.5 px-4 bg-orange text-white font-black text-xs rounded-xl flex items-center gap-1.5 shadow hover:bg-orange/90 transition-all cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>查看编辑工作区</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderKnowledgeWorkspace = () => {
    return (
      <section className="bg-card border border-line rounded-3xl p-6 sm:p-8 shadow-sm h-[720px] flex flex-col justify-between animate-in fade-in duration-200" id="knowledge-studio-container">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-line gap-4 shrink-0">
          <div>
            <h3 className="text-2xl font-black text-ink tracking-tight flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-orange" />
              <span>知识讲解视频生成与修改</span>
            </h3>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              在这里，您可以通过对话或上传附件，一键智能制作和微调知识讲解版视频。
            </p>
          </div>
          
          <div className="flex items-center gap-2 self-start md:self-auto">
            <button 
              onClick={() => {
                const welcomeMsg: ChatMessage = {
                  id: 'welcome-general',
                  sender: 'assistant',
                  text: '请上传视频即可开始制作；图片、字幕或其他文件可作为补充素材上传。',
                  time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
                };
                setChatMessages([welcomeMsg]);
                setStagedFiles([]);
                setVideoSourceType('avatar');
                setUploadedVideoUrl(null);
                setUploadedVideoFilename(null);
                setUploadedSrtUrl(null);
                setUploadedSrtFilename(null);
                setUploadedSrtCaptions(null);
                setLastBroughtInVideoId(null);
                setActiveTaskId(null);
                localStorage.setItem("seven_avatar_knowledge_chat_messages", JSON.stringify([welcomeMsg]));
                localStorage.removeItem("seven_avatar_knowledge_staged_files");
                localStorage.removeItem("seven_avatar_knowledge_video_source_type");
                localStorage.removeItem("seven_avatar_knowledge_uploaded_video_url");
                localStorage.removeItem("seven_avatar_knowledge_uploaded_video_filename");
                localStorage.removeItem("seven_avatar_knowledge_uploaded_srt_url");
                localStorage.removeItem("seven_avatar_knowledge_uploaded_srt_filename");
                localStorage.removeItem("seven_avatar_knowledge_uploaded_srt_captions");
                localStorage.removeItem("seven_avatar_last_brought_in_video_id");
                localStorage.removeItem("seven_avatar_active_task_id");
                showToast("🧹 已清空对话历史，开启新对话");
              }}
              className="btn text-xs bg-red-50/50 border border-red-100 hover:bg-red-50 text-red-500 font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>新建对话</span>
            </button>

            <button 
              onClick={() => setCurrentTab('avatar')}
              className="btn text-xs bg-paper border border-line hover:bg-card text-muted hover:text-ink font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
            >
              <span>返回口播数字人</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Local Permission Toggle Card */}
        <div className="mt-4 px-4 py-3 bg-card border border-line rounded-2xl shadow-sm flex items-start sm:items-center justify-between gap-4 shrink-0 shadow-sm">
          <div className="flex items-start gap-3 text-left">
            <div className={`p-2 rounded-xl shrink-0 ${localPermissionEnabled ? 'bg-green/10 text-green-600' : 'bg-muted/10 text-muted'}`}>
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-ink flex items-center gap-2">
                <span>高级本地授权</span>
                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${localPermissionEnabled ? 'bg-green/10 text-green-600' : 'bg-muted/15 text-muted'}`}>
                  {localPermissionEnabled ? '已授权本期会话' : '未授权'}
                </span>
              </h4>
              <p className="text-[11px] text-muted leading-relaxed mt-0.5">
                允许本地视频助手在本次会话内自动完成视频制作、渲染、素材检索和工作区文件处理。涉及删除、安装软件、上传隐私资料、账号操作时仍需确认。
              </p>
              <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-bold">
                <span className={`inline-block h-1.5 w-1.5 rounded-full ${
                  dangerousActions.length > 0 
                    ? 'bg-red-500 animate-pulse' 
                    : (localAssistantConnected ? 'bg-green-500' : 'bg-zinc-400')
                }`} />
                <span className={dangerousActions.length > 0 ? 'text-red-500' : 'text-muted'}>
                  需要确认的本地操作：{
                    dangerousActions.length > 0 
                      ? `${dangerousActions.length} 项` 
                      : (localAssistantConnected ? '无' : '本地助手未连接')
                  }
                </span>
              </div>
            </div>
          </div>
          <div className="flex-shrink-0 self-center">
            <button
              onClick={() => handleToggleLocalPermission(!localPermissionEnabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${localPermissionEnabled ? 'bg-orange' : 'bg-muted/30'}`}
              role="switch"
              aria-checked={localPermissionEnabled}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${localPermissionEnabled ? 'translate-x-5' : 'translate-x-0'}`}
              />
            </button>
          </div>
        </div>

        {/* Chat History Container */}
        <div className="flex-1 overflow-y-auto py-6 space-y-6 min-h-0 pr-2 mt-2">
          {chatMessages.map((msg) => {
            const isUser = msg.sender === 'user';
            
            // Resolve actual status and cancellation of the task associated with this message
            const parentTaskForMsg = msg.taskId ? historyTasks.find(t => t.taskId === msg.taskId) : null;
            const kTask = parentTaskForMsg ? getCanonicalKTask(parentTaskForMsg) : (msg.taskId ? knowledgeTasks[msg.taskId] : null);
            const isCanceled = kTask?.isCanceled || kTask?.status === 'canceled' || (msg.taskId && canceledTasksRef.current.has(msg.taskId)) || kTask?.message === '已关闭当前执行';
            
            const displayPending = msg.isPending && !isCanceled;
            
            let displayText = msg.text;
            if (displayText === "请上传一个视频、图片或字幕文件，并告诉我想如何制作或修改它！" || 
                displayText === "您好！我是您的智能视频制作助手。请上传视频即可开始制作；图片、字幕或其他文件可作为补充素材上传。" ||
                (displayText && displayText.includes("请上传一个视频、图片或字幕文件"))) {
              displayText = "请上传视频即可开始制作；图片、字幕或其他文件可作为补充素材上传。";
            }
            if (isCanceled) {
              displayText = "已关闭当前执行";
            } else if (kTask?.status === 'failed') {
              displayText = "生成失败";
            } else if (kTask?.status === 'success' || kTask?.status === 'completed') {
              displayText = "生成完成";
            }

            const getCanCancel = (tid: string) => {
              if (canceledTasksRef.current.has(tid)) return false;
              const parentT = historyTasks.find(t => t.taskId === tid);
              const kt = parentT ? getCanonicalKTask(parentT) : knowledgeTasks[tid];
              if (!kt) return false;
              const status = (kt.status || '').toLowerCase();
              if (['failed', 'success', 'completed', 'canceled'].includes(status) || kt.isCanceled) {
                return false;
              }
              // Only when status is queued / running / style_review AND canCancel is true
              return ['queued', 'running', 'style_review'].includes(status) && kt.canCancel === true;
            };

            const showCancelBtn = msg.taskId && getCanCancel(msg.taskId) && !isCanceled;

            return (
              <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'} animate-in fade-in duration-200`}>
                <div className={`flex items-start gap-3 max-w-[85%] ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                  {/* Avatar */}
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border text-[10px] font-bold ${
                    isUser ? 'bg-orange/10 border-orange/25 text-orange' : 'bg-paper border-line text-ink'
                  }`}>
                    {isUser ? 'ME' : 'AI'}
                  </div>

                  {/* Message Content Bubble */}
                  <div className={`rounded-2xl p-4 text-xs leading-relaxed shadow-sm space-y-2 ${
                    isUser 
                      ? 'bg-orange text-white rounded-tr-none' 
                      : 'bg-paper border border-line text-ink rounded-tl-none'
                  }`}>
                    <div className="prose prose-sm dark:prose-invert">
                      <p className="font-medium whitespace-pre-wrap">{displayText}</p>
                    </div>

                    {/* Pending Spinner */}
                    {displayPending && (
                      <div className="space-y-2 mt-1 text-left">
                        <div className="flex items-center gap-2 text-[10px] font-bold animate-pulse opacity-80">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{msg.pendingText || "正在思考..."}</span>
                        </div>
                        {showCancelBtn && (
                          <button
                            onClick={async () => {
                              try {
                                showToast("正在请求关闭任务...");
                                const res = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/task/${msg.taskId}/cancel`, {
                                  method: "POST"
                                });
                                if (!res.ok) {
                                  throw new Error("取消失败");
                                }
                                let backendTaskData: any = null;
                                try {
                                  backendTaskData = await res.json();
                                } catch (e) {
                                  console.warn("Could not parse cancel response JSON:", e);
                                }
                                showToast("⏹️ 任务已关闭");
                                handleTaskCanceled(msg.taskId!, msg.id, backendTaskData);
                              } catch (err: any) {
                                showToast(`❌ 关闭失败: ${err.message || err}`);
                              }
                            }}
                            className="px-2.5 py-1 bg-red-500/10 hover:bg-red-500 border border-red-500/20 hover:border-red-500 text-red-500 hover:text-white rounded-lg text-[9px] font-bold flex items-center gap-1 transition-all cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>关闭当前执行</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Render Image Attachments / Outputs */}
                    {msg.imageUrl && (
                      <div className="mt-2 rounded-xl overflow-hidden border border-line/30 bg-card max-w-xs shadow-sm">
                        <img src={msg.imageUrl} alt="AI Output" className="w-full object-cover" referrerPolicy="no-referrer" />
                      </div>
                    )}

                    {/* Render Style Review Preview and Confirmation */}
                    {msg.isStyleReview && msg.stylePreviewImages && msg.stylePreviewImages.length > 0 && (
                      <div className="space-y-3 mt-3 max-w-md text-left">
                        <div className="grid grid-cols-3 gap-2">
                          {msg.stylePreviewImages.map((imgUrl: string, idx: number) => (
                            <div key={idx} className="aspect-video rounded-lg overflow-hidden border border-line bg-card relative shadow-sm cursor-pointer hover:opacity-90 group">
                              <img src={imgUrl} alt={`风格预览 ${idx + 1}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <span className="text-[9px] text-white font-bold">预览 {idx + 1}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                        <button
                          onClick={async () => {
                            const parentTask = historyTasks.find(t => t.taskId === (activeTaskId || msg.taskId));
                            const activeK = parentTask ? getCanonicalKTask(parentTask) : undefined;
                            if (parentTask) {
                              await handleConfirmStyle(parentTask, activeK);
                              // Restart polling!
                              const newAiMsgId = Math.random().toString();
                              setChatMessages(prev => [
                                ...prev.map(m => m.id === msg.id ? { ...m, isStyleReview: false } : m),
                                {
                                  id: newAiMsgId,
                                  sender: 'assistant',
                                  text: '⚙️ 风格已确认，正在渲染最终视频...',
                                  time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
                                  isPending: true,
                                  pendingText: "渲染最终视频..."
                                }
                              ]);
                              pollTaskStatus(parentTask.taskId, newAiMsgId);
                            } else {
                              showToast("❌ 无法获取关联的任务上下文");
                            }
                          }}
                          className="w-full py-2.5 bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600 text-white font-extrabold text-[11px] rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>确认风格并生成视频</span>
                        </button>
                      </div>
                    )}

                    {/* Render Video Player & Download Button */}
                    {msg.videoUrl && (
                      <div className="mt-3 rounded-2xl overflow-hidden bg-neutral-950 border border-neutral-800 p-2 max-w-[280px] shadow-lg relative">
                        <div className="relative w-full aspect-[9/16] bg-black rounded-lg overflow-hidden">
                          <video 
                            src={msg.videoUrl} 
                            controls 
                            controlsList="nodownload"
                            className="w-full h-full object-contain"
                            playsInline
                          />
                          {/* Workbench button on top left of the video */}
                          <button
                            onClick={() => handleOpenWorkbench(undefined, msg.workbenchUrl)}
                            className="absolute top-2.5 left-2.5 z-10 px-2 py-1.5 bg-black/60 hover:bg-cyan-500 text-white rounded-lg transition-all cursor-pointer shadow border border-white/10 flex items-center gap-1 text-[10px] font-bold"
                            title="视频工作台"
                          >
                            <Sparkles className="w-3 h-3 text-cyan-400 shrink-0" />
                            <span>工作台</span>
                          </button>
                          {/* Download button on top right of the video */}
                          <button
                            onClick={() => handleDownloadVideo(msg.videoUrl!)}
                            className="absolute top-2.5 right-2.5 z-10 p-2 bg-black/60 hover:bg-black/80 text-white rounded-full transition-all cursor-pointer shadow border border-white/10 flex items-center justify-center"
                            title="下载视频"
                            aria-label="下载视频"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}



                    {/* Event Timeline (Execution Dynamics) */}
                    {msg.events && msg.events.length > 0 && (
                      <div className="mt-4 p-3 bg-paper border border-line rounded-xl space-y-3 max-w-md animate-in fade-in slide-in-from-bottom duration-300">
                        <div className="flex items-center gap-1.5 text-[10px] font-black text-muted uppercase tracking-wider mb-2">
                          <Activity className="w-3.5 h-3.5 text-cyan-500 animate-pulse shrink-0" />
                          <span>执行动态时间线</span>
                        </div>
                        <div className="space-y-3 relative pl-4 border-l border-line/50">
                          {msg.events.map((rawEvt: any, idx: number) => {
                            const evt = cleanAndTranslateTimelineEvent(rawEvt);
                            if (!evt) return null;

                            return (
                              <div key={idx} className="relative text-left space-y-0.5">
                                {/* Connector Circle */}
                                <div className={`absolute -left-[20.5px] top-1 h-2 w-2 rounded-full border border-card ${
                                  idx === msg.events.length - 1 ? 'bg-cyan-500 animate-ping' : 'bg-muted'
                                }`} />
                                {idx === msg.events.length - 1 && (
                                  <div className="absolute -left-[20.5px] top-1 h-2 w-2 rounded-full bg-cyan-500" />
                                )}
                                
                                {evt.title && (
                                  <h5 className="text-[11px] font-bold text-ink leading-tight flex items-center gap-1">
                                    {evt.title}
                                  </h5>
                                )}
                                {evt.message && (
                                  <p className="text-[10px] text-muted leading-relaxed">
                                    {evt.message}
                                  </p>
                                )}
                                {evt.detail && (
                                  <p className="text-[9px] text-muted bg-card/40 border border-line/30 p-1.5 rounded-lg font-mono leading-normal mt-1 max-h-[80px] overflow-y-auto">
                                    {evt.detail}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Render File Card Attachments */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {msg.attachments
                          .filter(file => {
                            const nameLower = file.name.toLowerCase();
                            const mimeLower = (file.mimeType || '').toLowerCase();
                            return !nameLower.endsWith('.srt') && 
                                   !nameLower.endsWith('.json') && 
                                   nameLower !== '字幕文件.srt' && 
                                   nameLower !== '时间轴方案.json' &&
                                   !mimeLower.includes('json') &&
                                   !mimeLower.includes('srt') &&
                                   !mimeLower.includes('plain');
                          })
                          .map((file, idx) => (
                            <div key={idx} className="flex items-center justify-between p-2.5 bg-card border border-line rounded-xl max-w-sm gap-4">
                              <div className="flex items-center gap-2 overflow-hidden">
                                <FileText className="w-4 h-4 text-orange shrink-0" />
                                <div className="text-[11px] leading-tight overflow-hidden text-left">
                                  <p className="font-bold text-ink truncate">{file.name}</p>
                                </div>
                              </div>
                              <button
                                onClick={() => handleDownloadVideo(file.url)}
                                className="text-[10px] text-orange hover:text-orange/80 font-bold flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <Download className="w-3 h-3" />
                                <span>下载</span>
                              </button>
                            </div>
                          ))}
                      </div>
                    )}

                    <div className="flex items-center justify-end">
                      <p className={`text-[9px] font-mono mt-1 ${isUser ? 'text-white/60' : 'text-muted'}`}>
                        {msg.time}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={chatEndRef} />
        </div>

        {/* Input Bar Section */}
        <div className="border-t border-line pt-4 bg-card shrink-0">
          {/* Staged Upload Files List */}
          {stagedFiles.length > 0 && (
            <div className="flex flex-wrap gap-2 p-3 bg-paper border border-line rounded-t-2xl max-h-24 overflow-y-auto">
              {stagedFiles.map((file, idx) => (
                <div key={idx} className="flex items-center gap-1.5 px-2.5 py-1 bg-card border border-line rounded-lg text-xs font-bold shadow-sm">
                  <FileText className="w-3.5 h-3.5 text-orange" />
                  <span className="truncate max-w-[150px] text-ink">{file.name}</span>
                  <button
                    onClick={() => setStagedFiles(prev => prev.filter((_, i) => i !== idx))}
                    className="text-muted hover:text-red-500 rounded-full hover:bg-paper p-0.5 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Upload Status / Progress Indicator */}
          {isUploadingFile && (
            <div className="flex items-center gap-2 p-2 bg-orange/5 text-orange text-xs font-bold border border-orange/15 rounded-t-2xl px-4 animate-pulse">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>正在上传媒体附件...</span>
            </div>
          )}

          {/* Active Running Task Guidance Banner */}
          {(() => {
            if (!selectedKnowledgeTask) return null;
            const liveSelectedTask = historyTasks.find(t => t.taskId === selectedKnowledgeTask.taskId) || selectedKnowledgeTask;
            const liveKTask = getCanonicalKTask(liveSelectedTask);
            const kVideoStatus = (liveSelectedTask?.knowledgeVideo?.status || '').toLowerCase();
            const kTaskStatus = (liveKTask?.status || '').toLowerCase();

            const isRunningK = ['queued', 'running', 'submitting', 'style_review'].includes(kVideoStatus) || 
                               ['queued', 'running', 'submitting', 'style_review'].includes(kTaskStatus);

            const isCompletedK = ['success', 'completed'].includes(kVideoStatus) || 
                                 ['success', 'completed'].includes(kTaskStatus);

            if (isRunningK) {
              return (
                <div className="flex items-center justify-between px-4 py-2.5 bg-cyan-500/5 border border-cyan-500/15 rounded-2xl mb-2 text-[11px] animate-in slide-in-from-bottom duration-200 text-left">
                  <div className="text-cyan-600 font-bold flex items-center gap-1.5 min-w-0">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-500 shrink-0" />
                    <span className="truncate">当前视频正在生成，继续输入会作为本次视频的修改要求。</span>
                  </div>
                  <button
                    onClick={() => {
                      setActiveTaskId(null);
                      setSelectedKnowledgeTask(null);
                      showToast("💡 已退出当前任务，现在发送消息将开启全新并发任务。");
                    }}
                    className="px-2.5 py-1 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg font-black text-[10px] cursor-pointer transition-colors shrink-0 ml-3 shadow-sm"
                  >
                    明确新建任务
                  </button>
                </div>
              );
            }

            if (isCompletedK) {
              return (
                <div className="flex items-center justify-between px-4 py-2.5 bg-emerald-500/5 border border-emerald-500/15 rounded-2xl mb-2 text-[11px] animate-in slide-in-from-bottom duration-200 text-left">
                  <div className="text-emerald-600 font-bold flex items-center gap-1.5 min-w-0">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="truncate">可以继续发送修改要求来调整当前视频。</span>
                  </div>
                </div>
              );
            }

            return null;
          })()}

          {/* ChatGPT/Codex bottom input block */}
          <div className="relative flex items-center bg-card border border-line rounded-2xl shadow-sm p-2.5 shadow-sm">
            {/* Attachment Actions buttons group */}
            <div className="flex items-center gap-1.5 px-1 shrink-0">
              <button
                onClick={() => triggerFileInput('video/*')}
                disabled={isUploadingFile}
                className="p-2 hover:bg-card hover:text-orange text-muted rounded-xl transition-all cursor-pointer disabled:opacity-50"
                title="上传视频"
              >
                <Video className="w-4 h-4" />
              </button>
              <button
                onClick={() => triggerFileInput('image/*')}
                disabled={isUploadingFile}
                className="p-2 hover:bg-card hover:text-orange text-muted rounded-xl transition-all cursor-pointer disabled:opacity-50"
                title="上传图片"
              >
                <Image className="w-4 h-4" />
              </button>
              <button
                onClick={() => triggerFileInput('*')}
                disabled={isUploadingFile}
                className="p-2 hover:bg-card hover:text-orange text-muted rounded-xl transition-all cursor-pointer disabled:opacity-50"
                title="上传文件"
              >
                <Paperclip className="w-4 h-4" />
              </button>
            </div>

            {/* Input TextBox */}
            <input 
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSendChatMessage();
              }}
              onPaste={handlePaste}
              placeholder="发送您的微调指令，或上传源视频即可制作成片..."
              className="flex-1 px-3 py-2 text-xs bg-transparent border-0 outline-none text-ink placeholder:text-muted/50 focus:ring-0"
              disabled={isUploadingFile}
            />

            {/* Send Button */}
            <button
              onClick={handleSendChatMessage}
              disabled={!chatInput.trim() && stagedFiles.length === 0}
              className="p-2.5 bg-orange disabled:bg-muted text-white rounded-xl flex items-center justify-center transition-all cursor-pointer shadow-sm hover:opacity-90 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>
    );
  };

  const renderKnowledgeWorkspaceOld = () => {
    let targetTask = activeTaskId ? historyTasks.find(t => t.taskId === activeTaskId) : null;
    if (!targetTask && videoSourceType === 'upload' && uploadedVideoUrl) {
      targetTask = [...historyTasks].find(t => t.videoUrl === uploadedVideoUrl) || null;
    }
    if (!targetTask && historyTasks.length > 0) {
      targetTask = historyTasks[0];
    }

    const activeKTask = targetTask
      ? getCanonicalKTask(targetTask)
      : { status: 'idle' } as any;

    const activePreviewUrl = (activeKTask && (activeKTask.status === 'success' || activeKTask.status === 'completed'))
      ? getKnowledgeVideoUrl(activeKTask, targetTask)
      : null;

    // Check if the current active task is a brought-in digital human video (not custom uploaded)
    const isBroughtInVideo = videoSourceType === 'avatar' && activeTaskId && !activeTaskId.startsWith('uploaded_');

    const hasVideoSource = !!(isBroughtInVideo || (videoSourceType === 'upload' && uploadedVideoUrl));

    return (
      <section className="bg-card border border-line rounded-3xl p-6 sm:p-8 shadow-sm space-y-8 animate-in fade-in duration-200" id="knowledge-studio-container">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-line gap-4">
          <div>
            <h3 className="text-2xl font-black text-ink tracking-tight flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-orange" />
              <span>知识讲解视频生成与修改</span>
            </h3>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              上传视频即可，字幕/图片/文件可选
            </p>
          </div>
          
          <button 
            onClick={() => setCurrentTab('avatar')}
            className="btn text-xs bg-paper border border-line hover:bg-card text-muted hover:text-ink font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-sm self-start md:self-auto"
          >
            <span>返回口播数字人</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Two-Column Responsive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Left Column: Video Source + Generation Settings (7 columns) */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* 一、视频来源 */}
            <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 shadow-sm">
              <span className="text-xs font-bold text-ink flex items-center gap-2">
                <span className="h-3 w-1 bg-orange rounded-full"></span>
                一、视频来源
              </span>

              {isBroughtInVideo ? (
                // State A: 已带入视频状态
                (() => {
                  const task = historyTasks.find(t => t.taskId === activeTaskId);
                  return (
                    <div className="bg-card border border-line rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in duration-200">
                      <div className="flex items-center gap-3">
                        {task?.videoUrl ? (
                          <div className="aspect-[9/16] w-14 bg-black rounded-lg overflow-hidden border border-line relative shrink-0">
                            <video key={task.videoUrl} src={task.videoUrl} className="w-full h-full object-contain" muted playsInline />
                          </div>
                        ) : (
                          <div className="h-14 w-14 rounded-lg bg-orange/5 border border-orange/15 flex items-center justify-center text-orange shrink-0">
                            <Sparkles className="w-6 h-6" />
                          </div>
                        )}
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-green animate-pulse"></span>
                            <p className="text-xs font-bold text-ink">已带入口播视频</p>
                          </div>
                          <p className="text-[11px] text-muted max-w-md line-clamp-1">
                            {task?.avatarName || '数字人视频'} (导入成功 · 视频已就绪)
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          setActiveTaskId(null);
                          setVideoSourceType('upload');
                        }}
                        className="text-xs bg-paper hover:bg-card border border-line text-muted hover:text-ink font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
                      >
                        改用本地视频
                      </button>
                    </div>
                  );
                })()
              ) : (
                // State B: 上传本地视频
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-muted block">上传源视频文件 (.mp4, .mov):</label>
                    {!uploadedVideoUrl ? (
                      <label className="border border-dashed border-line hover:border-orange/50 bg-card hover:bg-orange/5 rounded-xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all min-h-[140px] text-center">
                        <Upload className={`w-6 h-6 text-muted ${isMediaUploading ? 'animate-bounce' : ''}`} />
                        <div>
                          <span className="text-xs font-bold text-ink block">
                            {isMediaUploading ? '正在上传媒体并解析中...' : '拖入或点击上传本地视频'}
                          </span>
                          <span className="text-[10px] text-muted block mt-0.5">支持 MP4, MOV, WEBM 等格式</span>
                        </div>
                        <input type="file" accept="video/*" onChange={handleVideoUpload} className="hidden" disabled={isMediaUploading} />
                      </label>
                    ) : (
                      <div className="bg-card border border-line rounded-xl p-3.5 flex items-center justify-between gap-4 animate-in fade-in duration-200">
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="aspect-[9/16] w-12 bg-black rounded-lg overflow-hidden border border-line relative shrink-0">
                            <video key={uploadedVideoUrl} src={uploadedVideoUrl} className="w-full h-full object-contain" muted playsInline />
                          </div>
                          <div className="text-[11px] space-y-0.5 leading-tight overflow-hidden">
                            <div className="flex items-center gap-1.5">
                              <span className="h-1.5 w-1.5 rounded-full bg-green animate-pulse"></span>
                              <p className="font-bold text-ink truncate">{uploadedVideoFilename || "本地上传视频"}</p>
                            </div>
                            <p className="text-muted truncate font-mono text-[10px]">视频已就绪</p>
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setUploadedVideoUrl(null);
                            setUploadedVideoFilename(null);
                          }}
                          className="text-[10px] text-muted hover:text-red-500 font-bold bg-paper border border-line px-2 py-1 rounded-lg transition-colors cursor-pointer"
                        >
                          重新上传
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 flex flex-col justify-between">
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-muted block">字幕文件（可选）:</label>
                      {!uploadedSrtUrl ? (
                        <label className="border border-dashed border-line hover:border-orange/50 bg-card hover:bg-orange/5 rounded-xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all min-h-[140px] text-center">
                          <FileText className="w-6 h-6 text-muted" />
                          <div>
                            <span className="text-xs font-bold text-ink block">上传配套 SRT 字幕文件</span>
                            <span className="text-[10px] text-muted block mt-0.5">若上传将直接使用，不上传则由 AI 识别</span>
                          </div>
                          <input type="file" accept=".srt" onChange={handleSrtUpload} className="hidden" />
                        </label>
                      ) : (
                        <div className="bg-card border border-line rounded-xl p-3.5 flex items-center justify-between gap-4 animate-in fade-in duration-200">
                          <div className="flex items-center gap-3 overflow-hidden">
                            <div className="h-10 w-10 rounded-lg bg-green-soft border border-green/10 flex items-center justify-center text-green shrink-0">
                              <Check className="w-5 h-5" />
                            </div>
                            <div className="text-[11px] space-y-0.5 leading-tight overflow-hidden">
                              <p className="font-bold text-ink truncate">{uploadedSrtFilename || "字幕文件.srt"}</p>
                              <p className="text-green font-bold text-[9px] font-mono">共加载 {uploadedSrtCaptions?.length || 0} 条字幕</p>
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              setUploadedSrtUrl(null);
                              setUploadedSrtFilename(null);
                              setUploadedSrtCaptions(null);
                            }}
                            className="text-[10px] text-muted hover:text-red-500 font-bold bg-paper border border-line px-2 py-1 rounded-lg transition-colors cursor-pointer"
                          >
                            清空字幕
                          </button>
                        </div>
                      )}
                    </div>
                    {!uploadedSrtUrl && (
                      <div className="bg-paper border border-line rounded-xl p-3.5 space-y-2 text-[11px] leading-relaxed">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <p className="text-muted">
                            💡 未上传字幕时，系统将自动识别音频文案并生成带时间轴字幕。
                          </p>
                          <div className="flex items-center gap-1.5 shrink-0 sm:ml-2">
                            {transcriptionStatus?.available ? (
                              <div className="flex items-center gap-1 bg-green-soft border border-green/10 rounded-lg px-2 py-1 text-[10px]">
                                <span className="h-1.5 w-1.5 rounded-full bg-green"></span>
                                <span className="text-green font-bold">音频文案识别组件可用</span>
                              </div>
                            ) : transcriptionStatus?.status === 'installing' || isInstallingTranscription ? (
                              <div className="flex items-center gap-1 bg-orange/5 border border-orange/10 rounded-lg px-2 py-1 text-[10px]">
                                <span className="h-1.5 w-1.5 rounded-full bg-orange animate-pulse"></span>
                                <span className="text-orange font-bold">正在修复组件...</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 bg-red-500/5 border border-red-500/10 rounded-lg px-2 py-1 text-[10px]">
                                <span className="h-1.5 w-1.5 rounded-full bg-red-500"></span>
                                <span className="text-red-500 font-bold">未就绪</span>
                                <button
                                  onClick={handleInstallTranscription}
                                  className="text-[9px] bg-orange hover:bg-orange/90 text-white font-black px-2 py-0.5 rounded transition-all cursor-pointer"
                                >
                                  一键修复
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 二、生成配置 */}
            <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-5 shadow-sm">
              <span className="text-xs font-bold text-ink flex items-center gap-2 pb-2 border-b border-line/30">
                <span className="h-3 w-1 bg-orange rounded-full"></span>
                二、生成配置
              </span>

              {/* Minimalist Dialogue Box (AI Modifier Assistant) */}
              <div className="space-y-3 p-3.5 bg-card border border-line rounded-2xl">
                {/* Chat Messages History - ONLY show if there is real dialogue content or style review is active */}
                {(chatMessages.length > 1 || activeKTask.status === 'style_review') && (
                  <div className="space-y-4 max-h-[220px] overflow-y-auto pr-1">
                    {/* Chat Messages */}
                    {chatMessages.length > 1 && (
                      <div className="space-y-2">
                        {chatMessages.map((msg) => {
                          const parentTaskForMsg = msg.taskId ? historyTasks.find(t => t.taskId === msg.taskId) : null;
                          const kTask = parentTaskForMsg ? getCanonicalKTask(parentTaskForMsg) : (msg.taskId ? knowledgeTasks[msg.taskId] : null);
                          const isCanceled = kTask?.isCanceled || kTask?.status === 'canceled' || (msg.taskId && canceledTasksRef.current.has(msg.taskId)) || kTask?.message === '已关闭当前执行';
                          
                          let displayText = msg.text;
                          if (displayText === "请上传一个视频、图片或字幕文件，并告诉我想如何制作或修改它！" || 
                              displayText === "您好！我是您的智能视频制作助手。请上传视频即可开始制作；图片、字幕或其他文件可作为补充素材上传。" ||
                              (displayText && displayText.includes("请上传一个视频、图片或字幕文件"))) {
                            displayText = "请上传视频即可开始制作；图片、字幕或其他文件可作为补充素材上传。";
                          }
                          if (isCanceled) {
                            displayText = "已关闭当前执行";
                          } else if (kTask?.status === 'failed') {
                            displayText = "生成失败";
                          } else if (kTask?.status === 'success' || kTask?.status === 'completed') {
                            displayText = "生成完成";
                          }

                          return (
                            <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in duration-200`}>
                              <div className={`max-w-[85%] rounded-xl p-2 text-[11px] leading-relaxed space-y-0.5 shadow-sm ${
                                msg.sender === 'user' ? 'bg-orange text-white rounded-tr-none' : 'bg-paper border border-line text-ink rounded-tl-none'
                              }`}>
                                <p className="font-medium whitespace-pre-wrap">{displayText}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Style Review Images inside Left Dialogue Box */}
                    {activeKTask.status === 'style_review' && (
                      <div className="space-y-3 pt-3 border-t border-line/50 animate-in zoom-in duration-300">
                        <div className="text-center space-y-1">
                          <span className="text-[9px] font-black text-orange uppercase font-mono tracking-wider bg-orange/5 px-2 py-0.5 rounded border border-orange/10">
                            风格效果图审核
                          </span>
                          <h4 className="text-[11px] font-bold text-ink">请预览并确认效果样式</h4>
                        </div>

                        {(() => {
                          const styleImages = activeKTask.outputs?.stylePreviewImages || activeKTask.stylePreviewImages || [];
                          return styleImages.length > 0 ? (
                            <div className={`grid gap-2 mx-auto ${
                              styleImages.length === 1 ? 'grid-cols-1 max-w-[140px]' : styleImages.length === 2 ? 'grid-cols-2 max-w-[280px]' : 'grid-cols-3'
                            }`}>
                              {styleImages.map((imgUrl: string, idx: number) => (
                                <div key={idx} className="group relative bg-paper border border-line rounded-lg overflow-hidden aspect-[9/16] shadow-sm">
                                  <img src={imgUrl} alt={`风格方案预览 ${idx + 1}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                  <div className="absolute top-1 left-1 bg-black/75 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow">
                                    方案 {idx + 1}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-center py-6 border border-dashed border-line rounded-lg bg-paper">
                              <Loader2 className="w-4 h-4 text-orange animate-spin mx-auto mb-1" />
                              <p className="text-[10px] text-muted">正在获取风格方案效果图...</p>
                            </div>
                          );
                        })()}

                        <div className="space-y-2">
                          <button
                            onClick={() => handleConfirmStyle(targetTask, activeKTask)}
                            disabled={confirmingStyle}
                            className="w-full py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-extrabold text-xs rounded-xl transition-all shadow flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {confirmingStyle ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            <span>确认此风格并生成视频</span>
                          </button>

                          <button
                            onClick={() => {
                              showToast("🔄 正在重新为您生成另一组风格效果图...");
                              handleGenerateKnowledgePreview(targetTask?.videoUrl, targetTask?.taskId);
                            }}
                            disabled={confirmingStyle}
                            className="w-full py-1.5 bg-paper hover:bg-card border border-line text-ink text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>换一组风格</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Minimal dialogue input */}
                <div className="flex gap-2">
                  <input 
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSendChatMessage();
                    }}
                    onPaste={handlePaste}
                    placeholder="输入画风样式、精调字幕或排版指令..."
                    className="flex-1 px-3 py-2 text-xs bg-paper border border-line rounded-xl focus:outline-none focus:ring-1 focus:ring-orange placeholder:text-muted/60 shadow-sm"
                  />
                  <button
                    onClick={handleSendChatMessage}
                    disabled={!chatInput.trim()}
                    className="p-2 bg-orange hover:bg-orange/95 disabled:bg-muted disabled:text-muted/50 text-white rounded-xl flex items-center justify-center transition-colors cursor-pointer shadow-sm w-8 h-8 shrink-0"
                    title="发送微调指令"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Compact Configuration Inputs */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-muted block">规范分类:</label>
                  <div className="grid grid-cols-2 bg-card p-1 rounded-xl border border-line gap-1">
                    <button
                      onClick={() => handleCategoryChange('landscape')}
                      className={`py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        selectedCategory === 'landscape' ? 'bg-paper text-orange shadow-sm border border-line' : 'text-muted hover:text-ink'
                      }`}
                    >
                      横版规范
                    </button>
                    <button
                      onClick={() => handleCategoryChange('portrait')}
                      className={`py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        selectedCategory === 'portrait' ? 'bg-paper text-orange shadow-sm border border-line' : 'text-muted hover:text-ink'
                      }`}
                    >
                      竖版规范
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-muted block">选择设计规范:</label>
                  <select
                    value={selectedSpecId}
                    onChange={(e) => {
                      const specId = e.target.value;
                      setSelectedSpecId(specId);
                      const found = specs.find(s => s.id === specId);
                      if (found) setStyleSpecMarkdown(found.markdown || "");
                    }}
                    className="w-full text-xs bg-card border border-line rounded-xl px-2.5 py-1.5 text-ink outline-none focus:border-orange font-medium cursor-pointer h-[38px]"
                  >
                    {specs
                      .filter(spec => (spec.category || 'landscape') === selectedCategory)
                      .map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {getSpecDisplayName(spec.id, spec.name)}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="space-y-1 md:col-span-8">
                  <label className="text-[10px] font-bold text-muted block">渲染分辨率:</label>
                  <div className="flex bg-card p-1 rounded-xl border border-line gap-1 h-[38px] items-center">
                    <button
                      onClick={() => setKnowledgeResolution('420p')}
                      className={`flex-1 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                        knowledgeResolution === '420p' ? 'bg-orange text-white shadow-sm' : 'text-muted hover:text-ink'
                      }`}
                    >
                      420p 预览版
                    </button>
                    <button
                      onClick={() => setKnowledgeResolution('1920P')}
                      className={`flex-1 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                        knowledgeResolution === '1920P' ? 'bg-orange text-white shadow-sm' : 'text-muted hover:text-ink'
                      }`}
                    >
                      1920P 高清版
                    </button>
                    <button
                      onClick={() => setKnowledgeResolution('2K')}
                      className={`flex-1 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                        knowledgeResolution === '2K' ? 'bg-orange text-white shadow-sm' : 'text-muted hover:text-ink'
                      }`}
                    >
                      2K 超清版
                    </button>
                    <button disabled className="flex-1 py-1 text-[11px] text-muted/40 font-bold rounded-lg cursor-not-allowed select-none bg-paper/20">
                      4K 即将支持
                    </button>
                  </div>
                </div>

                <div className="space-y-1 md:col-span-4 flex flex-col justify-end">
                  <div className="flex items-center justify-between bg-card border border-line rounded-xl px-3 h-[38px]">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        id="require-style-review"
                        checked={requireStyleReview}
                        onChange={(e) => setRequireStyleReview(e.target.checked)}
                        className="rounded border-line text-orange focus:ring-orange cursor-pointer h-3.5 w-3.5"
                      />
                      <label htmlFor="require-style-review" className="text-[11px] font-bold text-ink cursor-pointer select-none">
                        先看效果图再生成
                      </label>
                    </div>
                    {requireStyleReview && (
                      <select
                        value={stylePreviewImageCount}
                        onChange={(e) => setStylePreviewImageCount(Number(e.target.value))}
                        className="text-[10px] bg-paper border border-line rounded px-1 py-0.5 text-ink cursor-pointer font-bold outline-none"
                      >
                        <option value={1}>1张</option>
                        <option value={2}>2张</option>
                        <option value={3}>3张</option>
                        <option value={4}>4张</option>
                      </select>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <button
                onClick={() => handleGenerateKnowledgePreview()}
                disabled={!hasVideoSource}
                className={`w-full py-3.5 text-white font-black text-sm rounded-xl flex items-center justify-center gap-2 shadow-md transition-all ${
                  hasVideoSource 
                    ? 'bg-gradient-to-r from-orange to-red-500 hover:opacity-95 cursor-pointer' 
                    : 'bg-muted text-muted-foreground cursor-not-allowed opacity-50'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>{hasVideoSource ? "生成知识讲解版视频" : "请先上传视频"}</span>
              </button>
            </div>
          </div>

          {/* Right Column: Generation Result Monitor (5 columns, sticky) */}
          <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-6">
            <div className="bg-card border border-line rounded-2xl shadow-sm p-6 space-y-6 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-line/30">
                <span className="text-xs font-bold text-ink flex items-center gap-2">
                  <span className="h-3 w-1 bg-orange rounded-full"></span>
                  三、生成结果监视器
                </span>
                <div className="flex items-center gap-2 text-[10px] font-bold font-mono">
                  <span className="text-muted">当前状态:</span>
                  {(activeKTask.status === 'idle' || !activeKTask.status) && <span className="text-muted bg-card px-2 py-0.5 rounded border border-line">未启动</span>}
                  {activeKTask.status === 'submitting' && <span className="text-blue-500 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">生成中</span>}
                  {activeKTask.status === 'queued' && <span className="text-orange bg-orange/10 px-2 py-0.5 rounded border border-orange/20 animate-pulse">生成中</span>}
                  {activeKTask.status === 'running' && <span className="text-orange bg-orange/10 px-2 py-0.5 rounded border border-orange/20 animate-pulse">生成中</span>}
                  {activeKTask.status === 'style_review' && <span className="text-blue bg-blue-500/10 px-2 py-0.5 rounded font-black border border-blue/20">等待确认风格图</span>}
                  {(activeKTask.status === 'success' || activeKTask.status === 'completed') && <span className="text-green bg-green-soft px-2 py-0.5 rounded border border-green/20">已完成</span>}
                  {activeKTask.status === 'failed' && <span className="text-red-500 bg-red-500/10 px-2 py-0.5 rounded border border-red-500/20">生成失败</span>}
                </div>
              </div>

              <div className="flex flex-col justify-center min-h-[320px] w-full">
                {(activeKTask.status === 'idle' || !activeKTask.status) && (
                  <div className="max-w-md mx-auto text-center space-y-3 py-12">
                    <div className="h-12 w-12 rounded-full bg-card border border-line flex items-center justify-center text-muted mx-auto">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-ink">等待开始生成</p>
                      <p className="text-[11px] text-muted leading-relaxed">
                        请配置视频来源并设定好配置参数，然后点击「生成知识讲解版视频」。
                      </p>
                    </div>
                  </div>
                )}

                {(activeKTask.status === 'submitting' || activeKTask.status === 'queued' || activeKTask.status === 'running') && (
                  <div className="max-w-md mx-auto text-center space-y-4 py-8 w-full">
                    <div className="h-12 w-12 rounded-full bg-orange/5 border border-orange/15 flex items-center justify-center text-orange animate-spin mx-auto">
                      <RefreshCw className="w-5 h-5" />
                    </div>
                    <div className="space-y-4 w-full">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-orange">
                          <span>⚙️ 正在生成知识讲解视频</span>
                          <span>{activeKTask.progress || 0}%</span>
                        </div>
                        
                        <div className="h-2 w-full bg-line rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-gradient-to-r from-orange to-red-500 rounded-full transition-all duration-500"
                            style={{ width: `${activeKTask.progress || 0}%` }}
                          />
                        </div>
                      </div>

                      <div className="bg-card border border-line rounded-xl p-4 text-left space-y-2 text-xs">
                        <div className="flex items-center gap-2 font-bold text-ink">
                          <span className="h-2 w-2 rounded-full bg-orange animate-pulse" />
                          <span>当前进度: {activeKTask.status === 'submitting' ? '分析音轨数据' : '后台视频剪辑'}</span>
                        </div>
                        <p className="text-muted leading-relaxed text-[11px]">
                          {activeKTask.message || '系统正在后台进行智能排版剪辑，请保持页面开启。'}
                        </p>
                        <div className="pt-2 border-t border-line/50 flex items-center gap-1.5 text-muted text-[10px]">
                          <Sparkles className="w-3 h-3 text-orange" />
                          <span>视频生成完成后将自动更新预览，请稍候</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeKTask.status === 'style_review' && (
                  <div className="max-w-md mx-auto text-center space-y-3 py-12">
                    <div className="h-12 w-12 rounded-full bg-orange/5 text-orange flex items-center justify-center mx-auto border border-orange/15 animate-bounce">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-ink">效果方案已生成</p>
                      <p className="text-[11px] text-muted leading-relaxed max-w-[280px] mx-auto">
                        请在左侧「二、生成配置」的对话区域中，预览并确认您心仪的风格方案，确认后系统将开始正式视频合成。
                      </p>
                    </div>
                  </div>
                )}

                {(activeKTask.status === 'success' || activeKTask.status === 'completed') && activePreviewUrl && (
                  <div className="w-full animate-in fade-in duration-200">
                    {/* Professional Dark Player Container */}
                    <div className="relative w-full rounded-2xl bg-neutral-950 border border-neutral-800 overflow-hidden shadow-2xl flex flex-col items-center justify-center p-4 min-h-[460px]">
                      {/* Suspended download button */}
                      <button
                        onClick={() => handleDownloadVideo(activePreviewUrl)}
                        className="absolute top-4 right-4 z-20 p-2.5 bg-black/70 hover:bg-black/90 text-white rounded-full transition-all shadow-md border border-neutral-800 hover:scale-105 cursor-pointer flex items-center justify-center"
                        title="下载视频"
                      >
                        <Download className="w-4 h-4" />
                      </button>

                      {/* Centered Portrait Video */}
                      <div className="w-full max-w-[240px] aspect-[9/16] relative flex items-center justify-center">
                        <video 
                          key={activePreviewUrl}
                          src={activePreviewUrl} 
                          controls 
                          controlsList="nodownload"
                          className="w-full h-full object-contain rounded-lg shadow-lg"
                          autoPlay={false}
                          playsInline
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeKTask.status === 'failed' && (
                  <div className="max-w-md mx-auto text-center space-y-4 py-12">
                    <div className="h-11 w-11 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-100">
                      <AlertCircle className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-ink text-red-500">合成任务失败</p>
                      <p className="text-[10px] text-muted bg-card border border-line rounded-lg p-3 text-left leading-relaxed">
                        {activeKTask.error || '视频解析异常，请检查音轨并重试。'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

        </div>

        {/* Lower Half: Chat Box modification area */}
        <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4">
          <span className="text-xs font-bold text-ink flex items-center gap-2">
            <span className="h-3 w-1 bg-orange rounded-full"></span>
            视频修改助手
          </span>
          
          {/* Messages container */}
          <div className="h-64 border border-line bg-card rounded-2xl p-4 overflow-y-auto space-y-4">
            <div className="space-y-4">
              {chatMessages.map((msg) => {
                let displayText = msg.text;
                if (displayText === "请上传一个视频、图片或字幕文件，并告诉我想如何制作或修改它！" || 
                    displayText === "您好！我是您的智能视频制作助手。请上传视频即可开始制作；图片、字幕或其他文件可作为补充素材上传。" ||
                    (displayText && displayText.includes("请上传一个视频、图片或字幕文件"))) {
                  displayText = "请上传视频即可开始制作；图片、字幕或其他文件可作为补充素材上传。";
                }
                return (
                  <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-2xl rounded-2xl p-3.5 text-xs leading-relaxed space-y-1 shadow-sm ${
                      msg.sender === 'user' 
                        ? 'bg-orange text-white rounded-tr-none' 
                        : 'bg-paper border border-line text-ink rounded-tl-none'
                    }`}>
                      <p className="font-medium whitespace-pre-wrap">{displayText}</p>
                      <p className={`text-[9px] text-right ${msg.sender === 'user' ? 'text-white/70' : 'text-muted'}`}>
                        {msg.time}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          
          {/* Input row */}
          <div className="flex gap-2">
            <input 
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSendChatMessage();
              }}
              onPaste={handlePaste}
              placeholder="输入你想修改的画面、卡片、字幕、动效或风格..."
              className="flex-1 px-4 py-3 text-xs bg-card border border-line rounded-xl focus:outline-none focus:ring-1 focus:ring-orange placeholder:text-muted/60"
            />
            <button
              onClick={handleSendChatMessage}
              disabled={!chatInput.trim()}
              className="px-5 py-3 bg-orange disabled:bg-muted disabled:text-muted/50 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer shadow-sm"
            >
              <span>发送指令</span>
              <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};

  const renderSection1 = () => {
    return (
      <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 flex flex-col h-full justify-between">
        <div className="flex justify-between items-center">
          <label className="text-sm font-extrabold text-ink flex items-center gap-2">
            <span className="h-4 w-1 bg-red-500 rounded-full"></span>
            2. 上传模特形象人像
          </label>
        </div>

        {/* Custom Avatar Upload Dropzone & Drag Over behavior */}
        {!customAvatarBase64 ? (
          <label 
            onDragOver={handleAvatarDragOver}
            onDragLeave={handleAvatarDragLeave}
            onDrop={handleAvatarDrop}
            className={`border border-dashed rounded-2xl p-6 flex flex-col items-center justify-center gap-3 cursor-pointer transition-all flex-1 min-h-[240px] text-center select-none ${
              isDraggingAvatar 
                ? 'border-red-500 bg-red-500/5 ring-2 ring-red-500/10' 
                : 'border-line bg-card hover:bg-card-soft hover:border-muted'
            }`}
          >
            <div className="h-14 w-14 rounded-full bg-[#f06e53]/5 flex items-center justify-center text-[#f06e53]">
              <UserPlus className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <span className="text-sm font-extrabold text-ink block">拖入或点击上传 自定义模特形象人像</span>
              <span className="text-[11px] text-muted block max-w-sm mx-auto">
                支持 .jpg, .png, .jpeg 格式的人脸照片。系统将自动提取五官及眨眼微笑特征，并完美对齐口播台词。
              </span>
            </div>
            <input 
              type="file" 
              accept="image/*" 
              className="hidden" 
              onChange={handleAvatarFileChange}
            />
          </label>
        ) : (
          <div className="border border-line rounded-2xl p-6 bg-card flex flex-col items-center justify-center gap-4 animate-in fade-in zoom-in-95 duration-200 flex-1 min-h-[240px]">
            <div className="relative group/preview aspect-square w-44 h-44 rounded-2xl overflow-hidden border border-line shadow-lg bg-paper">
              <img src={customAvatarBase64} alt="Custom Avatar" className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/preview:opacity-100 flex items-center justify-center transition-all duration-200">
                <label className="bg-white/90 hover:bg-white text-ink font-bold text-[11px] px-3 py-1.5 rounded-lg cursor-pointer shadow-md transition-all flex items-center gap-1">
                  <Upload className="w-3 h-3" />
                  <span>更换照片</span>
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    onChange={handleAvatarFileChange}
                  />
                </label>
              </div>
            </div>

            <div className="text-center space-y-1">
              <p className="text-xs font-bold text-ink flex items-center justify-center gap-1.5">
                <span className="h-2 w-2 bg-green rounded-full animate-pulse"></span>
                已成功载入自定义模特形象
              </p>
              <p className="text-[10px] text-muted max-w-md mx-auto">
                合成数字人视频时，将深度复刻此主播形象。
              </p>
            </div>

            <div className="flex gap-2">
              <button 
                type="button"
                onClick={() => {
                  setCustomAvatarBase64(null);
                  setSelectedAvatarId("custom");
                  showToast("🧹 已清除自定义形象");
                }}
                className="text-xs text-muted hover:text-red-500 font-bold px-3 py-1.5 rounded-lg hover:bg-red-500/5 border border-line transition-all flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>清除形象</span>
              </button>
            </div>
          </div>
        )}

        <p className="text-[10px] text-muted leading-relaxed">
          💡 <b>模特建议：</b> 为达到极致的嘴型对齐效果，请尽量选择<b>正脸直视、嘴巴紧闭、无大笑或夸张神情、无阴影遮挡</b>的清晰证件照或形象照。
        </p>
      </div>
    );
  };

  const getActiveKTask = () => {
    if (isKMonitorCleared) return null;
    const targetId = activeTaskId || previewKTaskId || selectedKnowledgeTask?.taskId;
    
    if (!targetId) return null;
    const task = historyTasks.find(t => t.taskId === targetId);
    if (!task) return null;
    
    const kTask = getCanonicalKTask(task);
    return { parentTask: task, kTask };
  };

  const renderKnowledgeMonitor = () => {
    const activeInfo = getActiveKTask();
    
    return (
      <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 flex flex-col h-full justify-between">
        <div className="flex items-center justify-between shrink-0">
          <span className="text-xs font-bold text-ink block">生成监视器&知识版预览</span>
          {activeInfo && (
            <button
              onClick={() => {
                setIsKMonitorCleared(true);
                setPreviewKTaskId(null);
                setSelectedKnowledgeTask(null);
              }}
              className="text-[10px] text-muted hover:text-red-500 bg-card hover:bg-red-50 border border-line hover:border-red-200 px-2.5 py-0.5 rounded-lg cursor-pointer transition-colors font-medium animate-in fade-in duration-200"
            >
              清空
            </button>
          )}
        </div>
        
        <div className="flex-1 flex flex-col justify-center min-h-[300px] w-full">
          {!activeInfo ? (
            <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line border-dashed flex flex-col items-center justify-center p-6 text-center space-y-3 mx-auto shadow-inner">
              <div className="h-14 w-14 rounded-full bg-paper border border-line flex items-center justify-center text-muted">
                <BookOpen className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-ink">准备就绪</p>
                <p className="text-[10px] text-muted leading-relaxed max-w-xs mx-auto">
                  配置并生成数字人后，即可在此一键生成和试听知识版。
                </p>
              </div>
            </div>
          ) : (() => {
            const { parentTask, kTask } = activeInfo;

            // 0. Check manually canceled override
            if (kTask.isCanceled || kTask.status === 'canceled' || kTask.message === '已关闭当前执行' || canceledTasksRef.current.has(parentTask.taskId)) {
              return (
                <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-3 mx-auto shadow-sm animate-in fade-in duration-200">
                  <div className="h-12 w-12 rounded-full bg-zinc-100 text-zinc-500 flex items-center justify-center mx-auto">
                    <XCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-ink">已关闭当前执行</p>
                    <p className="text-[10px] text-muted max-w-xs mx-auto leading-relaxed">
                      该讲解合成任务已被手动关闭。
                    </p>
                  </div>
                </div>
              );
            }

            // 1. Parent Task (Digital Human Video) failed
            if (parentTask.status === 'FAILED') {
              return (
                <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-3 mx-auto shadow-sm">
                  <div className="h-12 w-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-ink text-red-500">数字人生成失败</p>
                    <p className="text-[10px] text-muted max-w-xs mx-auto leading-relaxed">
                      原视频任务生成失败，无法进行后续知识版视频合成。
                    </p>
                  </div>
                </div>
              );
            }

            // 2. Parent Task (Digital Human Video) is still in progress (Audio Synthesizing or Digital Human Generating)
            if (parentTask.status !== 'SUCCESS') {
              const isAudioSynthesizing = parentTask.taskId.startsWith('tts_temp_') || 
                                          (parentTask.mode === 'tts' && parentTask.audioStatus === 'synthesizing');
              
              if (isAudioSynthesizing) {
                const progress = parentTask.audioProgress || parentTask.progress || 5;
                return (
                  <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-4 mx-auto shadow-sm animate-pulse">
                    <div className="h-10 w-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                      <Volume2 className="w-5 h-5 animate-bounce" />
                    </div>
                    <div className="space-y-1 max-w-xs mx-auto">
                      <p className="text-xs font-bold text-ink">合成音频中...</p>
                      <p className="text-[10px] text-muted leading-relaxed">
                        正在为您克隆音色并合成配音，完毕后将开始渲染数字人画面。
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-blue-50 border border-blue-100 rounded-full text-[10px] text-blue-600 font-mono font-bold">
                      <span>进度:</span>
                      <span>{progress}%</span>
                    </div>
                  </div>
                );
              } else {
                const progress = parentTask.progress || 5;
                return (
                  <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-4 mx-auto shadow-sm">
                    <div className="h-10 w-10 rounded-full bg-orange-50 text-orange flex items-center justify-center mx-auto animate-pulse">
                      <Video className="w-5 h-5 animate-spin" style={{ animationDuration: '3s' }} />
                    </div>
                    <div className="space-y-1 max-w-xs mx-auto">
                      <p className="text-xs font-bold text-ink">数字人生成中...</p>
                      <p className="text-[10px] text-muted leading-relaxed">
                        数字人主播画面渲染生成中，请耐心等候。
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-orange-50 border border-orange-100 rounded-full text-[10px] text-orange font-mono font-bold">
                      <span>进度:</span>
                      <span>{progress}%</span>
                    </div>
                  </div>
                );
              }
            }

            // 3. Parent Task is SUCCESS, now check Child Task (kTask)
            const hasRealError = !!(kTask.error || kTask.message);
            const isRealFailed = (kTask.status === 'failed' || kTask.status === 'error') && !!kTask.taskId && hasRealError;
            
            // 3.1. Knowledge Video Task is Idle / Not started yet or lacks a real backend taskId / failure reason
            if (kTask.status === 'idle' || (kTask.status === 'failed' && !isRealFailed) || (kTask.status === 'error' && !isRealFailed)) {
              return (
                <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line border-dashed flex flex-col items-center justify-center p-6 text-center space-y-3 mx-auto shadow-inner">
                  <div className="h-14 w-14 rounded-full bg-paper border border-line flex items-center justify-center text-muted">
                    <Sparkles className="w-6 h-6 text-[#06b6d4]" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-ink">准备就绪</p>
                    <p className="text-[10px] text-muted leading-relaxed max-w-xs mx-auto">
                      数字人已完成，可生成知识讲解版。配置设计规范后，点击下方一键生成。
                    </p>
                  </div>
                </div>
              );
            }

            // 3.2. Knowledge Video Task is compiling / running / queued
            if (kTask.status === 'submitting' || kTask.status === 'running' || kTask.status === 'queued') {
              const progress = kTask.progress || 0;
              return (
                <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-4 mx-auto shadow-sm">
                  <div className="h-10 w-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                    <RefreshCw className="w-5 h-5 animate-spin" />
                  </div>
                  <div className="space-y-1 max-w-xs mx-auto">
                    <p className="text-xs font-bold text-ink">合成中...</p>
                    <p className="text-[10px] text-muted leading-relaxed">
                      正在合成排版布局与卡片特效，完毕后将自动在此播放。
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-blue-50 border border-blue-100 rounded-full text-[10px] text-blue-600 font-mono font-bold mb-1">
                    <span>进度:</span>
                    <span>{progress}%</span>
                  </div>
                  {/* Cancel Button inside the Monitor card */}
                  <button
                    onClick={async () => {
                      try {
                        showToast("正在请求关闭任务...");
                        const res = await fetch(`${getKnowledgeApiBase()}/api/knowledge-video/task/${parentTask.taskId}/cancel`, {
                          method: "POST"
                        });
                        if (!res.ok) {
                          throw new Error("取消失败");
                        }
                        let backendTaskData: any = null;
                        try {
                          backendTaskData = await res.json();
                        } catch (e) {
                          console.warn("Could not parse cancel response JSON:", e);
                        }
                        showToast("⏹️ 任务已关闭");
                        const relatedMsg = chatMessages.find(m => m.taskId === parentTask.taskId && m.isPending);
                        handleTaskCanceled(parentTask.taskId, relatedMsg?.id || "", backendTaskData);
                      } catch (err: any) {
                        showToast(`❌ 关闭失败: ${err.message || err}`);
                      }
                    }}
                    className="px-3 py-1.5 bg-red-500/10 hover:bg-red-500 border border-red-500/20 hover:border-red-500 text-red-500 hover:text-white rounded-xl text-[10px] font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>关闭当前执行</span>
                  </button>
                </div>
              );
            }

            // 3.3. Knowledge Video Task failed
            if (isRealFailed) {
              return (
                <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-3 mx-auto shadow-sm">
                  <div className="h-12 w-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-ink text-red-500">生成失败</p>
                    <p className="text-[10px] text-red-500 max-w-xs mx-auto leading-relaxed p-2 bg-red-50 border border-red-100 rounded-xl max-h-[100px] overflow-y-auto">
                      {kTask.error || kTask.message || "任务执行中出错，请检查规范配置。"}
                    </p>
                  </div>
                </div>
              );
            }

            // 3.4. Style Review state
            if (kTask.status === 'style_review') {
              return (
                <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-3 mx-auto shadow-sm">
                  <div className="h-10 w-10 rounded-full bg-purple-50 text-purple-600 flex items-center justify-center mx-auto animate-pulse">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="space-y-1.5 max-w-xs mx-auto">
                    <p className="text-xs font-bold text-ink">待画风效果审核</p>
                    <p className="text-[10px] text-muted leading-relaxed">
                      已生成效果图。请在右侧列表中点击“画风审核”进行确认。
                    </p>
                  </div>
                  <button 
                    onClick={() => {
                      setActiveTaskId(parentTask.taskId);
                      setCurrentTab('knowledge');
                    }}
                    className="btn px-3 py-1 bg-gradient-to-r from-purple-500 to-indigo-500 text-white text-[10px] font-bold rounded-lg shadow-sm cursor-pointer"
                  >
                    进行审核
                  </button>
                </div>
              );
            }

            // 3.5. Success Video Player
            const kVideoUrl = resolveKnowledgeVideoUrl(parentTask);
            if (kTask.status === 'success' || kTask.status === 'completed' || kVideoUrl) {
              if (!kVideoUrl) {
                return (
                  <div className="aspect-[9/16] max-h-[320px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-2 mx-auto">
                    <AlertCircle className="w-6 h-6 text-muted" />
                    <p className="text-xs font-bold text-ink">未找到讲解版视频文件</p>
                  </div>
                );
              }

              return (
                <div className="space-y-3 max-w-[240px] mx-auto w-full">
                  <div className="aspect-[9/16] max-h-[320px] bg-black rounded-xl overflow-hidden border border-line shadow-lg relative group">
                    <video 
                      key={kVideoUrl}
                      src={kVideoUrl} 
                      controls 
                      controlsList="nodownload noplaybackrate"
                      disablePictureInPicture
                      disableRemotePlayback
                      className="w-full h-full object-contain"
                    />
                    <div className="absolute top-3 left-3 bg-[#06b6d4] text-white text-[9px] font-black px-1.5 py-0.5 rounded-full shadow flex items-center gap-1">
                      <span className="h-1.5 w-1.5 bg-white rounded-full animate-ping"></span>
                      <span>讲解版已生成</span>
                    </div>

                    {/* Overlaid Download Icon Button */}
                    <button
                      onClick={() => handleDownloadVideo(kVideoUrl)}
                      className="absolute top-3 right-3 bg-black/60 hover:bg-black/80 text-white p-1.5 rounded-full shadow-md transition-all duration-200 cursor-pointer border border-white/10 z-10 flex items-center justify-center hover:scale-105 active:scale-95"
                      title="下载讲解版视频"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="bg-[#06b6d4]/5 border border-[#06b6d4]/10 text-muted p-2 rounded-xl flex items-start gap-1.5 text-[8px] leading-relaxed">
                    <AlertCircle className="w-3 h-3 flex-shrink-0 text-[#06b6d4] mt-0.5" />
                    <div>
                      链接将在 24 小时内失效，请尽快下载。
                    </div>
                  </div>
                </div>
              );
            }

            return null;
          })()}
        </div>
      </div>
    );
  };

  const renderMonitor = () => {
    return (
      <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 flex flex-col h-full justify-between">
        <div className="flex items-center justify-between shrink-0">
          <span className="text-xs font-bold text-ink block">生成监视器 & 预览屏幕</span>
          {(activeTaskStatus || activeTaskVideoUrl) && (
            <button
              onClick={() => {
                setActiveTaskStatus(null);
                setActiveTaskVideoUrl(null);
                setActiveTaskError(null);
              }}
              className="text-[10px] text-muted hover:text-red-500 bg-card hover:bg-red-50 border border-line hover:border-red-200 px-2.5 py-0.5 rounded-lg cursor-pointer transition-colors font-medium"
            >
              清空
            </button>
          )}
        </div>
        
        <div className="flex-1 flex flex-col justify-center min-h-[300px] w-full">
          {/* Empty Screen */}
          {(!activeTaskStatus && !activeTaskVideoUrl || selectedKnowledgeTask) && (
            <div className="aspect-[9/16] max-h-[360px] w-full bg-card rounded-xl border border-line border-dashed flex flex-col items-center justify-center p-6 text-center space-y-3 mx-auto shadow-inner">
              <div className="h-16 w-16 rounded-full bg-paper border border-line flex items-center justify-center text-muted">
                <Video className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-ink">
                  {selectedKnowledgeTask ? "正在播放知识讲解版成片" : "视频生成器准备就绪"}
                </p>
                <p className="text-[11px] text-muted leading-relaxed max-w-xs mx-auto">
                  {selectedKnowledgeTask 
                    ? "由于您选择了播放知识讲解版，当前区域已暂停数字人原片。您可在下方知识讲解预览区中查看并下载讲解版。若要恢复播放数字人原片，请在右侧历史列表中点击载入。"
                    : "在上方上传主播形象，配置好您的配音音频或文案后，点击一键生成数字人视频。"}
                </p>
              </div>
            </div>
          )}

          {/* Active Polling Screen (Streamlined, non-blocking & lightweight) */}
          {(activeTaskStatus === 'QUEUED' || activeTaskStatus === 'RUNNING') && !selectedKnowledgeTask && (
            <div className="aspect-[9/16] max-h-[360px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-4 mx-auto shadow-sm">
              <div className="h-12 w-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto">
                <RefreshCw className="w-6 h-6 animate-spin" />
              </div>
              <div className="space-y-1.5 max-w-xs mx-auto">
                <p className="text-xs font-bold text-ink">视频正在云端合成中...</p>
                <p className="text-[10px] text-muted leading-relaxed">
                  当前任务已在云端并发队列中加速渲染。合成完毕后此屏幕将自动载入。期间您可继续操作或提交新视频。
                </p>
              </div>
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-red-50 border border-red-100 rounded-full text-[10px] text-red-600 font-mono font-bold">
                <span>合成进度:</span>
                <span>{pollingProgress}%</span>
              </div>
            </div>
          )}

          {/* Error Display */}
          {activeTaskStatus === 'FAILED' && !selectedKnowledgeTask && (
            <div className="aspect-[9/16] max-h-[360px] w-full bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-4 mx-auto shadow-sm">
              <div className="h-14 w-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
                <AlertCircle className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-ink">数字人视频合成失败</p>
                <p className="text-[11px] text-red-500 max-w-xs mx-auto leading-relaxed p-3.5 bg-red-50 border border-red-100 rounded-xl">
                  {activeTaskError || "任务在执行中被拒绝，请确认参数配置或音频文案长度。"}
                </p>
              </div>
              <button 
                onClick={() => {
                  setActiveTaskStatus(null);
                  setActiveTaskError(null);
                }}
                className="btn px-4 py-1.5 bg-paper border border-line text-[11px] font-bold text-ink rounded-lg mx-auto"
              >
                返回重试
              </button>
            </div>
          )}

          {/* Success Video Player */}
          {activeTaskStatus === 'SUCCESS' && activeTaskVideoUrl && !selectedKnowledgeTask && (
            <div className="space-y-3 max-w-[240px] mx-auto w-full">
              <div className="aspect-[9/16] max-h-[320px] bg-black rounded-xl overflow-hidden border border-line shadow-lg relative group">
                <video 
                  key={activeTaskVideoUrl}
                  src={activeTaskVideoUrl} 
                  controls 
                  controlsList="nodownload noplaybackrate"
                  disablePictureInPicture
                  disableRemotePlayback
                  className="w-full h-full object-contain"
                />
                <div className="absolute top-3 left-3 bg-green text-white text-[10px] font-black px-2 py-0.5 rounded-full shadow flex items-center gap-1">
                  <span className="h-1.5 w-1.5 bg-white rounded-full animate-ping"></span>
                  <span>已生成</span>
                </div>

                {/* Overlaid Download Icon Button */}
                <button
                  onClick={() => handleDownloadVideo(activeTaskVideoUrl)}
                  className="absolute top-3 right-3 bg-black/60 hover:bg-black/80 text-white p-1.5 rounded-full shadow-md transition-all duration-200 cursor-pointer border border-white/10 z-10 flex items-center justify-center hover:scale-105 active:scale-95"
                  title="下载视频"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="bg-amber-soft border border-amber/20 text-amber p-2.5 rounded-xl flex items-start gap-1.5 text-[9px] leading-relaxed">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 text-amber mt-0.5" />
                <div>
                  <span className="font-bold">⚠️ 有效期：</span>
                  视频下载链接仅在 <b>24 小时内有效</b>，请尽快保存。
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderCollapsedSidebar = (
    title: string,
    count: number,
    icon: React.ReactNode,
    onExpand: () => void,
    tooltip: string,
    isLeftSidebar: boolean = false
  ) => {
    return (
      <div 
        onClick={onExpand}
        className="bg-card border border-line rounded-2xl shadow-sm p-3 flex flex-row lg:flex-col items-center justify-between lg:justify-start lg:py-6 lg:space-y-6 h-full cursor-pointer hover:bg-paper/80 transition-all group shadow-sm w-full min-h-0"
        title={tooltip}
      >
        <div className="flex lg:flex-col items-center gap-3 shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onExpand();
            }}
            className="p-1.5 hover:bg-card border border-line rounded-lg text-muted hover:text-ink transition-colors cursor-pointer group-hover:border-muted-foreground/30 flex items-center justify-center shrink-0"
          >
            {isLeftSidebar ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
          
          <div className="flex items-center lg:flex-col gap-2 shrink-0">
            <div className="p-2 rounded-xl bg-paper/50 text-ink shrink-0 group-hover:scale-110 transition-transform">
              {icon}
            </div>
            {count > 0 && (
              <span className="text-[10px] bg-red-500/10 text-red-500 px-1.5 py-0.25 rounded-full font-bold lg:mt-1 shrink-0">
                {count}
              </span>
            )}
          </div>
        </div>

        <div className="hidden lg:flex items-center justify-center flex-1 py-4 overflow-hidden">
          <span 
            className="text-[11px] font-black text-muted group-hover:text-ink tracking-wider transition-colors select-none whitespace-nowrap" 
            style={{ writingMode: 'vertical-rl' }}
          >
            {title}
          </span>
        </div>

        <div className="lg:hidden flex items-center gap-1 min-w-0">
          <span className="text-xs font-bold text-ink truncate">{title}</span>
          {count > 0 && <span className="text-xs text-muted shrink-0">({count})</span>}
        </div>
        
        <div className="hidden lg:block shrink-0 h-4 w-4" />
      </div>
    );
  };

  const renderVoiceTasks = () => {
    if (!isVoiceSidebarExpanded) {
      return renderCollapsedSidebar(
        "声音克隆与配音列表",
        voiceCloneTasks.length,
        <Mic className="w-4 h-4" />,
        () => setIsVoiceSidebarExpanded(true),
        "展开声音克隆与配音列表"
      );
    }
    if (voiceCloneTasks.length === 0) {
      return (
        <div className="bg-card border border-line rounded-2xl shadow-sm p-5 flex flex-col h-full justify-between items-center text-center text-muted min-h-[300px]">
          <div className="flex items-center justify-between w-full shrink-0">
            <div className="flex items-center gap-2">
              <Mic className="w-4 h-4 text-muted" />
              <span className="text-xs font-bold text-ink">无声音任务</span>
            </div>
            <button
              onClick={() => setIsVoiceSidebarExpanded(false)}
              className="p-1.5 hover:bg-card border border-line rounded-lg text-muted hover:text-ink transition-colors cursor-pointer flex items-center justify-center shrink-0"
              title="折叠侧边栏"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center py-6">
            <Mic className="w-8 h-8 mb-2" />
            <p className="text-xs font-bold text-ink">暂无声音克隆/合成任务</p>
            <p className="text-[10px] max-w-xs mt-1">在左侧选择 “自动生成智能配音” 并在合成后在此管理与试听。</p>
          </div>
          <div />
        </div>
      );
    }
    return (
      <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 text-left animate-in fade-in duration-200 flex flex-col h-full justify-start">
        <div className="flex items-center justify-between shrink-0 w-full">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-ink flex items-center gap-1.5">
              <span>🎙️ 声音克隆与配音列表 ({voiceCloneTasks.length})</span>
            </span>
            <span className="text-[10px] bg-[#10b981]/10 text-[#10b981] px-2 py-0.5 rounded-full border border-[#10b981]/20 font-bold">支持并发</span>
          </div>
          <div className="flex items-center gap-2">
            {voiceCloneTasks.length > 0 && (
              <button 
                onClick={handleClearAllVoiceTasks}
                className="text-[10px] text-muted hover:text-red-500 font-bold cursor-pointer transition-colors"
              >
                清空历史
              </button>
            )}
            <button
              onClick={() => setIsVoiceSidebarExpanded(false)}
              className="p-1.5 hover:bg-card border border-line rounded-lg text-muted hover:text-ink transition-colors cursor-pointer flex items-center justify-center shrink-0"
              title="折叠侧边栏"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-3 overflow-y-auto pr-1 flex-1 min-h-0">
          {voiceCloneTasks.map((task) => (
            <div key={task.id} className="border border-line rounded-xl p-4 bg-card hover:bg-paper/40 transition-all space-y-3">
              {/* Header row inside card */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {task.status === 'generating' ? (
                    <RefreshCw className="w-3.5 h-3.5 text-[#8b5cf6] animate-spin" />
                  ) : task.status === 'success' ? (
                    <Check className="w-3.5 h-3.5 text-[#10b981] bg-[#10b981]/10 rounded-full p-0.5" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-red-500" />
                  )}
                  <span className="text-[11px] text-muted font-mono">{task.time}</span>
                </div>
                
                <div>
                  {task.status === 'generating' && (
                    <span className="text-[11px] text-[#8b5cf6] font-bold">生成中...</span>
                  )}
                  {task.status === 'success' && (
                    <span className="text-[11px] text-[#10b981] font-bold">已完成</span>
                  )}
                  {task.status === 'failed' && (
                    <span className="text-[11px] text-red-500 font-bold" title={task.error}>失败</span>
                  )}
                </div>
              </div>

              {/* Script Text block */}
              <div className="border border-line rounded-lg p-2.5 bg-white dark:bg-card text-xs text-ink leading-relaxed flex items-start gap-2 shadow-sm">
                <Edit3 className="w-3.5 h-3.5 text-muted shrink-0 mt-0.5" />
                <div className="break-all text-left line-clamp-2">{task.scriptText}</div>
              </div>

              {/* Dots info (File metadata) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] text-muted">
                <div className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8b5cf6]" />
                  <span>主音色: {task.cloneVoiceFileName}</span>
                </div>
                {task.emotionVoiceFileName && (
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#06b6d4]" />
                    <span>情绪: {task.emotionVoiceFileName}</span>
                  </div>
                )}
              </div>

              {/* Footer actions with thin divider */}
              <div className="border-t border-line/60 pt-3 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={task.status !== 'success'}
                    onClick={() => {
                      const playableSrc = task.audioUrl || task.audioBase64;
                      if (playableSrc) {
                        handlePlayPause(playableSrc, task.id);
                      } else {
                        showToast("❌ 暂无可试听的音频内容");
                      }
                    }}
                    className={`font-bold text-[11px] px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                      playingTaskId === task.id && isPlaying 
                        ? 'bg-[#10b981] hover:bg-[#059669] text-white' 
                        : 'bg-[#f06e53] hover:bg-[#e05d42] text-white'
                    }`}
                  >
                    {playingTaskId === task.id && isPlaying ? (
                      <>
                        <Pause className="w-3 h-3 fill-current animate-pulse" />
                        <span>暂停</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 fill-current" />
                        <span>试听</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={task.status !== 'success'}
                    onClick={() => {
                      const playableSrc = task.audioUrl || task.audioBase64;
                      if (playableSrc) {
                        const link = document.createElement('a');
                        link.href = playableSrc;
                        link.download = `voice_clone_${task.id}.mp3`;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                        showToast(`📥 开始下载配音文件 voice_clone_${task.id}.mp3`);
                      }
                    }}
                    className="border border-line hover:bg-paper text-ink font-bold text-[11px] px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3 h-3" />
                    <span>下载</span>
                  </button>

                  <button
                    type="button"
                    disabled={task.status !== 'success'}
                    onClick={() => {
                      const playableSrc = task.audioUrl || task.audioBase64;
                      if (playableSrc) {
                        setAudioBase64(playableSrc);
                        setAudioFileName(`云端克隆配音_${task.id}.mp3`);
                        setAudioMode('audio');
                        showToast("✨ 成功应用此克隆配音！已同步至数字人视频生成。");
                        
                        const el = document.getElementById("avatar-config-section") || document.getElementById("audio-config-section");
                        if (el) {
                          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }
                      } else {
                        showToast("❌ 无法提取配音，请稍后再试");
                      }
                    }}
                    className="bg-red-500 hover:bg-red-600 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3 h-3" />
                    <span>使用</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (playingTaskId === task.id) {
                      if (audioRef.current) {
                        audioRef.current.pause();
                        audioRef.current = null;
                      }
                      setPlayingTaskId(null);
                      setIsPlaying(false);
                    }
                    setVoiceCloneTasks(prev => {
                      const next = prev.filter(t => t.id !== task.id);
                      setTimeout(() => saveVoiceTasks(next), 0);
                      return next;
                    });
                    showToast(`🗑️ 任务 ${task.id} 已移除`);
                  }}
                  className="text-muted hover:text-red-500 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>移除</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderHistoryTasks = () => {
    if (!isHistorySidebarExpanded) {
      return renderCollapsedSidebar(
        "数字人视频任务",
        historyTasks.length,
        <Video className="w-4 h-4" />,
        () => setIsHistorySidebarExpanded(true),
        "展开数字人视频任务列表"
      );
    }

    if (historyTasks.length === 0) {
      return (
        <div className="bg-card border border-line rounded-2xl shadow-sm p-5 flex flex-col h-full justify-between items-center text-center text-muted min-h-[300px]">
          <div className="flex items-center justify-between w-full shrink-0">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-muted" />
              <span className="text-xs font-bold text-ink">无视频任务</span>
            </div>
            <button
              onClick={() => setIsHistorySidebarExpanded(false)}
              className="p-1.5 hover:bg-card border border-line rounded-lg text-muted hover:text-ink transition-colors cursor-pointer flex items-center justify-center shrink-0"
              title="折叠侧边栏"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center py-6">
            <Video className="w-8 h-8 mb-2" />
            <p className="text-xs font-bold text-ink">暂无数字人视频任务</p>
          </div>
          <div />
        </div>
      );
    }

    return (
      <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 flex flex-col h-full justify-start text-left">
        <span className="text-xs font-bold text-ink flex items-center justify-between shrink-0">
          <span>🗂️ 数字人视频任务列表 ({historyTasks.length})</span>
          <div className="flex items-center gap-2">
            {historyTasks.length > 0 && (
              <button 
                onClick={() => {
                  saveHistory([]);
                  showToast("🧹 已清空所有数字人视频任务记录");
                }}
                className="text-[10px] text-muted hover:text-red-500 font-bold cursor-pointer"
              >
                清空历史
              </button>
            )}
            <button
              onClick={() => setIsHistorySidebarExpanded(false)}
              className="p-1.5 hover:bg-card border border-line rounded-lg text-muted hover:text-ink transition-colors cursor-pointer flex items-center justify-center shrink-0"
              title="折叠侧边栏"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </span>

        {historyTasks.length > 0 ? (
          <div className="space-y-2.5 overflow-y-auto pr-1 flex-1 min-h-0">
            {historyTasks.map((task) => {
              const kTask = getCanonicalKTask(task);
              return (
                <div 
                  key={task.taskId}
                  onClick={() => handleSelectHistoryTask(task)}
                  className={`p-3 rounded-xl border transition-all space-y-3 cursor-pointer ${
                    activeTaskId === task.taskId
                      ? 'bg-red-500/5 border-red-500'
                      : 'bg-card hover:bg-card-soft border-line'
                  }`}
                >
                  {/* Top row */}
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded overflow-hidden border border-line bg-muted flex-shrink-0">
                      <img src={task.avatarUrl} alt="Avatar" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                    </div>
                    
                    <div className="space-y-0.5 flex-1 min-w-0 text-left">
                      <p className="text-xs font-bold text-ink truncate flex items-center gap-1.5 flex-wrap">
                        <span>{task.avatarName}</span>
                        <span className={`text-[9px] px-1.5 py-0.25 rounded-full font-bold ${
                          task.status === 'SUCCESS' 
                            ? 'bg-green-soft text-green' 
                            : task.status === 'FAILED' 
                            ? 'bg-red-500/10 text-red-500' 
                            : 'bg-orange-soft text-orange animate-pulse'
                        }`}>
                          {task.status === 'SUCCESS' 
                            ? '已生成' 
                            : task.status === 'FAILED' 
                            ? '失败' 
                            : task.taskId.startsWith('tts_temp_') 
                            ? `配音合成中 (${task.audioProgress || 5}%)` 
                            : `视频生成中 (${task.progress || 5}%)`}
                        </span>
                        
                        {task.mode === 'tts' && task.audioStatus && task.audioStatus !== 'success' && (
                          <span className={`text-[9px] px-1 py-0.25 rounded-full font-bold ${
                            task.audioStatus === 'synthesizing'
                              ? 'bg-blue-soft text-blue animate-pulse'
                              : task.audioStatus === 'failed'
                              ? 'bg-red-500/10 text-red-500'
                              : 'bg-orange-soft text-orange'
                          }`}>
                            {task.audioStatus === 'synthesizing' ? '🎙️ 配音中' : task.audioStatus === 'failed' ? '🎙️ 配音失败' : '🎙️ 排队中'}
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] text-muted truncate">{task.prompt}</p>
                      
                      {/* Inline mini progress bar for concurrent background tasks */}
                      {(task.status === 'QUEUED' || task.status === 'RUNNING') && (
                        <div className="w-full pt-1">
                          <div className="h-1 w-full bg-paper border border-line rounded-full overflow-hidden">
                            <div 
                              className="h-full bg-gradient-to-r from-red-500 to-orange rounded-full transition-all duration-1000"
                              style={{ 
                                width: `${task.taskId.startsWith('tts_temp_') 
                                  ? (task.audioProgress || 5) 
                                  : (task.progress || 5)}%` 
                              }}
                            ></div>
                          </div>
                        </div>
                      )}

                      <p className="text-[9px] text-muted/65 flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        <span>{task.createdAt}</span>
                      </p>
                    </div>

                    {task.status === 'SUCCESS' && task.videoUrl && (
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {/* Download original digital human button */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadVideo(task.videoUrl!);
                          }}
                          className="px-2 py-1 font-bold text-[10px] rounded-lg bg-paper hover:bg-card border border-line text-ink flex items-center gap-1 transition-all cursor-pointer"
                          title="下载原数字人视频"
                        >
                          <Download className="w-2.5 h-2.5" />
                          <span>下载</span>
                        </button>

                        {/* Knowledge video action button */}
                        {(() => {
                          const kTask: any = getCanonicalKTask(task);
                          const kVideoUrl = getKnowledgeVideoUrl(kTask, task);
                          const isGenerated = kTask && (kTask.status === 'success' || kTask.status === 'completed') && !!kVideoUrl;
                          const isRunning = kTask && ['running', 'queued', 'submitting'].includes((kTask.status || '').toLowerCase().trim());
                          return (
                            <button
                              disabled={isRunning}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleGoToKnowledge(task);
                              }}
                              className={`px-2 py-1 font-bold text-[10px] rounded-lg text-white flex items-center gap-1 transition-all ${
                                isRunning
                                  ? 'bg-neutral-400 cursor-not-allowed opacity-80'
                                  : isGenerated 
                                    ? 'bg-[#8b5cf6] hover:bg-[#7c3aed] cursor-pointer' 
                                    : 'bg-[#06b6d4] hover:bg-[#0891b2] cursor-pointer'
                              }`}
                            >
                              <Sparkles className={`w-2.5 h-2.5 ${isRunning ? 'animate-spin' : ''}`} />
                              <span>{isRunning ? '知识生成中' : isGenerated ? '去修改知识' : '去生成知识'}</span>
                            </button>
                          );
                        })()}
                      </div>
                    )}

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteHistoryTask(task.taskId, e);
                      }}
                      className="p-1 text-muted/50 hover:text-red-500 rounded hover:bg-paper transition-colors flex-shrink-0"
                      title="删除记录"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-6 text-[11px] text-muted italic bg-card/40 rounded-xl border border-line border-dashed flex-1 flex flex-col justify-center items-center min-h-[150px]">
            <Video className="w-8 h-8 mb-2 opacity-40" />
            <span>暂无生成记录。合成后的视频将持久保存在此处。</span>
          </div>
        )}
      </div>
    );
  };

  const renderKnowledgeTasks = (alwaysExpanded: boolean = false) => {
    const getSpecNameLocal = (specId: string) => {
      const found = specs.find(s => s.id === specId);
      return found ? found.name : "通用画风规范";
    };

    const knowledgeFilteredTasks = historyTasks.filter(task => {
      const kTask = getCanonicalKTask(task);
      const isCurrentActive = task.taskId === activeTaskId;
      const hasKnowledgeVideo = !!task.knowledgeVideo;
      const hasAutoSpec = !!task.autoKnowledgeSpec;
      return isCurrentActive || hasKnowledgeVideo || hasAutoSpec || (kTask && kTask.status && kTask.status !== 'idle');
    });

    if (!alwaysExpanded && !isKnowledgeSidebarExpanded) {
      return renderCollapsedSidebar(
        "知识讲解版任务列表",
        knowledgeFilteredTasks.length,
        <Sparkles className="w-4 h-4" />,
        () => setIsKnowledgeSidebarExpanded(true),
        "展开知识讲解版任务列表",
        currentTab === 'knowledge'
      );
    }

    if (knowledgeFilteredTasks.length === 0) {
      return (
        <div className="bg-card border border-line rounded-2xl shadow-sm p-5 flex flex-col h-full justify-between items-center text-center text-muted min-h-[300px]">
          <div className="flex items-center justify-between w-full shrink-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-muted" />
              <span className="text-xs font-bold text-ink">无知识任务</span>
            </div>
            {!alwaysExpanded && (
              <button
                onClick={() => setIsKnowledgeSidebarExpanded(false)}
                className="p-1.5 hover:bg-card border border-line rounded-lg text-muted hover:text-ink transition-colors cursor-pointer flex items-center justify-center shrink-0"
                title="折叠侧边栏"
              >
                {currentTab === 'knowledge' ? (
                  <ChevronLeft className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
          <div className="flex-1 flex flex-col items-center justify-center py-6">
            <BookOpen className="w-8 h-8 mb-2" />
            <p className="text-xs font-bold text-ink">暂无知识讲解版生成记录</p>
            <p className="text-[10px] max-w-xs mt-1">在左侧配置知识讲解版，或在原视频生成后点击 “一键生成知识版” 并在此试听管理。</p>
          </div>
          <div />
        </div>
      );
    }

    return (
      <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 text-left animate-in fade-in duration-200 flex flex-col h-full justify-start">
        <span className="text-xs font-bold text-ink flex items-center justify-between shrink-0">
          <span>🎓 知识讲解版任务列表 ({knowledgeFilteredTasks.length})</span>
          <div className="flex items-center gap-2">
            {knowledgeFilteredTasks.length > 0 && (
              <button 
                onClick={handleClearAllKnowledgeTasks}
                className="text-[10px] text-muted hover:text-red-500 font-bold cursor-pointer transition-colors"
              >
                清空历史
              </button>
            )}
            {!alwaysExpanded && (
              <button
                onClick={() => setIsKnowledgeSidebarExpanded(false)}
                className="p-1.5 hover:bg-card border border-line rounded-lg text-muted hover:text-ink transition-colors cursor-pointer flex items-center justify-center shrink-0"
                title="折叠侧边栏"
              >
                {currentTab === 'knowledge' ? (
                  <ChevronLeft className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        </span>

        <div className="space-y-2.5 overflow-y-auto pr-1 flex-1 min-h-0">
          {knowledgeFilteredTasks.map((task) => {
            const kTask = getCanonicalKTask(task);
            const specName = getSpecNameLocal(kTask.styleSpecId || task.autoKnowledgeSpec?.styleSpecId || '');
            const resolutionLabel = kTask.renderResolution || task.autoKnowledgeSpec?.renderResolution || "420p";
            
            const isParentFailed = task.status === 'FAILED';
            const isParentNotSuccess = task.status !== 'SUCCESS';
            const isAudioSynthesizing = task.taskId.startsWith('tts_temp_') || 
                                        (task.mode === 'tts' && task.audioStatus === 'synthesizing');

            let statusText = '知识讲解版生成中...';
            let statusClass = 'bg-orange-soft text-orange animate-pulse';

            if (isParentFailed) {
              statusText = '数字人生成失败';
              statusClass = 'bg-red-500/10 text-red-500';
            } else if (isParentNotSuccess) {
              if (isAudioSynthesizing) {
                statusText = `等待数字人完成 (${task.audioProgress || 5}%)`;
                statusClass = 'bg-blue-soft text-blue animate-pulse';
              } else {
                statusText = `等待数字人完成 (${task.progress || 5}%)`;
                statusClass = 'bg-orange-soft text-orange animate-pulse';
              }
            } else {
              const hasVideoUrl = !!getKnowledgeVideoUrl(kTask, task);
              if ((kTask.status === 'success' || kTask.status === 'completed') && hasVideoUrl) {
                statusText = '已生成';
                statusClass = 'bg-green-soft text-green';
              } else if (kTask.status === 'failed') {
                statusText = '生成异常，请重试';
                statusClass = 'bg-red-500/10 text-red-500';
              } else if (kTask.status === 'style_review') {
                statusText = '待风格审核';
                statusClass = 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 animate-pulse';
              } else if (kTask.status === 'idle') {
                statusText = '等待开始';
                statusClass = 'bg-blue-soft text-blue';
              } else if (kTask.status === 'submitting') {
                statusText = '正在提交生成...';
                statusClass = 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300 animate-pulse';
              } else {
                statusText = '知识讲解版生成中...';
                statusClass = 'bg-orange-soft text-orange animate-pulse';
              }
            }

            return (
              <div 
                key={task.taskId}
                onClick={() => {
                  if (currentTab === 'avatar') {
                    setActiveTaskId(task.taskId);
                    setKnowledgeTask(kTask);
                    setPreviewKTaskId(task.taskId);
                    setIsKMonitorCleared(false);
                    setSelectedKnowledgeTask(task);

                    const videoUrl = kTask.finalVideoUrl || kTask.previewVideoUrl || (kTask.outputs && kTask.outputs.find((o: any) => o.type === 'video')?.url);
                    if (task.status !== 'SUCCESS') {
                      if (isParentFailed) {
                        showToast("❌ 数字人原视频生成失败，无法继续生成知识讲解版");
                      } else {
                        showToast("💡 数字人原视频还在生成中，完成后将自动开始生成知识讲解版");
                      }
                    } else if (videoUrl && (kTask.status === 'success' || kTask.status === 'completed')) {
                      showToast("🎬 已载入知识讲解版视频预览");
                    } else if (kTask.status === 'failed') {
                      showToast("❌ 任务生成失败，请查看原因并重试");
                    } else if (kTask.status === 'style_review') {
                      showToast("💡 效果方案已生成，请在配置区确认");
                    } else {
                      showToast("💡 视频还在生成中，请稍后查看。");
                    }
                  } else {
                    handleGoToKnowledge(task);
                    setSelectedKnowledgeTask(task);
                  }
                }}
                className={`p-3 rounded-xl border transition-all space-y-3 bg-card cursor-pointer text-left ${
                  selectedKnowledgeTask?.taskId === task.taskId
                    ? "border-[#06b6d4] bg-[#06b6d4]/5 shadow-sm"
                    : "border-line hover:border-[#06b6d4] hover:shadow-sm"
                }`}
              >
                {/* Top row */}
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded overflow-hidden border border-line bg-muted flex-shrink-0">
                    <img src={task.avatarUrl} alt="Avatar" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                  </div>
                  
                  <div className="space-y-0.5 flex-1 min-w-0 text-left">
                    <p className="text-xs font-bold text-ink truncate flex items-center gap-1.5 flex-wrap">
                      <span>{task.avatarName}</span>
                      <span className={`text-[9px] px-1.5 py-0.25 rounded-full font-bold ${statusClass}`}>
                        {statusText}
                      </span>
                    </p>
                    <p className="text-[10px] text-muted truncate">
                      画风: <span className="text-[#06b6d4] font-bold">{specName}</span> ({resolutionLabel})
                    </p>
                    {kTask.status === 'failed' && kTask.error && (
                      <p className="text-[10px] text-red-500 line-clamp-1" title={kTask.error}>
                        失败原因: {kTask.error}
                      </p>
                    )}
                    <p className="text-[9px] text-muted/65 flex items-center gap-1">
                      <Clock className="w-2.5 h-2.5" />
                      <span>{task.createdAt}</span>
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {(kTask.status === 'success' || kTask.status === 'completed') && (
                      <>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const videoUrl = getKnowledgeVideoUrl(kTask, task);
                            if (videoUrl) {
                              handleDownloadVideo(videoUrl);
                            } else {
                              showToast("❌ 暂无可下载的视频");
                            }
                          }}
                          className="px-2 py-1 font-bold text-[10px] rounded-lg bg-paper hover:bg-card border border-line text-ink flex items-center gap-1 transition-all cursor-pointer"
                          title="下载视频"
                        >
                          <Download className="w-2.5 h-2.5" />
                          <span>下载</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectHistoryTask(task);
                            setSelectedKnowledgeTask(task);
                            setPreviewKTaskId(task.taskId);
                            setIsKMonitorCleared(false);
                            setCurrentTab('knowledge');
                            showToast("💬 您可以发送修改意见，对该版本的知识讲解视频进行微调。");
                          }}
                          className="px-2 py-1 font-bold text-[10px] rounded-lg bg-[#06b6d4]/10 hover:bg-[#06b6d4]/20 border border-[#06b6d4]/30 text-[#0891b2] flex items-center gap-1 transition-all cursor-pointer"
                          title="去修改视频"
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                          <span>去修改</span>
                        </button>
                      </>
                    )}

                    {kTask.status === 'failed' && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const videoUrl = getAvatarVideoUrl(task);
                          if (videoUrl) {
                            const spec = (task.knowledgeVideo || task.autoKnowledgeSpec || {}) as any;
                            const resolutionSpec = {
                              renderProfile: spec.renderProfile || 'preview',
                              renderMaxLongSide: spec.renderMaxLongSide || spec.previewMaxLongSide || 420,
                              renderResolution: spec.renderResolution || '420p'
                            };
                            handleGenerateKnowledgePreview(videoUrl, task.taskId, resolutionSpec);
                          } else {
                            showToast("❌ 口播源视频不存在，无法重新生成");
                          }
                        }}
                        className="px-2 py-1 font-bold text-[10px] rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 flex items-center gap-1 transition-all cursor-pointer"
                        title="重新生成"
                      >
                        <RefreshCw className="w-2.5 h-2.5" />
                        <span>重新生成</span>
                      </button>
                    )}

                    {kTask.status === 'style_review' && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveTaskId(task.taskId);
                          setCurrentTab('knowledge');
                          showToast("🎨 进入风格方案审核模块");
                        }}
                        className="px-2 py-1 font-bold text-[10px] rounded-lg bg-gradient-to-r from-purple-500 to-indigo-500 text-white flex items-center gap-1 transition-all cursor-pointer shadow-sm hover:opacity-90"
                      >
                        <Sparkles className="w-2.5 h-2.5 animate-pulse" />
                        <span>画风审核</span>
                      </button>
                    )}

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteKnowledgeTask(task.taskId, e);
                      }}
                      className="p-1 text-muted hover:text-red-500 rounded hover:bg-paper transition-colors flex-shrink-0"
                      title="删除记录"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderSection2 = () => {
    return (
      <div id="audio-config-section" className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 text-left">
        <label className="text-sm font-extrabold text-ink flex items-center gap-2">
          <span className="h-4 w-1 bg-red-500 rounded-full"></span>
          1. 配置口播配音及台词
        </label>

        {/* Mode selector */}
        <div className="grid grid-cols-2 p-1 bg-card border border-line rounded-xl">
          <button 
            onClick={() => setAudioMode('tts')}
            className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              audioMode === 'tts' 
                ? 'bg-white text-red-500 shadow-sm font-black' 
                : 'text-muted hover:text-ink'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>一键智能配音</span>
          </button>
          <button 
            onClick={() => setAudioMode('audio')}
            className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              audioMode === 'audio' 
                ? 'bg-white text-red-500 shadow-sm font-black' 
                : 'text-muted hover:text-ink'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>原声配音录制 / 上传</span>
          </button>
        </div>

        {/* TTS Content Box */}
        {audioMode === 'tts' && (
          <div className="space-y-5 animate-in fade-in duration-200">
            {/* Input Textarea Block */}
            <div className="space-y-2">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-line/40 pb-2 mb-2">
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                  <span className="text-xs font-bold text-ink">你要改的词</span>
                </div>

                {/* video link extract container */}
                <div className="flex-1 max-w-md w-full">
                  <div className="relative flex items-center">
                    <input 
                      type="text"
                      value={videoUrl}
                      onChange={(e) => handleVideoUrlChange(e.target.value)}
                      className="w-full bg-paper dark:bg-zinc-800 border border-line pl-3 pr-[84px] py-1.5 rounded-lg text-[11px] outline-none focus:ring-1 focus:ring-red-500/50 truncate"
                      placeholder="🎥 粘贴抖音/对标视频链接 (支持分享文字)"
                    />
                    <button
                      type="button"
                      onClick={handleExtractTranscript}
                      disabled={transcribingState === 'downloading' || transcribingState === 'transcribing'}
                      className="absolute right-1 top-1 bottom-1 px-2.5 bg-red-500 hover:bg-red-600 disabled:bg-muted/40 text-white text-[10px] font-bold rounded-md transition-all flex items-center justify-center gap-1 cursor-pointer select-none"
                    >
                      {transcribingState === 'downloading' || transcribingState === 'transcribing' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <>
                          <Sparkles className="w-2.5 h-2.5" />
                          <span>提取文案</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                  {currentScriptText && (
                    <button 
                      type="button"
                      onClick={() => {
                        setScriptText(currentScriptText);
                        showToast("📋 成功导入脚本工作台最新的口播台词！");
                      }}
                      className="text-[11px] text-red-500 hover:text-red-600 font-bold flex items-center gap-1 cursor-pointer hover:underline"
                      title="快速同步脚本编辑区的所有文本"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>导入工作台台词</span>
                    </button>
                  )}
                  <span className="text-[10px] text-muted/75 font-mono">{scriptText.length} 字</span>
                </div>
              </div>

              {/* Double-Phase Progress Tracker for AvatarStudio */}
              {transcribingState === 'downloading' && (
                <div className="bg-red-500/5 border border-red-500/15 rounded-xl p-3 space-y-2 mb-2 animate-in slide-in-from-top-1">
                  <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 text-red-500 animate-spin" />
                      <span>第一阶段: 正在服务器端免代理极速下载视频...</span>
                    </span>
                    <span className="text-red-500 font-mono font-bold">{downloadProgress}%</span>
                  </div>
                  <div className="w-full bg-line/40 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className="bg-red-500 h-full rounded-full transition-all duration-150 ease-out"
                      style={{ width: `${downloadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {transcribingState === 'transcribing' && (
                <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-3 space-y-2 mb-2 animate-in slide-in-from-top-1">
                  <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 text-red-500 animate-spin" />
                      <span className="text-red-500">第二阶段: 视频下载成功！高精度 AI 转录中...</span>
                    </span>
                    <span className="text-red-500 font-mono font-bold">{transcribeProgress}%</span>
                  </div>
                  <div className="w-full bg-line/40 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className="bg-red-500 h-full rounded-full transition-all duration-150 ease-out"
                      style={{ width: `${transcribeProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {transcribingState === 'error' && (
                <div className="bg-red-500/5 border border-red-500/20 text-red-500 rounded-xl p-3 text-[11px] mb-2 flex items-center gap-2 animate-in slide-in-from-top-1">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{transcribeError || "提取失败。由于视频防盗链或链接失效，请确认链接可直接访问。"}</span>
                </div>
              )}

              <div className="relative">
                <textarea
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value)}
                  placeholder="请输入需要配音的脚本大纲文案段落..."
                  className="w-full h-32 bg-card border border-line rounded-xl p-3.5 text-xs text-ink focus:outline-none focus:border-red-500/50 resize-none font-sans leading-relaxed"
                  maxLength={1000}
                />
              </div>
            </div>

            {/* Upload Columns Block */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Left Column: Original Clone Audio */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center h-5">
                  <span className="text-[11px] font-bold text-ink flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#8b5cf6]" />
                    <span>原始克隆音频</span>
                    <span className="text-red-500 font-bold">*</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPresetLibraryTarget('clone');
                      setPresetLibraryTab('clone');
                      setIsPresetLibraryOpen(true);
                    }}
                    className="text-[10px] font-bold text-[#8b5cf6] hover:bg-[#8b5cf6]/5 border border-[#8b5cf6]/20 px-2 py-0.5 rounded-md transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <Bookmark className="w-2.5 h-2.5" />
                    <span>音频预设</span>
                  </button>
                </div>

                {!cloneVoiceBase64 ? (
                  <div className="space-y-2 text-left">
                    <label className="border border-dashed border-line rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:bg-paper transition-all h-20 text-center bg-card">
                      <div className="h-7 w-7 rounded-full bg-[#8b5cf6]/5 flex items-center justify-center text-[#8b5cf6]">
                        <Upload className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[11px] font-bold text-ink">拖入或点击上传 原始音色素材</span>
                      <span className="text-[9px] text-muted">建议3-5秒纯净人声，支持 .mp3, .wav</span>
                      <input
                        type="file"
                        accept="audio/mp3,audio/mpeg,audio/wav,audio/x-wav"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            if (file.size > 8 * 1024 * 1024) {
                              showToast("❌ 原始克隆音频文件不能超过 8MB");
                              return;
                            }
                            setCloneVoiceFileName(file.name);
                            setCloneVoiceFileSize((file.size / (1024 * 1024)).toFixed(2) + " MB");
                            setCloneVoiceHashId(Math.random().toString(16).substring(2, 10) + ".mp3");
                            const reader = new FileReader();
                            reader.onload = (event) => {
                              setCloneVoiceBase64(event.target?.result as string);
                              showToast("🎙️ 原始克隆音色素材上传就绪！");
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 p-3 bg-paper dark:bg-card border border-line rounded-xl min-h-20 shadow-sm animate-in zoom-in-95 duration-150 text-left">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => handlePlayPause(cloneVoiceBase64, 'upload-clone')}
                          className="h-10 w-10 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-all cursor-pointer text-[#8b5cf6]"
                          title={playingTaskId === 'upload-clone' && isPlaying ? "暂停" : "播放"}
                        >
                          {playingTaskId === 'upload-clone' && isPlaying ? (
                            <Pause className="w-4 h-4 fill-current animate-pulse" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>
                        <div className="truncate flex-1 min-w-0">
                          <p className="text-[11px] font-bold text-ink truncate leading-tight">{cloneVoiceFileName}</p>
                          <p className="text-[9px] text-muted mt-1 font-mono">体积: {cloneVoiceFileSize || "0.00 MB"}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {/* Waveform graphic */}
                        <div className="flex items-end gap-[2px] h-4 px-2 opacity-50 shrink-0">
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-3 delay-100' : 'h-2'}`} style={{ animationDuration: '0.8s' }} />
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-4.5 delay-300' : 'h-3.5'}`} style={{ animationDuration: '0.7s' }} />
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-2.5 delay-200' : 'h-1.5'}`} style={{ animationDuration: '0.9s' }} />
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-5.5 delay-500' : 'h-4.5'}`} style={{ animationDuration: '0.6s' }} />
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-3.5 delay-400' : 'h-2.5'}`} style={{ animationDuration: '1s' }} />
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (playingTaskId === 'upload-clone') {
                              if (audioRef.current) {
                                audioRef.current.pause();
                                audioRef.current = null;
                              }
                              setPlayingTaskId(null);
                              setIsPlaying(false);
                            }
                            setCloneVoiceBase64(null);
                            setCloneVoiceFileName(null);
                            setCloneVoiceFileSize(null);
                            setCloneVoiceHashId(null);
                          }}
                          className="p-1.5 text-muted hover:text-red-500 rounded-lg transition-all shrink-0 hover:bg-red-500/5 cursor-pointer"
                          title="移除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Save as preset footer actions */}
                    <div className="flex items-center justify-between pt-1.5 border-t border-line/40 mt-1">
                      <span className="text-[9px] text-muted">当前音频尚未存入常用列表</span>
                      <button
                        type="button"
                        onClick={() => handleSavePreset('clone')}
                        className="text-[10px] text-[#8b5cf6] hover:bg-[#8b5cf6]/5 font-extrabold px-2 py-1 rounded transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <Bookmark className="w-3 h-3" />
                        <span>存为常用预设</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Emotion Reference Audio */}
              <div className="space-y-1.5 text-left">
                <div className="flex justify-between items-center h-5">
                  <span className="text-[11px] font-bold text-ink flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#06b6d4]" />
                    <span>情绪参考音频 <span className="text-muted text-[10px] font-normal">(可选)</span></span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPresetLibraryTarget('emotion');
                        setPresetLibraryTab('emotion');
                        setIsPresetLibraryOpen(true);
                      }}
                      className="text-[10px] font-bold text-[#06b6d4] hover:bg-[#06b6d4]/5 border border-[#06b6d4]/20 px-2 py-0.5 rounded-md transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <Bookmark className="w-2.5 h-2.5" />
                      <span>音频预设</span>
                    </button>
                    {emotionVoiceBase64 && emotionVoiceHashId ? (
                      <span className="text-[9px] text-[#06b6d4] font-bold">已就绪</span>
                    ) : (
                      <span className="text-[9px] text-muted">留空使用默认情绪</span>
                    )}
                  </div>
                </div>

                {!emotionVoiceBase64 ? (
                  <div className="space-y-2">
                    <label className="border border-dashed border-line rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:bg-paper transition-all h-20 text-center bg-card">
                      <div className="h-7 w-7 rounded-full bg-[#06b6d4]/5 flex items-center justify-center text-[#06b6d4]">
                        <Upload className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[11px] font-bold text-ink">拖入或点击上传 情绪特征样本</span>
                      <span className="text-[9px] text-muted">(可选) 支持狂喜、悲伤等情绪渲染</span>
                      <input
                        type="file"
                        accept="audio/mp3,audio/mpeg,audio/wav,audio/x-wav"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            if (file.size > 8 * 1024 * 1024) {
                              showToast("❌ 情绪参考音频文件不能超过 8MB");
                              return;
                            }
                            setEmotionVoiceFileName(file.name);
                            setEmotionVoiceFileSize((file.size / (1024 * 1024)).toFixed(2) + " MB");
                            setEmotionVoiceHashId(Math.random().toString(16).substring(2, 10) + ".mp3");
                            const reader = new FileReader();
                            reader.onload = (event) => {
                              setEmotionVoiceBase64(event.target?.result as string);
                              showToast("🎙️ 情绪特征样本上传就绪！");
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 p-3 bg-paper dark:bg-card border border-line rounded-xl min-h-20 shadow-sm animate-in zoom-in-95 duration-150 text-left">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => handlePlayPause(emotionVoiceBase64, 'upload-emotion')}
                          className="h-10 w-10 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-all cursor-pointer text-[#06b6d4]"
                          title={playingTaskId === 'upload-emotion' && isPlaying ? "暂停" : "播放"}
                        >
                          {playingTaskId === 'upload-emotion' && isPlaying ? (
                            <Pause className="w-4 h-4 fill-current animate-pulse" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>
                        <div className="truncate flex-1 min-w-0">
                          <p className="text-[11px] font-bold text-ink truncate leading-tight">{emotionVoiceFileName}</p>
                          <p className="text-[9px] text-muted mt-1 font-mono">体积: {emotionVoiceFileSize || "0.00 MB"}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {/* Waveform graphic */}
                        <div className="flex items-end gap-[2px] h-4 px-2 opacity-50 shrink-0">
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-3 delay-100' : 'h-2'}`} style={{ animationDuration: '0.8s' }} />
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-4.5 delay-300' : 'h-3.5'}`} style={{ animationDuration: '0.7s' }} />
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-2.5 delay-200' : 'h-1.5'}`} style={{ animationDuration: '0.9s' }} />
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-5.5 delay-500' : 'h-4.5'}`} style={{ animationDuration: '0.6s' }} />
                          <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-3.5 delay-400' : 'h-2.5'}`} style={{ animationDuration: '1s' }} />
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (playingTaskId === 'upload-emotion') {
                              if (audioRef.current) {
                                audioRef.current.pause();
                                audioRef.current = null;
                              }
                              setPlayingTaskId(null);
                              setIsPlaying(false);
                            }
                            setEmotionVoiceBase64(null);
                            setEmotionVoiceFileName(null);
                            setEmotionVoiceFileSize(null);
                            setEmotionVoiceHashId(null);
                          }}
                          className="p-1.5 text-muted hover:text-red-500 rounded-lg transition-all shrink-0 hover:bg-red-500/5 cursor-pointer"
                          title="移除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Save as preset footer actions */}
                    <div className="flex items-center justify-between pt-1.5 border-t border-line/40 mt-1">
                      <span className="text-[9px] text-muted">当前音频尚未存入常用列表</span>
                      <button
                        type="button"
                        onClick={() => handleSavePreset('emotion')}
                        className="text-[10px] text-[#06b6d4] hover:bg-[#06b6d4]/5 font-extrabold px-2 py-1 rounded transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <Bookmark className="w-3 h-3" />
                        <span>存为常用预设</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Synthesis Action Button */}
            <div className="space-y-3 pt-2 text-left">
              <button
                type="button"
                onClick={handleSynthesizeVoice}
                className="w-full py-3.5 bg-[#f06e53] hover:bg-[#e05d42] text-white font-extrabold text-xs rounded-2xl transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>合成音频</span>
              </button>
            </div>

            <p className="text-[10px] text-muted leading-relaxed text-left">
              🔊 <b>自动智能配音：</b> 系统会生成克隆语音，可在右侧任务列表查看进度与试听。
            </p>
          </div>
        )}

        {/* Upload/Recording Content Box */}
        {audioMode === 'audio' && (
          <div className="space-y-4 animate-in fade-in duration-200 text-left">
            {/* Audio Upload File trigger */}
            {!audioBase64 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Live Mic Recorder UI */}
                <div className="border border-line bg-card rounded-xl p-4 flex flex-col items-center justify-center space-y-3 relative text-center">
                  <div className={`h-12 w-12 rounded-full flex items-center justify-center transition-all ${
                    isRecording 
                      ? 'bg-red-500 text-white animate-ping scale-95' 
                      : 'bg-red-500/10 text-red-500'
                  }`}>
                    <Mic className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  
                  {isRecording ? (
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-ink">正在录音中...</p>
                      <p className="text-xl font-black text-red-500 font-mono tracking-wider">{formatSeconds(recordingSeconds)}</p>
                      <button 
                        onClick={handleStopRecording}
                        className="btn mt-2 px-4 py-1.5 bg-red-500 hover:bg-red-600 text-white font-bold text-[10px] rounded-lg cursor-pointer flex items-center gap-1.5 mx-auto"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>停止并保存录音</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1 text-center">
                      <p className="text-xs font-bold text-ink">使用麦克风录制配音</p>
                      <p className="text-[10px] text-muted">直接播报您的原声（支持60秒）</p>
                      <button 
                        onClick={handleStartRecording}
                        className="btn mt-2 px-4 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-500 font-bold text-[10px] rounded-lg cursor-pointer flex items-center gap-1.5 mx-auto border border-red-500/20"
                      >
                        <span className="h-1.5 w-1.5 bg-red-500 rounded-full animate-pulse"></span>
                        <span>开始播报录音</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Local Audio File Upload Card */}
                <div className="border border-line bg-card rounded-xl p-4 flex flex-col items-center justify-center space-y-3 text-center cursor-pointer hover:border-muted transition-colors relative">
                  <input 
                    type="file" 
                    accept="audio/*" 
                    className="absolute inset-0 opacity-0 cursor-pointer" 
                    onChange={handleAudioFileChange}
                  />
                  <div className="h-12 w-12 rounded-full bg-orange-soft text-orange flex items-center justify-center">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 text-center">
                    <p className="text-xs font-bold text-ink">上传本地配音音频</p>
                    <p className="text-[10px] text-muted">点击或拖拽音频文件到此处</p>
                    <span className="text-[9px] text-muted/65 block font-mono">支持 mp3, wav, m4a</span>
                  </div>
                </div>
              </div>
            ) : (
              /* Audio Ready State UI */
              <div className="bg-red-500/5 border border-red-500/20 p-4 rounded-xl flex items-center gap-4 animate-in slide-in-from-top-1 text-left">
                <button
                  type="button"
                  onClick={() => {
                    const src = recordedAudioUrl || audioBase64;
                    if (src) {
                      handlePlayPause(src, 'uploaded-audio');
                    }
                  }}
                  className="h-10 w-10 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                  title={playingTaskId === 'uploaded-audio' && isPlaying ? "暂停" : "播放"}
                >
                  {playingTaskId === 'uploaded-audio' && isPlaying ? (
                    <Pause className="w-4 h-4 fill-current animate-pulse" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <div className="space-y-1 flex-1 min-w-0 text-left">
                  <p className="text-xs font-bold text-ink truncate">{audioFileName || "已加载配音音频"}</p>
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] text-green font-bold bg-green-soft px-1.5 py-0.5 rounded">配音就绪</span>
                    {(recordedAudioUrl || audioBase64) && (
                      <audio 
                        src={recordedAudioUrl || audioBase64} 
                        controls 
                        className="h-6 max-w-[150px] scale-90 origin-left focus:outline-none" 
                      />
                    )}
                  </div>
                </div>
                <button 
                  onClick={() => {
                    if (playingTaskId === 'uploaded-audio') {
                      if (audioRef.current) {
                        audioRef.current.pause();
                        audioRef.current = null;
                      }
                      setPlayingTaskId(null);
                      setIsPlaying(false);
                    }
                    clearAudioFile();
                  }}
                  className="p-2 hover:bg-red-500/10 text-red-500 rounded-lg transition-colors flex-shrink-0 cursor-pointer"
                  title="清除此音频文件"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSection3 = () => {
    return (
      <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 text-left">
        <label className="text-sm font-extrabold text-ink flex items-center gap-2">
          配置数字人眼神/动作提示 (Prompt)
        </label>

        <div className="space-y-3">
          <textarea
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            placeholder="她一边播报一边保持面部微笑，眼神直视镜头，自然眨眼..."
            className="w-full h-20 bg-card border border-line rounded-xl p-3 text-xs text-ink focus:outline-none focus:border-red-500/50 resize-none font-sans leading-relaxed text-left"
            maxLength={300}
          />
          
          <div className="space-y-1.5 text-left">
            <span className="text-[10px] text-muted block font-bold">常用表情与肢体动作预设：</span>
            <div className="flex flex-wrap gap-2">
              {PRESET_PROMPTS.map((p, idx) => {
                const tagLabel = idx === 0 ? "✨ 微笑注视" : idx === 1 ? "💼 专业手势" : idx === 2 ? "👋 抱拳点头" : "🫶 摊手真诚";
                return (
                  <button
                    key={idx}
                    onClick={() => {
                      setPromptText(p);
                      showToast(`✅ 已选用动作预设: ${tagLabel}`);
                    }}
                    className={`text-[10px] font-bold px-2.5 py-1 rounded-full border transition-all cursor-pointer ${
                      promptText === p 
                        ? 'bg-red-500 text-white border-red-500' 
                        : 'bg-card text-muted hover:text-ink border-line hover:border-muted'
                    }`}
                  >
                    {tagLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 数字人最长边与尺寸预设 */}
          <div className="flex flex-col bg-card border border-line rounded-xl p-3.5 gap-3 text-left">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-extrabold text-muted">常用预设:</span>
                <div className="flex items-center gap-1.5">
                  {[512, 720, 1024, 1280].map((size) => {
                    const isActive = maxSideSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setMaxSideSize(size)}
                        className={`px-3 py-1.5 text-[11px] rounded-lg font-mono font-extrabold transition-all border cursor-pointer ${
                          isActive
                            ? "bg-red-500/10 text-red-500 border-red-500/30"
                            : "bg-paper/50 hover:bg-paper text-muted border-line hover:border-muted"
                        }`}
                      >
                        {size === 720 ? "720 (默认)" : size}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center bg-paper/50 border border-line rounded-lg overflow-hidden h-9 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setMaxSideSize(prev => Math.max(128, prev - 8))}
                  className="w-9 h-full flex items-center justify-center text-muted hover:text-ink hover:bg-card/80 border-r border-line transition-all active:bg-card cursor-pointer text-xs font-bold"
                >
                  —
                </button>
                
                <input
                  type="number"
                  value={maxSideSize}
                  onChange={(e) => {
                    const val = parseInt(e.target.value);
                    setMaxSideSize(isNaN(val) ? 720 : val);
                  }}
                  className="w-16 h-full text-center bg-transparent text-xs text-ink font-mono font-bold focus:outline-none focus:ring-0"
                />
                
                <button
                  type="button"
                  onClick={() => setMaxSideSize(prev => Math.min(4096, prev + 8))}
                  className="w-9 h-full flex items-center justify-center text-muted hover:text-ink hover:bg-card/80 border-l border-line transition-all active:bg-card cursor-pointer text-xs font-bold"
                >
                  ＋
                </button>
              </div>
            </div>
            
            <div className="text-[10px] text-muted space-y-1 pl-0.5 border-t border-line/40 pt-2 leading-relaxed">
              <p>💡 <span className="font-semibold text-ink">尺寸说明</span>：此处数值表示生成视频的<span className="font-semibold text-ink">最长边尺寸</span>。并不等同于传统的 1080P 或更高标准的高清分辨率。</p>
              <ul className="list-disc list-inside space-y-0.5 text-muted/85 font-sans">
                <li><span className="font-semibold font-mono text-[10px]">512</span>：约 <span className="font-semibold">288×512</span> (竖屏 9:16)，生成极快，清晰度较低</li>
                <li><span className="font-semibold font-mono text-[10px]">720 (默认)</span>：约 <span className="font-semibold">400×720</span>，标准清晰度，耗时较短</li>
                <li><span className="font-semibold font-mono text-[10px]">1024</span>：约 <span className="font-semibold">576×1024</span>，生成画质清晰度一般，速度适中</li>
                <li><span className="font-semibold font-mono text-[10px]">1280</span>：约 <span className="font-semibold">720×1280</span>，超清，画质更加细腻，但算力消耗和等待时间增加</li>
              </ul>
            </div>
          </div>

          {/* 算力配置选择 */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-line rounded-xl p-3.5 text-left">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-extrabold text-muted">算力配置:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInstanceType('default')}
                  className={`px-3 py-1.5 text-[11px] rounded-lg font-bold transition-all border cursor-pointer ${
                    instanceType === 'default'
                      ? "bg-red-500/10 text-red-500 border-red-500/30"
                      : "bg-paper/50 hover:bg-paper text-muted border-line hover:border-muted"
                  }`}
                >
                  🟢 标准版 (24GB 显存)
                </button>
                <button
                  type="button"
                  onClick={() => setInstanceType('plus')}
                  className={`px-3 py-1.5 text-[11px] rounded-lg font-bold transition-all border cursor-pointer ${
                    instanceType === 'plus'
                      ? "bg-gradient-to-r from-red-500/10 to-orange/10 text-red-500 border-red-500/30 font-extrabold"
                      : "bg-paper/50 hover:bg-paper text-muted border-line hover:border-muted"
                  }`}
                >
                  🔥 Pro 极速极清版 (48GB 显存)
                </button>
              </div>
            </div>
            <span className="text-[10px] text-muted-subtle sm:text-right">
              {instanceType === 'plus' ? "✨ 适合 1024px+ 高清，抗超时高并发" : "⚡ 适合 512px / 720px 常用生成"}
            </span>
          </div>

          <button
            onClick={() => handleGenerateDigitalHuman()}
            disabled={generationLoading}
            className="w-full mt-2 py-3 bg-gradient-to-r from-red-500 to-orange hover:from-red-600 hover:to-orange/90 text-white font-extrabold text-xs rounded-xl transition-all shadow-lg hover:shadow-xl disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer shadow-red-500/10"
          >
            {generationLoading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>正在预处理并上传素材...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>🚀 智能一键生成口播数字人视频</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  const renderSection4 = () => {
    return (
      <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 text-left">
        <label className="text-sm font-extrabold text-ink flex items-center gap-2">
          <span className="h-4 w-1 bg-blue-600 rounded-full"></span>
          3. 智能生成知识讲解版 (可选)
        </label>

        <div className="space-y-3 text-left">
          <div className="bg-card border border-line rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Design Spec Category Dropdown */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-muted block text-left">选择规范分类:</label>
                <select
                  value={selectedCategory}
                  onChange={(e) => handleCategoryChange(e.target.value as 'landscape' | 'portrait')}
                  className="w-full text-xs bg-paper border border-line rounded-lg px-2.5 py-1.5 text-ink outline-none focus:border-red-500 font-medium cursor-pointer"
                >
                  <option value="landscape">横版规范</option>
                  <option value="portrait">竖版规范</option>
                </select>
              </div>

              {/* Design Spec Dropdown */}
              <div className="space-y-1 text-left">
                <label className="text-[11px] font-bold text-muted block">选择设计规范:</label>
                <select
                  value={selectedSpecId}
                  onChange={(e) => {
                    const specId = e.target.value;
                    setSelectedSpecId(specId);
                    const found = specs.find(s => s.id === specId);
                    if (found) {
                      setStyleSpecMarkdown(found.markdown || "");
                    }
                  }}
                  className="w-full text-xs bg-paper border border-line rounded-lg px-2.5 py-1.5 text-ink outline-none focus:border-red-500 font-medium cursor-pointer"
                >
                  {specs
                    .filter(spec => (spec.category || 'landscape') === selectedCategory)
                    .map((spec) => (
                      <option key={spec.id} value={spec.id}>
                        {getSpecDisplayName(spec.id, spec.name)}
                      </option>
                    ))}
                  {specs.filter(spec => (spec.category || 'landscape') === selectedCategory).length === 0 && (
                    <option value="">暂无此分类下的规范</option>
                  )}
                </select>
              </div>
            </div>

            {/* Resolution choices */}
            <div className="space-y-1.5 pt-2.5 border-t border-line/30 text-left">
              <label className="text-[11px] font-bold text-muted block">选择渲染分辨率:</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: '420P 预览版', value: '420p' as const, enabled: true },
                  { label: '1920P 高清版', value: '1920P' as const, enabled: true },
                  { label: '2K 超清版', value: '2K' as const, enabled: true },
                  { label: '4K 超清版', value: '4K' as const, enabled: true },
                ].map((opt) => {
                  const isActive = knowledgeResolution === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!opt.enabled}
                      onClick={() => {
                        if (opt.enabled) {
                          setKnowledgeResolution(opt.value);
                        }
                      }}
                      className={`px-1.5 py-1.5 text-[10px] border rounded-lg font-sans font-bold text-center transition-all cursor-pointer ${
                        !opt.enabled
                          ? "bg-paper/30 border-line text-muted/60 cursor-not-allowed opacity-60"
                          : isActive
                          ? "bg-blue-600/10 border-blue-500/30 text-blue-600 font-extrabold"
                          : "bg-paper hover:bg-paper/80 border-line text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>


          </div>

          <button
            onClick={handleGenerateKnowledgeDirectly}
            disabled={knowledgeLoading}
            className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-extrabold text-xs rounded-xl transition-all shadow-lg hover:shadow-xl disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer shadow-indigo-500/10"
          >
            {knowledgeLoading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>正在预处理并上传素材...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>🎓 一键生成知识讲解版视频</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  if (currentTab === 'knowledge') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch w-full">
        {/* Left Column: Knowledge Task List */}
        <div className={`${isKnowledgeSidebarExpanded ? 'lg:col-span-4 h-full lg:h-[720px]' : 'lg:col-span-1 h-[70px] lg:h-full'} min-h-0 relative transition-all duration-300`}>
          <div className="lg:absolute lg:inset-0 w-full h-full">
            {renderKnowledgeTasks(false)}
          </div>
        </div>
        {/* Right Column: Dialogue Area */}
        <div className={`${isKnowledgeSidebarExpanded ? 'lg:col-span-8' : 'lg:col-span-11'} flex flex-col h-full min-h-0 transition-all duration-300`}>
          {renderKnowledgeWorkspace()}
        </div>
        {renderDangerousActionsModal()}
      </div>
    );
  }

  return (
    <>
      {/* Tab Sub-navigation bar (Reference Image 1) */}
      <div className="sticky top-16 md:top-0 z-40 bg-paper/95 backdrop-blur-md py-3 border-b border-line mb-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setAvatarSubTab('audio')}
            className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border cursor-pointer ${
              avatarSubTab === 'audio'
                ? 'bg-orange-soft text-orange border-orange/20 shadow-[0_2px_10px_rgba(255,111,57,0.08)]'
                : 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-card/80 hover:border-line/40'
            }`}
          >
            音频合成
          </button>
          <button
            onClick={() => setAvatarSubTab('human')}
            className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border cursor-pointer ${
              avatarSubTab === 'human'
                ? 'bg-orange-soft text-orange border-orange/20 shadow-[0_2px_10px_rgba(255,111,57,0.08)]'
                : 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-card/80 hover:border-line/40'
            }`}
          >
            数字人合成
          </button>
          <button
            onClick={() => setAvatarSubTab('edit')}
            className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border cursor-pointer ${
              avatarSubTab === 'edit'
                ? 'bg-orange-soft text-orange border-orange/20 shadow-[0_2px_10px_rgba(255,111,57,0.08)]'
                : 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-card/80 hover:border-line/40'
            }`}
          >
            剪辑合成
          </button>
        </div>
        <div className="flex items-center gap-1.5 bg-green-soft text-green border border-green/10 px-3 py-1.5 rounded-full font-bold text-xs shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-green animate-pulse"></span>
          <span>已联通</span>
        </div>
      </div>

      <section className="space-y-8 animate-in fade-in duration-200" id="avatar-studio-container">

        <div className="space-y-8">
          {/* Row 1: 音频合成 */}
          {avatarSubTab === 'audio' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch animate-in fade-in duration-300">
              <div className={`${isVoiceSidebarExpanded ? 'lg:col-span-7' : 'lg:col-span-11'} flex flex-col justify-between h-full transition-all duration-300`}>
                {renderSection2()}
              </div>
              <div className={`${isVoiceSidebarExpanded ? 'lg:col-span-5 h-[450px]' : 'lg:col-span-1 h-[70px] lg:h-full'} relative lg:h-full lg:min-h-0 transition-all duration-300`}>
                <div className="lg:absolute lg:inset-0 w-full h-full">
                  {renderVoiceTasks()}
                </div>
              </div>
            </div>
          )}

          {/* Row 2: 数字人合成 */}
          {avatarSubTab === 'human' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch animate-in fade-in duration-300">
              {/* Left Column: Section 1, Monitor, and Section 3 */}
              <div className={`${isHistorySidebarExpanded ? 'lg:col-span-7' : 'lg:col-span-11'} flex flex-col gap-6 justify-between h-full transition-all duration-300`}>
                {/* Inner Top Row: Section 1 & Monitor */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-stretch">
                  <div className="sm:col-span-7 flex flex-col justify-between h-full">
                    {renderSection1()}
                  </div>
                  <div className="sm:col-span-5 flex flex-col h-full min-h-0">
                    {renderMonitor()}
                  </div>
                </div>
                {/* Inner Bottom Row: Section 3 */}
                <div className="flex flex-col justify-between h-full">
                  {renderSection3()}
                </div>
              </div>

              {/* Right Column: History Tasks */}
              <div className={`${isHistorySidebarExpanded ? 'lg:col-span-5 h-[450px]' : 'lg:col-span-1 h-[70px] lg:h-full'} relative lg:h-full lg:min-h-0 transition-all duration-300`}>
                <div className="lg:absolute lg:inset-0 w-full h-full">
                  {renderHistoryTasks()}
                </div>
              </div>
            </div>
          )}

          {/* Row 4: 剪辑合成 */}
          {avatarSubTab === 'edit' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch animate-in fade-in duration-300">
              {/* Left Column: Section 4 and Knowledge Monitor */}
              <div className={`${isKnowledgeSidebarExpanded ? 'lg:col-span-7' : 'lg:col-span-11'} flex flex-col gap-6 justify-between h-full transition-all duration-300`}>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-stretch">
                  <div className="sm:col-span-7 flex flex-col justify-between h-full">
                    {renderSection4()}
                  </div>
                  <div className="sm:col-span-5 flex flex-col h-full min-h-0">
                    {renderKnowledgeMonitor()}
                  </div>
                </div>
              </div>

              {/* Right Column: Knowledge Tasks */}
              <div className={`${isKnowledgeSidebarExpanded ? 'lg:col-span-5 h-[450px]' : 'lg:col-span-1 h-[70px] lg:h-full'} relative lg:h-full lg:min-h-0 transition-all duration-300`}>
                <div className="lg:absolute lg:inset-0 w-full h-full">
                  {renderKnowledgeTasks()}
                </div>
              </div>
            </div>
          )}
        </div>

      {/* 预设自定义命名对话框 */}
      {namingPresetType && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-card dark:bg-zinc-900 border border-line rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200 relative">
            <button
              onClick={() => {
                setNamingPresetType(null);
                setPresetCustomName('');
              }}
              className="absolute top-4 right-4 p-1 hover:bg-paper dark:hover:bg-zinc-800 rounded-lg text-muted hover:text-ink transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-red-500/10 text-red-500">
                <Bookmark className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink">自定义常用预设名称</h3>
                <p className="text-[11px] text-muted mt-0.5">
                  请输入保存到本地常用列表中的预设别名
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-ink flex items-center gap-1">
                <span>预设名称</span>
                <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={presetCustomName}
                onChange={(e) => setPresetCustomName(e.target.value)}
                placeholder="请输入个性化别名..."
                maxLength={50}
                className="w-full bg-paper dark:bg-zinc-800 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-red-500/50 transition-colors font-sans"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleConfirmSavePreset();
                  }
                }}
              />
              <div className="flex justify-between items-center text-[10px] text-muted px-0.5">
                <span>类型: {namingPresetType === 'clone' ? '克隆音色' : '情绪参考'}</span>
                <span>{presetCustomName.length}/50 字</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line/40">
              <button
                type="button"
                onClick={() => {
                  setNamingPresetType(null);
                  setPresetCustomName('');
                }}
                className="px-3.5 py-1.5 text-xs text-muted hover:bg-paper dark:hover:bg-zinc-800 rounded-xl transition-all cursor-pointer font-bold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmSavePreset}
                className="px-4 py-1.5 text-xs bg-red-500 hover:bg-red-600 text-white rounded-xl shadow-md shadow-red-500/10 font-bold transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                确认保存
              </button>
            </div>
          </div>
        </div>
      )}

      {renderDangerousActionsModal()}

      {/* 声音预设库对话框 */}
      {isPresetLibraryOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-card dark:bg-zinc-900 border border-line rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200 relative">
            <button
              onClick={() => {
                setIsPresetLibraryOpen(false);
                setPresetLibraryTarget(null);
                setPresetLibrarySearch('');
              }}
              className="absolute top-4 right-4 p-1 hover:bg-paper dark:hover:bg-zinc-800 rounded-lg text-muted hover:text-ink transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5 pb-2 border-b border-line/40">
              <div className="p-2 rounded-lg bg-red-500/10 text-red-500">
                <Bookmark className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink">声音预设库</h3>
                <p className="text-[11px] text-muted mt-0.5">
                  选择预设载入到 {presetLibraryTarget === 'clone' ? <span className="font-bold text-[#8b5cf6]">原始克隆音频</span> : <span className="font-bold text-[#06b6d4]">情绪参考音频</span>} 区域
                </p>
              </div>
            </div>

            {/* Tabs & Search */}
            <div className="flex flex-col sm:flex-row items-center gap-2 justify-between">
              <div className="flex p-0.5 bg-paper dark:bg-zinc-800 border border-line rounded-xl w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setPresetLibraryTab('all')}
                  className={`flex-1 sm:flex-none px-3 py-1.5 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    presetLibraryTab === 'all'
                      ? 'bg-white dark:bg-zinc-700 text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  全部 ({localPresets.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPresetLibraryTab('clone')}
                  className={`flex-1 sm:flex-none px-3 py-1.5 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    presetLibraryTab === 'clone'
                      ? 'bg-white dark:bg-zinc-700 text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  克隆音色 ({localPresets.filter(p => p.type === 'clone').length})
                </button>
                <button
                  type="button"
                  onClick={() => setPresetLibraryTab('emotion')}
                  className={`flex-1 sm:flex-none px-3 py-1.5 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    presetLibraryTab === 'emotion'
                      ? 'bg-white dark:bg-zinc-700 text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  情绪参考 ({localPresets.filter(p => p.type === 'emotion').length})
                </button>
              </div>

              <div className="relative w-full sm:w-44">
                <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="搜索预设..."
                  value={presetLibrarySearch}
                  onChange={(e) => setPresetLibrarySearch(e.target.value)}
                  className="w-full bg-paper dark:bg-zinc-800 border border-line rounded-xl pl-8 pr-3 py-1.5 text-xs text-ink focus:outline-none focus:border-red-500/50 font-sans"
                />
              </div>
            </div>

            {/* Presets List */}
            <div className="max-h-64 overflow-y-auto space-y-2 pr-1 min-h-[150px] flex flex-col">
              {(() => {
                const filtered = localPresets.filter(p => {
                  if (presetLibraryTab !== 'all' && p.type !== presetLibraryTab) return false;
                  if (presetLibrarySearch && !p.name.toLowerCase().includes(presetLibrarySearch.toLowerCase())) return false;
                  return true;
                });

                if (filtered.length === 0) {
                  return (
                    <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                      <Bookmark className="w-8 h-8 text-muted/30 mb-2" />
                      <p className="text-xs text-muted font-bold">暂无符合条件的预设</p>
                      <p className="text-[10px] text-muted/60 mt-1">您可以通过在配音区域上传音频并点击“存为常用预设”来添加</p>
                    </div>
                  );
                }

                return filtered.map((preset) => {
                  const isClone = preset.type === 'clone';
                  return (
                    <div
                      key={preset.id}
                      onClick={() => {
                        if (presetLibraryTarget === 'clone') {
                          setCloneVoiceBase64(preset.base64);
                          setCloneVoiceFileName(preset.name);
                          setCloneVoiceFileSize(preset.size);
                          setCloneVoiceHashId(preset.hashId);
                          showToast(`🎙️ 原始克隆音频已载入预设："${preset.name}"`);
                        } else if (presetLibraryTarget === 'emotion') {
                          setEmotionVoiceBase64(preset.base64);
                          setEmotionVoiceFileName(preset.name);
                          setEmotionVoiceFileSize(preset.size);
                          setEmotionVoiceHashId(preset.hashId);
                          showToast(`🎙️ 情绪参考音频已载入预设："${preset.name}"`);
                        }
                        setIsPresetLibraryOpen(false);
                        setPresetLibraryTarget(null);
                        setPresetLibrarySearch('');
                      }}
                      className="group flex items-center justify-between p-2 px-3 bg-paper hover:bg-white dark:bg-zinc-800/50 dark:hover:bg-zinc-800 border border-line rounded-xl cursor-pointer transition-all hover:shadow-sm"
                    >
                      <div className="flex items-center gap-3 overflow-hidden min-w-0">
                        <div className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 ${
                          isClone ? 'bg-[#8b5cf6]/5 text-[#8b5cf6]' : 'bg-[#06b6d4]/5 text-[#06b6d4]'
                        }`}>
                          <Bookmark className="w-3.5 h-3.5" />
                        </div>
                        <div className="truncate min-w-0 text-left">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-ink truncate leading-tight">{preset.name}</span>
                            <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                              isClone ? 'bg-[#8b5cf6]/10 text-[#8b5cf6]' : 'bg-[#06b6d4]/10 text-[#06b6d4]'
                            }`}>
                              {isClone ? '克隆音色' : '情绪参考'}
                            </span>
                          </div>
                          <p className="text-[9px] text-muted font-mono leading-none mt-1.5">大小: {preset.size}</p>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePlayPause(preset.base64, `preset-${preset.id}`);
                          }}
                          className={`p-1.5 rounded cursor-pointer ${
                            isClone 
                              ? 'hover:bg-[#8b5cf6]/10 text-[#8b5cf6]' 
                              : 'hover:bg-[#06b6d4]/10 text-[#06b6d4]'
                          }`}
                          title="试听"
                        >
                          {playingTaskId === `preset-${preset.id}` && isPlaying ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeletePreset(preset.id, preset.name, e);
                          }}
                          className="p-1.5 hover:bg-red-500/10 text-red-500 rounded cursor-pointer"
                          title="从预设库中删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            <div className="flex justify-end pt-2 border-t border-line/40">
              <button
                type="button"
                onClick={() => {
                  setIsPresetLibraryOpen(false);
                  setPresetLibraryTarget(null);
                  setPresetLibrarySearch('');
                }}
                className="px-4 py-1.5 text-xs text-muted hover:bg-paper dark:hover:bg-zinc-800 rounded-xl transition-all cursor-pointer font-bold border border-line"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {renderDangerousActionsModal()}

    </section>
  </>
  );

  // We keep the old layout in a dummy block so that we do not have to delete 1600 lines which might cause match issues
  const _dummyUnusedOldLayout = () => {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Config Panel */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Section 1: Choose Portrait / Avatar */}
          <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4">
            <div className="flex justify-between items-center">
              <label className="text-sm font-extrabold text-ink flex items-center gap-2">
                <span className="h-4 w-1 bg-red-500 rounded-full"></span>
                1. 上传模特形象人像
              </label>
            </div>

            {/* Custom Avatar Upload Dropzone & Drag Over behavior */}
            {!customAvatarBase64 ? (
              <label 
                onDragOver={handleAvatarDragOver}
                onDragLeave={handleAvatarDragLeave}
                onDrop={handleAvatarDrop}
                className={`border border-dashed rounded-2xl p-6 flex flex-col items-center justify-center gap-3 cursor-pointer transition-all h-60 text-center select-none ${
                  isDraggingAvatar 
                    ? 'border-red-500 bg-red-500/5 ring-2 ring-red-500/10' 
                    : 'border-line bg-card hover:bg-card-soft hover:border-muted'
                }`}
              >
                <div className="h-14 w-14 rounded-full bg-[#f06e53]/5 flex items-center justify-center text-[#f06e53]">
                  <UserPlus className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <span className="text-sm font-extrabold text-ink block">拖入或点击上传 自定义模特形象人像</span>
                  <span className="text-[11px] text-muted block max-w-sm mx-auto">
                    支持 .jpg, .png, .jpeg 格式的人脸照片。系统将自动提取五官及眨眼微笑特征，并完美对齐口播台词。
                  </span>
                </div>
                <input 
                  type="file" 
                  accept="image/*" 
                  className="hidden" 
                  onChange={handleAvatarFileChange}
                />
              </label>
            ) : (
              <div className="border border-line rounded-2xl p-6 bg-card flex flex-col items-center justify-center gap-4 animate-in fade-in zoom-in-95 duration-200">
                <div className="relative group/preview aspect-square w-48 h-48 rounded-2xl overflow-hidden border border-line shadow-lg bg-paper">
                  <img src={customAvatarBase64} alt="Custom Avatar" className="h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/preview:opacity-100 flex items-center justify-center transition-all duration-200">
                    <label className="bg-white/90 hover:bg-white text-ink font-bold text-[11px] px-3 py-1.5 rounded-lg cursor-pointer shadow-md transition-all flex items-center gap-1">
                      <Upload className="w-3 h-3" />
                      <span>更换照片</span>
                      <input 
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onChange={handleAvatarFileChange}
                      />
                    </label>
                  </div>
                </div>

                <div className="text-center space-y-1">
                  <p className="text-xs font-bold text-ink flex items-center justify-center gap-1.5">
                    <span className="h-2 w-2 bg-green rounded-full animate-pulse"></span>
                    已成功载入自定义模特形象
                  </p>
                  <p className="text-[10px] text-muted max-w-md mx-auto">
                    合成数字人视频时，将深度复刻此主播形象。
                  </p>
                </div>

                <div className="flex gap-2">
                  <button 
                    type="button"
                    onClick={() => {
                      setCustomAvatarBase64(null);
                      setSelectedAvatarId("custom");
                      showToast("🧹 已清除自定义形象");
                    }}
                    className="text-xs text-muted hover:text-red-500 font-bold px-3 py-1.5 rounded-lg hover:bg-red-500/5 border border-line transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>清除形象</span>
                  </button>
                </div>
              </div>
            )}

            <p className="text-[10px] text-muted leading-relaxed">
              💡 <b>模特建议：</b> 为达到极致的嘴型对齐效果，请尽量选择<b>正脸直视、嘴巴紧闭、无大笑或夸张神情、无阴影遮挡</b>的清晰证件照或形象照。
            </p>
          </div>

          {/* Section 2: Config Voice Input (TTS / Recording) */}
          <div id="audio-config-section" className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4">
            <label className="text-sm font-extrabold text-ink flex items-center gap-2">
              <span className="h-4 w-1 bg-red-500 rounded-full"></span>
              2. 配置口播配音及台词
            </label>

            {/* Mode selector */}
            <div className="grid grid-cols-2 p-1 bg-card border border-line rounded-xl">
              <button 
                onClick={() => setAudioMode('tts')}
                className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  audioMode === 'tts' 
                    ? 'bg-white text-red-500 shadow-sm font-black' 
                    : 'text-muted hover:text-ink'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>一键智能配音</span>
              </button>
              <button 
                onClick={() => setAudioMode('audio')}
                className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  audioMode === 'audio' 
                    ? 'bg-white text-red-500 shadow-sm font-black' 
                    : 'text-muted hover:text-ink'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>原声配音录制 / 上传</span>
              </button>
            </div>

            {/* TTS Content Box */}
            {audioMode === 'tts' && (
              <div className="space-y-5 animate-in fade-in duration-200">
                {/* Input Textarea Block */}
                <div className="space-y-2">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-line/40 pb-2 mb-2">
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                      <span className="text-xs font-bold text-ink">你要改的词</span>
                    </div>

                    {/* video link extract container */}
                    <div className="flex-1 max-w-md w-full">
                      <div className="relative flex items-center">
                        <input 
                          type="text"
                          value={videoUrl}
                          onChange={(e) => handleVideoUrlChange(e.target.value)}
                          className="w-full bg-paper dark:bg-zinc-800 border border-line pl-3 pr-[84px] py-1.5 rounded-lg text-[11px] outline-none focus:ring-1 focus:ring-red-500/50 truncate"
                          placeholder="🎥 粘贴抖音/对标视频链接 (支持分享文字)"
                        />
                        <button
                          type="button"
                          onClick={handleExtractTranscript}
                          disabled={transcribingState === 'downloading' || transcribingState === 'transcribing'}
                          className="absolute right-1 top-1 bottom-1 px-2.5 bg-red-500 hover:bg-red-600 disabled:bg-muted/40 text-white text-[10px] font-bold rounded-md transition-all flex items-center justify-center gap-1 cursor-pointer select-none"
                        >
                          {transcribingState === 'downloading' || transcribingState === 'transcribing' ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <>
                              <Sparkles className="w-2.5 h-2.5" />
                              <span>提取文案</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                      {currentScriptText && (
                        <button 
                          type="button"
                          onClick={() => {
                            setScriptText(currentScriptText);
                            showToast("📋 成功导入脚本工作台最新的口播台词！");
                          }}
                          className="text-[11px] text-red-500 hover:text-red-600 font-bold flex items-center gap-1 cursor-pointer hover:underline"
                          title="快速同步脚本编辑区的所有文本"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>导入工作台台词</span>
                        </button>
                      )}
                      <span className="text-[10px] text-muted/75 font-mono">{scriptText.length} 字</span>
                    </div>
                  </div>

                  {/* Double-Phase Progress Tracker for AvatarStudio */}
                  {transcribingState === 'downloading' && (
                    <div className="bg-red-500/5 border border-red-500/15 rounded-xl p-3 space-y-2 mb-2 animate-in slide-in-from-top-1">
                      <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                        <span className="flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 text-red-500 animate-spin" />
                          <span>第一阶段: 正在服务器端免代理极速下载视频...</span>
                        </span>
                        <span className="text-red-500 font-mono font-bold">{downloadProgress}%</span>
                      </div>
                      <div className="w-full bg-line/40 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className="bg-red-500 h-full rounded-full transition-all duration-150 ease-out"
                          style={{ width: `${downloadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {transcribingState === 'transcribing' && (
                    <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-3 space-y-2 mb-2 animate-in slide-in-from-top-1">
                      <div className="flex items-center justify-between text-[10px] text-muted font-bold">
                        <span className="flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 text-red-500 animate-spin" />
                          <span className="text-red-500">第二阶段: 视频下载成功！高精度 AI 转录中...</span>
                        </span>
                        <span className="text-red-500 font-mono font-bold">{transcribeProgress}%</span>
                      </div>
                      <div className="w-full bg-line/40 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className="bg-red-500 h-full rounded-full transition-all duration-150 ease-out"
                          style={{ width: `${transcribeProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {transcribingState === 'error' && (
                    <div className="bg-red-500/5 border border-red-500/20 text-red-500 rounded-xl p-3 text-[11px] mb-2 flex items-center gap-2 animate-in slide-in-from-top-1">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{transcribeError || "提取失败。由于视频防盗链或链接失效，请确认链接可直接访问。"}</span>
                    </div>
                  )}

                  <div className="relative">
                    <textarea
                      value={scriptText}
                      onChange={(e) => setScriptText(e.target.value)}
                      placeholder="请输入需要配音的脚本大纲文案段落..."
                      className="w-full h-32 bg-card border border-line rounded-xl p-3.5 text-xs text-ink focus:outline-none focus:border-red-500/50 resize-none font-sans leading-relaxed"
                      maxLength={1000}
                    />
                  </div>
                </div>

                {/* Upload Columns Block */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Left Column: Original Clone Audio */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center h-5">
                      <span className="text-[11px] font-bold text-ink flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#8b5cf6]" />
                        <span>原始克隆音频</span>
                        <span className="text-red-500 font-bold">*</span>
                      </span>
                    </div>

                    {!cloneVoiceBase64 ? (
                      <div className="space-y-2">
                        <label className="border border-dashed border-line rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:bg-paper transition-all h-20 text-center bg-card">
                          <div className="h-7 w-7 rounded-full bg-[#8b5cf6]/5 flex items-center justify-center text-[#8b5cf6]">
                            <Upload className="w-3.5 h-3.5" />
                          </div>
                          <span className="text-[11px] font-bold text-ink">拖入或点击上传 原始音色素材</span>
                          <span className="text-[9px] text-muted">建议3-5秒纯净人声，支持 .mp3, .wav</span>
                          <input
                            type="file"
                            accept="audio/mp3,audio/mpeg,audio/wav,audio/x-wav"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                if (file.size > 8 * 1024 * 1024) {
                                  showToast("❌ 原始克隆音频文件不能超过 8MB");
                                  return;
                                }
                                setCloneVoiceFileName(file.name);
                                setCloneVoiceFileSize((file.size / (1024 * 1024)).toFixed(2) + " MB");
                                setCloneVoiceHashId(Math.random().toString(16).substring(2, 10) + ".mp3");
                                const reader = new FileReader();
                                reader.onload = (event) => {
                                  setCloneVoiceBase64(event.target?.result as string);
                                  showToast("🎙️ 原始克隆音色素材上传就绪！");
                                };
                                reader.readAsDataURL(file);
                              }
                            }}
                            className="hidden"
                          />
                        </label>

                        {/* Local Clone Presets List */}
                        {localPresets.filter(p => p.type === 'clone').length > 0 && (
                          <div className="space-y-1 bg-card/45 border border-line/50 p-2 rounded-xl">
                            <span className="text-[10px] font-bold text-muted flex items-center gap-1 pl-1">
                              <Bookmark className="w-2.5 h-2.5 text-[#8b5cf6]" />
                              <span>常用本地克隆音色 ({localPresets.filter(p => p.type === 'clone').length})</span>
                            </span>
                            <div className="max-h-24 overflow-y-auto space-y-1.5 pr-1">
                              {localPresets.filter(p => p.type === 'clone').map((preset) => (
                                <div
                                  key={preset.id}
                                  onClick={() => handleSelectPreset(preset)}
                                  className="group flex items-center justify-between p-1.5 px-2.5 bg-paper hover:bg-white border border-line rounded-lg cursor-pointer transition-all hover:shadow-sm"
                                >
                                  <div className="flex items-center gap-2 overflow-hidden min-w-0">
                                    <div className="h-5 w-5 rounded-full bg-[#8b5cf6]/5 flex items-center justify-center shrink-0">
                                      <Bookmark className="w-2.5 h-2.5 text-[#8b5cf6]" />
                                    </div>
                                    <div className="truncate min-w-0">
                                      <p className="text-[10px] font-bold text-ink truncate leading-none">{preset.name}</p>
                                      <p className="text-[8px] text-muted font-mono leading-none mt-1">{preset.size}</p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handlePlayPause(preset.base64, `preset-${preset.id}`);
                                      }}
                                      className="p-1 hover:bg-[#8b5cf6]/10 text-[#8b5cf6] rounded cursor-pointer"
                                      title="试听"
                                    >
                                      {playingTaskId === `preset-${preset.id}` && isPlaying ? (
                                        <Pause className="w-3 h-3 fill-current" />
                                      ) : (
                                        <Play className="w-3 h-3 fill-current" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeletePreset(preset.id, preset.name, e)}
                                      className="p-1 hover:bg-red-500/10 text-red-500 rounded cursor-pointer"
                                      title="删除预设"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2 p-3 bg-paper dark:bg-card border border-line rounded-xl min-h-20 shadow-sm animate-in zoom-in-95 duration-150">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handlePlayPause(cloneVoiceBase64, 'upload-clone')}
                              className="h-10 w-10 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-all cursor-pointer text-[#8b5cf6]"
                              title={playingTaskId === 'upload-clone' && isPlaying ? "暂停" : "播放"}
                            >
                              {playingTaskId === 'upload-clone' && isPlaying ? (
                                <Pause className="w-4 h-4 fill-current animate-pulse" />
                              ) : (
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              )}
                            </button>
                            <div className="truncate flex-1 min-w-0">
                              <p className="text-[11px] font-bold text-ink truncate leading-tight">{cloneVoiceFileName}</p>
                              <p className="text-[9px] text-muted mt-1 font-mono">体积: {cloneVoiceFileSize || "0.00 MB"}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* Waveform graphic */}
                            <div className="flex items-end gap-[2px] h-4 px-2 opacity-50 shrink-0">
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-3 delay-100' : 'h-2'}`} style={{ animationDuration: '0.8s' }} />
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-4.5 delay-300' : 'h-3.5'}`} style={{ animationDuration: '0.7s' }} />
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-2.5 delay-200' : 'h-1.5'}`} style={{ animationDuration: '0.9s' }} />
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-5.5 delay-500' : 'h-4.5'}`} style={{ animationDuration: '0.6s' }} />
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-clone' && isPlaying ? 'animate-bounce h-3.5 delay-400' : 'h-2.5'}`} style={{ animationDuration: '1s' }} />
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                if (playingTaskId === 'upload-clone') {
                                  if (audioRef.current) {
                                    audioRef.current.pause();
                                    audioRef.current = null;
                                  }
                                  setPlayingTaskId(null);
                                  setIsPlaying(false);
                                }
                                setCloneVoiceBase64(null);
                                setCloneVoiceFileName(null);
                                setCloneVoiceFileSize(null);
                                setCloneVoiceHashId(null);
                              }}
                              className="p-1.5 text-muted hover:text-red-500 rounded-lg transition-all shrink-0 hover:bg-red-500/5 cursor-pointer"
                              title="移除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Save as preset footer actions */}
                        <div className="flex items-center justify-between pt-1.5 border-t border-line/40 mt-1">
                          <span className="text-[9px] text-muted">当前音频尚未存入常用列表</span>
                          <button
                            type="button"
                            onClick={() => handleSavePreset('clone')}
                            className="text-[10px] text-[#8b5cf6] hover:bg-[#8b5cf6]/5 font-extrabold px-2 py-1 rounded transition-all flex items-center gap-1 cursor-pointer"
                          >
                            <Bookmark className="w-3 h-3" />
                            <span>存为常用预设</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right Column: Emotion Reference Audio */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center h-5">
                      <span className="text-[11px] font-bold text-ink flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#06b6d4]" />
                        <span>情绪参考音频 <span className="text-muted text-[10px] font-normal">(可选)</span></span>
                      </span>
                      {emotionVoiceBase64 && emotionVoiceHashId ? (
                        <span className="text-[9px] text-[#06b6d4] font-bold">已就绪</span>
                      ) : (
                        <span className="text-[9px] text-muted">留空使用默认情绪</span>
                      )}
                    </div>

                    {!emotionVoiceBase64 ? (
                      <div className="space-y-2">
                        <label className="border border-dashed border-line rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:bg-paper transition-all h-20 text-center bg-card">
                          <div className="h-7 w-7 rounded-full bg-[#06b6d4]/5 flex items-center justify-center text-[#06b6d4]">
                            <Upload className="w-3.5 h-3.5" />
                          </div>
                          <span className="text-[11px] font-bold text-ink">拖入或点击上传 情绪特征样本</span>
                          <span className="text-[9px] text-muted">(可选) 支持狂喜、悲伤等情绪渲染</span>
                          <input
                            type="file"
                            accept="audio/mp3,audio/mpeg,audio/wav,audio/x-wav"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                if (file.size > 8 * 1024 * 1024) {
                                  showToast("❌ 情绪参考音频文件不能超过 8MB");
                                  return;
                                }
                                setEmotionVoiceFileName(file.name);
                                setEmotionVoiceFileSize((file.size / (1024 * 1024)).toFixed(2) + " MB");
                                setEmotionVoiceHashId(Math.random().toString(16).substring(2, 10) + ".mp3");
                                const reader = new FileReader();
                                reader.onload = (event) => {
                                  setEmotionVoiceBase64(event.target?.result as string);
                                  showToast("🎙️ 情绪特征样本上传就绪！");
                                };
                                reader.readAsDataURL(file);
                              }
                            }}
                            className="hidden"
                          />
                        </label>

                        {/* Local Emotion Presets List */}
                        {localPresets.filter(p => p.type === 'emotion').length > 0 && (
                          <div className="space-y-1 bg-card/45 border border-line/50 p-2 rounded-xl">
                            <span className="text-[10px] font-bold text-muted flex items-center gap-1 pl-1">
                              <Bookmark className="w-2.5 h-2.5 text-[#06b6d4]" />
                              <span>常用本地情绪音频 ({localPresets.filter(p => p.type === 'emotion').length})</span>
                            </span>
                            <div className="max-h-24 overflow-y-auto space-y-1.5 pr-1">
                              {localPresets.filter(p => p.type === 'emotion').map((preset) => (
                                <div
                                  key={preset.id}
                                  onClick={() => handleSelectPreset(preset)}
                                  className="group flex items-center justify-between p-1.5 px-2.5 bg-paper hover:bg-white border border-line rounded-lg cursor-pointer transition-all hover:shadow-sm"
                                >
                                  <div className="flex items-center gap-2 overflow-hidden min-w-0">
                                    <div className="h-5 w-5 rounded-full bg-[#06b6d4]/5 flex items-center justify-center shrink-0">
                                      <Bookmark className="w-2.5 h-2.5 text-[#06b6d4]" />
                                    </div>
                                    <div className="truncate min-w-0">
                                      <p className="text-[10px] font-bold text-ink truncate leading-none">{preset.name}</p>
                                      <p className="text-[8px] text-muted font-mono leading-none mt-1">{preset.size}</p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handlePlayPause(preset.base64, `preset-${preset.id}`);
                                      }}
                                      className="p-1 hover:bg-[#06b6d4]/10 text-[#06b6d4] rounded cursor-pointer"
                                      title="试听"
                                    >
                                      {playingTaskId === `preset-${preset.id}` && isPlaying ? (
                                        <Pause className="w-3 h-3 fill-current" />
                                      ) : (
                                        <Play className="w-3 h-3 fill-current" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeletePreset(preset.id, preset.name, e)}
                                      className="p-1 hover:bg-red-500/10 text-red-500 rounded cursor-pointer"
                                      title="删除预设"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2 p-3 bg-paper dark:bg-card border border-line rounded-xl min-h-20 shadow-sm animate-in zoom-in-95 duration-150">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handlePlayPause(emotionVoiceBase64, 'upload-emotion')}
                              className="h-10 w-10 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-all cursor-pointer text-[#06b6d4]"
                              title={playingTaskId === 'upload-emotion' && isPlaying ? "暂停" : "播放"}
                            >
                              {playingTaskId === 'upload-emotion' && isPlaying ? (
                                <Pause className="w-4 h-4 fill-current animate-pulse" />
                              ) : (
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              )}
                            </button>
                            <div className="truncate flex-1 min-w-0">
                              <p className="text-[11px] font-bold text-ink truncate leading-tight">{emotionVoiceFileName}</p>
                              <p className="text-[9px] text-muted mt-1 font-mono">体积: {emotionVoiceFileSize || "0.00 MB"}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* Waveform graphic */}
                            <div className="flex items-end gap-[2px] h-4 px-2 opacity-50 shrink-0">
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-3 delay-100' : 'h-2'}`} style={{ animationDuration: '0.8s' }} />
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-4.5 delay-300' : 'h-3.5'}`} style={{ animationDuration: '0.7s' }} />
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-2.5 delay-200' : 'h-1.5'}`} style={{ animationDuration: '0.9s' }} />
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-5.5 delay-500' : 'h-4.5'}`} style={{ animationDuration: '0.6s' }} />
                              <div className={`w-[2px] bg-muted/60 rounded-full transition-all ${playingTaskId === 'upload-emotion' && isPlaying ? 'animate-bounce h-3.5 delay-400' : 'h-2.5'}`} style={{ animationDuration: '1s' }} />
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                if (playingTaskId === 'upload-emotion') {
                                  if (audioRef.current) {
                                    audioRef.current.pause();
                                    audioRef.current = null;
                                  }
                                  setPlayingTaskId(null);
                                  setIsPlaying(false);
                                }
                                setEmotionVoiceBase64(null);
                                setEmotionVoiceFileName(null);
                                setEmotionVoiceFileSize(null);
                                setEmotionVoiceHashId(null);
                              }}
                              className="p-1.5 text-muted hover:text-red-500 rounded-lg transition-all shrink-0 hover:bg-red-500/5 cursor-pointer"
                              title="移除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Save as preset footer actions */}
                        <div className="flex items-center justify-between pt-1.5 border-t border-line/40 mt-1">
                          <span className="text-[9px] text-muted">当前音频尚未存入常用列表</span>
                          <button
                            type="button"
                            onClick={() => handleSavePreset('emotion')}
                            className="text-[10px] text-[#06b6d4] hover:bg-[#06b6d4]/5 font-extrabold px-2 py-1 rounded transition-all flex items-center gap-1 cursor-pointer"
                          >
                            <Bookmark className="w-3 h-3" />
                            <span>存为常用预设</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Synthesis Action Button */}
                <div className="space-y-3 pt-2">
                  <button
                    type="button"
                    onClick={handleSynthesizeVoice}
                    className="w-full py-3.5 bg-[#f06e53] hover:bg-[#e05d42] text-white font-extrabold text-xs rounded-2xl transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>合成音频</span>
                  </button>


                </div>

                <p className="text-[10px] text-muted leading-relaxed">
                  🔊 <b>自动智能配音：</b> 系统会生成克隆语音，可在右侧任务列表查看进度与试听。
                </p>
              </div>
            )}

            {/* Upload/Recording Content Box */}
            {audioMode === 'audio' && (
              <div className="space-y-4 animate-in fade-in duration-200">
                
                {/* Audio Upload File trigger */}
                {!audioBase64 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    
                    {/* Live Mic Recorder UI */}
                    <div className="border border-line bg-card rounded-xl p-4 flex flex-col items-center justify-center space-y-3 relative text-center">
                      <div className={`h-12 w-12 rounded-full flex items-center justify-center transition-all ${
                        isRecording 
                          ? 'bg-red-500 text-white animate-ping scale-95' 
                          : 'bg-red-500/10 text-red-500'
                      }`}>
                        <Mic className="w-5 h-5 stroke-[2.5]" />
                      </div>
                      
                      {isRecording ? (
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-ink">正在录音中...</p>
                          <p className="text-xl font-black text-red-500 font-mono tracking-wider">{formatSeconds(recordingSeconds)}</p>
                          <button 
                            onClick={handleStopRecording}
                            className="btn mt-2 px-4 py-1.5 bg-red-500 hover:bg-red-600 text-white font-bold text-[10px] rounded-lg cursor-pointer flex items-center gap-1.5 mx-auto"
                          >
                            <Square className="w-3 h-3 fill-current" />
                            <span>停止并保存录音</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-ink">使用麦克风录制配音</p>
                          <p className="text-[10px] text-muted">直接播报您的原声（支持60秒）</p>
                          <button 
                            onClick={handleStartRecording}
                            className="btn mt-2 px-4 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-500 font-bold text-[10px] rounded-lg cursor-pointer flex items-center gap-1.5 mx-auto border border-red-500/20"
                          >
                            <span className="h-1.5 w-1.5 bg-red-500 rounded-full animate-pulse"></span>
                            <span>开始播报录音</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Local Audio File Upload Card */}
                    <div className="border border-line bg-card rounded-xl p-4 flex flex-col items-center justify-center space-y-3 text-center cursor-pointer hover:border-muted transition-colors relative">
                      <input 
                        type="file" 
                        accept="audio/*" 
                        className="absolute inset-0 opacity-0 cursor-pointer" 
                        onChange={handleAudioFileChange}
                      />
                      <div className="h-12 w-12 rounded-full bg-orange-soft text-orange flex items-center justify-center">
                        <Upload className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-ink">上传本地配音音频</p>
                        <p className="text-[10px] text-muted">点击或拖拽音频文件到此处</p>
                        <span className="text-[9px] text-muted/65 block font-mono">支持 mp3, wav, m4a</span>
                      </div>
                    </div>

                  </div>
                ) : (
                  /* Audio Ready State UI */
                  <div className="bg-red-500/5 border border-red-500/20 p-4 rounded-xl flex items-center gap-4 animate-in slide-in-from-top-1">
                    <button
                      type="button"
                      onClick={() => {
                        const src = recordedAudioUrl || audioBase64;
                        if (src) {
                          handlePlayPause(src, 'uploaded-audio');
                        }
                      }}
                      className="h-10 w-10 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                      title={playingTaskId === 'uploaded-audio' && isPlaying ? "暂停" : "播放"}
                    >
                      {playingTaskId === 'uploaded-audio' && isPlaying ? (
                        <Pause className="w-4 h-4 fill-current animate-pulse" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>
                    <div className="space-y-1 flex-1 min-w-0">
                      <p className="text-xs font-bold text-ink truncate">{audioFileName || "已加载配音音频"}</p>
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] text-green font-bold bg-green-soft px-1.5 py-0.5 rounded">配音就绪</span>
                        {(recordedAudioUrl || audioBase64) && (
                          <audio 
                            src={recordedAudioUrl || audioBase64} 
                            controls 
                            className="h-6 max-w-[150px] scale-90 origin-left focus:outline-none" 
                          />
                        )}
                      </div>
                    </div>
                    <button 
                      onClick={() => {
                        if (playingTaskId === 'uploaded-audio') {
                          if (audioRef.current) {
                            audioRef.current.pause();
                            audioRef.current = null;
                          }
                          setPlayingTaskId(null);
                          setIsPlaying(false);
                        }
                        clearAudioFile();
                      }}
                      className="p-2 hover:bg-red-500/10 text-red-500 rounded-lg transition-colors flex-shrink-0 cursor-pointer"
                      title="清除此音频文件"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 3: Prompts & Expressions */}
          <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4">
            <label className="text-sm font-extrabold text-ink flex items-center gap-2">
              配置数字人眼神/动作提示 (Prompt)
            </label>

            <div className="space-y-3">
              <textarea
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="她一边播报一边保持面部微笑，眼神直视镜头，自然眨眼..."
                className="w-full h-20 bg-card border border-line rounded-xl p-3 text-xs text-ink focus:outline-none focus:border-red-500/50 resize-none font-sans leading-relaxed"
                maxLength={300}
              />
              
              <div className="space-y-1.5">
                <span className="text-[10px] text-muted block font-bold">常用表情与肢体动作预设：</span>
                <div className="flex flex-wrap gap-2">
                  {PRESET_PROMPTS.map((p, idx) => {
                    const tagLabel = idx === 0 ? "✨ 微笑注视" : idx === 1 ? "💼 专业手势" : idx === 2 ? "👋 抱拳点头" : "🫶 摊手真诚";
                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          setPromptText(p);
                          showToast(`✅ 已选用动作预设: ${tagLabel}`);
                        }}
                        className={`text-[10px] font-bold px-2.5 py-1 rounded-full border transition-all cursor-pointer ${
                          promptText === p 
                            ? 'bg-red-500 text-white border-red-500' 
                            : 'bg-card text-muted hover:text-ink border-line hover:border-muted'
                        }`}
                      >
                        {tagLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 数字人最长边与尺寸预设 (一整行，放在生成按钮上方) */}
              <div className="flex flex-col bg-card border border-line rounded-xl p-3.5 gap-3 text-left">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-extrabold text-muted">常用预设:</span>
                    <div className="flex items-center gap-1.5">
                      {[512, 720, 1024, 1280].map((size) => {
                        const isActive = maxSideSize === size;
                        return (
                          <button
                            key={size}
                            type="button"
                            onClick={() => setMaxSideSize(size)}
                            className={`px-3 py-1.5 text-[11px] rounded-lg font-mono font-extrabold transition-all border cursor-pointer ${
                              isActive
                                ? "bg-red-500/10 text-red-500 border-red-500/30"
                                : "bg-paper/50 hover:bg-paper text-muted border-line hover:border-muted"
                            }`}
                          >
                            {size === 720 ? "720 (默认)" : size}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center bg-paper/50 border border-line rounded-lg overflow-hidden h-9 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setMaxSideSize(prev => Math.max(128, prev - 8))}
                      className="w-9 h-full flex items-center justify-center text-muted hover:text-ink hover:bg-card/80 border-r border-line transition-all active:bg-card cursor-pointer text-xs font-bold"
                    >
                      —
                    </button>
                    
                    <input
                      type="number"
                      value={maxSideSize}
                      onChange={(e) => {
                        const val = parseInt(e.target.value);
                        setMaxSideSize(isNaN(val) ? 720 : val);
                      }}
                      className="w-16 h-full text-center bg-transparent text-xs text-ink font-mono font-bold focus:outline-none focus:ring-0"
                    />
                    
                    <button
                      type="button"
                      onClick={() => setMaxSideSize(prev => Math.min(4096, prev + 8))}
                      className="w-9 h-full flex items-center justify-center text-muted hover:text-ink hover:bg-card/80 border-l border-line transition-all active:bg-card cursor-pointer text-xs font-bold"
                    >
                      ＋
                    </button>
                  </div>
                </div>

                <div className="text-[10px] text-muted space-y-1 pl-0.5 border-t border-line/40 pt-2 leading-relaxed">
                  <p>💡 <span className="font-semibold text-ink">尺寸说明</span>：此处数值表示生成视频的<span className="font-semibold text-ink">最长边尺寸</span>。并不等同于传统的 1080P 或更高标准的高清分辨率。</p>
                  <ul className="list-disc list-inside space-y-0.5 text-muted/85 font-sans">
                    <li><span className="font-semibold font-mono text-[10px]">512</span>：约 <span className="font-semibold">288×512</span> (竖屏 9:16)，生成极快，清晰度较低</li>
                    <li><span className="font-semibold font-mono text-[10px]">720 (默认)</span>：约 <span className="font-semibold">400×720</span>，标准清晰度，耗时较短</li>
                    <li><span className="font-semibold font-mono text-[10px]">1024</span>：约 <span className="font-semibold">576×1024</span>，生成画质清晰度一般，速度适中</li>
                    <li><span className="font-semibold font-mono text-[10px]">1280</span>：约 <span className="font-semibold">720×1280</span>，超清，画质更加细腻，但算力消耗和等待时间增加</li>
                  </ul>
                </div>
              </div>

              {/* 算力配置选择 */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-line rounded-xl p-3.5 text-left">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-extrabold text-muted">算力配置:</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setInstanceType('default')}
                      className={`px-3 py-1.5 text-[11px] rounded-lg font-bold transition-all border cursor-pointer ${
                        instanceType === 'default'
                          ? "bg-red-500/10 text-red-500 border-red-500/30"
                          : "bg-paper/50 hover:bg-paper text-muted border-line hover:border-muted"
                      }`}
                    >
                      🟢 标准版 (24GB 显存)
                    </button>
                    <button
                      type="button"
                      onClick={() => setInstanceType('plus')}
                      className={`px-3 py-1.5 text-[11px] rounded-lg font-bold transition-all border cursor-pointer ${
                        instanceType === 'plus'
                          ? "bg-gradient-to-r from-red-500/10 to-orange/10 text-red-500 border-red-500/30 font-extrabold"
                          : "bg-paper/50 hover:bg-paper text-muted border-line hover:border-muted"
                      }`}
                    >
                      🔥 Pro 极速极清版 (48GB 显存)
                    </button>
                  </div>
                </div>
                <span className="text-[10px] text-muted-subtle sm:text-right">
                  {instanceType === 'plus' ? "✨ 适合 1024px+ 高清，抗超时高并发" : "⚡ 适合 512px / 720px 常用生成"}
                </span>
              </div>

              <button
                onClick={() => handleGenerateDigitalHuman()}
                disabled={generationLoading}
                className="w-full mt-2 py-3 bg-gradient-to-r from-red-500 to-orange hover:from-red-600 hover:to-orange/90 text-white font-extrabold text-xs rounded-xl transition-all shadow-lg hover:shadow-xl disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer shadow-red-500/10"
              >
                {generationLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>正在预处理并上传素材...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>🚀 智能一键生成口播数字人视频</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Section 4: 一键生成知识讲解版 (可选) */}
          <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4">
            <label className="text-sm font-extrabold text-ink flex items-center gap-2">
              <span className="h-4 w-1 bg-blue-600 rounded-full"></span>
              3. 智能生成知识讲解版 (可选)
            </label>

            <div className="space-y-3 text-left">
              <div className="bg-card border border-line rounded-xl p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Design Spec Category Dropdown */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-muted block">选择规范分类:</label>
                    <select
                      value={selectedCategory}
                      onChange={(e) => handleCategoryChange(e.target.value as 'landscape' | 'portrait')}
                      className="w-full text-xs bg-paper border border-line rounded-lg px-2.5 py-1.5 text-ink outline-none focus:border-red-500 font-medium cursor-pointer"
                    >
                      <option value="landscape">横版规范</option>
                      <option value="portrait">竖版规范</option>
                    </select>
                  </div>

                  {/* Design Spec Dropdown */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-muted block">选择设计规范:</label>
                    <select
                      value={selectedSpecId}
                      onChange={(e) => {
                        const specId = e.target.value;
                        setSelectedSpecId(specId);
                        const found = specs.find(s => s.id === specId);
                        if (found) {
                          setStyleSpecMarkdown(found.markdown || "");
                        }
                      }}
                      className="w-full text-xs bg-paper border border-line rounded-lg px-2.5 py-1.5 text-ink outline-none focus:border-red-500 font-medium cursor-pointer"
                    >
                      {specs
                        .filter(spec => (spec.category || 'landscape') === selectedCategory)
                        .map((spec) => (
                          <option key={spec.id} value={spec.id}>
                            {getSpecDisplayName(spec.id, spec.name)}
                          </option>
                        ))}
                      {specs.filter(spec => (spec.category || 'landscape') === selectedCategory).length === 0 && (
                        <option value="">暂无此分类下的规范</option>
                      )}
                    </select>
                  </div>
                </div>

                {/* Resolution choices */}
                <div className="space-y-1.5 pt-2.5 border-t border-line/30">
                  <label className="text-[11px] font-bold text-muted block">选择渲染分辨率:</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: '420p 预览版', value: '420p' as const, enabled: true },
                      { label: '1920P 高清版', value: '1920P' as const, enabled: true },
                      { label: '2K 超清版', value: '2K' as const, enabled: true },
                      { label: '4K 超清版 (即将支持)', value: '4k' as const, enabled: false },
                    ].map((opt) => {
                      const isActive = knowledgeResolution === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={!opt.enabled}
                          onClick={() => {
                            if (opt.enabled && opt.value !== '4k') {
                              setKnowledgeResolution(opt.value);
                            }
                          }}
                          className={`px-1.5 py-1.5 text-[10px] border rounded-lg font-sans font-bold text-center transition-all cursor-pointer ${
                            !opt.enabled
                              ? "bg-paper/30 border-line text-muted/60 cursor-not-allowed opacity-60"
                              : isActive
                              ? "bg-blue-600/10 border-blue-500/30 text-blue-600 font-extrabold"
                              : "bg-paper hover:bg-paper/80 border-line text-ink"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>


              </div>

              <button
                onClick={handleGenerateKnowledgeDirectly}
                disabled={knowledgeLoading}
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-extrabold text-xs rounded-xl transition-all shadow-lg hover:shadow-xl disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer shadow-indigo-500/10"
              >
                {knowledgeLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>正在预处理并上传素材...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>🎓 一键生成知识讲解版视频</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Status & Preview Panel */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Main Visualizer Player */}
          <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4">
            <span className="text-xs font-bold text-ink block">生成监视器 & 预览屏幕</span>
            
            {/* Empty Screen */}
            {!activeTaskStatus && !activeTaskVideoUrl && (
              <div className="aspect-[9/16] bg-card rounded-xl border border-line border-dashed flex flex-col items-center justify-center p-6 text-center space-y-3">
                <div className="h-16 w-16 rounded-full bg-paper border border-line flex items-center justify-center text-muted">
                  <Video className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-ink">视频生成器准备就绪</p>
                  <p className="text-[11px] text-muted leading-relaxed max-w-xs mx-auto">
                    在左侧选择主播形象，配置好您的配音音频或文案后，点击一键生成数字人视频。
                  </p>
                </div>
              </div>
            )}

            {/* Active Polling Screen (Streamlined, non-blocking & lightweight) */}
            {(activeTaskStatus === 'QUEUED' || activeTaskStatus === 'RUNNING') && (
              <div className="aspect-[9/16] bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-4">
                <div className="h-12 w-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto">
                  <RefreshCw className="w-6 h-6 animate-spin" />
                </div>
                <div className="space-y-1.5 max-w-xs mx-auto">
                  <p className="text-xs font-bold text-ink">视频正在云端合成中...</p>
                  <p className="text-[10px] text-muted leading-relaxed">
                    当前任务已在云端并发队列中加速渲染。合成完毕后此屏幕将自动载入。期间您可继续操作或提交新视频。
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-red-50 border border-red-100 rounded-full text-[10px] text-red-600 font-mono font-bold">
                  <span>合成进度:</span>
                  <span>{pollingProgress}%</span>
                </div>
              </div>
            )}

            {/* Error Display */}
            {activeTaskStatus === 'FAILED' && (
              <div className="aspect-[9/16] bg-card rounded-xl border border-line flex flex-col items-center justify-center p-6 text-center space-y-4">
                <div className="h-14 w-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
                  <AlertCircle className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-ink">数字人视频合成失败</p>
                  <p className="text-[11px] text-red-500 max-w-xs mx-auto leading-relaxed p-3.5 bg-red-50 border border-red-100 rounded-xl">
                    {activeTaskError || "任务在执行中被拒绝，请确认参数配置或音频文案长度。"}
                  </p>
                </div>
                <button 
                  onClick={() => {
                    setActiveTaskStatus(null);
                    setActiveTaskError(null);
                  }}
                  className="btn px-4 py-1.5 bg-paper border border-line text-[11px] font-bold text-ink rounded-lg"
                >
                  返回重试
                </button>
              </div>
            )}

            {/* Success Video Player */}
            {activeTaskStatus === 'SUCCESS' && activeTaskVideoUrl && (
              <div className="space-y-3">
                <div className="aspect-[9/16] bg-black rounded-xl overflow-hidden border border-line shadow-lg relative group">
                  <video 
                    key={activeTaskVideoUrl}
                    src={activeTaskVideoUrl} 
                    controls 
                    controlsList="nodownload noplaybackrate"
                    disablePictureInPicture
                    disableRemotePlayback
                    className="w-full h-full object-contain"
                  />
                  <div className="absolute top-3 left-3 bg-green text-white text-[10px] font-black px-2 py-0.5 rounded-full shadow flex items-center gap-1">
                    <span className="h-1.5 w-1.5 bg-white rounded-full animate-ping"></span>
                    <span>已生成</span>
                  </div>
                </div>

                <div className="bg-amber-soft border border-amber/20 text-amber p-3 rounded-xl flex items-start gap-2 text-[10px] leading-relaxed">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 text-amber mt-0.5" />
                  <div>
                    <span className="font-bold">⚠️ 有效期安全警告：</span>
                    视频下载链接<b>仅在 24 小时内有效</b>，超期后将永久失效！请尽快复制或下载保存。
                  </div>
                </div>

                {/* Fast Action buttons */}
                <div className="flex gap-2">
                  <button
                    onClick={() => handleDownloadVideo(activeTaskVideoUrl)}
                    className="w-full py-2.5 bg-red-500 hover:bg-red-600 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-red-500/10"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>⬇️ 下载保存视频</span>
                  </button>
                </div>

                {/* Lightweight Knowledge Video jump button */}
                <div className="mt-3 pt-3 border-t border-line">
                  <button
                    onClick={() => {
                      if (activeTaskId) {
                        setActiveTaskId(activeTaskId);
                        setPreviewKTaskId(activeTaskId);
                      }
                      setCurrentTab('knowledge');
                      showToast("📋 已带入口播视频，您可以发送修改要求或开始生成知识讲解版视频。");
                    }}
                    className="w-full py-2.5 bg-gradient-to-r from-orange to-red-500 hover:opacity-95 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>去生成知识讲解版</span>
                  </button>
                </div>
              </div>
            )}

          </div>

          {/* 声音合成任务列表 */}
          {voiceCloneTasks.length > 0 && (
            <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 text-left animate-in fade-in duration-200">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                    <span>🎙️ 声音克隆与配音列表 ({voiceCloneTasks.length})</span>
                  </span>
                  <span className="text-[10px] bg-[#10b981]/10 text-[#10b981] px-2 py-0.5 rounded-full border border-[#10b981]/20 font-bold">支持并发</span>
                </div>
                <button 
                  onClick={handleClearAllVoiceTasks}
                  className="text-[10px] text-muted hover:text-red-500 font-bold cursor-pointer transition-colors"
                >
                  清空历史
                </button>
              </div>

              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {voiceCloneTasks.map((task) => (
                  <div key={task.id} className="border border-line rounded-xl p-4 bg-card hover:bg-paper/40 transition-all space-y-3">
                    {/* Header row inside card */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {task.status === 'generating' ? (
                          <RefreshCw className="w-3.5 h-3.5 text-[#8b5cf6] animate-spin" />
                        ) : task.status === 'success' ? (
                          <Check className="w-3.5 h-3.5 text-[#10b981] bg-[#10b981]/10 rounded-full p-0.5" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 text-red-500" />
                        )}
                        <span className="text-[11px] text-muted font-mono">{task.time}</span>
                      </div>
                      
                      <div>
                        {task.status === 'generating' && (
                          <span className="text-[11px] text-[#8b5cf6] font-bold">生成中...</span>
                        )}
                        {task.status === 'success' && (
                          <span className="text-[11px] text-[#10b981] font-bold">已完成</span>
                        )}
                        {task.status === 'failed' && (
                          <span className="text-[11px] text-red-500 font-bold" title={task.error}>失败</span>
                        )}
                      </div>
                    </div>

                    {/* Script Text block */}
                    <div className="border border-line rounded-lg p-2.5 bg-white dark:bg-card text-xs text-ink leading-relaxed flex items-start gap-2 shadow-sm">
                      <Edit3 className="w-3.5 h-3.5 text-muted shrink-0 mt-0.5" />
                      <div className="break-all text-left line-clamp-2">{task.scriptText}</div>
                    </div>

                    {/* Dots info (File metadata) */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] text-muted">
                      <div className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#8b5cf6]" />
                        <span>主音色: {task.cloneVoiceFileName}</span>
                      </div>
                      {task.emotionVoiceFileName && (
                        <div className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#06b6d4]" />
                          <span>情绪: {task.emotionVoiceFileName}</span>
                        </div>
                      )}
                    </div>

                    {/* Footer actions with thin divider */}
                    <div className="border-t border-line/60 pt-3 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          disabled={task.status !== 'success'}
                          onClick={() => {
                            const playableSrc = task.audioUrl || task.audioBase64;
                            if (playableSrc) {
                              handlePlayPause(playableSrc, task.id);
                            } else {
                              showToast("❌ 暂无可试听的音频内容");
                            }
                          }}
                          className={`font-bold text-[11px] px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                            playingTaskId === task.id && isPlaying 
                              ? 'bg-[#10b981] hover:bg-[#059669] text-white' 
                              : 'bg-[#f06e53] hover:bg-[#e05d42] text-white'
                          }`}
                        >
                          {playingTaskId === task.id && isPlaying ? (
                            <>
                              <Pause className="w-3 h-3 fill-current animate-pulse" />
                              <span>暂停</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3 fill-current" />
                              <span>试听</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={task.status !== 'success'}
                          onClick={() => {
                            const playableSrc = task.audioUrl || task.audioBase64;
                            if (playableSrc) {
                              const link = document.createElement('a');
                              link.href = playableSrc;
                              link.download = `voice_clone_${task.id}.mp3`;
                              document.body.appendChild(link);
                              link.click();
                              document.body.removeChild(link);
                              showToast(`📥 开始下载配音文件 voice_clone_${task.id}.mp3`);
                            }
                          }}
                          className="border border-line hover:bg-paper text-ink font-bold text-[11px] px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3 h-3" />
                          <span>下载</span>
                        </button>

                        <button
                          type="button"
                          disabled={task.status !== 'success'}
                          onClick={() => {
                            const playableSrc = task.audioUrl || task.audioBase64;
                            if (playableSrc) {
                              setAudioBase64(playableSrc);
                              setAudioFileName(`云端克隆配音_${task.id}.mp3`);
                              setAudioMode('audio');
                              showToast("✨ 成功应用此克隆配音！已同步至数字人视频生成。");
                              
                              const el = document.getElementById("avatar-config-section") || document.getElementById("audio-config-section");
                              if (el) {
                                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                              }
                            } else {
                              showToast("❌ 无法提取配音，请稍后再试");
                            }
                          }}
                          className="bg-red-500 hover:bg-red-600 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          <span>使用</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (playingTaskId === task.id) {
                            if (audioRef.current) {
                              audioRef.current.pause();
                              audioRef.current = null;
                            }
                            setPlayingTaskId(null);
                            setIsPlaying(false);
                          }
                          setVoiceCloneTasks(prev => {
                            const next = prev.filter(t => t.id !== task.id);
                            setTimeout(() => saveVoiceTasks(next), 0);
                            return next;
                          });
                          showToast(`🗑️ 任务 ${task.id} 已移除`);
                        }}
                        className="text-muted hover:text-red-500 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>移除</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 数字人视频任务列表 */}
          <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4">
            <span className="text-xs font-bold text-ink block flex items-center justify-between">
              <span>🗂️ 数字人视频任务列表 ({historyTasks.length})</span>
              {historyTasks.length > 0 && (
                <button 
                  onClick={() => {
                    saveHistory([]);
                    showToast("🧹 已清空所有数字人视频任务记录");
                  }}
                  className="text-[10px] text-muted hover:text-red-500 font-bold cursor-pointer"
                >
                  清空历史
                </button>
              )}
            </span>

            {historyTasks.length > 0 ? (
              <div className="space-y-2.5 max-h-[450px] overflow-y-auto pr-1">
                {historyTasks.map((task) => {
                  const kTask = getCanonicalKTask(task);
                  return (
                    <div 
                      key={task.taskId}
                      onClick={() => handleSelectHistoryTask(task)}
                      className={`p-3 rounded-xl border transition-all space-y-3 cursor-pointer ${
                        activeTaskId === task.taskId
                          ? 'bg-red-500/5 border-red-500'
                          : 'bg-card hover:bg-card-soft border-line'
                      }`}
                    >
                      {/* Top row */}
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded overflow-hidden border border-line bg-muted flex-shrink-0">
                          <img src={task.avatarUrl} alt="Avatar" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                        </div>
                        
                        <div className="space-y-0.5 flex-1 min-w-0">
                          <p className="text-xs font-bold text-ink truncate flex items-center gap-1.5 flex-wrap">
                            <span>{task.avatarName}</span>
                            <span className={`text-[9px] px-1.5 py-0.25 rounded-full font-bold ${
                              task.status === 'SUCCESS' 
                                ? 'bg-green-soft text-green' 
                                : task.status === 'FAILED' 
                                ? 'bg-red-500/10 text-red-500' 
                                : 'bg-orange-soft text-orange animate-pulse'
                            }`}>
                              {task.status === 'SUCCESS' 
                                ? '已生成' 
                                : task.status === 'FAILED' 
                                ? '失败' 
                                : task.taskId.startsWith('tts_temp_') 
                                ? `配音合成中 (${task.audioProgress || 5}%)` 
                                : `视频生成中 (${task.progress || 5}%)`}
                            </span>
                            
                            {task.mode === 'tts' && task.audioStatus && task.audioStatus !== 'success' && (
                              <span className={`text-[9px] px-1 py-0.25 rounded-full font-bold ${
                                task.audioStatus === 'synthesizing'
                                  ? 'bg-blue-soft text-blue animate-pulse'
                                  : task.audioStatus === 'failed'
                                  ? 'bg-red-500/10 text-red-500'
                                  : 'bg-orange-soft text-orange'
                              }`}>
                                {task.audioStatus === 'synthesizing' ? '🎙️ 配音中' : task.audioStatus === 'failed' ? '🎙️ 配音失败' : '🎙️ 排队中'}
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] text-muted truncate">{task.prompt}</p>
                          
                          {/* Inline mini progress bar for concurrent background tasks */}
                          {(task.status === 'QUEUED' || task.status === 'RUNNING') && (
                            <div className="w-full pt-1">
                              <div className="h-1 w-full bg-paper border border-line rounded-full overflow-hidden">
                                <div 
                                  className="h-full bg-gradient-to-r from-red-500 to-orange rounded-full transition-all duration-1000"
                                  style={{ 
                                    width: `${task.taskId.startsWith('tts_temp_') 
                                      ? (task.audioProgress || 5) 
                                      : (task.progress || 5)}%` 
                                  }}
                                ></div>
                              </div>
                            </div>
                          )}

                          <p className="text-[9px] text-muted/65 flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            <span>{task.createdAt}</span>
                          </p>
                        </div>

                        {task.status === 'SUCCESS' && task.videoUrl && (
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {/* Download original digital human button */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownloadVideo(task.videoUrl!);
                              }}
                              className="px-2 py-1 font-bold text-[10px] rounded-lg bg-paper hover:bg-card border border-line text-ink flex items-center gap-1 transition-all cursor-pointer"
                              title="下载原数字人视频"
                            >
                              <Download className="w-2.5 h-2.5" />
                              <span>下载保存</span>
                            </button>

                            {/* Knowledge video action button */}
                            {(() => {
                              const kTask: any = getCanonicalKTask(task);
                              const kVideoUrl = getKnowledgeVideoUrl(kTask, task);
                              const isGenerated = kTask && (kTask.status === 'success' || kTask.status === 'completed') && !!kVideoUrl;
                              const isRunning = kTask && ['running', 'queued', 'submitting'].includes((kTask.status || '').toLowerCase().trim());
                              return (
                                <button
                                  disabled={isRunning}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleGoToKnowledge(task);
                                  }}
                                  className={`px-2 py-1 font-bold text-[10px] rounded-lg text-white flex items-center gap-1 transition-all ${
                                    isRunning
                                      ? 'bg-neutral-400 cursor-not-allowed opacity-80'
                                      : isGenerated 
                                        ? 'bg-[#8b5cf6] hover:bg-[#7c3aed] cursor-pointer' 
                                        : 'bg-[#06b6d4] hover:bg-[#0891b2] cursor-pointer'
                                  }`}
                                >
                                  <Sparkles className={`w-2.5 h-2.5 ${isRunning ? 'animate-spin' : ''}`} />
                                  <span>{isRunning ? '知识生成中' : isGenerated ? '去修改知识' : '去生成知识'}</span>
                                </button>
                              );
                            })()}
                          </div>
                        )}

                        <button
                          onClick={(e) => handleDeleteHistoryTask(task.taskId, e)}
                          className="p-1 text-muted/50 hover:text-red-500 rounded hover:bg-paper transition-colors flex-shrink-0"
                          title="删除记录"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-6 text-[11px] text-muted italic bg-card/40 rounded-xl border border-line border-dashed">
                暂无生成记录。合成后的视频将持久保存在此处。
              </div>
            )}
          </div>

          {/* 知识讲解版任务列表 */}
          {(() => {
            const getSpecNameLocal = (specId: string) => {
              const found = specs.find(s => s.id === specId);
              return found ? found.name : "通用画风规范";
            };

            const knowledgeFilteredTasks = historyTasks.filter(task => {
              const kTask = getCanonicalKTask(task);
              return (kTask && kTask.status && kTask.status !== 'idle') || task.autoKnowledgeSpec;
            });

            if (knowledgeFilteredTasks.length === 0) return null;

            return (
              <div className="bg-card border border-line rounded-2xl shadow-sm p-5 space-y-4 text-left animate-in fade-in duration-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">
                    🎓 知识讲解版任务列表 ({knowledgeFilteredTasks.length})
                  </span>
                  {knowledgeFilteredTasks.length > 0 && (
                    <button 
                      onClick={handleClearAllKnowledgeTasks}
                      className="text-[10px] text-muted hover:text-red-500 font-bold cursor-pointer transition-colors"
                    >
                      清空历史
                    </button>
                  )}
                </div>

                <div className="space-y-2.5 max-h-[450px] overflow-y-auto pr-1">
                  {knowledgeFilteredTasks.map((task) => {
                    const kTask = getCanonicalKTask(task);
                    const specName = getSpecNameLocal(kTask.styleSpecId || task.autoKnowledgeSpec?.styleSpecId || '');
                    const resolutionLabel = kTask.renderResolution || task.autoKnowledgeSpec?.renderResolution || "420p";
                    
                    const isParentFailed = task.status === 'FAILED';
                    const isParentNotSuccess = task.status !== 'SUCCESS';
                    const isAudioSynthesizing = task.taskId.startsWith('tts_temp_') || 
                                                (task.mode === 'tts' && task.audioStatus === 'synthesizing');

                    let statusText = '知识讲解版生成中...';
                    let statusClass = 'bg-orange-soft text-orange animate-pulse';

                    if (isParentFailed) {
                      statusText = '数字人生成失败';
                      statusClass = 'bg-red-500/10 text-red-500';
                    } else if (isParentNotSuccess) {
                      if (isAudioSynthesizing) {
                        statusText = `等待数字人完成 (${task.audioProgress || 5}%)`;
                        statusClass = 'bg-blue-soft text-blue animate-pulse';
                      } else {
                        statusText = `等待数字人完成 (${task.progress || 5}%)`;
                        statusClass = 'bg-orange-soft text-orange animate-pulse';
                      }
                    } else {
                      const hasVideoUrl = !!getKnowledgeVideoUrl(kTask, task);
                      if ((kTask.status === 'success' || kTask.status === 'completed') && hasVideoUrl) {
                        statusText = '已生成';
                        statusClass = 'bg-green-soft text-green';
                      } else if (kTask.status === 'failed') {
                        statusText = '生成异常，请重试';
                        statusClass = 'bg-red-500/10 text-red-500';
                      } else if (kTask.status === 'style_review') {
                        statusText = '待风格审核';
                        statusClass = 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 animate-pulse';
                      } else if (kTask.status === 'idle') {
                        statusText = '等待开始';
                        statusClass = 'bg-blue-soft text-blue';
                      } else if (kTask.status === 'submitting') {
                        statusText = '正在提交生成...';
                        statusClass = 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300 animate-pulse';
                      } else {
                        statusText = '知识讲解版生成中...';
                        statusClass = 'bg-orange-soft text-orange animate-pulse';
                      }
                    }

                    return (
                      <div 
                        key={task.taskId}
                        onClick={() => {
                          setActiveTaskId(task.taskId);
                          setKnowledgeTask(kTask);
                          setIsKMonitorCleared(false);
                          setCurrentTab('knowledge');

                          const videoUrl = kTask.finalVideoUrl || kTask.previewVideoUrl || (kTask.outputs && kTask.outputs.find((o: any) => o.type === 'video')?.url);
                          if (task.status !== 'SUCCESS') {
                            if (isParentFailed) {
                              showToast("❌ 数字人原视频生成失败，无法继续生成知识讲解版");
                            } else {
                              showToast("💡 数字人原视频还在生成中，完成后将自动开始生成知识讲解版");
                            }
                          } else if (videoUrl && (kTask.status === 'success' || kTask.status === 'completed')) {
                            setActiveTaskVideoUrl(videoUrl);
                            setActiveTaskStatus('SUCCESS');
                            setActiveTaskError(null);
                            setPollingProgress(100);
                            showToast("🎬 已载入知识讲解版视频预览");
                          } else if (kTask.status === 'failed') {
                            showToast("❌ 任务生成失败，请查看原因并重试");
                          } else if (kTask.status === 'style_review') {
                            showToast("💡 效果方案已生成，请在配置区确认");
                          } else {
                            showToast("💡 视频还在生成中，请稍后查看。");
                          }
                        }}
                        className="p-3 rounded-xl border transition-all space-y-3 bg-card border-line hover:border-[#06b6d4] hover:shadow-sm cursor-pointer text-left"
                      >
                        {/* Top row */}
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded overflow-hidden border border-line bg-muted flex-shrink-0">
                            <img src={task.avatarUrl} alt="Avatar" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                          </div>
                          
                          <div className="space-y-0.5 flex-1 min-w-0 text-left">
                            <p className="text-xs font-bold text-ink truncate flex items-center gap-1.5 flex-wrap">
                              <span>{task.avatarName}</span>
                              <span className={`text-[9px] px-1.5 py-0.25 rounded-full font-bold ${statusClass}`}>
                                {statusText}
                              </span>
                            </p>
                            <p className="text-[10px] text-muted truncate">
                              画风规范: <span className="text-[#06b6d4] font-bold">{specName}</span> ({resolutionLabel})
                            </p>
                            {kTask.status === 'failed' && kTask.error && (
                              <p className="text-[10px] text-red-500 line-clamp-1" title={kTask.error}>
                                失败原因: {kTask.error}
                              </p>
                            )}
                            <p className="text-[9px] text-muted/65 flex items-center gap-1">
                              <Clock className="w-2.5 h-2.5" />
                              <span>{task.createdAt}</span>
                            </p>
                          </div>

                          {/* Actions */}
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {(kTask.status === 'success' || kTask.status === 'completed') && (
                              <>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const videoUrl = getKnowledgeVideoUrl(kTask, task);
                                    if (videoUrl) {
                                      handleDownloadVideo(videoUrl);
                                    } else {
                                      showToast("❌ 暂无可下载的视频");
                                    }
                                  }}
                                  className="px-2.5 py-1 font-bold text-[10px] rounded-lg bg-paper hover:bg-card border border-line text-ink flex items-center gap-1 transition-all cursor-pointer"
                                  title="下载视频"
                                >
                                  <Download className="w-2.5 h-2.5" />
                                  <span>下载视频</span>
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSelectHistoryTask(task);
                                    setPreviewKTaskId(task.taskId);
                                    setIsKMonitorCleared(false);
                                    setCurrentTab('knowledge');
                                    showToast("💬 您可以发送修改意见，对该版本的知识讲解视频进行微调。");
                                  }}
                                  className="px-2.5 py-1 font-bold text-[10px] rounded-lg bg-[#06b6d4]/10 hover:bg-[#06b6d4]/20 border border-[#06b6d4]/30 text-[#0891b2] flex items-center gap-1 transition-all cursor-pointer"
                                  title="去修改视频"
                                >
                                  <Sparkles className="w-2.5 h-2.5" />
                                  <span>去修改</span>
                                </button>
                              </>
                            )}

                            {kTask.status === 'failed' && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const videoUrl = getAvatarVideoUrl(task);
                                  if (videoUrl) {
                                    const spec = (task.knowledgeVideo || task.autoKnowledgeSpec || {}) as any;
                                    const resolutionSpec = {
                                      renderProfile: spec.renderProfile || 'preview',
                                      renderMaxLongSide: spec.renderMaxLongSide || spec.previewMaxLongSide || 420,
                                      renderResolution: spec.renderResolution || '420p'
                                    };
                                    handleGenerateKnowledgePreview(videoUrl, task.taskId, resolutionSpec);
                                  } else {
                                    showToast("❌ 口播源视频不存在，无法重新生成");
                                  }
                                }}
                                className="px-2.5 py-1 font-bold text-[10px] rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 flex items-center gap-1 transition-all cursor-pointer"
                                title="重新生成"
                              >
                                <RefreshCw className="w-2.5 h-2.5" />
                                <span>重新生成</span>
                              </button>
                            )}

                            {kTask.status === 'style_review' && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveTaskId(task.taskId);
                                  setCurrentTab('knowledge');
                                  showToast("🎨 进入风格方案审核模块");
                                }}
                                className="px-2.5 py-1 font-bold text-[10px] rounded-lg bg-gradient-to-r from-purple-500 to-indigo-500 text-white flex items-center gap-1 transition-all cursor-pointer shadow-sm hover:opacity-90"
                              >
                                <Sparkles className="w-2.5 h-2.5 animate-pulse" />
                                <span>画风审核</span>
                              </button>
                            )}

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteKnowledgeTask(task.taskId, e);
                              }}
                              className="p-1 text-muted hover:text-red-500 rounded hover:bg-paper transition-colors flex-shrink-0"
                              title="删除记录"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

        </div>

      </div>
    );
  };
}
