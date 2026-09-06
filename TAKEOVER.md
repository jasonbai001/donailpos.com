# True Elegance OS 接管准备

记录日期：2026-09-06 UTC。

## 已确认的仓库与部署目标

- 主仓库：[jasonbai001/donailpos.com](https://github.com/jasonbai001/donailpos.com)。仓库名保持不变。
- 用户选定的新应用部署域名：**lovenailpos.com**。已停止查找 donailpos.com 的原 Bolt 账户；该域名不再是本次部署目标。
- Bolt 已成功登录。个人账户的 **Settings → Cloud → Your domains** 当前只列出 `lovenailpos.com`，关联项目为 **Nail Salon POS System**：[打开原项目](https://bolt.new/~/sb1-aamtdh6b)。
- `lovenailpos.com` 注册日期为 2026-02-27，到期日期为 2027-02-27。现有网站仍为原 POS，尚未切换到 True Elegance OS。
- Render 已成功登录。现有服务属于其他项目；新的 OS 服务创建表单正在准备，**尚未提交创建**。

## 代码保留与本地准备

原始主分支版本为 `51b44741d3d783cb76fd7f056f81500d63ddf974`。部署版本在 `codex/true-elegance-os-takeover` 分支维护，初次独立应用导入提交为 `fc61645`。Render 应从该分支构建，主分支仍保留原 POS。

| 内容 | 仓库位置 | 当前状态 |
| --- | --- | --- |
| 原 POS 前端 | `src/` | React + Vite + TypeScript；保留原文件及构建配置 |
| 原数据库连接 | `src/lib/supabase.ts` | Supabase 配置变量引用；没有据此认定实际数据库的归属或数据内容 |
| 原数据库迁移 | `supabase/migrations/` | 原迁移文件保持不变；这些文件不是实际顾客、订单数据备份 |
| True Elegance OS | `apps/true-elegance-os/` | 独立应用，包含前端及 Node 服务端；新增部署配置在此目录准备 |

当前部署修改后的生产构建及 118 项自动检查全部通过；已验证 `npm ci --include=dev` 后的构建流程。导入排除了实际 `.env`、运行数据库、验证邮件、依赖目录及构建产物。

```sh
cd apps/true-elegance-os
npm ci --include=dev
npm run build
npm test
```

## 备份边界

本地已保存原仓库 Git bundle，并完成 `git bundle verify`；已保存现有 `lovenailpos.com` 的公开静态文件清单及 DNS 快照。这些备份用于保留代码和记录切换前状态。

Bolt 源码 ZIP 下载已触发，但尚未取得下载文件。**实际 Supabase 数据库尚未导出，也未修改**。公开静态文件、Git bundle 和 SQL 迁移文件均不能替代实际数据库备份。

## 拟定的 Render 部署配置

| 配置 | 准备值 |
| --- | --- |
| 服务类型 | 原生 Node Web Service，单实例 |
| Node 版本 | `24.18.0` |
| 区域 | Virginia |
| 计算资源 | 0.5 CPU / 512 MB，$7/月 |
| 持久盘 | 1 GB，$0.25/月，用于应用 SQLite 及持久文件 |
| 基础资源预算 | **$7.25/月**；以创建页面最终显示为准 |

该预算不含独立 OpenClaw 服务、模型 API、税、域名续费及超量流量/构建等费用。Render 的 TLS 证书免费，自定义域名按工作区额度计算。持久盘限制为单实例，重新部署会有短暂停机。

新应用必须同时运行 Node API 和持久化存储；仅上传 `dist/` 不能提供注册、租户、诊断及顾客请求等服务。邮件发送与域名验证、Stripe 账户及 Webhook、各租户独立 OpenClaw Gateway 和模型 API 的实际连接仍未就绪，不能据代码存在宣称已开通这些能力。

截至本记录，未创建新 Render 服务、未部署新应用、未改动 DNS、未切换旧 POS，也未操作真实业务数据库。部署细节见 `apps/true-elegance-os/docs/deployment.md`。

## 官方参考

- [Bolt 域名与关联项目入口](https://support.bolt.new/cloud/domains)
- [Bolt 导出源码](https://support.bolt.new/building/using-bolt/projects-files)
- [Render Node 版本设置](https://render.com/docs/node-version)
- [Render 实例价格](https://render.com/articles/render-vs-railway)
- [Render 持久盘费用](https://render.com/articles/how-much-does-cloud-application-hosting-cost-for-small-businesses)
- [Render 持久盘限制](https://render.com/docs/disks)
- [Render TLS](https://render.com/docs/tls)
