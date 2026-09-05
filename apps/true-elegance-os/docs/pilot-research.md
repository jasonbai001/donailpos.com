# 首店公开资料核查与注册前诊断边界

核查日期：**2026-09-05**。对象：**True Elegance Nail & Spa，Harrison, NY**。本次仅查询公开网页与官方文档，没有联系门店、提交预约、登录或修改 Google 商家资料，也没有运行真实 PageSpeed 测试。

## 身份匹配与可预填字段

用户提供的地址为 `267 Halstead Ave #3654, Harrison, NY 10528`，电话为 `9146982602`。官网联系页的公开索引同时匹配店名、完整地址与电话，足以把这个域名与本次首店关联；搜索结果的索引时间与本次实际抓取时间必须分开保存。[官网 Contact](https://www.trueelegancenailspa.com/contact)

| 字段 | 核查结论 | 预填建议 |
| --- | --- | --- |
| 店名 | True Elegance Nail & Spa | 可预填；保留用户确认 |
| 地址 | 267 Halstead Ave #3654, Harrison, NY 10528 | 可预填，不自动删改 `#3654` |
| 电话 | (914) 698-2602 | 电话字段可规范为 `+19146982602` |
| 官网 | [trueelegancenailspa.com](https://www.trueelegancenailspa.com/) | 可预填；标记“公开资料匹配，当前抓取受限” |
| 电话预约 | 官网联系页明确引导拨打该号码预约 | 可提供拨打电话行动；实际预约结果未知 |
| 在线预约 URL | 尚未确认有效的在线选服务/选时间入口 | **保持空值**，不能将电话预约或目录页标为在线预约 |
| Instagram | 官网作品页索引有 Instagram 引导，但本次没有核实具体 handle/URL | 保持空值，标记待确认；不表示门店没有账号 |
| Facebook | 本次没有找到同时匹配地址/电话或由官网链接的账号 | 保持空值，标记待确认 |

官网联系页与作品页均能在搜索索引中发现；作品页明确引导查看 Instagram，但索引没有给出可确认的账号链接。[Contact](https://www.trueelegancenailspa.com/contact)、[Our Works](https://www.trueelegancenailspa.com/our-works)

可以直接用于表单的已核对资料为：

```json
{
  "name": "True Elegance Nail & Spa",
  "city": "Harrison, NY",
  "address": "267 Halstead Ave #3654, Harrison, NY 10528",
  "phone": "+19146982602",
  "websiteUrl": "https://www.trueelegancenailspa.com/",
  "bookingUrl": "",
  "instagramUrl": "",
  "facebookUrl": ""
}
```

本次对官网主页、联系页及部分子页的直接 HTTP 请求收到 **401 Unauthorized**。因此只能报告“自动读取受限”；不能据此断言网站对所有顾客关闭、被 Google 移除、没有服务菜单，或为未读取的 HTML 检查项打零分。官网联系页的可检索内容属于历史索引证据，不能冒充此次成功抓到的实时正文。

## Google 商家链接与目录交叉核对

Fresha 的同名门店页匹配完整地址，并显示 **Call to book**。这是目录中的电话预约入口，不能据此认定门店已经开通 Fresha 的在线预约系统。页面附近出现的其他门店在线预约按钮不属于这家店。[Fresha 门店目录页](https://www.fresha.com/lvp/true-elegance-nail-spa-halstead-avenue-harrison-LyxjQl)

本次读取 Fresha 与 Birdeye 对应门店页的公开 HTML，两者均关联以下 Google Place ID：

`ChIJ4azCTxeRwokR5rHhut3sZJE`

对应的实际已发现链接为 [Google Maps 商家定位链接](https://www.google.com/maps/place/?q=place_id:ChIJ4azCTxeRwokR5rHhut3sZJE)。关联证据来自 [Fresha](https://www.fresha.com/lvp/true-elegance-nail-spa-halstead-avenue-harrison-LyxjQl) 与 [Birdeye](https://reviews.birdeye.com/true-elegance-nail-spa-170109210514104)，并非猜测的 Place ID。

本工具未能成功读取 Google Maps 详情。因此可把该 URL 标记为“目录交叉匹配的 Google 商家链接”，供老板核对，不能把 Google 当前评分、评论数、营业状态或认证状态标为已验证。Maps URL 本身是访问定位结果的链接，不代表应用取得商家管理权限；其用途可参照 [Google Maps URLs 文档](https://developers.google.com/maps/documentation/urls/get-started)。

用户截图中的 **4.8 分、130 条评论**必须保留为“老板提供截图，截图日期未确认”。本次 Birdeye 页面显示另一组评论数量，但这是第三方页面的观测值，不应用来覆盖截图或当成当前 Google 官方计数。不同来源、抓取日期和平台的评分不能混合成一个“实时评分”。[Birdeye 对应门店页](https://reviews.birdeye.com/true-elegance-nail-spa-170109210514104)

## 另一个同店资料网站

搜索同时发现 [donailpos.com](https://donailpos.com/)，其可检索内容展示相同店名、地址和电话，并有 Book Now 文案。本次直接 HTTP 返回 200，原始 HTML 的 title 为该店名与 Harrison, NY，正文是等待 JavaScript 渲染的应用根节点。

本次没有取得主站对该域名的背书，也未核实可完成预约的终点 URL。因此该站只能列为“同店资料候选网站”，**不自动替代已匹配官网、不自动填写其猜测的 `/booking` 路径**。抓取到空应用根节点也不能证明顾客实际页面缺少地址、电话或预约入口；需经浏览器渲染后再检查。

## 适合首版的 15 项基础诊断

以下是产品检查建议，不是 Google 发布的统一“15 项评分标准”。每项保存证据 URL、检查时间、检测方法和状态。仅在实际读取到证据时标记已检测；401、超时、JavaScript 未渲染和 API 无数据应显示“未知/需核实”。

| # | 检查项 | 可以自动报告的事实 | 必须保留的边界 |
| --- | --- | --- | --- |
| 1 | 网站可达与 HTTPS | 最终 URL、HTTP 状态、重定向及 HTTPS | 单次请求失败不证明所有用户或 Googlebot 都无法访问；HTTP 200 也不保证收录。[Google 技术要求](https://developers.google.com/search/docs/essentials/technical) |
| 2 | 页面标题 | 是否存在 title，是否清楚表达店名/地点/服务 | 无固定字符长度或“加关键词即可排名”承诺。[标题链接说明](https://developers.google.com/search/docs/appearance/title-link) |
| 3 | 搜索描述 | meta description 是否存在、是否描述本页内容 | Google 可能使用正文生成不同摘要。[摘要说明](https://developers.google.com/search/docs/appearance/snippet) |
| 4 | 可理解的主标题与内容 | 可见标题、服务内容与页面用途是否相符 | H1 数量不是本产品可宣称的排名惩罚；规则属于内容检查。[SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) |
| 5 | 手机可用性 | viewport、渲染后的宽度/可读性、重要内容是否可达 | 仅存在 viewport 不能判定所有手机体验合格。[移动优先索引](https://developers.google.com/search/docs/crawling-indexing/mobile/mobile-sites-mobile-first-indexing) |
| 6 | 店名、地址、电话一致性 | 官网和已匹配商家来源的可见字段是否一致 | 不按同名或相同街道自动合并门店；地址电话至少交叉确认。[商家资料准则](https://support.google.com/business/answer/3038177?hl=en) |
| 7 | 营业时间完整性 | 一周时间是否显示；不同来源是否存在冲突 | 节假日例外及实际临时营业状态需要老板确认。[本地资料完整性](https://support.google.com/business/answer/7091?hl=en) |
| 8 | 服务与价格信息 | 有无可访问菜单、价格/起价、适用条件 | 本项是预约沟通检查；不宣称价格展示是 Google 排名必选项。需由门店确认服务可交付。 |
| 9 | 预约与联系路径 | CTA 是否存在、链接目标、电话与在线预约的区别 | 不提交测试预约；跳转成功不等于确认预约。Google 商家本地链接另有管理规则。[本地商家链接](https://support.google.com/business/answer/6218037?hl=en) |
| 10 | 作品图片与替代文本 | 图片是否可加载、是否有适当 alt 与上下文 | 缺失 alt 与图片是否为真实门店作品是不同检查。[图片最佳实践](https://developers.google.com/search/docs/appearance/google-images) |
| 11 | 社交与 Google 链接匹配 | 链接是否存在、是否指向已核实门店账号 | 目录页里的平台自身 Instagram 不属于门店；未找到不等于不存在。[Google 社交链接说明](https://support.google.com/business/answer/13580646?hl=en) |
| 12 | 本地商家结构化数据 | 可解析的 LocalBusiness 数据与页面信息是否一致 | 有 JSON-LD 不保证富结果；自动存在性检查不能取代完整验证。[LocalBusiness 文档](https://developers.google.com/search/docs/appearance/structured-data/local-business) |
| 13 | 抓取与索引提示 | robots/noindex、canonical、sitemap 的已读取状态 | robots 主要控制抓取；sitemap 不保证收录，小站也未必必须有。[robots](https://developers.google.com/search/docs/crawling-indexing/robots/intro)、[canonical](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)、[sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview) |
| 14 | 手机 PageSpeed 实验室结果 | 成功运行后的 Lighthouse 版本、时间、设备策略、各类别分数和诊断 | 抓取失败不得返回虚构分数；实验室分数不是 Google 本地排名。[PageSpeed 说明](https://developers.google.com/speed/docs/insights/v5/about) |
| 15 | 实际用户体验数据 | CrUX 可用时的页面/全站范围、采样窗口和 LCP/INP/CLS | 无足够样本显示“无数据”，不能记 0 或臆测流量。[CrUX/PSI 说明](https://developers.google.com/speed/docs/insights/v5/about) |

首店当前可直接给出的结果是：官网域名已匹配、地址电话有公开证据、电话预约有索引证据、Google 链接有目录交叉证据；当前自动抓取受限，社交具体账号和在线预约终点未确认。**本次未运行 PageSpeed，因此没有任何真实速度或 SEO 分数可填。**

## Google 数据能力与展示口径

PageSpeed 的实验室结果来自受控模拟，实际用户数据来自 CrUX，后者通常覆盖过去 28 天；页面样本不足可能回退到整个 origin，origin 也可能没有足够数据。单次实验室结果不能代表所有真实顾客体验。报告应明确 `lab`/`field`、`page`/`origin` 和时间窗口。[PageSpeed 官方说明](https://developers.google.com/speed/docs/insights/v5/about)

Google 的 PageSpeed API 入门页已经说明，计划停止在该 API 内包含 CrUX 实际用户数据，并建议改用 CrUX API 或 CrUX History API。接入代码不应假设 `loadingExperience` 永远存在；字段缺失时保持空值。[PageSpeed API 入门](https://developers.google.com/speed/docs/insights/v5/get-started)

本地排名涉及相关性、距离和知名度，Google 没有提供“交钱或请求更高自然排名”的方式。因此本产品可报告网站基础检查和可验证问题，不能将 Lighthouse SEO 分数包装成“Google 排名分”，也不能根据缺少按钮或低速直接换算为每月损失金额。[Google 本地排名说明](https://support.google.com/business/answer/7091?hl=en)

搜索点击、展示和查询表现属于 Search Console 的授权数据，API 需要 OAuth；Google Business Profile API 也有接入前提及权限流程。仅知道店名/地址不等于已连接账号。诊断首页应将这些深层指标显示为“连接后可读取”，不能预填竞品排名、收入、预约数或商家认证状态。[Search Console 授权](https://developers.google.com/webmaster-tools/v1/how-tos/authorizing)、[Business Profile API 前提](https://developers.google.com/my-business/content/prereqs)

建议使用“已检测 X 项、发现 Y 个可核实问题、Z 项待补充”的展示，而不是把未知项判失败后生成夸大的总分。任何业务效果估算需另有流量、转化、客单价及假设输入，并明确其属于情景估算；本次研究不提供排名、收入损失或增长承诺。
