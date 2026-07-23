import { useState, useEffect } from 'react';
import {
  Lock, Unlock, Shield, ShieldAlert, RefreshCw, Plus, Trash2, Copy, Check,
  Download, Upload, AlertCircle, Eye, EyeOff, Save, Database, Cpu, GitBranch,
  Volume2, Image, FileText, LogOut, Key, CheckCircle, Video
} from 'lucide-react';

interface AdminStudioProps {
  showToast: (msg: string) => void;
  setCurrentTab: (tab: any) => void;
}

export default function AdminStudio({ showToast, setCurrentTab }: AdminStudioProps) {
  // Auth state
  const [token, setToken] = useState<string>(() => localStorage.getItem('codcap_admin_token') || '');
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [isPasswordChanged, setIsPasswordChanged] = useState<boolean>(true);
  const [isUsingFallbackKey, setIsUsingFallbackKey] = useState<boolean>(false);
  const [checkingStatus, setCheckingStatus] = useState<boolean>(true);

  // Form states
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [loginLoading, setLoginLoading] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string>('');

  // Password modification state (forced)
  const [oldPassword, setOldPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [passwordLoading, setPasswordLoading] = useState<boolean>(false);
  const [passwordError, setPasswordError] = useState<string>('');

  // Config editing state
  const [activeSubTab, setActiveSubTab] = useState<'custom' | 'video_edit'>('custom');
  const [config, setConfig] = useState<any>(null);
  const [configLoading, setConfigLoading] = useState<boolean>(false);
  const [savingLoading, setSavingLoading] = useState<boolean>(false);

  // Engine Tokens state
  const [tokens, setTokens] = useState<any[]>([]);
  const [tokenDescription, setTokenDescription] = useState<string>('');
  const [newlyGeneratedToken, setNewlyGeneratedToken] = useState<string>('');
  const [tokenCopySuccess, setTokenCopySuccess] = useState<boolean>(false);
  const [tokensLoading, setTokensLoading] = useState<boolean>(false);

  // Backup state
  const [exportPassword, setExportPassword] = useState<string>('');
  const [exportLoading, setExportLoading] = useState<boolean>(false);
  const [importPassword, setImportPassword] = useState<string>('');
  const [importFileContent, setImportFileContent] = useState<string>('');
  const [importFileName, setImportFileName] = useState<string>('');
  const [importLoading, setImportLoading] = useState<boolean>(false);

  // Show/hide API keys
  const [revealedApiKeys, setRevealedApiKeys] = useState<Record<string, boolean>>({});

  // Testing connection states
  const [testingProviders, setTestingProviders] = useState<Record<string, boolean>>({});

  const handleTestConnection = async (providerId: string) => {
    setTestingProviders(prev => ({ ...prev, [providerId]: true }));
    try {
      const provider = getProvider(providerId);
      
      if (providerId === 'codcap') {
        // Local ping test client-side
        const apiBase = (provider.apiBase || 'http://127.0.0.1:8765').trim().replace(/\/$/, '');
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);
        try {
          await fetch(`${apiBase}/?view=codcap&embed=1`, {
            mode: 'no-cors',
            signal: controller.signal,
            cache: 'no-store'
          });
          clearTimeout(timeoutId);
          showToast('CODCAP 本地引擎测试连接成功！服务处于运行状态。');
        } catch (err: any) {
          clearTimeout(timeoutId);
          showToast('无法连接到 CODCAP 引擎，请确认本地服务已启动并运行在指定地址。');
        }
      } else {
        // Backend test proxy
        const res = await fetch('/api/admin/test-connection', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Admin-Token': token
          },
          body: JSON.stringify({
            providerId,
            apiBase: provider.apiBase,
            apiKey: provider.apiKey
          })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showToast(data.message || '测试连接成功！');
        } else {
          showToast(`测试连接失败: ${data.error || '未知的服务错误'}`);
        }
      }
    } catch (err: any) {
      showToast(`连接异常: ${err.message || '网络连接错误'}`);
    } finally {
      setTestingProviders(prev => ({ ...prev, [providerId]: false }));
    }
  };

  // Helper functions for API provider management
  const getProvider = (id: string) => {
    return (config?.apiConfigs?.providers || []).find((p: any) => p.id === id) || {
      id,
      name: id,
      apiBase: '',
      apiKey: '',
      modelId: ''
    };
  };

  const updateProvider = (id: string, key: string, value: string) => {
    setConfig((prev: any) => {
      if (!prev) return prev;
      const providers = (prev.apiConfigs?.providers || []).map((p: any) => {
        if (p.id === id) {
          return { ...p, [key]: value };
        }
        return p;
      });
      return {
        ...prev,
        apiConfigs: {
          ...prev.apiConfigs,
          providers
        }
      };
    });
  };

  const handleAddCustomApi = () => {
    const newId = `custom_${Date.now()}`;
    setConfig((prev: any) => {
      if (!prev) return prev;
      const currentProviders = prev.apiConfigs?.providers || [];
      const customCount = currentProviders.filter((p: any) => p.isCustom).length;
      const newProvider = {
        id: newId,
        name: `新 API 配置`,
        apiBase: '',
        apiKey: '',
        modelId: '',
        maxTokens: '',
        isCustom: true
      };
      return {
        ...prev,
        apiConfigs: {
          ...prev.apiConfigs,
          providers: [...currentProviders, newProvider]
        }
      };
    });
    showToast('已新增 API 配置模块，请填写相关参数！');
  };

  const handleDeleteCustomApi = (id: string) => {
    setConfig((prev: any) => {
      if (!prev) return prev;
      const providers = (prev.apiConfigs?.providers || []).filter((p: any) => p.id !== id);
      return {
        ...prev,
        apiConfigs: {
          ...prev.apiConfigs,
          providers
        }
      };
    });
    showToast('已移除该 API 配置，请记得点击下方保存按钮生效！');
  };

  // Fetch status on mount & token changes
  const checkStatus = async (authToken = token) => {
    try {
      const res = await fetch('/api/admin/status', {
        headers: { 'X-Admin-Token': authToken }
      });
      if (res.ok) {
        const data = await res.json();
        setIsPasswordChanged(data.isPasswordChanged);
        setIsUsingFallbackKey(data.isUsingFallbackKey);
        setIsLoggedIn(data.isLoggedIn && !!authToken);
        if (data.isLoggedIn && authToken) {
          fetchConfig(authToken);
          fetchTokens(authToken);
        }
      } else {
        setIsLoggedIn(false);
        setToken('');
        localStorage.removeItem('codcap_admin_token');
      }
    } catch (e) {
      console.error("Failed to fetch admin status:", e);
    } finally {
      setCheckingStatus(false);
    }
  };

  useEffect(() => {
    checkStatus();
  }, [token]);

  // Handle Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginPassword) return;
    setLoginLoading(true);
    setLoginError('');

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: loginPassword })
      });
      const data = await res.json();
      if (res.ok) {
        setToken(data.token);
        localStorage.setItem('codcap_admin_token', data.token);
        setIsLoggedIn(true);
        setIsPasswordChanged(data.isPasswordChanged);
        setIsUsingFallbackKey(data.isUsingFallbackKey);
        showToast('管理员登录成功！');
        setLoginPassword('');
      } else {
        setLoginError(data.error || '登录失败，请重试。');
      }
    } catch (err) {
      setLoginError('无法连接到服务器。');
    } finally {
      setLoginLoading(false);
    }
  };

  // Handle Logout
  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'X-Admin-Token': token }
      });
    } catch (e) {}
    setToken('');
    setIsLoggedIn(false);
    localStorage.removeItem('codcap_admin_token');
    showToast('管理员已安全登出。');
  };

  // Force password update
  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword || !newPassword || !confirmPassword) {
      setPasswordError('所有字段均为必填项。');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('两次输入的新密码不一致。');
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError('新密码必须至少为 6 位。');
      return;
    }

    setPasswordLoading(true);
    setPasswordError('');

    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token
        },
        body: JSON.stringify({ oldPassword, newPassword })
      });
      const data = await res.json();
      if (res.ok) {
        showToast('密码更新成功！已切换至正式环境，请重新登录。');
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
        handleLogout();
      } else {
        setPasswordError(data.error || '更新失败，请重试。');
      }
    } catch (err) {
      setPasswordError('请求失败，请检查网络。');
    } finally {
      setPasswordLoading(false);
    }
  };

  // Load masked Config
  const fetchConfig = async (authToken = token) => {
    setConfigLoading(true);
    try {
      const res = await fetch('/api/admin/config', {
        headers: { 'X-Admin-Token': authToken }
      });
      if (res.ok) {
        const data = await res.json();
        setConfig(data);
      }
    } catch (err) {
      console.error("Failed to fetch admin configs:", err);
    } finally {
      setConfigLoading(false);
    }
  };

  // Save Config
  const saveAdminConfig = async (updatedConfig = config) => {
    if (!updatedConfig) return;
    setSavingLoading(true);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token
        },
        body: JSON.stringify(updatedConfig)
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`配置保存成功！当前版本 v${data.version}`);
        fetchConfig();
      } else {
        showToast(`保存失败: ${data.error}`);
      }
    } catch (err) {
      showToast('网络连接失败，保存失败。');
    } finally {
      setSavingLoading(false);
    }
  };

  // Fetch engine tokens
  const fetchTokens = async (authToken = token) => {
    setTokensLoading(true);
    try {
      const res = await fetch('/api/admin/token/list', {
        headers: { 'X-Admin-Token': authToken }
      });
      if (res.ok) {
        const data = await res.json();
        setTokens(data);
      }
    } catch (err) {
      console.error("Failed to load engine tokens:", err);
    } finally {
      setTokensLoading(false);
    }
  };

  // Generate Token
  const generateToken = async () => {
    setTokensLoading(true);
    try {
      const res = await fetch('/api/admin/token/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token
        },
        body: JSON.stringify({ description: tokenDescription || '本地引擎拉取客户端' })
      });
      const data = await res.json();
      if (res.ok) {
        setNewlyGeneratedToken(data.token);
        setTokenDescription('');
        showToast('引擎访问令牌生成成功！');
        fetchTokens();
      } else {
        showToast(`生成令牌失败: ${data.error}`);
      }
    } catch (err) {
      showToast('无法连接至服务器。');
    } finally {
      setTokensLoading(false);
    }
  };

  // Revoke Token
  const revokeToken = async (id: string) => {
    if (!confirm('确认吊销此令牌？吊销后使用该令牌的本地引擎将无法获取配置！')) return;
    setTokensLoading(true);
    try {
      const res = await fetch('/api/admin/token/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token
        },
        body: JSON.stringify({ id })
      });
      if (res.ok) {
        showToast('令牌已吊销！');
        fetchTokens();
      } else {
        showToast('操作失败，请重试。');
      }
    } catch (err) {
      showToast('网络连接失败。');
    } finally {
      setTokensLoading(false);
    }
  };

  // Export configurations
  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exportPassword) {
      showToast('请输入加密导出密码。');
      return;
    }
    setExportLoading(true);
    try {
      const res = await fetch('/api/admin/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token
        },
        body: JSON.stringify({ exportPassword })
      });
      const data = await res.json();
      if (res.ok) {
        // Triggers downloand of the encrypted file
        const blob = new Blob([data.data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = data.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('配置加密备份导出成功！');
        setExportPassword('');
      } else {
        showToast(`导出失败: ${data.error}`);
      }
    } catch (err) {
      showToast('无法连接至后台。');
    } finally {
      setExportLoading(false);
    }
  };

  // Load config package file
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImportFileName(file.name);
      const reader = new FileReader();
      reader.onload = (event) => {
        setImportFileContent(event.target?.result as string || '');
      };
      reader.readAsText(file);
    }
  };

  // Import configurations
  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFileContent || !importPassword) {
      showToast('请选择导入包并输入对应的解密密码。');
      return;
    }
    setImportLoading(true);
    try {
      const res = await fetch('/api/admin/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token
        },
        body: JSON.stringify({
          encryptedData: importFileContent,
          importPassword
        })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || '配置导入成功！');
        setImportPassword('');
        setImportFileContent('');
        setImportFileName('');
        fetchConfig();
      } else {
        showToast(`导入失败: ${data.error}`);
      }
    } catch (err: any) {
      showToast('配置解密或校验失败，请检查密码。');
    } finally {
      setImportLoading(false);
    }
  };

  // Add items in Arrays helper
  const addProvider = () => {
    if (!config) return;
    const newProvider = {
      id: `custom_${Date.now().toString(36)}`,
      name: '新服务商',
      apiBase: 'https://',
      apiKey: '',
      modelId: 'gpt-4o'
    };
    const updated = {
      ...config,
      apiConfigs: {
        ...config.apiConfigs,
        providers: [...(config.apiConfigs.providers || []), newProvider]
      }
    };
    setConfig(updated);
  };

  const removeProvider = (id: string) => {
    if (!config) return;
    const updated = {
      ...config,
      apiConfigs: {
        ...config.apiConfigs,
        providers: (config.apiConfigs.providers || []).filter((p: any) => p.id !== id)
      }
    };
    setConfig(updated);
  };

  const addRouteRule = () => {
    if (!config) return;
    const newRule = {
      taskType: 'custom_task',
      providerId: 'gemini',
      modelId: 'gemini-2.5-flash'
    };
    const updated = {
      ...config,
      modelRouting: {
        ...config.modelRouting,
        taskRules: [...(config.modelRouting.taskRules || []), newRule]
      }
    };
    setConfig(updated);
  };

  const removeRouteRule = (index: number) => {
    if (!config) return;
    const updated = {
      ...config,
      modelRouting: {
        ...config.modelRouting,
        taskRules: (config.modelRouting.taskRules || []).filter((_: any, idx: number) => idx !== index)
      }
    };
    setConfig(updated);
  };

  const addAgentPreset = () => {
    if (!config) return;
    const newAgent = {
      id: `agent_${Date.now().toString(36)}`,
      name: '新智能体预设',
      systemPrompt: '你是一个AI小助手。',
      temperature: 0.7
    };
    const updated = {
      ...config,
      agentPresets: {
        ...config.agentPresets,
        presets: [...(config.agentPresets.presets || []), newAgent]
      }
    };
    setConfig(updated);
  };

  const removeAgentPreset = (id: string) => {
    if (!config) return;
    const updated = {
      ...config,
      agentPresets: {
        ...config.agentPresets,
        presets: (config.agentPresets.presets || []).filter((p: any) => p.id !== id)
      }
    };
    setConfig(updated);
  };

  const addVoicePreset = () => {
    if (!config) return;
    const newVoice = {
      id: `voice_${Date.now().toString(36)}`,
      name: '新声音预设',
      voiceFileUrl: '/uploads/presets/voice.mp3',
      gender: 'male'
    };
    const updated = {
      ...config,
      voiceClonePresets: {
        ...config.voiceClonePresets,
        presets: [...(config.voiceClonePresets.presets || []), newVoice]
      }
    };
    setConfig(updated);
  };

  const removeVoicePreset = (id: string) => {
    if (!config) return;
    const updated = {
      ...config,
      voiceClonePresets: {
        ...config.voiceClonePresets,
        presets: (config.voiceClonePresets.presets || []).filter((p: any) => p.id !== id)
      }
    };
    setConfig(updated);
  };

  const addAvatarPreset = () => {
    if (!config) return;
    const newAvatar = {
      id: `avatar_${Date.now().toString(36)}`,
      name: '新数字人预设',
      imageUrl: '/uploads/presets/avatar.jpg',
      aspectRatio: '9:16'
    };
    const updated = {
      ...config,
      avatarPresets: {
        ...config.avatarPresets,
        presets: [...(config.avatarPresets.presets || []), newAvatar]
      }
    };
    setConfig(updated);
  };

  const removeAvatarPreset = (id: string) => {
    if (!config) return;
    const updated = {
      ...config,
      avatarPresets: {
        ...config.avatarPresets,
        presets: (config.avatarPresets.presets || []).filter((p: any) => p.id !== id)
      }
    };
    setConfig(updated);
  };

  const addAssessmentPreset = () => {
    if (!config) return;
    const newAssessment = {
      id: `assess_${Date.now().toString(36)}`,
      name: '新评估模型预设',
      evaluationPrompt: '请在以下几个方面进行评估评分：'
    };
    const updated = {
      ...config,
      contentAssessment: {
        ...config.contentAssessment,
        assessmentModels: [...(config.contentAssessment.assessmentModels || []), newAssessment]
      }
    };
    setConfig(updated);
  };

  const removeAssessmentPreset = (id: string) => {
    if (!config) return;
    const updated = {
      ...config,
      contentAssessment: {
        ...config.contentAssessment,
        assessmentModels: (config.contentAssessment.assessmentModels || []).filter((p: any) => p.id !== id)
      }
    };
    setConfig(updated);
  };

  if (checkingStatus) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] bg-paper">
        <RefreshCw className="w-8 h-8 animate-spin text-muted" />
        <p className="text-sm text-muted mt-3 font-medium">正在验证管理员安全通道...</p>
      </div>
    );
  }

  // --- RENDERING SCENARIO 1: NOT LOGGED IN ---
  if (!isLoggedIn) {
    return (
      <div className="w-full max-w-md mx-auto py-16 px-4">
        <div className="bg-paper rounded-2xl border border-line shadow-lg p-8">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center text-red-500 mb-4">
              <Shield className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-ink">系统安全中心</h3>
            <p className="text-xs text-muted mt-1">请输入管理员安全口令进入配置中枢</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5">安全访问密码</label>
              <input
                type="password"
                placeholder="请输入登录口令"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-line bg-card focus:border-red-500 outline-none text-sm transition-all font-mono"
              />
            </div>

            {loginError && (
              <div className="p-3 rounded-lg bg-rose-50 text-rose-600 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-2.5 bg-ink text-white font-medium text-sm rounded-xl hover:opacity-90 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loginLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>解锁配置中心</span>
            </button>
          </form>

          <div className="mt-6 border-t border-line pt-4 text-center">
            <span className="text-[10px] text-muted leading-relaxed">
              * 初次登录请使用默认初始化口令。
            </span>
          </div>
        </div>
      </div>
    );
  }

  // --- RENDERING SCENARIO 2: PASSWORD NOT CHANGED (FORCED UPDATE) ---
  if (!isPasswordChanged) {
    return (
      <div className="w-full max-w-md mx-auto py-12 px-4">
        <div className="bg-paper rounded-2xl border border-line shadow-lg p-8">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-12 h-12 rounded-full bg-orange-50 flex items-center justify-center text-orange mb-4">
              <Key className="w-6 h-6 animate-pulse" />
            </div>
            <h3 className="text-lg font-bold text-ink">强制更改初始密码</h3>
            <p className="text-xs text-muted mt-1">检测到您正使用系统初始口令，为了防止被恶意利用，必须修改初始密码后方可开启所有后台配置功能。</p>
          </div>

          <form onSubmit={handlePasswordUpdate} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5">当前旧密码</label>
              <input
                type="password"
                placeholder="请输入当前的初始密码"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                className="w-full px-4 py-2 bg-card border border-line rounded-xl focus:border-orange outline-none text-sm transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-muted mb-1.5">新密码 (最少 6 位)</label>
              <input
                type="password"
                placeholder="设置更强的新登录口令"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-2 bg-card border border-line rounded-xl focus:border-orange outline-none text-sm transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-muted mb-1.5">确认新密码</label>
              <input
                type="password"
                placeholder="再次输入新密码"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-2 bg-card border border-line rounded-xl focus:border-orange outline-none text-sm transition-all"
              />
            </div>

            {passwordError && (
              <div className="p-3 rounded-lg bg-rose-50 text-rose-600 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={passwordLoading}
              className="w-full py-2.5 bg-orange text-white font-medium text-sm rounded-xl hover:opacity-90 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {passwordLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>立即修改并重新登录</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // --- RENDERING SCENARIO 3: MAIN FULL DOCK CONTROLLER ---
  return (
    <div className="w-full min-h-[600px] flex flex-col bg-paper border border-line rounded-2xl overflow-hidden shadow-sm">
      {/* Fallback key Alert bar (Clause 2) */}
      {isUsingFallbackKey && (
        <div className="bg-rose-600 text-white px-6 py-3 flex items-center gap-3 text-xs font-bold tracking-wide animate-pulse shadow-inner">
          <ShieldAlert className="w-5 h-5 shrink-0 text-white" />
          <div className="flex-1">
            警告：当前使用临时内存密钥进行加密。<strong>进程重启、服务重新部署或更换运行环境将导致全部已存的 API 密钥永久丢失且无法解密！</strong>请尽快配置正式加密环境变量 <code className="bg-black/25 px-1 py-0.5 rounded font-mono text-[11px] select-all">ADMIN_ENCRYPTION_SECRET</code>。
          </div>
        </div>
      )}

      {/* Admin Panel Header */}
      <header className="px-6 py-4 border-b border-line bg-card/45 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-ink text-white">
            <Shield className="w-5 h-5 text-red-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-ink">网站配置中枢 (唯一中心)</h2>
            <p className="text-[10px] text-muted font-mono">VERSION: v{config?.version || '1'} | UPDATED: {config?.updated_at ? new Date(config.updated_at).toLocaleString() : '-'}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setCurrentTab('knowledge')}
            className="px-3.5 py-1.5 text-xs border border-line rounded-lg hover:bg-card active:scale-98 cursor-pointer text-muted hover:text-ink transition-all"
          >
            返回工作区
          </button>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-rose-600 border border-rose-200/60 bg-rose-50/25 hover:bg-rose-50 rounded-lg active:scale-98 cursor-pointer transition-all font-medium"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>注销退出</span>
          </button>
        </div>
      </header>

      {/* Sub Navigation Sidebar and Workspace Panels */}
      <div className="flex-1 flex flex-col md:flex-row">
        {/* Sub-tabs List */}
        <nav className="w-full md:w-56 border-b md:border-b-0 md:border-r border-line bg-card/10 p-3 space-y-1 shrink-0">
          <p className="text-[10px] font-bold text-muted px-3 py-2 uppercase tracking-wider">系统服务配置</p>
          <button
            onClick={() => setActiveSubTab('custom')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all text-left cursor-pointer ${
              activeSubTab === 'custom' ? 'bg-ink text-white shadow-sm' : 'text-muted hover:text-ink hover:bg-card/40'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>网站API配置</span>
          </button>
          <button
            onClick={() => setActiveSubTab('video_edit')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all text-left cursor-pointer ${
              activeSubTab === 'video_edit' ? 'bg-ink text-white shadow-sm' : 'text-muted hover:text-ink hover:bg-card/40'
            }`}
          >
            <Video className="w-4 h-4" />
            <span>剪辑API配置</span>
          </button>
        </nav>

        {/* Configurations Work Area */}
        <main className="flex-1 p-6 bg-paper/20">
          {configLoading ? (
            <div className="flex flex-col items-center justify-center py-16">
              <RefreshCw className="w-6 h-6 animate-spin text-muted" />
              <span className="text-xs text-muted mt-2">载入配置中...</span>
            </div>
          ) : !config ? (
            <div className="text-center py-16 text-muted text-xs">无法加载配置，可能服务异常。</div>
          ) : (
            <div className="space-y-6">
              {/* --- CUSTOMIZABLE PANEL (API CONFIGURATION) --- */}
              {activeSubTab === 'custom' && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-ink">集中式 API 网关与密钥配置</h3>
                      <p className="text-[11px] text-muted mt-0.5">集中管理整站的第三方 API 服务凭证，所有密钥在落盘时均进行 AES-256-GCM 硬件级强加密存储。</p>
                    </div>
                  </div>

                  {/* 1. Google Gemini API Card */}
                  <div className="border border-line rounded-xl bg-card/15 overflow-hidden">
                    <div className="px-5 py-2.5 bg-card/45 border-b border-line flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Key className="w-4 h-4 text-indigo-500" />
                        <span className="text-xs font-bold text-ink">Google Gemini API / AI 算力代理</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTestConnection('gemini')}
                        disabled={testingProviders['gemini']}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-lg bg-card border border-line text-ink hover:bg-paper active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {testingProviders['gemini'] ? (
                          <RefreshCw className="w-3 h-3 animate-spin" />
                        ) : (
                          <CheckCircle className="w-3 h-3 text-emerald-500" />
                        )}
                        <span>{testingProviders['gemini'] ? '测试中...' : '测试连接'}</span>
                      </button>
                    </div>
                    <div className="p-5 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-muted flex items-center gap-1.5">
                            <span>Gemini API Key (密钥)</span>
                          </label>
                          <div className="relative">
                            <input
                              type={revealedApiKeys['gemini'] ? 'text' : 'password'}
                              value={getProvider('gemini').apiKey}
                              onChange={(e) => updateProvider('gemini', 'apiKey', e.target.value)}
                              placeholder={getProvider('gemini').apiKey ? "●●●●●●●● (已加密保存)" : "输入 Google Gemini API 密钥"}
                              className="w-full pl-3.5 pr-10 py-2 text-xs border border-line bg-card rounded-xl focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => setRevealedApiKeys(prev => ({ ...prev, gemini: !prev.gemini }))}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                            >
                              {revealedApiKeys['gemini'] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          <p className="text-[10px] text-muted">不输入则默认使用服务器环境变量中的 <code className="bg-card px-1 py-0.5 rounded font-mono">GEMINI_API_KEY</code>。</p>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-muted">
                            Gemini API Base URL (自定义代理网关)
                          </label>
                          <input
                            type="text"
                            value={getProvider('gemini').apiBase}
                            onChange={(e) => updateProvider('gemini', 'apiBase', e.target.value)}
                            placeholder="https://generativelanguage.googleapis.com"
                            className="w-full px-3.5 py-2 text-xs border border-line bg-card rounded-xl focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono"
                          />
                          <p className="text-[10px] text-muted">留空则默认使用 Google 官方网关或 <code className="bg-card px-1 py-0.5 rounded font-mono">GEMINI_API_BASE_URL</code> 环境变量。</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 2. RunningHub API Card */}
                  <div className="border border-line rounded-xl bg-card/15 overflow-hidden">
                    <div className="px-5 py-2.5 bg-card/45 border-b border-line flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Cpu className="w-4 h-4 text-emerald-500" />
                        <span className="text-xs font-bold text-ink">RunningHub (极脑 ComfyUI 口播与声音克隆)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTestConnection('runninghub')}
                        disabled={testingProviders['runninghub']}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-lg bg-card border border-line text-ink hover:bg-paper active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {testingProviders['runninghub'] ? (
                          <RefreshCw className="w-3 h-3 animate-spin" />
                        ) : (
                          <CheckCircle className="w-3 h-3 text-emerald-500" />
                        )}
                        <span>{testingProviders['runninghub'] ? '测试中...' : '测试连接'}</span>
                      </button>
                    </div>
                    <div className="p-5 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-muted flex items-center gap-1.5">
                            <span>OpenAPI Token (密钥)</span>
                          </label>
                          <div className="relative">
                            <input
                              type={revealedApiKeys['runninghub'] ? 'text' : 'password'}
                              value={getProvider('runninghub').apiKey}
                              onChange={(e) => updateProvider('runninghub', 'apiKey', e.target.value)}
                              placeholder={getProvider('runninghub').apiKey ? "●●●●●●●● (已加密保存)" : "输入 RunningHub OpenAPI Bearer Token"}
                              className="w-full pl-3.5 pr-10 py-2 text-xs border border-line bg-card rounded-xl focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => setRevealedApiKeys(prev => ({ ...prev, runninghub: !prev.runninghub }))}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                            >
                              {revealedApiKeys['runninghub'] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          <p className="text-[10px] text-muted">不输入则默认使用服务器环境变量中的 <code className="bg-card px-1 py-0.5 rounded font-mono">RUNNINGHUB_API_KEY</code>。</p>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-muted">
                            API Base Service URL (服务基础路径)
                          </label>
                          <input
                            type="text"
                            value={getProvider('runninghub').apiBase}
                            onChange={(e) => updateProvider('runninghub', 'apiBase', e.target.value)}
                            placeholder="https://www.runninghub.cn"
                            className="w-full px-3.5 py-2 text-xs border border-line bg-card rounded-xl focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono"
                          />
                          <p className="text-[10px] text-muted">默认使用官方生产网关地址 <code className="bg-card px-1 py-0.5 rounded font-mono">https://www.runninghub.cn</code>。</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Knowledge Video API Card */}
                  <div className="border border-line rounded-xl bg-card/15 overflow-hidden">
                    <div className="px-5 py-2.5 bg-card/45 border-b border-line flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Image className="w-4 h-4 text-rose-500" />
                        <span className="text-xs font-bold text-ink">Knowledge Video (知识数字人视频智能排版生成)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTestConnection('knowledge_video')}
                        disabled={testingProviders['knowledge_video']}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-lg bg-card border border-line text-ink hover:bg-paper active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {testingProviders['knowledge_video'] ? (
                          <RefreshCw className="w-3 h-3 animate-spin" />
                        ) : (
                          <CheckCircle className="w-3 h-3 text-emerald-500" />
                        )}
                        <span>{testingProviders['knowledge_video'] ? '测试中...' : '测试连接'}</span>
                      </button>
                    </div>
                    <div className="p-5 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-muted flex items-center gap-1.5">
                            <span>X-API-Key (服务密钥)</span>
                          </label>
                          <div className="relative">
                            <input
                              type={revealedApiKeys['knowledge_video'] ? 'text' : 'password'}
                              value={getProvider('knowledge_video').apiKey}
                              onChange={(e) => updateProvider('knowledge_video', 'apiKey', e.target.value)}
                              placeholder={getProvider('knowledge_video').apiKey ? "●●●●●●●● (已加密保存)" : "输入知识数字人 API Key"}
                              className="w-full pl-3.5 pr-10 py-2 text-xs border border-line bg-card rounded-xl focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => setRevealedApiKeys(prev => ({ ...prev, knowledge_video: !prev.knowledge_video }))}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                            >
                              {revealedApiKeys['knowledge_video'] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          <p className="text-[10px] text-muted">不输入则默认使用服务器环境变量中的 <code className="bg-card px-1 py-0.5 rounded font-mono">KNOWLEDGE_VIDEO_API_KEY</code>。</p>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-muted">
                            Service API Base URL (数字人服务代理地址)
                          </label>
                          <input
                            type="text"
                            value={getProvider('knowledge_video').apiBase}
                            onChange={(e) => updateProvider('knowledge_video', 'apiBase', e.target.value)}
                            placeholder="输入服务代理的 IP / 域名路径"
                            className="w-full px-3.5 py-2 text-xs border border-line bg-card rounded-xl focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono"
                          />
                          <p className="text-[10px] text-muted">不配置则默认读取服务器环境变量 <code className="bg-card px-1 py-0.5 rounded font-mono">KNOWLEDGE_VIDEO_API_BASE</code>。</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* CODCAP Engine Card */}
                  <div className="border border-line rounded-xl bg-card/15 overflow-hidden">
                    <div className="px-5 py-2.5 bg-card/45 border-b border-line flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Video className="w-4 h-4 text-sky-500" />
                        <span className="text-xs font-bold text-ink">CODCAP 客户端智能字幕与剪辑引擎</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTestConnection('codcap')}
                        disabled={testingProviders['codcap']}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-lg bg-card border border-line text-ink hover:bg-paper active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {testingProviders['codcap'] ? (
                          <RefreshCw className="w-3 h-3 animate-spin" />
                        ) : (
                          <CheckCircle className="w-3 h-3 text-emerald-500" />
                        )}
                        <span>{testingProviders['codcap'] ? '测试中...' : '测试连接'}</span>
                      </button>
                    </div>
                    <div className="p-5 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-muted">
                            CODCAP 引擎 API 地址 (本地或网络代理路径)
                          </label>
                          <input
                            type="text"
                            value={getProvider('codcap').apiBase}
                            onChange={(e) => updateProvider('codcap', 'apiBase', e.target.value)}
                            placeholder="http://127.0.0.1:8765"
                            className="w-full px-3.5 py-2 text-xs border border-line bg-card rounded-xl focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono"
                          />
                          <p className="text-[10px] text-muted">默认使用本地端口 <code className="bg-card px-1 py-0.5 rounded font-mono">http://127.0.0.1:8765</code>。如果是远程协同或容器化部署，请输入对应的局域网 IP 或公网网关。</p>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-muted flex items-center gap-1.5">
                            <span>CODCAP 引擎访问凭证 (可选 Token)</span>
                          </label>
                          <div className="relative">
                            <input
                              type={revealedApiKeys['codcap'] ? 'text' : 'password'}
                              value={getProvider('codcap').apiKey}
                              onChange={(e) => updateProvider('codcap', 'apiKey', e.target.value)}
                              placeholder={getProvider('codcap').apiKey ? "●●●●●●●● (已加密保存)" : "输入服务访问授权 Key (选填)"}
                              className="w-full pl-3.5 pr-10 py-2 text-xs border border-line bg-card rounded-xl focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => setRevealedApiKeys(prev => ({ ...prev, codcap: !prev.codcap }))}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                            >
                              {revealedApiKeys['codcap'] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          <p className="text-[10px] text-muted">如果您的 CODCAP 服务启用了多用户鉴权或反向代理认证，可在此处填入密钥。</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Submit bar */}
                  <div className="flex items-center justify-end pt-2 border-t border-line">
                    <button
                      onClick={() => saveAdminConfig()}
                      disabled={savingLoading}
                      className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-ink text-white text-xs font-bold hover:bg-ink/95 active:scale-98 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                    >
                      {savingLoading ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>正在保存中...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5" />
                          <span>保存 API 配置</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* --- VIDEO EDITING PANEL (CLIP CONFIGURATION) --- */}
              {activeSubTab === 'video_edit' && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-ink">剪辑与智能字幕 API 配置</h3>
                      <p className="text-[11px] text-muted mt-0.5">配置全自动视频剪辑、智能字幕打点、音视频切片拼轨、多流音视频对齐等高算力核心组件的服务接入地址。</p>
                    </div>
                  </div>

                  {/* Custom API Section */}
                  <div className="border border-line rounded-xl bg-card/15 overflow-hidden">
                    <div className="px-5 py-3 bg-card/45 border-b border-line flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Key className="w-4 h-4 text-indigo-500" />
                        <span className="text-xs font-bold text-ink">自定义中转与官方 AI 算力配置</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddCustomApi}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-line bg-card hover:bg-paper active:scale-95 transition-all cursor-pointer text-ink font-medium"
                      >
                        <Plus className="w-3.5 h-3.5 text-indigo-600" />
                        <span>新增 API</span>
                      </button>
                    </div>
                    <div className="p-5 space-y-4">
                      {((config?.apiConfigs?.providers || []).filter((p: any) => p.isCustom) || []).length === 0 ? (
                        <div className="border border-dashed border-line rounded-xl p-8 text-center text-xs text-muted">
                          暂无自定义 API 配置。点击右上角“新增 API”按钮可快速接入各种中转 API 或官方分流 API。
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {((config?.apiConfigs?.providers || []).filter((p: any) => p.isCustom) || []).map((provider: any) => (
                            <div key={provider.id} className="border border-line/60 rounded-xl bg-paper/40 overflow-hidden">
                              <div className="px-4 py-2.5 bg-card/30 border-b border-line/50 flex items-center justify-between">
                                <div className="flex items-center gap-2 flex-1">
                                  <Key className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                  <input
                                    type="text"
                                    value={provider.name}
                                    onChange={(e) => updateProvider(provider.id, 'name', e.target.value)}
                                    placeholder="API 配置名称"
                                    className="text-xs font-bold text-ink bg-transparent border-b border-transparent hover:border-muted/50 focus:border-ink focus:outline-none px-1 py-0.5 w-40 transition-all"
                                  />
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleTestConnection(provider.id)}
                                    disabled={testingProviders[provider.id]}
                                    className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold rounded-lg bg-card border border-line text-ink hover:bg-paper active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                                  >
                                    {testingProviders[provider.id] ? (
                                      <RefreshCw className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <CheckCircle className="w-3 h-3 text-emerald-500" />
                                    )}
                                    <span>{testingProviders[provider.id] ? '测试中...' : '测试连接'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCustomApi(provider.id)}
                                    className="p-1 text-muted hover:text-rose-600 rounded-lg hover:bg-rose-50 border border-transparent hover:border-rose-100 transition-all cursor-pointer active:scale-95"
                                    title="删除"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              <div className="p-4 space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="space-y-1.5">
                                    <label className="text-[11px] font-bold text-muted">API 地址 (API Base URL)</label>
                                    <input
                                      type="text"
                                      value={provider.apiBase}
                                      onChange={(e) => updateProvider(provider.id, 'apiBase', e.target.value)}
                                      placeholder="可选：留空使用官方地址，或填中转地址"
                                      className="w-full px-3 py-1.5 text-xs border border-line bg-card rounded-lg focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono text-ink"
                                    />
                                  </div>

                                  <div className="space-y-1.5">
                                    <label className="text-[11px] font-bold text-muted">API 密钥 (API Key)</label>
                                    <div className="relative">
                                      <input
                                        type={revealedApiKeys[provider.id] ? 'text' : 'password'}
                                        value={provider.apiKey}
                                        onChange={(e) => updateProvider(provider.id, 'apiKey', e.target.value)}
                                        placeholder={provider.apiKey === "●●●●●●●●" ? "●●●●●●●● (已加密保存)" : "输入 API 密钥 (如 sk-...)"}
                                        className="w-full pl-3 pr-10 py-1.5 text-xs border border-line bg-card rounded-lg focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono text-ink"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setRevealedApiKeys(prev => ({ ...prev, [provider.id]: !prev[provider.id] }))}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                                      >
                                        {revealedApiKeys[provider.id] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                      </button>
                                    </div>
                                  </div>

                                  <div className="space-y-1.5">
                                    <label className="text-[11px] font-bold text-muted">模型 ID (Model ID)</label>
                                    <input
                                      type="text"
                                      value={provider.modelId}
                                      onChange={(e) => updateProvider(provider.id, 'modelId', e.target.value)}
                                      placeholder="手工模型 ID，用逗号分隔"
                                      className="w-full px-3 py-1.5 text-xs border border-line bg-card rounded-lg focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono text-ink"
                                    />
                                  </div>

                                  <div className="space-y-1.5">
                                    <label className="text-[11px] font-bold text-muted">输出上限 (Max Output Limit)</label>
                                    <input
                                      type="text"
                                      value={provider.maxTokens || ''}
                                      onChange={(e) => updateProvider(provider.id, 'maxTokens', e.target.value)}
                                      placeholder="留空用全局默认"
                                      className="w-full px-3 py-1.5 text-xs border border-line bg-card rounded-lg focus:outline-none focus:ring-1 focus:ring-ink transition-all font-mono text-ink"
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Submit bar */}
                  <div className="flex items-center justify-end pt-2 border-t border-line">
                    <button
                      onClick={() => saveAdminConfig()}
                      disabled={savingLoading}
                      className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-ink text-white text-xs font-bold hover:bg-ink/95 active:scale-98 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                    >
                      {savingLoading ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>正在保存中...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5" />
                          <span>保存 剪辑 API 配置</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
