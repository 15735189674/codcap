# Codcap Digital Human (数字分身与文案智能体工作区)

本项目集成了自媒体文案智能体、声纹数字人克隆、本地自动化引擎以及统一的安全管理中枢后台。

## 🚀 部署必做项 (MUST-DO Deployment Step)

在生产环境或任何持久化服务（如 Cloud Run / VPS）部署本项目时，**必须**配置以下核心环境变量：

### 🔑 1. `ADMIN_ENCRYPTION_SECRET` (必做，非选配)

* **作用**：指定对称加密 API 密钥等敏感数据的根秘钥（采用 **AES-256-GCM** 和 **AES-256-CBC** 加密）。
* **重要性（极高）**：如果**未配置**该环境变量，系统将降级使用**临时进程内内存随机密钥**。这意味着：
  * ⚠️ **容器/服务进程一旦重启，或更换运行环境，所有已存的 API 密钥及敏感配置将永久无法解密并损坏丢失！**
  * ⚠️ 请确保在部署时提供一个固定且足够长度的随机秘钥字符串。

### 🌐 2. `APP_URL` (建议配置)

* **作用**：配置本项目的主机绝对 URL（例如 `https://your-domain.com`）。
* **重要性**：外接本地引擎获取配置时，该路径用于将相对资源链接（如克隆声音音频、数字人图片）自动组装为绝对 URL。

---

## 🛠️ 后台配置与接口安全契约

### 1. 安全状态接口控制
* **接口路径**：`GET /api/admin/status`
* **鉴权方式**：无（公共）但进行了接口敏感数据收紧。
* **安全性限制**：未携带有效管理员 Token 时，仅返回 `{ isLoggedIn: false }`，绝不外泄系统内部状态。

### 2. 本地引擎配置同步
* **接口路径**：`GET /api/v1/engine/config`
* **鉴权方式**：标准 **`Authorization: Bearer <token>`** 头（严格锁定）。
* **资源处理**：对于 `voiceClonePresets` 与 `avatarPresets` 内的静态资产 URL，返回时自动拼接为带 `APP_URL` 的绝对路径。

---

## 🧪 回归测试 (Regression Tests)

项目内置了一套回归测试（`src/tests/regression.test.ts`），覆盖评分引擎 B1/B3/B4/B5/B6/B7 各档位计算与 F2 数字守卫（Guard）的文本纠正逻辑。

```bash
npm test
```

该命令等价于以 `RUN_REGRESSION_TEST=true` 启动 `server.ts`：此时进程只运行测试套件并退出，不会启动 HTTP 服务。

每个套件会输出 `=== __xxxTest: PASS ===` 或 `FAIL`，逐条用例则打印 `OK` / `FAIL` 及期望值与实际值，便于定位差异。
