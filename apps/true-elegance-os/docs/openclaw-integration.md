# True Elegance OS · OpenClaw 云端与多租户集成

核查日期：2026-09-05。实现包含账户权限检查、可信租户路由、独立会话和图片输入。可连接明确配置的 HTTPS 云端 Gateway 或本机 Gateway；本次没有实际部署云服务、修改个人 OpenClaw 配置或启动 daemon。

## 官方能力与安全边界

本机 CLI 为 `/Users/jason/.openclaw/bin/openclaw`，版本 `OpenClaw 2026.8.1 (ea80657)`；只检查了可执行位置和版本，未读取现有凭据、配置或会话。服务端在 Node.js `v24.18.0` 验证。

OpenClaw 的 HTTP Chat Completions 默认关闭，需开启 `gateway.http.endpoints.chatCompletions.enabled`。本桥接先调用 `GET /v1/models` 验证 agent，再调用 `POST /v1/chat/completions`。`model` 字段代表 agent 路由，模型 provider/API key 在该租户的 Gateway 内配置；bearer 仅存在应用服务器与 Gateway 之间。[官方 HTTP API](https://docs.openclaw.ai/gateway/openai-http-api)

官方明确：一个 Gateway 是一个可信 operator 边界。不同 agent/session 不构成互不信任租户间的安全隔离；每个租户应独立部署一个完整 Gateway/cell，分离进程或容器、状态、workspace 和 token。[官方多租户架构](https://docs.openclaw.ai/gateway/multi-tenant-hosting)

共享 bearer 具有 owner/operator 权限。`tool_choice: "none"` 不能保证禁用 Gateway 内部 agent 工具。独立实例与 agent 必须实际采用 `tools.deny: ["*"]`，只保留生成供人审核文本的能力，不接消息渠道、自动化或不必要的执行插件。[工具权限规则](https://docs.openclaw.ai/gateway/config-tools)

## 主服务器挂载与账户检查

```js
const platform = createPlatform(/* platform options */);
const openclaw = createOpenClawHandler({
  env: process.env,
  authorizeRequest: req => platform.requireEntitlement(req),
});
// In the HTTP handler:
if (await platform.handle(req, res)) return;
if (await openclaw(req, res)) return;
```

平台检查登录会话、Origin、邮箱验证及有效的 7 天试用或 $99/月订阅。OpenClaw handler 进一步复核可信返回值中的 `tenant.id`、`user.id`、`user.emailVerified`、`subscription.access` 和 trial 有效期。

未登录返回 `401 authentication_required`；邮箱未验证为 `403 email_verification_required`；无有效试用/订阅为 `402 subscription_required`，均不会调用 Gateway。身份只能来自平台，不能来自客户端 tenant ID、agent 或 Header。唯一匿名例外是完全未配置 Gateway 时的 `GET /api/openclaw/status`，返回 `not_configured` 且不发网络请求；匿名 chat 始终拒绝。

## 服务端租户绑定

`.env.example` 提供模板。`OPENCLAW_TENANT_AGENTS` 是可信服务端 JSON map，键为平台数据库的真实 tenant ID：

```json
{
  "tenant-a": {
    "agentId": "marketing-tenant-a",
    "workspace": "/srv/true-elegance/tenant-a/workspace",
    "gatewayUrlEnv": "TENANT_A_GATEWAY_URL",
    "gatewayTokenEnv": "TENANT_A_GATEWAY_TOKEN",
    "vision": false
  }
}
```

URL/token 字段保存环境变量名称，实际值从服务端环境读取。一个租户时可省略这两个引用字段，分别使用 `OPENCLAW_GATEWAY_URL` / `OPENCLAW_GATEWAY_TOKEN`。缺少该 tenant 的绑定返回 `tenant_not_configured`，不回退到全局或默认 agent。

多个租户不能复用 Gateway origin/token，不能使用重复或父子重叠的 workspace。workspace 必须为独立的规范绝对路径；agent 必须明确指定，不能为 `default` 或 `main`。每条记录对应预先部署的独立 cell。桥接不会创建或修改远程 workspace，也无法证明两个域名背后真的运行不同容器；部署流程必须保证实例独立、agent workspace 与记录一致。

独立 Gateway 的配置片段如下；未自动执行。模型与认证还需在实例内配置。官网可能领先于本机版本，应用前应按目标版本校验字段。

```json5
{
  gateway: {
    bind: "loopback",
    auth: { mode: "token" },
    http: { endpoints: { chatCompletions: {
      enabled: true,
      images: {
        allowUrl: false,
        allowedMimes: ["image/png", "image/jpeg", "image/webp"],
        maxBytes: 5242880,
      },
    } } },
  },
  agents: { entries: {
    "marketing-tenant-a": {
      workspace: "/srv/true-elegance/tenant-a/workspace",
      skills: [],
      tools: { deny: ["*"] },
    },
  } },
  tools: { profile: "minimal", deny: ["*"], elevated: { enabled: false } },
}
```

workspace、skills 和 agent 权限字段见 [官方 agent 配置](https://docs.openclaw.ai/gateway/config-agents)。

## 云端网络与启动

Gateway URL 只接受不含用户信息、路径、查询或片段的根 URL。云端必须为 HTTPS，入口应处于受控反向代理与网络访问控制后，仅允许应用服务器访问；Gateway 进程仍绑定 loopback。HTTP 仅允许明确配置的 `127.0.0.1`、`localhost` 或 `[::1]`。

每次云端连接解析全部 DNS 记录；任一私网、loopback、link-local、metadata、保留地址或 IPv4 映射 IPv6 地址即拒绝。选中的已校验地址固定到 socket，保留原主机名的 TLS 校验。不使用 HTTP(S) proxy 环境变量、不追踪重定向。当前不支持直接连私网/VPC IP 或私有 DNS；如需这类部署，应另行设计可信网络出口，不能关闭校验绕过。

`APP_ORIGIN` 指定可信浏览器来源，例如 `https://app.true-elegance.example`。云端 Host 必须精确匹配该配置，不信任 `X-Forwarded-Host`。Origin 还可以来自服务端 `APP_ALLOWED_ORIGINS` 的精确列表（逗号分隔，无通配符），与平台一致。本地默认仍允许 HTTP loopback 的 5173、4173 和当前服务端口。前端使用同源 `/api/openclaw/...`，Vite 转发时设置 `changeOrigin: true`。

统一主服务器应挂载平台认证后运行。单独运行桥接可检查未配置状态；没有注入平台认证时不能调用真实聊天：

```sh
node --env-file-if-exists=.env server/openclaw.mjs
```

默认监听 `127.0.0.1:5174`。服务端环境可修改 `TRUE_ELEGANCE_BRIDGE_PORT`；`OPENCLAW_TIMEOUT_MS` 默认 60000，状态上游检查最多 4 秒。`.env` 留在服务端并加入 Git 忽略，不使用 `VITE_` 前缀。

## 多模态图片输入

官方 HTTP API 支持 user content 的 `image_url` 部分，并有图片类型/大小/来源限制。本桥接采用更窄的范围：用户主动选择的最多 3 张 PNG/JPEG/WebP，base64 data URL，总解码大小不超过 5 MB。校验 MIME、base64 和文件签名；完整解码由 Gateway 图像处理层校验。任何远程图片 URL、SVG、GIF、HEIC、文件地址均不接受或下载。[官方图片请求限制](https://docs.openclaw.ai/gateway/openai-http-api#request-limits)

HTTP 接口支持图片不代表每种后端模型都能理解图片。tenant map 中的 `vision` 必须明确声明，未实测前用 `false`。实施人员验证该 Gateway 的模型 API 支持视觉输入后才能设为 `true`。未启用返回 `422 vision_not_supported`；上游图片请求返回 400/415/422 时映射为 `multimodal_upstream_rejected`，不会删除图片后假装成功。

模型 provider/API key 配置在租户自己的 OpenClaw；不交给浏览器。此版本可针对上传款式图返回描述和营销草稿文本，未实现生成图像二进制输出、实时试甲或视频生成。上传图片、提示词、上下文可能被 Gateway 保留并发给云模型 provider；本地桥接不等于离线推理。不要自动附带顾客照片或个人资料。

## HTTP schema 与会话归属

`GET /api/openclaw/status` 返回 `{ok,configured,reachable,ready,status,agent,vision,message}`。未配置时 agent 为 null。`ready` 仅证明 HTTP、认证及 agent 存在性，不证明远程工具策略或视觉能力。已配置的状态查询也要求平台 entitlement。

`POST /api/openclaw/chat` 仅接受以下顶层字段：

```json
{
  "message": "Describe this nail style and draft an Instagram caption.",
  "context": { "salonName": "True Elegance", "demo": true },
  "images": ["data:image/png;base64,..."],
  "conversationId": "optional-server-issued-uuid"
}
```

message 为 1–4000 字符；context 可省略，最多 12000 字符与 8 层深度；images 可省略。总请求体最多为 5 MB 图片的 base64 长度加约 32 KB 元数据。

chat 必须带 `X-Workspace-ID`，值为当前页面实际加载数据所属的 tenant ID；status 如果带该 Header 也会校验。服务器先从 Cookie 会话得到真实 tenant，再比较 Header，仅将其用作旧标签页前置条件，绝不作为身份或路由来源。缺失或不一致返回 `409 workspace_changed`，在读取/转发上下文和图片前停止，防止其他标签页切换账号后将旧 workspace 数据发给新租户。前端应清空旧 workspace 并重新加载。

首次不传 conversationId。服务器生成 UUID，成功后返回；续聊仅接受属于当前 tenant 和 user、仍存在的 UUID。跨租户、跨用户、未知或过期会话返回 404。上游 user 字段由 tenant ID 哈希、user ID 哈希和服务器 UUID 构成，客户端不能覆盖 session key。归属表目前存内存 24 小时，服务重启后旧 ID 失效；多节点上线前需迁移到共享持久化存储。

成功：`{ok:true,mode:"live",provider:"openclaw",text,agent,conversationId,requestId}`。

失败：`{ok:false,mode:"unavailable",error:{code,message},requestId}`。

输出只作纯文本或安全 Markdown，不执行模型代码或把文字当业务事件。发布、短信、广告消费、预约与交易更新必须走独立、明确授权的产品操作；此桥接不执行工具响应或改写业务记录。错误不返回上游诊断、堆栈或凭据；模型文本若意外包含完整已配置 token 会脱敏。

## 验证与剩余部署工作

```sh
node --test server/openclaw.test.mjs
```

27 项测试通过：原有 HTTP 边界、匿名/邮箱/订阅拒绝、tenant map 缺失、独立 Gateway/token/workspace 校验、私网/混合 DNS 拒绝、图片类型/数量/大小/视觉能力、跨 tenant/user 会话隔离、旧标签页 workspace 检查，以及 HTTPS 应用反代 Origin/Host。网络使用临时本地 mock，DNS 使用受控结果，没有连接真实云服务。

每 tenant 每分钟最多 20 次聊天、同时 2 次；全进程同时 32 次。尚未验证真实云 Gateway/模型 API 或真实客户数据；没有自动创建 cell、配置模型或连接消息渠道。生产还需 cell 生命周期、secret manager、分布式会话/配额、数据保留策略，以及平台自己的生产身份与计费配置。
