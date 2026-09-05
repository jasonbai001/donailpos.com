# True Elegance OS：账号、租户与订阅底座

实现位置：`server/platform.mjs`。运行环境为 Node.js 24，使用内置 SQLite、crypto 和 fetch，无新增 npm 依赖。它是可挂载的 HTTP handler，不独立监听端口。当前已做本地与隔离测试；尚未连接真实邮件服务、创建真实 Stripe 支付或部署公网服务。

## 产品口径

- 每个账号对应一个 owner 和一个独立租户，注册选择 1–3 家门店。
- 价格为 **每家门店 $99 USD/月**：1 家 $99，2 家 $198，3 家 $297。税费设置需在实际收款地区确定后配置；当前代码没有自动增加税费。
- 邮箱验证成功时开始连续 7 × 24 小时的免费试用。注册时间、重发邮件、登录和修改门店数均不会提前开始或延长试用。
- 无需信用卡；试用期间 Checkout 不开放，避免提前收款。试用到期后，老板主动进入 Stripe Checkout 订阅。
- 试用或有效付费周期结束后，服务器禁止工作区写入和 AI 请求；已登录老板仍能读取工作区和管理账单。
- 门店数可在已验证、无进行中订阅或开放 Checkout 时修改。当前版本付费中不做按比例增减门店；须取消到期后再变更并订阅。Stripe Portal 应仅开放付款方式、发票与取消，关闭数量/套餐变更。
- 当前工作区仍以门店整体营销原型为主。门店数量已经参与真实计费与容量校验，多门店员工、权限和逐门店经营视图属于后续应用功能。

## 挂载与返回结构

```js
import { createPlatform } from './platform.mjs';

const platform = createPlatform({ env: process.env });
// 先让 platform.handle(req, res) 处理账号、计费及 workspace 路由。
// 返回 false 时，再交给其他 handler。
const authorizeRequest = (req) => platform.requireEntitlement(req);
// OpenClaw 使用上述函数返回的可信 user.id 与 tenant.id。
// 服务停止时调用 platform.close()。
```

`getAuth(req)` 同步返回下列对象或 null。`requireEntitlement(req)` 返回相同对象；失败时抛出带 `status`、`statusCode`、`code` 的 `PlatformError`。它同时校验不安全方法的 Origin，因此可以直接用于 AI handler。

```json
{
  "user": {"id": "server-uuid", "name": "Owner", "email": "owner@example.com", "emailVerified": true},
  "tenant": {"id": "server-uuid", "name": "Studio", "role": "owner", "maxLocations": 3, "locationCount": 2},
  "subscription": {
    "status": "trialing", "trialEndsAt": "ISO timestamp", "access": true,
    "price": 99, "unitAmount": 99, "quantity": 2, "monthlyTotal": 198,
    "currency": "USD", "interval": "month", "currentPeriodEndsAt": null,
    "canChangeLocations": true
  },
  "billingConfigured": false
}
```

`price` 保留兼容；含义同 `unitAmount`，均为美元单位的单店月价。客户端应使用 `monthlyTotal` 展示总价、`canChangeLocations` 控制数量修改，不自行推断付款权限。

| 路由 | 请求 | 返回与权限 |
| --- | --- | --- |
| `POST /api/auth/register` | `{name,email,password,studioName,locationCount}` | 201 Auth + `verification`，设置会话；缺省门店数为 1 |
| `POST /api/auth/login` | `{email,password}` | Auth，轮换会话 |
| `GET /api/auth/me` | 无 | Auth；未登录 401 |
| `POST /api/auth/logout` | `{}` | `{ok:true}`，服务端撤销当前会话 |
| `POST /api/auth/verify-email` | `{token}` | 验证、开始试用、登录该 token 对应账号，返回 Auth |
| `POST /api/auth/resend-verification` | `{}`，需登录 | `{verification:{delivery,message}}`；原链接失效 |
| `GET /api/workspace` | 不允许租户查询参数；可附 `X-Workspace-ID` 断言 | `{tenantId,state,updatedAt,revision}`；仅当前租户，初始 state 为 null |
| `PUT /api/workspace` | `{state,revision?}`，必须附 `X-Workspace-ID` | `{ok,updatedAt,revision}`；需验证且有有效使用权 |
| `POST /api/billing/locations` | `{locationCount}` | Auth；整数 1–3，按服务端状态决定是否允许 |
| `POST /api/billing/checkout` | `{}` | `{url}`；固定单店 9900 美分、数量来自数据库 |
| `POST /api/billing/portal` | `{}` | `{url}`；customer 来自当前租户数据库映射 |
| `POST /api/billing/webhook` | Stripe 原始 JSON + 签名 | 幂等接收订阅 snapshot 事件，不使用登录 cookie |

错误统一为 `{"error":{"code":"...","message":"..."}}`。常见状态为：401 未登录；403 未验证/Origin 不符；402 试用或付费权限到期；409 已注册、版本冲突或账单状态不允许；429 频率限制；503 邮件/支付未配置。

## 独立顾客入口

顾客通过 `#/c/{tenantId}/{campaignId}` 进入公开页面，不注册账号、不登录老板后台，也不能取得老板工作区接口的权限。公开路由忽略浏览器的老板身份，以 URL 指定的已发布活动作为只读内容来源。

| 公开路由 | 请求 | 返回 |
| --- | --- | --- |
| `GET /api/public/{tenantId}/campaigns/{campaignId}` | 无需 cookie | `{state,acceptingRequests,touchToken,touchExpiresAt}` |
| `POST …/events` | `{event,touchToken?}`；event 为 `view`、`try_on` 或 `booking_click` | `{ok:true}`，同触达重复事件另有 `duplicate:true` |
| `POST …/requests` | `{designId,name,email,newClient,appointmentAt,consent,touchToken}` | 首次 201 `{id,status:"requested"}`；同请求重试 200，ID 不变 |

公开 `state` 使用严格字段白名单重新构建，只有店名、城市、地址、安全的预约链接、当前活动的已审核款式、该单个 live 活动和主题。预约数组永远为空；活动计数全部归零，内部营销目标清空。用户、邮箱、账单、历史顾客、其他活动以及附加的私有属性不返回。草稿、暂停、缺失或没有可交付款式的活动返回 404。

每次 GET 生成 256 位随机 touchToken，SQLite 只保存其摘要、所属租户与活动、服务器触达时间，24 小时有效。页面后续事件应发送它：同一触达的每类事件只计一次，避免重复渲染增加计数；兼容无 token 的普通事件时仍做 IP/活动限流。公开预约必须有 token，并从服务器记录取得 touchAt；请求不接受客户端的 tenantId、campaignId、createdAt、touchAt、amount、status 或 verification。

提交的手机号未纳入本版字段；姓名、邮箱、预约意向时间、新老客自报及营销订阅选择均做校验。未知新老客保存 null，未选择营销同意仍可提交。预约记录以 `verification:"customer"` 保存，金额为 0、状态仅 `requested`，不会自动变成确认预约或收入；老板后续确认/核销才产生相应状态。该来源标签表示顾客自行提交，不代表邮箱或新客身份已核验。

相同 touchToken 与相同规范化内容重试会返回原 ID；内容不同返回 409，避免网络重试产生两条预约。数据库事务同时写入预约、事件去重标志和工作区 revision，老板旧版本的保存会发生版本冲突，需要刷新获取新请求。新事件和新预约均要求店主邮箱已验证且试用/付费访问仍有效。到期后公开页面可继续浏览并返回 `acceptingRequests:false`，拒绝业务写入。

公开写入也检查精确 Origin、JSON 正文和限流；预约正文最大 16 KB，事件 4 KB，持久工作区上限 1 MB。请求只进入对应门店的待确认队列，**不占用真实日历空位，不自动发送顾客邮件或短信**。当前公开试甲展示仍取决于前端的明确演示模式，不能把它当作已连接的 AI 图像服务。

## 邮件与会话

邮箱去除首尾空格并转小写，SQLite 唯一约束防并发重复注册。密码长度 10–256，使用随机盐的 scrypt（N=32768，r=8，p=1）派生后保存。未知邮箱登录同样执行 scrypt，避免简单的计算时间差异。

会话使用 256 位随机 opaque token，只有 SHA-256 摘要进入数据库。cookie 为 `HttpOnly; SameSite=Lax; Path=/`，HTTPS 配置下加 `Secure`，30 天过期。登录和邮箱验证轮换会话；退出撤销数据库中的 token。客户端没有 JWT、API key 或可修改的服务端身份字段。

验证 token 同样随机并只存摘要；一小时有效、使用一次。邮箱链接使用 `/#verify-email?token=...`，避免 token 进入服务器 URL 查询日志。API 从不返回验证 token。

配置 Resend 后，仅发送用户主动请求的账号验证邮件，使用文本邮件和 HTTPS API。服务商接受请求后返回 `delivery:"email"`，不宣称已投递至收件箱。接口失败明确返回 502。该调用方式依据 [Resend Send Email 文档](https://resend.com/docs/api-reference/emails/send-email)。

开发环境未配置邮件时，邮件进入 `server/data/private-outbox/` 的权限 0600 文件，目录权限 0700；API 标明 `delivery:"local_outbox"` 和“没有发送邮件”。开发者在本机读取该文件中的链接完成验证。生产模式缺配置直接拒绝注册，不启用 outbox。过期本地邮件文件应在开发验证后删除；目录不能作为静态资源发布。

## 隔离与服务端限制

所有工作区 SQL 查询使用会话关联的 `users.tenant_id`。请求体、URL、Stripe metadata 和 client reference 均不决定租户。工作区禁止顶层伪造 tenant/user/subscription 字段，不能利用状态保存改变权限。

浏览器多个标签页共用 cookie。为防止另一个窗口登录 B 账号后，旧窗口把 A 的内容保存到 B，工作区 PUT 必须附带当前页面加载时的 `X-Workspace-ID`。此字段只与会话租户比较，绝不用于选择租户；不匹配返回 403 `workspace_changed`。工作区 GET、账单和 AI 也会校验给定断言，客户端应在所有这些请求中发送它。`/auth/me` 可不发送，供刷新时发现账号变化并重新加载工作区。

数据库、会话、验证 token、试用和 Stripe 事件会跨进程重启持久化。数据库文件权限 0600，默认父目录 0700。SQLite WAL 模式开启，旧表自动补 `location_count` 和 `checkout_key`。当前适合单实例应用进程；扩大部署时应把 SQLite、频率计数和进程内账单串行锁迁移到共享数据库/协调机制。

POST/PUT 请求必须携带允许的精确 Origin；跨站 `Sec-Fetch-Site` 被拒绝，JSON 请求格式防止表单跨站写入。没有宽泛 CORS。数据库保存按 IP/账号/租户散列的频率计数；不信任客户端 `X-Forwarded-For`。反向代理环境还需要边缘层真实 IP 限流，避免所有用户共用代理 IP 限额。

账号请求限制 4–16 KB，工作区和 webhook 限制 1 MB。工作区可发送 revision 进行乐观并发检查，旧版本返回 409。客户端未发送 revision 时使用最后一次写入；集成方应发送 revision 避免两个窗口覆盖彼此。

## Stripe 订阅

Checkout 使用 subscription 模式和服务端构造的 `price_data`：USD、9900 美分、每月、数量为已绑定门店数。客户端提交的金额、价格、数量和 customer 均不参与计算。相关字段依据 [Checkout Session 创建文档](https://docs.stripe.com/api/checkout/sessions/create)。

每个租户的 Stripe customer 由服务器创建并存入唯一映射。创建 customer 与 Checkout 均设置幂等键，Checkout 键及精确到期时间在发请求前持久化；未知网络结果重试使用同一参数和键。开放的 Checkout URL 会复用，并暂锁门店数量。Portal 也只使用已映射 customer，返回 URL 限定 Stripe HTTPS 域名，参照 [Portal Session 文档](https://docs.stripe.com/api/customer_portal/sessions/create)。

`checkout=complete` 和 `checkout.session.completed` 均不授予使用权。只处理以下订阅 snapshot webhook：`customer.subscription.created`、`customer.subscription.updated`、`customer.subscription.deleted`。按原始正文验证 HMAC-SHA256 签名、5 分钟时间窗、test/live 模式；event ID 在 SQLite 中去重。签名必须基于未修改正文，依据 [Stripe webhook 签名说明](https://docs.stripe.com/webhooks/signature)。

订阅事件先以 customer 查找服务器已有租户映射。旧于已处理事件的通知不覆盖状态；同秒通知回取 Stripe 当前订阅；删除事件按终止状态处理。当前订阅查询还验证 customer、test/live、单店月价、数量与绑定门店数一致。只承认自动扣款、无暂停收款、状态 active 且付费周期尚未结束的使用权；Stripe 手工开票 active 不足以通过。新版周期从 subscription item 读取，兼容旧版顶层字段。这些区分依据 [Subscription 对象文档](https://docs.stripe.com/api/subscriptions/object)。

Stripe 可能重发或乱序通知，服务需配置上述事件并监控失败重试。当前实现主动在请求时检查付费周期，续费通知长时间缺失会收回写入权限，保留读取。生产接入应增加周期性对账与运营告警；事件处理原则参照 [Stripe Webhooks 文档](https://docs.stripe.com/webhooks)。

## 服务端配置

| 配置 | 用途 |
| --- | --- |
| `APP_ORIGIN` | 前端精确 origin，默认 `http://127.0.0.1:5173`；生产必须 HTTPS |
| `APP_ALLOWED_ORIGINS` | 额外允许的 origin，以逗号分隔，例如本地预览端口 |
| `PLATFORM_DB_PATH` | 默认 `server/data/platform.sqlite`，部署时使用持久磁盘 |
| `RESEND_API_KEY`、`EMAIL_FROM` | 服务端邮件密钥与已验证发件域名地址 |
| `EMAIL_OUTBOX_DIR` | 仅开发环境的本地私有邮件目录 |
| `STRIPE_SECRET_KEY` | Stripe 服务端 test/live secret 或适当受限 key |
| `STRIPE_WEBHOOK_SECRET` | 对应环境及 endpoint 的 `whsec_…` 签名 secret |
| `STRIPE_API_VERSION` | 可选；应与测试和 webhook 配置版本一致，未设置时使用账户 API 版本 |
| `NODE_ENV=production` | 强制 HTTPS origin 与真实邮件配置 |

这些环境变量不得使用 `VITE_` 前缀、写入浏览器代码或提交 Git。`server/data/`、outbox 和 `.env` 都应被忽略。尚未设置凭证时 UI 明确显示支付未连接，Checkout 不生成假的成功状态。

验证命令：`node --test server/platform.test.mjs`。测试使用临时 SQLite、stub 邮件和 stub Stripe，覆盖两租户隔离、验证时限/一次性、7 天试用、过期写入与 AI 限制、cookie 与退出、CSRF/限流/体积限制、每店 $99 与 3 店 $297、防篡改、Checkout 幂等、签名、重放、乱序、计划及付费周期校验；也覆盖匿名页面数据白名单、草稿/暂停过滤、跨租户触达 token、服务端归因时序、预约幂等、计数去重和到期拒绝写入。
