# True Elegance OS 接管准备

核查日期：2026-09-05。

用户确认主仓库：https://github.com/jasonbai001/donailpos.com

原始版本：`51b44741d3d783cb76fd7f056f81500d63ddf974`。

本地准备分支：`codex/true-elegance-os-takeover`。

## 已找到的代码

| 内容 | 仓库位置 | 当前判断 |
| --- | --- | --- |
| 原 POS 前端 | `src/App.tsx`、`src/pages/`、`src/components/` | React + Vite + TypeScript，含收银、订单、员工、会员、预约等 |
| 原系统数据库连接代码 | `src/lib/supabase.ts` | 从 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY` 读取配置；变量名不能证明实际数据库项目归属 |
| 原系统数据库结构和函数 | `supabase/migrations/` | 14 个迁移文件；源代码不等于数据库内的实际顾客/订单数据或当前线上配置 |
| 新 True Elegance OS | `apps/true-elegance-os/` | 完整独立应用；保留原 POS 的代码、构建配置和迁移 |

新应用的本地检查：

```sh
cd apps/true-elegance-os
npm ci
npm run build
npm test
```

复制后的生产构建通过，104 项自动检查通过。导入时排除了实际 `.env`、运行数据库、验证邮件、依赖目录及构建产物。

## 线上网站与仓库尚不一致

`https://donailpos.com/` 当前返回标题 `True Elegance Nail & Spa | Harrison, NY`，包含顾客官网的首页、预约、作品和服务路由。公开构建使用 React Router。

本仓库的网页标题是 `Nail Salon POS System`，入口为 POS 登录，随后是收银、订单等模块。当前主分支不能据仓库名认定为线上版本；GitHub 源码权限也不等于已有该域名的发布权限。

公开 HTTP 标识为 Netlify，DNS 也有 Netlify 管理痕迹。当前连接的 `bminglu@gmail.com` Netlify 账户可见 7 个项目，其中没有此站点。该网站可能在另一个团队/账户或由 Bolt 管理，尚未确认。浏览器的 Bolt 页面目前需要登录。

需要从原 Bolt 项目 **Settings → Domains & Hosting** 确认原项目、托管管理链接、站点 ID 和域名绑定，再记录当前生产版本用于回滚。该入口是部署所需的管理信息，不需要在聊天里发送密码或服务密钥。

## 建议的上线安排（待确认）

- `donailpos.com` 继续作为顾客官网。
- `app.donailpos.com` 作为 True Elegance OS 店主工作区及注册前诊断入口。
- 若用户选择整体替换根域名，则先取得当前线上版本的源文件或可回滚部署，再按该决定安排路由。

## 新应用后端部署条件

新应用包含 `server/index.mjs`、账户/租户/订阅逻辑、公开顾客请求接口、诊断服务及 OpenClaw 桥接。当前服务使用 Node.js 24 的 SQLite 与持久化文件。把 `dist/` 上传到静态托管不能运行这些 API。

可行的第一阶段是为新应用使用独立 Node.js 24 服务、持久化磁盘及 HTTPS 反向代理；或者在确认托管目标后将账户和业务存储改造成适用的托管数据库/函数实现。现有 POS 的 Supabase 数据应先核查和备份，再决定关联或迁移；不能把 SQL 文件直接当作现有业务数据导入。

邮件验证、Stripe 账户/Webhook、各租户独立 OpenClaw Gateway 的实际配置仍需接入。配置指南见 `apps/true-elegance-os/docs/`。原 POS 的数据库权限和登录方式是单店原型实现，不能直接作为新 SaaS 的租户隔离边界。

当前准备仅在本机，未推送分支、修改生产部署、改动 DNS 或操作真实数据库。

相关官方说明：

- [Bolt 导出源码](https://support.bolt.new/building/using-bolt/projects-files)
- [Bolt GitHub 同步与分支](https://support.bolt.new/integrations/git)
- [Bolt 数据库及独立版本恢复边界](https://support.bolt.new/cloud/database)
- [Bolt 域名与托管管理](https://support.bolt.new/integrations/netlify)
- [Netlify Functions 的临时运行环境](https://docs.netlify.com/build/functions/overview/)
