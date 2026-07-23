import fs from "fs";
import path from "path";
import crypto from "crypto";

// Default configuration structure
export interface AdminConfig {
  version: number;
  updated_at: string;
  isPasswordChanged: boolean;
  passwordHash: string;
  // Config zones
  apiConfigs: {
    providers: {
      id: string;
      name: string;
      apiBase: string;
      apiKey: string; // Encrypted on disk
      modelId: string;
      maxTokens?: string;
      isCustom?: boolean;
    }[];
  };
  modelRouting: {
    defaultModel: string;
    taskRules: {
      taskType: string;
      providerId: string;
      modelId: string;
    }[];
  };
  smartLoop: {
    enabled: boolean;
    maxIterations: number;
    timeoutSeconds: number;
    retryIntervalSeconds: number;
  };
  agentPresets: {
    presets: {
      id: string;
      name: string;
      systemPrompt: string;
      temperature: number;
    }[];
  };
  voiceClonePresets: {
    presets: {
      id: string;
      name: string;
      voiceFileUrl: string;
      gender: string;
    }[];
  };
  avatarPresets: {
    presets: {
      id: string;
      name: string;
      imageUrl: string;
      aspectRatio: string;
    }[];
  };
  contentAssessment: {
    assessmentModels: {
      id: string;
      name: string;
      evaluationPrompt: string;
    }[];
  };
  engineTokens: {
    id: string;
    prefix: string;
    hash: string;
    createdAt: string;
    description: string;
  }[];
}

const CONFIG_PATH = path.join(process.cwd(), "config", "admin_settings.json");

// Salt for password hashing
const PASSWORD_SALT = "codcap_salt_2026_secure";

// In-memory stable fallback key (stable across different processes in the same container workspace)
let cachedFallbackKey: Buffer | null = null;

function getFallbackKey(): Buffer {
  if (cachedFallbackKey) return cachedFallbackKey;
  
  const keyPath = path.join(process.cwd(), "config", ".fallback_key");
  try {
    const configDir = path.dirname(keyPath);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }
    if (fs.existsSync(keyPath)) {
      const keyHex = fs.readFileSync(keyPath, "utf8").trim();
      if (keyHex.length === 64) {
        cachedFallbackKey = Buffer.from(keyHex, "hex");
        return cachedFallbackKey;
      }
    }
  } catch (e) {
    // Fallback to memory-only below if FS fails
  }

  const newKey = crypto.randomBytes(32);
  try {
    fs.writeFileSync(keyPath, newKey.toString("hex"), "utf8");
  } catch (e) {
    // Ignore writing error
  }
  cachedFallbackKey = newKey;
  return newKey;
}

// Check if ADMIN_ENCRYPTION_SECRET is configured
export function isUsingFallbackKey(): boolean {
  return !process.env.ADMIN_ENCRYPTION_SECRET;
}

// Get the encryption key
function getEncryptionKey(): Buffer {
  const secret = process.env.ADMIN_ENCRYPTION_SECRET;
  if (secret) {
    return crypto.createHash("sha256").update(secret).digest();
  }
  return getFallbackKey();
}

// AES-256-GCM Encrypt helper (Storage layer upgraded)
export function encryptText(text: string): string {
  if (!text) return "";
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12); // GCM standard IV is 12 bytes
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  let encrypted = cipher.update(text, "utf8", "hex");
  encrypted += cipher.final("hex");
  const tag = cipher.getAuthTag();
  return "gcm:" + iv.toString("hex") + ":" + tag.toString("hex") + ":" + encrypted;
}

// AES-256-GCM Decrypt helper with CBC backward compatibility support
export function decryptText(encryptedText: string): string {
  if (!encryptedText) return "";
  try {
    const key = getEncryptionKey();
    const parts = encryptedText.split(":");
    
    // Check if it's GCM format
    if (parts[0] === "gcm") {
      if (parts.length !== 4) return "[INVALID_GCM_FORMAT]";
      const iv = Buffer.from(parts[1], "hex");
      const tag = Buffer.from(parts[2], "hex");
      const encrypted = parts[3];
      
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      let decrypted = decipher.update(encrypted, "hex", "utf8");
      decrypted += decipher.final("utf8");
      return decrypted;
    }
    
    // Backward compatibility: Old CBC format
    if (parts.length === 2) {
      const iv = Buffer.from(parts[0], "hex");
      const encrypted = parts[1];
      const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
      let decrypted = decipher.update(encrypted, "hex", "utf8");
      decrypted += decipher.final("utf8");
      return decrypted;
    }
    
    return "[INVALID_FORMAT]";
  } catch (err) {
    console.warn("Decryption failed: Key mismatch or invalid ciphertext format.");
    return "[DECRYPTION_FAILED]";
  }
}

// Password hashing helper
export function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(password + PASSWORD_SALT).digest("hex");
}

// Generate default configuration
function createDefaultConfig(): AdminConfig {
  return {
    version: 1,
    updated_at: new Date().toISOString(),
    isPasswordChanged: false,
    passwordHash: hashPassword("admin123"), // Initial password
    apiConfigs: {
      providers: [
        { id: "gemini", name: "Google Gemini", apiBase: "https://generativelanguage.googleapis.com", apiKey: "", modelId: "gemini-2.5-flash" },
        { id: "openai", name: "OpenAI", apiBase: "https://api.openai.com/v1", apiKey: "", modelId: "gpt-4o" },
        { id: "deepseek", name: "DeepSeek", apiBase: "https://api.deepseek.com/v1", apiKey: "", modelId: "deepseek-chat" },
        { id: "runninghub", name: "RunningHub (ComfyUI 极脑)", apiBase: "https://www.runninghub.cn", apiKey: "", modelId: "" },
        { id: "knowledge_video", name: "Knowledge Video (知识视频)", apiBase: "", apiKey: "", modelId: "" }
      ]
    },
    modelRouting: {
      defaultModel: "gemini",
      taskRules: [
        { taskType: "script_writing", providerId: "gemini", modelId: "gemini-2.5-flash" },
        { taskType: "video_analysis", providerId: "gemini", modelId: "gemini-2.5-flash" },
        { taskType: "voice_clone", providerId: "openai", modelId: "tts-1" }
      ]
    },
    smartLoop: {
      enabled: true,
      maxIterations: 5,
      timeoutSeconds: 300,
      retryIntervalSeconds: 15
    },
    agentPresets: {
      presets: [
        { id: "expert_copywriter", name: "自媒体爆款文案专家", systemPrompt: "你是一个资深自媒体博主和爆款视频文案策划师。你的任务是写出高留存率、高互动率的短视频口播脚本。", temperature: 0.7 },
        { id: "code_reviewer", name: "AI 编程助理", systemPrompt: "你是一个精通全栈开发的编程助理，能够帮助用户编写、调试和维护高质量代码。", temperature: 0.2 }
      ]
    },
    voiceClonePresets: {
      presets: [
        { id: "voice_male_tech", name: "科技男音", voiceFileUrl: "/uploads/presets/tech_male.mp3", gender: "male" },
        { id: "voice_female_news", name: "知性女音", voiceFileUrl: "/uploads/presets/news_female.mp3", gender: "female" }
      ]
    },
    avatarPresets: {
      presets: [
        { id: "avatar_young_man", name: "阳光青年", imageUrl: "/uploads/presets/avatar_man.jpg", aspectRatio: "9:16" },
        { id: "avatar_business_woman", name: "职场女性", imageUrl: "/uploads/presets/avatar_woman.jpg", aspectRatio: "9:16" }
      ]
    },
    contentAssessment: {
      assessmentModels: [
        { id: "viral_v1", name: "爆款留存与吸引力评估模型 v1.0", evaluationPrompt: "请对以下文案进行爆款潜质诊断，打分范围为 0-100。请输出多维留存率分析、文案吸睛钩子诊断等。" }
      ]
    },
    engineTokens: []
  };
}

// Load configurations
export function loadConfig(): AdminConfig {
  try {
    const configDir = path.dirname(CONFIG_PATH);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }

    if (!fs.existsSync(CONFIG_PATH)) {
      const def = createDefaultConfig();
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(def, null, 2), "utf8");
      return def;
    }

    const raw = fs.readFileSync(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw);

    // Merge with defaults to ensure all fields exist (robustness against schema changes)
    const def = createDefaultConfig();
    
    // Merge providers arrays by provider.id
    const mergedProviders = [...def.apiConfigs.providers];
    if (parsed.apiConfigs && parsed.apiConfigs.providers) {
      parsed.apiConfigs.providers.forEach((p: any) => {
        const idx = mergedProviders.findIndex(item => item.id === p.id);
        if (idx !== -1) {
          // Merge properties, keeping existing stored key if present
          mergedProviders[idx] = { ...mergedProviders[idx], ...p };
        } else {
          mergedProviders.push(p);
        }
      });
    }

    return {
      ...def,
      ...parsed,
      apiConfigs: {
        ...def.apiConfigs,
        providers: mergedProviders
      },
      modelRouting: {
        ...def.modelRouting,
        ...(parsed.modelRouting || {})
      },
      smartLoop: {
        ...def.smartLoop,
        ...(parsed.smartLoop || {})
      },
      agentPresets: {
        ...def.agentPresets,
        ...(parsed.agentPresets || {})
      },
      voiceClonePresets: {
        ...def.voiceClonePresets,
        ...(parsed.voiceClonePresets || {})
      },
      avatarPresets: {
        ...def.avatarPresets,
        ...(parsed.avatarPresets || {})
      },
      contentAssessment: {
        ...def.contentAssessment,
        ...(parsed.contentAssessment || {})
      },
      engineTokens: parsed.engineTokens || []
    };
  } catch (err) {
    console.error("Failed to load admin settings:", err);
    return createDefaultConfig();
  }
}

// Save configurations
export function saveConfig(config: AdminConfig): void {
  try {
    const configDir = path.dirname(CONFIG_PATH);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }

    // Auto increment version
    config.version = (config.version || 0) + 1;
    config.updated_at = new Date().toISOString();

    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to save admin settings:", err);
    throw err;
  }
}

// Mask sensitive values
export function maskConfig(config: AdminConfig): any {
  // Deep clone
  const cloned = JSON.parse(JSON.stringify(config));
  
  // Remove password hash from frontend payload
  delete cloned.passwordHash;

  // Mask API Keys
  if (cloned.apiConfigs && cloned.apiConfigs.providers) {
    cloned.apiConfigs.providers = cloned.apiConfigs.providers.map((p: any) => ({
      ...p,
      apiKey: p.apiKey ? "●●●●●●●●" : ""
    }));
  }

  return cloned;
}

// Encrypt and Export Config
export function exportConfigEncrypted(config: AdminConfig, secretPass: string): string {
  const payload = JSON.stringify(config);
  const key = crypto.createHash("sha256").update(secretPass).digest();
  const iv = crypto.randomBytes(12); // Standard 12 bytes IV for GCM
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  let encrypted = cipher.update(payload, "utf8", "hex");
  encrypted += cipher.final("hex");
  const tag = cipher.getAuthTag().toString("hex");
  
  const exportObj = {
    iv: iv.toString("hex"),
    payload: encrypted,
    tag: tag,
    exported_at: new Date().toISOString()
  };
  
  return JSON.stringify(exportObj);
}

// Decrypt and Import Config
export function importConfigEncrypted(encryptedStr: string, secretPass: string): AdminConfig {
  try {
    const parsed = JSON.parse(encryptedStr);
    if (!parsed.iv || !parsed.payload || !parsed.tag) {
      throw new Error("Invalid export file format - missing iv, payload, or tag");
    }
    
    const key = crypto.createHash("sha256").update(secretPass).digest();
    const iv = Buffer.from(parsed.iv, "hex");
    const payload = parsed.payload;
    const tag = Buffer.from(parsed.tag, "hex");
    
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    
    let decrypted = decipher.update(payload, "hex", "utf8");
    decrypted += decipher.final("utf8");
    
    const config = JSON.parse(decrypted);
    if (typeof config.version !== "number" || !config.passwordHash) {
      throw new Error("Invalid configuration structure inside export");
    }
    
    return config;
  } catch (err: any) {
    console.error("Import config decryption failed:", err);
    throw new Error("导入配置包解密或解析失败，请检查密码是否正确且备份文件是否未被篡改！");
  }
}

// Generate and ensure a stable secure API Token for CODCAP integration
export function getCodcapSyncToken(): string {
  const key = getEncryptionKey();
  const rawToken = "engine_" + crypto.createHash("sha256").update(key.toString("hex") + "_codcap_sync").digest("hex");
  
  const config = loadConfig();
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const exists = (config.engineTokens || []).some(t => t.hash === tokenHash);
  if (!exists) {
    config.engineTokens = config.engineTokens || [];
    config.engineTokens.push({
      id: "token_codcap_auto",
      prefix: rawToken.substring(0, 14) + "..." + rawToken.substring(rawToken.length - 4),
      hash: tokenHash,
      createdAt: new Date().toISOString(),
      description: "CODCAP 自动同步凭证 (系统自动生成)"
    });
    saveConfig(config);
  }
  
  return rawToken;
}

