import { useState, useEffect } from 'react';
import { RefreshCw, AlertCircle, CheckCircle, ExternalLink } from 'lucide-react';

export default function CodcapStudio() {
  const [engineUrl, setEngineUrl] = useState<string>('http://127.0.0.1:8765');
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [checking, setChecking] = useState<boolean>(false);
  const [syncState, setSyncState] = useState<{
    status: 'idle' | 'syncing' | 'success' | 'failed';
    message?: string;
  }>({ status: 'idle' });

  // Fetch configured URL from backend on mount
  useEffect(() => {
    const fetchConfiguredUrl = async () => {
      try {
        const res = await fetch('/api/codcap/url');
        if (res.ok) {
          const data = await res.json();
          if (data.url && data.url.trim() !== '') {
            // Ensure no trailing slash
            setEngineUrl(data.url.replace(/\/$/, ''));
          }
        }
      } catch (err) {
        console.error("Failed to fetch configured codcap url:", err);
      }
    };
    fetchConfiguredUrl();
  }, []);

  const checkStatus = async () => {
    setChecking(true);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      
      // Ping the CODCAP engine local port
      await fetch(`${engineUrl}/?view=codcap&embed=1`, {
        mode: 'no-cors',
        signal: controller.signal,
        cache: 'no-store'
      });
      clearTimeout(timeoutId);
      setIsOnline(true);
    } catch (err) {
      setIsOnline(false);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkStatus();

    // Set up polling interval to check if engine becomes online/offline
    const interval = setInterval(checkStatus, 6000);
    return () => clearInterval(interval);
  }, [engineUrl]);

  // Sync API config to CODCAP via postMessage
  const syncModelConfig = async () => {
    setSyncState({ status: 'syncing' });
    try {
      const res = await fetch('/api/codcap/sync-info');
      if (!res.ok) {
        throw new Error(`获取同步配置失败: HTTP ${res.status}`);
      }
      const syncInfo = await res.json();
      
      const iframe = document.getElementById('codcap-iframe') as HTMLIFrameElement;
      if (!iframe || !iframe.contentWindow) {
        throw new Error("CODCAP 引擎 iframe 未就绪");
      }
      
      let targetOrigin = "http://127.0.0.1:8765";
      try {
        targetOrigin = new URL(syncInfo.engineUrl).origin;
      } catch (e) {
        if (syncInfo.engineUrl) {
          targetOrigin = syncInfo.engineUrl;
        }
      }

      const payload = {
        type: "codcap:model-config",
        version: 1,
        slots: [{
          name: "网站中转",
          endpoint: syncInfo.endpoint,
          api_key: syncInfo.api_key,
          models: syncInfo.models,
          max_output: syncInfo.max_output
        }]
      };

      console.log("Posting configuration to CODCAP:", payload, "Target origin:", targetOrigin);
      iframe.contentWindow.postMessage(payload, targetOrigin);
      
    } catch (err: any) {
      setSyncState({ status: 'failed', message: err.message || "未知错误" });
    }
  };

  // Listen to ACK from CODCAP
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'codcap:model-config-ack') {
        console.log("Received ACK from CODCAP:", event.data);
        if (event.data.success) {
          setSyncState({ status: 'success', message: 'API 算力配置已成功同步到本地 CODCAP 引擎！' });
        } else {
          setSyncState({ 
            status: 'failed', 
            message: event.data.error || 'CODCAP 引擎同步配置失败，请确认引擎端状态。' 
          });
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Clean presentation helper
  const displayAddress = engineUrl.replace(/^https?:\/\//, '');

  return (
    <div className="flex flex-col w-full h-[calc(100vh-180px)] min-h-[550px] bg-paper rounded-2xl border border-line overflow-hidden shadow-sm">
      {/* 极简状态条 (Minimalist Status Bar) */}
      <div className={`px-4 py-2 flex items-center justify-between text-xs border-b border-line transition-all ${
        isOnline === null 
          ? 'bg-card text-muted' 
          : isOnline 
            ? 'bg-emerald-50/75 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300' 
            : 'bg-rose-50 dark:bg-rose-950/20 text-rose-800 dark:text-rose-300'
      }`}>
        <div className="flex items-center gap-2 font-medium">
          {isOnline === null ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-muted" />
              <span>正在检测 CODCAP 本地引擎状态...</span>
            </>
          ) : isOnline ? (
            <>
              <CheckCircle className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
              <span>CODCAP 本地引擎已启动</span>
              <span className="opacity-60 hidden sm:inline">|</span>
              <span className="opacity-60 hidden sm:inline font-mono">{displayAddress}</span>
            </>
          ) : (
            <>
              <AlertCircle className="w-3.5 h-3.5 text-rose-500 animate-bounce" />
              <span className="font-semibold">CODCAP 本地引擎未启动，请先在电脑上打开 AI 电脑助手</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={checkStatus}
            disabled={checking}
            className="flex items-center gap-1.5 px-2 py-0.5 rounded border border-current hover:bg-black/5 active:bg-black/10 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
            <span>重新检测</span>
          </button>
          <a
            href={`${engineUrl}/?view=codcap`}
            target="_blank"
            rel="noreferrer"
            className="hidden sm:flex items-center gap-1 hover:underline text-current"
          >
            <span>在新标签页打开</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* API 同步状态条 (API Sync Ribbon) */}
      <div className={`px-4 py-1.5 flex items-center justify-between text-[11px] border-b border-line/60 transition-all ${
        syncState.status === 'success'
          ? 'bg-emerald-500/5 text-emerald-700 dark:text-emerald-400'
          : syncState.status === 'failed'
            ? 'bg-rose-500/5 text-rose-700 dark:text-rose-400'
            : syncState.status === 'syncing'
              ? 'bg-indigo-500/5 text-indigo-700 dark:text-indigo-400 animate-pulse'
              : 'bg-card/40 text-muted'
      }`}>
        <div className="flex items-center gap-2">
          <span className="font-bold uppercase tracking-wider text-[10px] opacity-75">API 同步状态:</span>
          {syncState.status === 'idle' && (
            <span>等待引擎加载后自动下发剪辑 API 配置...</span>
          )}
          {syncState.status === 'syncing' && (
            <span className="flex items-center gap-1">
              <RefreshCw className="w-3 h-3 animate-spin" />
              正在将网站 AI 算力配置下发至 CODCAP...
            </span>
          )}
          {syncState.status === 'success' && (
            <span className="flex items-center gap-1 font-medium">
              <CheckCircle className="w-3 h-3 text-emerald-500 animate-pulse" />
              {syncState.message || 'API 算力配置下发成功！本地引擎已关联网站中转服务。'}
            </span>
          )}
          {syncState.status === 'failed' && (
            <span className="flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-3 h-3 text-rose-500" />
              同步失败：{syncState.message || '未配置自定义中转或引擎拒绝连接'}
            </span>
          )}
        </div>
        
        {isOnline && (
          <button
            onClick={syncModelConfig}
            className="px-2.5 py-0.5 text-[10px] rounded border border-current hover:bg-black/5 active:bg-black/10 transition-colors cursor-pointer"
          >
            强制同步 API
          </button>
        )}
      </div>

      {/* iframe content area */}
      <div className="flex-1 w-full bg-card relative">
        {isOnline === null ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-paper">
            <RefreshCw className="w-8 h-8 animate-spin text-muted" />
            <p className="text-sm text-muted font-medium">正在尝试连接本地引擎...</p>
          </div>
        ) : isOnline ? (
          <iframe
            id="codcap-iframe"
            src={`${engineUrl}/?view=codcap&embed=1`}
            className="w-full h-full border-0 bg-white"
            title="CODCAP"
            onLoad={syncModelConfig}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center bg-paper">
            <div className="w-16 h-16 rounded-full bg-rose-50 flex items-center justify-center mb-4 text-rose-500">
              <AlertCircle className="w-8 h-8" />
            </div>
            <h4 className="text-base font-bold text-ink mb-2">本地引擎未就绪</h4>
            <p className="text-sm text-muted max-w-md leading-relaxed mb-6">
              未检测到在地址 <code className="px-1.5 py-0.5 bg-card border border-line rounded font-mono text-xs">{displayAddress}</code> 上运行的 CODCAP 引擎。
              请确认您已经在电脑上启动了 <strong className="text-ink">AI 电脑助手</strong>，且该软件的本地服务处于运行状态。
            </p>
            <button
              onClick={checkStatus}
              disabled={checking}
              className="px-5 py-2 rounded-xl bg-ink text-white font-medium hover:opacity-90 active:scale-98 transition-all flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              <span>立即重试</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
