# 活动邮件模板四件套（10 个变体）

会员空间平台「上线物料与语气指南」模块下的活动生命周期邮件模板。覆盖公开活动、会员专享、闭门会三种活动类型的差异，共 10 个变体（邀请 3 + 报名结果 4 + 提醒 2 + 感谢 1），每个变体都有 HTML 与纯文本两份，另附主题行表、变量与触发事件说明、`.ics` 附件字段说明、静态安全审计和逐变体截图。

所有活动、地点、人物、地址、票号均为虚构示例值；变量标记统一写作 `{{snake_case}}`，发送端注入真实值。

## 1. 变体清单

| # | 变体 | 类别 | 适用活动类型 | 主题行 | 主按钮 |
| --- | --- | --- | --- | --- | --- |
| 1 | `invite-general` | ① 活动邀请 · **通用版** | 公开 + 会员专享（兜底） | 邀请｜示例产业沙龙（虚构） | 立即报名 |
| 2 | `invite-member` | ① 活动邀请 · **会员专享版** | 会员专享 | 会员专享｜示例产业沙龙（虚构） | 会员通道报名 |
| 3 | `invite-closed-door` | ① 活动邀请 · 闭门会版 | 闭门会 | 闭门会邀请｜示例产业沙龙（虚构） | 提交申请 |
| 4 | `result-confirmed` | ② 报名结果 | 全部 | 报名成功｜示例产业沙龙（虚构） | 加入日历 |
| 5 | `result-waitlist` | ② 报名结果 | 全部 | 已进入候补｜示例产业沙龙（虚构） | 确认继续候补 |
| 6 | `result-pending` | ② 报名结果 | 全部 | 申请已提交｜示例产业沙龙（虚构） | 查看申请状态 |
| 7 | `result-rejected` | ② 报名结果 | 全部 | 关于您的申请｜示例产业沙龙（虚构） | 浏览其他活动 |
| 8 | `reminder-24h` | ③ 开始前提醒 | 全部 | 明日开始｜示例产业沙龙（虚构） | 查看签到码 |
| 9 | `reminder-2h` | ③ 开始前提醒 | 全部 | 即将开始｜示例产业沙龙（虚构） | 查看签到码 |
| 10 | `thankyou` | ④ 会后感谢 | 全部 | 感谢出席｜示例产业沙龙（虚构） | 下载资料 |
邀请三版，其中**会员专享 `invite-member` 是独立变体**：会员徽标、会员身份校验说明、会员权益区块、会员层级标签与「会员通道报名」按钮都只出现在这一份里，与通用版有 5 处可用 `grep` 核对的差异（见第 8 节）。**通用版 `invite-general`** 覆盖公开活动并提供会员专享兜底（活动名、时间地点、亮点 3 条 `highlight_1..3`、嘉宾称呼 `guest_honorific`、主按钮「立即报名」，`manifest.json` 里标 `coverage: "general"` 且 `applicable_event_types` 三类全列）；**闭门会版 `invite-closed-door`** 不展嘉宾与议程、按钮「提交申请」（`coverage: "closed_door"`）。报名结果/提醒/感谢**三种活动类型通用**，靠变量与分支文案区分，映射见下：

| 活动类型 | 邀请 | 报名结果 | 提醒 | 感谢 |
| --- | --- | --- | --- | --- |
| 公开活动 | `invite-general`（通用版） | 四态任选其一 | `reminder-24h` / `reminder-2h` | `thankyou` |
| 会员专享 | `invite-member`（会员徽标 + 身份校验 + 会员权益 + 会员通道报名） | 四态任选其一，成功版换 `{{seat_note}}` | 同上 | 同上 |
| 闭门会 | `invite-closed-door`（不展嘉宾与议程） | 四态任选其一 | 同上，另加 `{{access_note}}` | 同上 |

`invite-general` 仍保留会员专享的适用类型作为兜底（例如会员活动临时复用通用版），此时用 `{{member_note}}` 与 `{{event_type_label}}` 承载会员差异；正式对外发送会员专享活动请用 `invite-member`。

## 2. 目录结构

```
templates/           10 个 .html + 10 个 .txt 源模板，变量标记未替换
  manifest.json      唯一事实源：变体、主题行、预览文本、变量、触发事件、时机
  rendered/          渲染快照（变量已替换为虚构示例值），供截图与人工核对
scripts/
  render.mjs         用 manifest 的示例值填充变量标记，生成 rendered/
  check.mjs          校验脚本，70 条用例，即 npm test
  check-inline.mjs   独立复核：只读 templates/，不读 manifest、不 import 仓库脚本
  screenshot.mjs     CDP 驱动 headless Edge/Chrome，按 desktop / mobile 两种视口截图
  gen-docs.mjs       从 manifest 生成 docs/subjects.md 与 docs/variables.md
  audit-templates.mjs 静态安全审计：协议/主机白名单、空 href、禁内联事件与表单脚本
  ../config/allowed-hosts.example.json 主机白名单示例（部署时写 config/hosts.json 并用 EMAIL_HOST_POLICY_FILE 注入，该文件已 gitignore）
  ../.env.example      环境变量样例（EMAIL_HOST_POLICY_FILE / EMAIL_HOST_POLICY）
docs/
  subjects.md        主题行与预览文本表（含实测字数）
  variables.md       逐变体的变量清单、触发事件与发送时机
  email-headers.md   发送侧安全响应头（CSP / X-Frame-Options / nosniff / List-Unsubscribe）
  ics-attachment.md  .ics 附件字段说明与完整示例
  screenshots/       20 张 PNG（10 变体 × desktop/mobile）
  checks/            测试日志与 AC 状态表
examples/
  offline-selfcheck/ 可整目录拷走的离线自检包（templates/ 21 个文件逐字节副本 + run.mjs + README）
assets/
  checkin-qr-sample.png  示例签到二维码（虚构票号）
```

## 3. 运行与测试

需要 Node.js 20 以上。脚本只依赖 Node 内置模块，无第三方依赖，因此没有 `npm install` 步骤。

```bash
npm test             # 70 条校验用例，输出落 docs/checks/test.log
npm run verify       # 独立复核 templates/（等价 scripts/check-inline.mjs）
npm run audit        # 静态安全审计：协议/主机白名单、空 href、禁内联事件与表单脚本
cd examples/offline-selfcheck && node run.mjs   # 离线自检：只需 node，断网可跑
npm run render       # 重新生成 templates/rendered/
npm run screenshots  # 重新截图，需要本机有 Edge 或 Chrome
npm run gen-docs     # 重新生成 docs/subjects.md 与 docs/variables.md
npm run shot-index   # 重新生成 docs/checks/screenshot-index.log
npm run negative     # 反向对照：20 条篡改，要求逐条变红
npm run ac-states    # 重新生成 docs/checks/ac-states.log（从 logs 与 manifest 取值，不手填）
```

`examples/offline-selfcheck/` 可以整目录拷到任意位置、断网运行，只读该目录内的 `templates/`（10 份 `.html` + 10 份 `.txt` + `manifest.json` 共 21 个文件的逐字节副本）；副本与主目录的一致性由 `npm test` 的「离线自检包的 templates 副本与主目录逐字节相等（防漂移）」用例守着。

截图脚本默认按顺序查找 Edge 与 Chrome 的常见安装路径，也可用环境变量指定：

```bash
CLAWHUNT_BROWSER=/path/to/chrome npm run screenshots
```

## 4. 注入约定（务必遵守）

模板是静态资产，变量标记未替换。**必须经 `scripts/render.mjs` 注入**：

- 文本类变量走 `escapeHtml`：转义 `&` `<` `>` `"` `'` 五种字符，`{{member_org_name}}` 里写 `<img src=x onerror=alert(1)>` 只会变成可见文本。
- `_url` 结尾的变量（含 `checkin_qr_url`）走 `safeUrl`：只放行 `https://` 绝对地址，且先过四道形态检查——长度 ≤1024、无控制字符、**无 userinfo**（`https://events.example.com@evil.com/x` 这类主机欺骗直接抛错）、**路径无空段 `//`**；再按 `EMAIL_HOST_POLICY`/`EMAIL_HOST_POLICY_FILE` 注入的清单分流——`static` 精确全等、`parents` 允许其任意子域（边界必须是 `.`，`host.endsWith('.' + parent)`，因此 `events.example.com`、`2024.example.com`、`bjee.example.com` 直接可用，而 `example.com.evil.com`、`notexample.com` 这类后缀伪装不通过）、`ticketing` 为运营审批后追加的第三方票务/直播主机；`checkin_qr_url` 只认 `image_hosts`、`calendar_url` 只认 `calendar_hosts`，**两类都不继承 `static`/`parents`**，示例域的主机想当图片位也必须逐条登记。`javascript:` `data:` `vbscript:`、相对路径、控制字符仍然抛错。
- **未登记主机不破链路**：渲染期遇到不在白名单的主机时，输出一行结构化 `WARN unlisted-host variant=<id> field=<name> host=<host> action=fallback` 到 stderr，并把该链接回落到注入清单里的 `fallback_url`（带 `?ref=<variant>-<field>`），邮件照常发送、按钮始终有有效目标，**永远不产生空 href**；需要严格失败时传 `renderVariant(id, vars, { strictUrl: true })`。未登记主机在 `npm run audit` 阶段即 FAIL 并列出 host，问题在 CI 暴露而不是发送时才坏。仓库里的 `config/allowed-hosts.example.json` 只是示例（RFC 2606 保留域），真实域名在部署期注入。
- **白名单只从环境变量读，缺失即拒绝工作（fail-closed）**：`scripts/render.mjs` 与 `scripts/audit-templates.mjs` 只读 `EMAIL_HOST_POLICY`（内联 JSON）或 `EMAIL_HOST_POLICY_FILE`（文件路径）。两个都没注入、文件缺失、不是合法 JSON、缺 `static`/`parents`/`ticketing`/`image_hosts`/`calendar_hosts` 任一数组、主机名不合规、`fallback_url` 不是 https 绝对地址——任一情况都抛错 / 非 0 退出。**代码里没有任何内置默认域名，也不默认读仓库内配置文件**（`grep -n 'example\.com' scripts/render.mjs` 零命中）。示例清单只是示例；部署时写 `config/hosts.json` 后用 `EMAIL_HOST_POLICY_FILE` 注入（或直接内联 JSON），两条路径都由 `npm run negative` 的 neg-15（示例清单被删）与 neg-16（两个变量都摘掉）逐次验证。
- 缺变量直接抛错，不会静默留空或保留标记。

直接把原始变量拼进 HTML 会让模板具有 stored XSS 攻击面；`npm test` 有 25 条安全用例守这条线（见第 8 节证据）。

## 5. 邮件框架约定
- **table 布局**：全部使用 `role="presentation"` 的表格，不用 `div` 做栅格，Outlook 2016+（Windows）走 Word 渲染引擎时不会塌陷。
- **内联样式**：所有视觉属性写在 `style` 属性上；`<style>` 只保留移动端媒体查询与少量重置。Gmail 会剥离 `<head>` 里的部分选择器。
- **600px 固定宽**：容器 `width="600" max-width:600px`，视口不足时由媒体查询切到 100%。
- **移动端媒体查询**：`@media only screen and (max-width:600px)` 下容器全宽、左右内边距收到 18px、主按钮由 `inline-block` 改为整行通栏、标题降一档字号。
- **按钮**：Outlook 走 VML `v:roundrect`，其余客户端走 `<a>` 圆角背景，保证 Outlook 里也是实心圆角按钮而不是一条下划线链接。
- **预览文本**：隐藏 div 放在 `<body>` 第一个元素，用 `font-size:1px; line-height:1px; max-height:0; opacity:0` 隐藏，不用 `display:none`（Gmail 会因此丢弃预览文本）。
- **图片**：二维码图片位固定 168×168，带 `alt`，并设置 `display:block` 消除 Outlook 的行内间距。

## 6. 语气指南

写在 `templates/manifest.json` 的 `tone_guide` 字段，校验脚本会按此扫描：

1. 称「您」，不用「亲」「宝宝」等口语化称呼。
2. 一句话不超过 40 字，段落不超过 3 行。
3. 不使用「!!!」或连续感叹号，不使用「限时」「最后机会」「速抢」等催单话术。
4. 正文时间写作 `14:00`，日期写作 `2026-03-21（周六）`；主题行与预览文本不写具体日期时间，改用「明日开始」「即将开始」这类相对说法，具体时间只放在正文变量里。
5. 行动号召动词开头：立即报名 / 提交申请 / 加入日历 / 查看签到码 / 下载资料。
6. 拒绝类文案先给结论再给理由，不指责收件人，不解释他人情况。
7. 正文不出现价格、折扣与付款信息。

## 7. 对接点

模板本身不含业务逻辑，发送端需要提供三样东西：

1. **变量值**：按 `docs/variables.md` 的清单逐项填充，空值会导致变量标记原样发出。
2. **触发**：每个变体在 `manifest.json` 的 `trigger` 里写明「状态字段 → 目标值」与触发条件，统一写作 `{"event":"signup_state","to":"confirmed","condition":"…"}`；例如 `signup_state → confirmed` 时发 `result-confirmed`。十变体的 event→to 两两不同（`signup_state→invited`、`membership_upgraded→invited`、`access_mode→invite_only`、`signup_state→confirmed/waitlisted/pending_review/rejected`、`time_reached→T-24h/T-2h`、`event_status→ended`），会员专享版由会员等级升级事件触发，与通用版是两条独立发送链路。

| 变体 | 触发事件（字段 → 目标值） | 发送时机 |
| --- | --- | --- |
| `invite-general` | `signup_state → invited` | 名单确认后 T-14d 起分批发送 |
| `invite-member` | `membership_upgraded → invited` | 名单确认后 T-16d 起分批向会员发送 |
| `invite-closed-door` | `access_mode → invite_only` | 名单确认后 T-21d 起分批发送 |
| `result-confirmed` | `signup_state → confirmed` | 状态变更后 60 秒内发送 |
| `result-waitlist` | `signup_state → waitlisted` | 状态变更后 60 秒内发送 |
| `result-pending` | `signup_state → pending_review` | 提交成功后即时发送 |
| `result-rejected` | `signup_state → rejected` | 审核结论落库后 60 秒内发送 |
| `reminder-24h` | `time_reached → T-24h` | 活动开始前 24 小时（T-24h），按活动开始时间倒推，误差不超过 15 分钟 |
| `reminder-2h` | `time_reached → T-2h` | 活动开始前 2 小时（T-2h），误差不超过 10 分钟 |
| `thankyou` | `event_status → ended` | 活动结束后次日 10:00 发送 |
3. **附件**：`result-confirmed` 需附带 `.ics`，字段与坑位见 `docs/ics-attachment.md`。
4. **渲染**：变量必须经 `scripts/render.mjs` 注入（文本转义 + URL 白名单），不要自己拼字符串，见第 4 节。

## 8. 证据

- 校验用例：`docs/checks/test.log`（70 条，全 PASS）
- AC 状态对照：`docs/checks/ac-states.log`，由 `npm run ac-states` 从 manifest 与两份日志生成
- 截图：`docs/screenshots/`，10 个变体各 desktop（720px 视口）与 mobile（375px 视口）两张，共 20 张
- 静态安全审计：`npm run audit` 输出 `OK audit templates=10 hrefs=47 srcs=1 violations=0` + `hosts=[events.example.com] policy static=4 parents=example.com ticketing=0`（协议白名单 + 主机白名单 + 空 href + 禁内联事件/表单/脚本），已串进 `npm test`

会员专享与通用版的 5 处差异可直接 `grep` 核对：

| # | 差异 | 只在 `invite-member` 出现的字符串 | `invite-general` 里的对应形态 |
| --- | --- | --- | --- |
| 1 | 主题行 / 预览文本 | `会员专享｜示例产业沙龙（虚构）` | `邀请｜示例产业沙龙（虚构）` |
| 2 | 主按钮文案 | `会员通道报名`（VML 与 `<a>` 两处双写） | `立即报名` |
| 3 | 会员身份校验说明 | `报名需登录会员账号，非会员将提示升级。` | 无 |
| 4 | 会员权益区块 | `会员席位由会员企业权益覆盖`、`会员专享权益` | 无（通用版只讲活动本身） |
| 5 | 会员徽标与强调色 | `background:#fef3c7` 徽标 div、`color:#b45309` 强调色 | 无 |

`npm test` 的「AC2：会员专享为独立邀请变体，与通用版有 5 处可核差异」用例逐条断言上表，输出 `invites=3 member_variant=distinct(5 diffs) btn=会员通道报名`。

### 8.1 安全头放在哪里

HTML 里**不内置** `<meta http-equiv="Content-Security-Policy">`：Gmail、QQ 邮箱、Outlook.com 会剥离或忽略 meta 版 CSP，写上只是假防护。正确做法是由发送侧在 HTTP 响应头下发 CSP、`X-Frame-Options`、`X-Content-Type-Options`、`List-Unsubscribe`，取值与理由见 `docs/email-headers.md`；模板侧保留两道静态防线——渲染期 `safeUrl` 白名单（fail-closed），以及 `scripts/audit-templates.mjs` 对已生成静态 HTML 的独立审计。

## 9. 反向对照（证明校验不是空转）

`npm test` 全绿只能说明当前产物符合规则，不能说明校验本身有效。`scripts/run-negative.mjs` 会按
`docs/checks/neg-cases.json` 逐条对模板做定向篡改，每改一条就重跑全部用例，要求指定用例变红：

| # | 篡改 | 应当变红的用例 |
| --- | --- | --- |
| 1 | 删掉 `result-waitlist` 变体 | AC1：四态覆盖 |
| 2 | 闭门会邀请的主按钮改成「立即报名」 | AC2：按钮文案 |
| 3 | 删掉 `reminder-2h` 变体 | AC3：提醒两版齐全 |
| 4 | 把某条主题行加长到 33 字 | AC4：主题行不超过 25 字 |
| 5 | 清单里声明一个模板没用到的变量 | AC4：变量标记与清单双向对应 |
| 6 | 塞入真实手机号 `13800001234` | AC5：不含真实联系方式 |
| 7 | 摘掉通用版的会员覆盖（`applicable_event_types` 少了 member） | AC-整体：3 种活动类型都有邀请变体 |
| 8 | 把 `escapeHtml` 的 `<` 转义改回原样 | 安全：转义五字符 |
| 9 | 拆掉 `safeUrl` 的 https 闸门 | 安全：拒绝 `javascript:` / `data:` / 相对路径 / `http:` |
| 10 | 把 `result-pending` 的类型标注改回只写闭门会 | AC1：报名结果四态对三种类型均适用 |
| 11 | 把通用版的亮点从 3 条砍到 2 条 | AC2：通用版四要素齐备 |
| 12 | 把通用版的适用类型从三类砍回两类（去掉闭门会） | AC2：通用版覆盖全部三类活动 |
| 13 | 把 `isAllowedHost` 的子域边界从 `.` + parent 改成裸 `endsWith(p)`（`notexample.com` 会被当成子域放行） | 安全：isAllowedHost 三分支 |
| 14 | 把未登记主机的回落改成返回空串（按钮变成空 href） | 安全：未登记主机的链接回落到 fallback |
| 15 | 把副本里的 `config/allowed-hosts.example.json` 删掉 | 安全：白名单只从环境变量读 |
| 16 | 把副本的 `EMAIL_HOST_POLICY` 与 `EMAIL_HOST_POLICY_FILE` 都摘掉 | 安全：白名单只从环境变量读 |
| 17 | 关掉 `safeUrl` 的 userinfo 检查（`https://good@evil/x` 不再被拦） | 安全：safeUrl 拒绝 userinfo |
| 18 | 关掉 `safeUrl` 的路径空段 `//` 检查 | 安全：safeUrl 拒绝空段 // |
| 19 | 去掉 `safeUrl` 的 1024 字符上限 | 安全：safeUrl 拒绝超长 URL |
| 20 | 让图片位借道通用清单（去掉 `image_hosts` 专用校验） | 安全：二维码只认 image_hosts |

实测输出见 `docs/checks/negative.log`：20 条全部按预期变红（`red=20 unexpected_green=0`）。第 8、9、13、14 条改的不是清单而是副本里的 `render.mjs` 实现（第 13 条让后缀伪装主机被放行，第 14 条让按钮出现空 href），第 15 条直接把副本里的 `config/allowed-hosts.example.json` 删掉、第 16 条把副本的两个环境变量都摘掉，都要求 `render.mjs` 与 `audit-templates.mjs` 双双非 0 退出并打印 `fail-closed`；第 17–20 条逐条拆掉 `safeUrl` 的 userinfo / 空段路径 / 长度上限 / `image_hosts` 专用校验，对应用例立刻变红并打印实际被放行的 URL，第 10 条改的是类型标注，第 11 条删掉的是通用版的 `highlight_3`，第 12 条把通用版适用类型砍回两类，证明用例盯的是真实注入层、实际管控口径与要素完整性，不是清单字段的自说自话。脚本退出码 0 表示「全部按预期变红」，任一条没变红才会返回 1 —— 被篡改的那次 `npm test` 本身退出码是 1，这才是它变红的证据。

## 10. 截图索引

`docs/checks/screenshot-index.log` 由 `npm run shot-index`（`scripts/shot-index.mjs`）读取 PNG 头生成，记录每张图的真实像素尺寸、字节数与画面要点，避免尺寸靠记忆。
