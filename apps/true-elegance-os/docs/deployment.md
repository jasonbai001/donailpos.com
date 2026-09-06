# True Elegance OS 部署运行包

这是可供审查的生产运行包，尚未连接托管、域名或真实外部服务，也未完成公网生产验收。应用需要 Node.js 24 常驻进程；只发布 `dist/` 到静态托管不会运行注册、数据库、诊断和 Belu AI API。

## 单实例部署结构

先构建前端，再由同一个 Node 进程提供 `dist/` 和 `/api/*`。域名由 HTTPS 反向代理接入 Node。前端使用同源相对 API 地址，不能依赖仅在 Vite 开发模式生效的代理。保留原始应用 Host、Cookie、Origin 和 Stripe 原始请求正文；代理不要缓存 `/api/*`、`/healthz`、`/readyz`。

Node 运行要求为 `>=24 <25`。`HOST` 默认 `127.0.0.1`，可使用 `localhost`、`::1`、`0.0.0.0` 或 `::`；仅在已限制入口的容器或服务器上监听通配地址。端口优先级为 `PORT`、旧变量 `TRUE_ELEGANCE_BRIDGE_PORT`、默认 5174；有效范围 1024–65535。同机反向代理可以保持默认 loopback 监听。

生产配置必须包含 `NODE_ENV=production`、精确的 HTTPS `APP_ORIGIN` 和持久化 `PLATFORM_DB_PATH`。已确认的正式域名为 `lovenailpos.com`，对应 `APP_ORIGIN=https://lovenailpos.com`；此运行包并未修改 DNS 或绑定域名。

## Docker 运行

在本应用目录中构建：

```sh
docker build -t true-elegance-os:review .
```

Dockerfile 使用 Node 24、多阶段构建和非 root 的 `node` 用户。最终镜像只加入前端构建产物和所需的 Node 服务端模块，不复制开发依赖、测试、真实 `.env`、数据库或私有验证邮件。`.dockerignore` 对发送给构建器的文件也使用白名单。

以下命令是部署模板，不会自动执行。先在服务器的私有路径配置生产环境文件，限制为仅部署人员可读，替换示例路径和域名。环境文件应包含真实邮件配置，但不要提交仓库。

```sh
docker volume create true-elegance-data
docker run -d --name true-elegance-os --restart unless-stopped \
  --env-file /secure/path/true-elegance.production.env \
  --mount type=volume,source=true-elegance-data,target=/var/lib/true-elegance \
  -p 127.0.0.1:5174:5174 \
  true-elegance-os:review
```

镜像设定 `NODE_ENV=production`、`HOST=0.0.0.0`、`PORT=5174` 和 `/var/lib/true-elegance/platform.sqlite`；生产环境文件应保留这些容器监听/持久化值，并设 HTTPS `APP_ORIGIN`。不要直接套用开发 `.env.example` 中的 loopback HOST 或相对数据库路径。外部 HTTPS 代理连接宿主机 `127.0.0.1:5174`。更改 PORT 时同步修改端口映射。

必须挂载持久卷，运行单个应用实例。首次创建的 Docker named volume 会保留镜像中该目录的非 root 所有权；使用已有卷或 bind mount 时，要确保 UID/GID 1000 可读写该目录。不要把数据目录放进公开静态目录。发布新版本保留同一卷；回滚前评估数据库 schema 兼容性。

SQLite 启用 WAL，热备份应使用 SQLite 一致性备份机制或支持 WAL 的快照方案；不能直接复制运行中的主 `.sqlite` 文件作为完整备份。上线前配置自动备份、异地保存和恢复验证。当前应用内账单锁、OpenClaw 会话和部分限流仍在进程内，不能通过增加实例数获得可靠扩容。

## 健康检查

| 路由 | 状态 | 含义 |
| --- | --- | --- |
| `GET /healthz` | 200 `{ "status": "ok" }` | HTTP 进程能响应 |
| `GET /readyz` | 200 `{ "status": "ready" }` 或 503 `{ "status": "not_ready" }` | 数据库可查询且 `dist/index.html` 存在 |

两个路由均支持 HEAD、禁用缓存、不要求登录、不生成 Cookie，也不消耗账户限流。其他方法返回 405。响应不返回路径、账号、租户、密钥或数据库错误。Docker 每 30 秒检查 `/readyz`；Docker 的 unhealthy 状态本身不会因 `--restart` 自动重启仍在运行的进程，托管平台还需配置告警/探针处理。

Readiness 只确认基础服务，并不验证磁盘写入、备份、Resend、Stripe、OpenClaw 或业务质量。邮件缺失时 `/readyz` 仍可返回 200，注册则明确返回 503；不能把健康状态作为全部功能验收结果。

## Render 配置模板

[render.yaml](../render.yaml) 是独立服务模板，适用于目前仓库中的 `apps/true-elegance-os` 路径。创建 Blueprint 时应将文件路径设为 `apps/true-elegance-os/render.yaml`，并选择 `codex/true-elegance-os-takeover` 分支；模板未绑定现有 Render 服务。它使用原生 Node、Virginia 区域、1 个实例、1 GB 持久盘、`/readyz` 和关闭自动部署的配置。`NODE_VERSION=24.18.0` 与本机测试版本一致。构建命令为 `npm ci --include=dev --no-audit --no-fund && npm run build`，启动命令为 `node server/index.mjs`，工作目录为 `apps/true-elegance-os`。Dockerfile 保留为其他托管方式的备选，不参与此次 Render 构建。[Render Blueprint 官方说明](https://render.com/docs/blueprint-spec)、[Node 版本配置](https://render.com/docs/node-version)

模板中的 `0.5c-512mb` 计算资源和持久盘均属于付费资源；本地编写模板没有创建或购买资源。创建页已核对计算 $7/月、磁盘 $0.25/GB/月，1 GB 的基础费用为 $7.25/月，不含其他服务与额外用量。Render 默认文件系统不持久，挂载盘只保存 `/var/lib/true-elegance` 下的数据，并限制为一个服务实例。上线时必须验证盘内数据库实际写入及服务重启后保留；创建数据库失败会终止启动，不回退到临时路径。[Render 持久盘说明](https://render.com/docs/disks)

Resend 密钥和发件人通过 `sync: false` 留给 Render 的私密配置流程；不写入 YAML。Stripe 和 OpenClaw 在真实接入时再补充服务端变量。模板未设置 `domains`，以便先在实际生成的 HTTPS `onrender.com` 地址验收，再按已确认域名完成切换；预发布期间必须把 `APP_ORIGIN` 暂时设为该服务的准确预览 origin，切换后恢复 `https://lovenailpos.com`。不匹配的 origin 会拒绝注册等写入。

本地已验证 Node 打包启动和构建；Render 挂盘、代理、健康检查行为仍需在实际托管环境验收。备用 Docker 镜像因本机 daemon 未启动而未实测，不影响本次原生 Node 部署方式。

## 外部服务与发布前缺口

- **生产注册必须有邮件服务。** 配置 `RESEND_API_KEY` 和已验证发件域名的 `EMAIL_FROM`，验证注册邮件、一次性链接和登录。生产禁用本地 outbox 回退；邮件未配置时不开放注册。忘记密码/账号恢复流程尚未实现，应在面向公众自助运营前补齐。
- **收费需连接 Stripe。** 配置 `STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`，将 `/api/billing/webhook` 接入 `customer.subscription.created/updated/deleted`，并配置 Portal。真实验证每店 $99/月、支付后权限、取消和续费通知。未配置时可使用已验证的 7 天试用，到期仅保留读取，无法购买订阅。周期性对账与告警仍待补充。
- **Belu AI 需独立 OpenClaw cell。** 每个真实租户配置独立 Gateway、token、workspace、模型凭据及可信 `OPENCLAW_TENANT_AGENTS`。先实测文本和图片能力，再启用 `vision`。未配置时界面显示未连接。该接口输出分析和文案，真实照片试甲、设计出图和自动社交发布尚未实现。
- **真实 IP 解析仅在显式 Render 模式启用。** 默认 `TRUSTED_PROXY_MODE=none`，始终使用 socket 地址，忽略所有转发头。Render 模板设置 `TRUSTED_PROXY_MODE=render`，仅取合法的单个 `CF-Connecting-IP`；重复、数组、逗号链、端口、区域标识或非法 IP 返回 400，IPv6 和 IPv4 映射格式归一化为同一限流键。缺失该头时回退保守的共享 socket 桶。注册、账户、匿名顾客与诊断限流使用同一规则；任何模式都不读取 `X-Forwarded-For`。Render 官方说明其公网流量经 Cloudflare 和 Render 负载均衡器，`CF-Connecting-IP` 会被边缘覆盖，而 XFF 只追加。此信任建立在该托管入口上，代码本身不能识别真实代理：不要对直接暴露的 VM、任意其他云或可绕过公网边缘的私网入口开启 `render`。公网验收仍需确认入口确实覆盖该头，且不同真实客户端不会共享额度。[Render 真实 IP 说明](https://render.com/articles/host-pocketbase-on-render)
- **上线验收仍待执行。** 完成域名/证书、代理、持久化重启与恢复、真实注册邮件、租户隔离、订阅和 AI 验收，再宣布相应功能可正式使用。诊断依赖公网 HTTPS 出站；远端网站拒绝访问时保留未知结果。

更多配置见 [账户、邮件与计费](account-billing.md) 和 [OpenClaw 集成](openclaw-integration.md)。
