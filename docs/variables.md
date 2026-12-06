# 变量与触发事件说明

本文件由 `scripts/gen-docs.mjs` 从 `templates/manifest.json` 生成，与模板变量标记、校验脚本同源，不手工维护。

> **强制注入约定**：模板是静态资产，变量标记未替换，必须经 `scripts/render.mjs` 注入。文本类变量走 `escapeHtml`（转义 & < > 双引号 单引号），`_url` 类变量走 `safeUrl`（只放行 https 绝对地址，主机按 `EMAIL_HOST_POLICY(_FILE)` 注入的清单三级判定：static 精确全等、parents 允许其任意子域但边界必须是点（故 2024.example.com 可用而 example.com.evil.com 不通过）、ticketing 为运营审批后追加的第三方票务主机；checkin_qr_url 只认 image_hosts、calendar_url 只认 calendar_hosts，两类都不继承 static/parents；另有四道形态检查：长度 ≤1024、无控制字符、无 userinfo、路径无空段 //；其余协议与未登记主机抛错）。

> **未登记主机不破链路**：渲染期遇到白名单外的主机不丢弃链接，改为输出一行 `WARN unlisted-host variant=<id> field=<name> host=<host> action=fallback` 并把该链接回落到配置里的 `fallback_url`（携带 ?ref=）——邮件照发、按钮始终有有效目标，永远不产生空 href；严格模式可用 `renderVariant(id, vars, { strictUrl: true })`。这类主机在 `npm run audit` 的静态审计阶段即 FAIL 并列出 host。

> **白名单只从环境变量读（fail-closed）**：`scripts/render.mjs` 与 `scripts/audit-templates.mjs` 只读 `EMAIL_HOST_POLICY`（内联 JSON）或 `EMAIL_HOST_POLICY_FILE`（文件路径），代码里没有任何内置默认域名、也不默认读仓库内的配置文件（`config/allowed-hosts.example.json` 只是示例，部署时由入口脚本或部署环境注入）。两个变量都没注入、文件缺失、不是合法 JSON、缺 static/parents/ticketing/image_hosts/calendar_hosts 任一数组、主机名不合规、fallback_url 非 https —— 任一情况 `scripts/render.mjs` 与 `scripts/audit-templates.mjs` 都直接抛错 / 非 0 退出，**不存在内置默认白名单**；由反向对照 neg-15（示例清单被删）与 neg-16（两个环境变量都摘掉）逐次验证。

> 直接把原始变量拼进 HTML 会让模板具备 stored XSS 攻击面：`{{member_org_name}}` 里一个 `<img src=x onerror=...>` 就能在收件人客户端执行。`npm test` 的对抗用例（HTTPS 协议、后缀欺骗主机、未登记主机回落、空 href、isAllowedHost 三分支、userinfo 欺骗、路径空段、超长 URL、二维码借道通用清单）就是在守住这条线。

约定：变量标记统一写作 `{{snake_case}}`；发送端必须为每个变量提供非空值，缺值会抛错而不是静默留空。

## 汇总

| 变体 | 类别 | 主题行 | 变量数 | 触发事件 | 发送时机 |
| --- | --- | --- | --- | --- | --- |
| invite-general | ① 活动邀请 | 邀请｜示例产业沙龙（虚构） | 18 | `signup_state → invited` | 名单确认后 T-14d 起分批发送；活动开始前 7 天对未报名者补发 1 次，同一活动对同一收件人最多 2 封 |
| invite-member | ① 活动邀请 | 会员专享｜示例产业沙龙（虚构） | 18 | `membership_upgraded → invited` | 名单确认后 T-16d 起分批向会员发送；优先窗口结束前 24 小时对未报名会员补发 1 次，同一活动对同一收件人最多 2 封 |
| invite-closed-door | ① 活动邀请 | 闭门会邀请｜示例产业沙龙（虚构） | 12 | `access_mode → invite_only` | 名单确认后 T-21d 起分批发送；申请截止后不再补发，仅对已提交申请者在审核前 1 天提醒 |
| result-confirmed | ② 报名结果 | 报名成功｜示例产业沙龙（虚构） | 16 | `signup_state → confirmed` | 状态变更后 60 秒内发送；同一报名同一状态只发一次，重发需人工触发 |
| result-waitlist | ② 报名结果 | 已进入候补｜示例产业沙龙（虚构） | 12 | `signup_state → waitlisted` | 状态变更后 60 秒内发送；候补转为 confirmed 或 expired 时另发对应结果邮件，不重复发送本模板 |
| result-pending | ② 报名结果 | 申请已提交｜示例产业沙龙（虚构） | 12 | `signup_state → pending_review` | 提交成功后即时发送；审核结果出来时另发 confirmed 或 rejected 模板 |
| result-rejected | ② 报名结果 | 关于您的申请｜示例产业沙龙（虚构） | 13 | `signup_state → rejected` | 审核结论落库后 60 秒内发送；同一报名只发一次，不重复触达 |
| reminder-24h | ③ 开始前提醒 | 明日开始｜示例产业沙龙（虚构） | 14 | `time_reached → T-24h` | 活动开始前 24 小时（T-24h），按活动开始时间倒推，误差不超过 15 分钟 |
| reminder-2h | ③ 开始前提醒 | 即将开始｜示例产业沙龙（虚构） | 14 | `time_reached → T-2h` | 活动开始前 2 小时（T-2h），误差不超过 10 分钟；未签到时不再补发 |
| thankyou | ④ 会后感谢 | 感谢出席｜示例产业沙龙（虚构） | 17 | `event_status → ended` | 活动结束后次日 10:00 发送；未签到者不发，改走「未能到场」单独流程 |

## invite-general — 活动邀请 · 通用版（覆盖公开 / 会员专享 / 闭门会三类，会员专享另有独立变体）

- 类别：① 活动邀请
- 主题行：邀请｜示例产业沙龙（虚构）（13 字）
- 预览文本：时间地点、3 条看点与嘉宾称呼见正文，报名入口在下方。（27 字）
- 主按钮：立即报名
- 触发事件：`signup_state → invited`
- 触发条件：活动运营方确认名单后 invitation.status 变为 issued（活动发布后由运营批量触发，或报名页「邀请同事」触达单条）
- 发送时机：名单确认后 T-14d 起分批发送；活动开始前 7 天对未报名者补发 1 次，同一活动对同一收件人最多 2 封
- 适用活动类型：三种活动类型通用

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{recipient_name}}` | 林示例 | 收件人称呼，取会员档案或报名留存的姓名 |
| `{{event_type_label}}` | 公开活动 | 活动类型标签，公开活动填「公开活动」，会员专享填「会员专享」 |
| `{{member_note}}` | 会员专享场次需登录会员账号报名，可为同事实名报名。 | 会员专享差异说明；公开活动传空字符串则整行隐藏 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{event_series}}` | 示例产业沙龙系列（虚构） | 系列活动名，用于副标题 |
| `{{event_datetime}}` | 2026-03-21（周六）14:00-17:00 | 活动时间，含日期、星期与起止时间 |
| `{{event_venue}}` | 示例会客厅 A 厅 | 场地名称 |
| `{{event_address}}` | 示例路 1 号 3 层（虚构地址） | 场地地址，虚构 |
| `{{highlight_1}}` | 上下游企业面对面交流 | 亮点第 1 条，建议 18 字以内 |
| `{{highlight_2}}` | 3 个真实需求现场对接 | 亮点第 2 条，建议 18 字以内 |
| `{{highlight_3}}` | 茶歇与自由洽谈 40 分钟 | 亮点第 3 条，建议 18 字以内 |
| `{{guest_honorific}}` | 王工 | 嘉宾称呼（仅显示称呼，不显示机构全称与职务） |
| `{{seat_note}}` | 限 60 席，额满即止。 | 名额说明 |
| `{{signup_url}}` | https://events.example.com/signup/0000 | 报名页地址，带活动与渠道参数 |
| `{{contact_note}}` | 如需协助，请回复本邮件。 | 联系说明，不写真实电话与邮箱 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址，由发送平台生成 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址，由发送平台生成 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称，虚构 |

## invite-member — 活动邀请 · 会员专享版（独立变体：会员徽标 + 会员身份校验 + 会员权益区块 + 会员通道报名）

- 类别：① 活动邀请
- 主题行：会员专享｜示例产业沙龙（虚构）（15 字）
- 预览文本：会员席位提前 48 小时开放，登录会员账号即可锁定。（26 字）
- 主按钮：会员通道报名
- 触发事件：`membership_upgraded → invited`
- 触发条件：会员等级由 free 升为 paid 或续费成功后 membership.status 变为 active，且该会员在名录内（member_eligible=true）、登录态与企业归属校验通过
- 发送时机：名单确认后 T-16d 起分批向会员发送；优先窗口结束前 24 小时对未报名会员补发 1 次，同一活动对同一收件人最多 2 封
- 适用活动类型：member

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{member_org_name}}` | 示例科技有限公司（虚构） | 会员企业名称，用作称呼 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{event_type_label}}` | 会员专享 | 活动类型标签 |
| `{{member_tier_label}}` | 金卡会员 | 会员层级标签 |
| `{{event_datetime}}` | 2026-03-21（周六）14:00-17:00 | 活动时间 |
| `{{event_venue}}` | 示例会客厅 A 厅 | 场地名称，虚构 |
| `{{event_address}}` | 示例路 88 号 3 层（虚构） | 场地地址，虚构 |
| `{{member_seat_note}}` | 会员企业每场 2 席，可转让给同企业同事。 | 会员席位规则 |
| `{{member_priority_note}}` | 本次席位仅对会员企业开放，公开报名开启前 48 小时内保持锁定。 | 会员优先说明 |
| `{{benefit_1}}` | 报名即得全年活动回放库权限 | 会员权益一 |
| `{{benefit_2}}` | 现场设会员专属洽谈区 | 会员权益二 |
| `{{benefit_3}}` | 可携 1 位同企业同事同行 | 会员权益三 |
| `{{member_priority_window}}` | 2026-03-05 10:00 至 2026-03-07 10:00 | 优先报名窗口 |
| `{{member_signup_url}}` | https://events.example.com/member-signup/0000 | 会员报名地址（需登录态） |
| `{{contact_note}}` | 如需协助，请回复本邮件。 | 联系说明 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址 |

## invite-closed-door — 活动邀请 · 闭门会版（不展示嘉宾与议程，按钮为提交申请）

- 类别：① 活动邀请
- 主题行：闭门会邀请｜示例产业沙龙（虚构）（16 字）
- 预览文本：限邀约制，需提交申请，审核通过后告知地点。（21 字）
- 主按钮：提交申请
- 触发事件：`access_mode → invite_only`
- 触发条件：活动名单确认后 invitation.access_mode 由 public 或 member_only 切换为 invite_only，且已为该收件人建立邀请记录
- 发送时机：名单确认后 T-21d 起分批发送；申请截止后不再补发，仅对已提交申请者在审核前 1 天提醒
- 适用活动类型：closed_door

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{recipient_name}}` | 林示例 | 收件人称呼 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{seat_note}}` | 本场限 20 席，同一企业最多 2 位。 | 席位与人数限制说明 |
| `{{audience_note}}` | 面向会员企业负责人及业务一号位。 | 参会范围说明，不披露具体名单 |
| `{{location_disclosure_note}}` | 会场位于市中心，审核通过后随确认函告知。 | 地点披露策略说明，不写具体地址 |
| `{{application_deadline}}` | 2026-03-14 18:00 | 申请截止时间 |
| `{{review_window}}` | 2 个工作日内 | 审核时长 |
| `{{application_url}}` | https://events.example.com/apply/0000 | 申请表单地址 |
| `{{contact_note}}` | 如需协助，请回复本邮件。 | 联系说明 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称 |

## result-confirmed — 报名结果 · 报名成功（含签到二维码图片位与 .ics 附件字段说明）

- 类别：② 报名结果
- 主题行：报名成功｜示例产业沙龙（虚构）（15 字）
- 预览文本：签到二维码已生成，可加入日历。（15 字）
- 主按钮：加入日历
- 触发事件：`signup_state → confirmed`
- 触发条件：signup_state 由 pending 或 waitlisted 变为 confirmed
- 发送时机：状态变更后 60 秒内发送；同一报名同一状态只发一次，重发需人工触发
- 适用活动类型：三种活动类型通用

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{recipient_name}}` | 林示例 | 收件人称呼 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{event_datetime}}` | 2026-03-21（周六）14:00-17:00 | 活动时间 |
| `{{event_venue}}` | 示例会客厅 A 厅 | 场地名称 |
| `{{event_address}}` | 示例路 1 号 3 层（虚构地址） | 场地地址 |
| `{{ticket_no}}` | EX-0321-042 | 签到票号，与签到系统一致 |
| `{{checkin_qr_url}}` | https://events.example.com/qr/EX-0321-042.png | 签到二维码图片地址，1:1 方形，建议 480×480 以上 |
| `{{checkin_note}}` | 开场前 30 分钟开放签到，出示二维码即可。 | 签到须知 |
| `{{calendar_url}}` | https://events.example.com/cal/0000.ics | 在线加入日历链接，与会话内 .ics 附件同源 |
| `{{ics_filename}}` | example-salon-20260321.ics | .ics 附件文件名（ASCII，避免客户端乱码） |
| `{{ics_uid}}` | salon-20260321-0000@example.com | VEVENT 的 UID，同一活动固定不变 |
| `{{ics_sequence}}` | 0 | VEVENT 的 SEQUENCE，活动信息变更时递增 |
| `{{contact_note}}` | 如需协助，请回复本邮件。 | 联系说明 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称 |

## result-waitlist — 报名结果 · 进入候补（显示候补序号）

- 类别：② 报名结果
- 主题行：已进入候补｜示例产业沙龙（虚构）（16 字）
- 预览文本：您的候补序号为 7，有空位会第一时间通知。（21 字）
- 主按钮：确认继续候补
- 触发事件：`signup_state → waitlisted`
- 触发条件：signup_state 由 pending 变为 waitlisted（名额已满时写入 waitlist_no）
- 发送时机：状态变更后 60 秒内发送；候补转为 confirmed 或 expired 时另发对应结果邮件，不重复发送本模板
- 适用活动类型：三种活动类型通用

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{recipient_name}}` | 林示例 | 收件人称呼 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{event_datetime}}` | 2026-03-21（周六）14:00-17:00 | 活动时间 |
| `{{waitlist_no}}` | 7 | 候补序号，从 1 开始的正整数，按提交时间排序 |
| `{{queue_note}}` | 如有席位释放，将按候补序号依次通知。 | 候补规则说明 |
| `{{notice_window}}` | 活动前 48 小时 | 最晚通知时间点 |
| `{{confirm_deadline}}` | 收到通知后 12 小时内 | 候补转正后的确认时限 |
| `{{status_url}}` | https://events.example.com/status/0000 | 报名状态查询地址 |
| `{{contact_note}}` | 如需协助，请回复本邮件。 | 联系说明 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称 |

## result-pending — 报名结果 · 申请已提交待审核

- 类别：② 报名结果
- 主题行：申请已提交｜示例产业沙龙（虚构）（16 字）
- 预览文本：我们会在 2 个工作日内告知审核结果。（19 字）
- 主按钮：查看申请状态
- 触发事件：`signup_state → pending_review`
- 触发条件：signup_state 由 draft 变为 pending_review（提交报名后进入待审核状态，三种活动类型通用；公开与会员活动仅在开启人工审核时出现）
- 发送时机：提交成功后即时发送；审核结果出来时另发 confirmed 或 rejected 模板
- 适用活动类型：三种活动类型通用

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{recipient_name}}` | 林示例 | 收件人称呼 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{event_datetime}}` | 2026-03-21（周六）14:00-17:00 | 活动时间 |
| `{{application_no}}` | AP-0321-018 | 申请单号，与后台一致 |
| `{{review_window}}` | 2 个工作日内 | 审核时长 |
| `{{expected_result_date}}` | 2026-03-16 前 | 预计出结果日期 |
| `{{materials_note}}` | 如资料不全，我们会通过本邮件联系您补充。 | 补充材料说明 |
| `{{status_url}}` | https://events.example.com/status/0000 | 申请状态查询地址 |
| `{{contact_note}}` | 如需协助，请回复本邮件。 | 联系说明 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称 |

## result-rejected — 报名结果 · 审核未通过（语气得体 + 其他活动推荐位）

- 类别：② 报名结果
- 主题行：关于您的申请｜示例产业沙龙（虚构）（17 字）
- 预览文本：本次席位已满，另一场活动仍可报名。（17 字）
- 主按钮：浏览其他活动
- 触发事件：`signup_state → rejected`
- 触发条件：signup_state 由 submitted 或 pending_review 变为 rejected（人工审核未通过或名额不足，三种活动类型通用）
- 发送时机：审核结论落库后 60 秒内发送；同一报名只发一次，不重复触达
- 适用活动类型：三种活动类型通用

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{recipient_name}}` | 林示例 | 收件人称呼 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{event_datetime}}` | 2026-03-21（周六）14:00-17:00 | 活动时间 |
| `{{decision_note}}` | 本场席位已满，未能为您安排。 | 结论说明，先给结论，不指责收件人 |
| `{{recommend_event_name}}` | 示例供应链对接会（虚构） | 推荐活动名称 |
| `{{recommend_event_date}}` | 2026-04-11 14:00 | 推荐活动时间 |
| `{{recommend_event_note}}` | 同为主题对接，尚有余位。 | 推荐理由，一句话 |
| `{{recommend_url}}` | https://events.example.com/events/0001 | 推荐活动报名地址 |
| `{{status_url}}` | https://events.example.com/status/0000 | 申请状态查询地址 |
| `{{contact_note}}` | 如需协助，请回复本邮件。 | 联系说明 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称 |

## reminder-24h — 开始前提醒 · 24 小时版（含交通与签到须知）

- 类别：③ 开始前提醒
- 主题行：明日开始｜示例产业沙龙（虚构）（15 字）
- 预览文本：签到开放时间与交通须知见正文，二维码在下方。（22 字）
- 主按钮：查看签到码
- 触发事件：`time_reached → T-24h`
- 触发条件：signup_state 为 confirmed 且距 event_start 恰好 24 小时（定时任务每小时扫描一次）
- 发送时机：活动开始前 24 小时（T-24h），按活动开始时间倒推，误差不超过 15 分钟
- 适用活动类型：三种活动类型通用

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{recipient_name}}` | 林示例 | 收件人称呼 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{event_datetime}}` | 2026-03-21（周六）14:00-17:00 | 活动时间 |
| `{{event_venue}}` | 示例会客厅 A 厅 | 场地名称 |
| `{{event_address}}` | 示例路 1 号 3 层（虚构地址） | 场地地址 |
| `{{checkin_open_time}}` | 13:30 | 签到开放时间 |
| `{{checkin_note}}` | 出示签到二维码与本人证件即可入场。 | 签到须知 |
| `{{transport_note}}` | 地铁 2 号线示例站 B 口步行 6 分钟；楼下车位有限，建议绿色出行。 | 交通须知，虚构站点 |
| `{{ticket_no}}` | EX-0321-042 | 签到票号 |
| `{{checkin_qr_url}}` | https://events.example.com/qr/EX-0321-042.png | 签到二维码图片地址 |
| `{{contact_note}}` | 如需协助，请回复本邮件。 | 联系说明 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称 |

## reminder-2h — 开始前提醒 · 2 小时版（临场须知）

- 类别：③ 开始前提醒
- 主题行：即将开始｜示例产业沙龙（虚构）（15 字）
- 预览文本：会场已就绪，到场出示二维码即可签到。（18 字）
- 主按钮：查看签到码
- 触发事件：`time_reached → T-2h`
- 触发条件：signup_state 为 confirmed 且距 event_start 恰好 2 小时（定时任务每 15 分钟扫描一次）
- 发送时机：活动开始前 2 小时（T-2h），误差不超过 10 分钟；未签到时不再补发
- 适用活动类型：三种活动类型通用

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{recipient_name}}` | 林示例 | 收件人称呼 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{event_datetime}}` | 2026-03-21（周六）14:00-17:00 | 活动时间 |
| `{{event_venue}}` | 示例会客厅 A 厅 | 场地名称 |
| `{{arrival_note}}` | 签到口在一层大堂右侧，电梯直达 3 层。 | 到场指引 |
| `{{transport_note}}` | 地铁 2 号线会展中心站 B 口出，步行 5 分钟；自驾从西侧入口进地下车库。 | 交通提示 |
| `{{checkin_note}}` | 出示签到二维码，30 秒完成签到。 | 签到须知 |
| `{{seat_note}}` | 座位不设编号，先到先坐。 | 座位说明 |
| `{{ticket_no}}` | EX-0321-042 | 签到票号 |
| `{{checkin_qr_url}}` | https://events.example.com/qr/EX-0321-042.png | 签到二维码图片地址 |
| `{{contact_note}}` | 如需协助，请回复本邮件。 | 联系说明 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称 |

## thankyou — 会后感谢（资料下载 + 满意度问卷 + 下次活动预告）

- 类别：④ 会后感谢
- 主题行：感谢出席｜示例产业沙龙（虚构）（15 字）
- 预览文本：资料已上传，1 分钟问卷帮我们做得更好。（20 字）
- 主按钮：下载资料
- 触发事件：`event_status → ended`
- 触发条件：event.status 变为 ended 且该收件人的 attendance 为 checked_in
- 发送时机：活动结束后次日 10:00 发送；未签到者不发，改走「未能到场」单独流程
- 适用活动类型：三种活动类型通用

| 变量 | 示例值（虚构） | 说明 |
| --- | --- | --- |
| `{{recipient_name}}` | 林示例 | 收件人称呼 |
| `{{event_name}}` | 示例产业沙龙（虚构） | 活动名称 |
| `{{event_date}}` | 2026-03-21（周六） | 活动日期 |
| `{{attendance_note}}` | 您全程参与了本场活动，感谢您的投入。 | 出席情况说明 |
| `{{materials_url}}` | https://events.example.com/mat/0000 | 资料打包下载地址，含有效期 |
| `{{slides_url}}` | https://events.example.com/mat/0000/slides | 演讲材料地址 |
| `{{video_url}}` | https://events.example.com/mat/0000/video | 回放视频地址 |
| `{{materials_expire_note}}` | 链接 30 天内有效，过期可回复本邮件索取。 | 下载有效期说明 |
| `{{survey_url}}` | https://events.example.com/s/0000 | 满意度问卷地址，约 1 分钟 |
| `{{survey_deadline}}` | 2026-03-28 | 问卷截止日期 |
| `{{next_event_name}}` | 示例供应链对接会（虚构） | 下次活动名称 |
| `{{next_event_date}}` | 2026-04-11 14:00 | 下次活动时间 |
| `{{next_event_note}}` | 同为主题对接，已开放报名。 | 预告说明 |
| `{{next_event_url}}` | https://events.example.com/events/0001 | 下次活动报名地址 |
| `{{unsubscribe_url}}` | https://events.example.com/u/0000 | 退订地址 |
| `{{preferences_url}}` | https://events.example.com/p/0000 | 订阅偏好地址 |
| `{{org_name}}` | 示例会员空间（虚构） | 发件方名称 |
