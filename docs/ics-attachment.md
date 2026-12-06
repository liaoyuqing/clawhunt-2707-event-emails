# .ics 日历附件字段说明

报名成功邮件（`result-confirmed`）除正文里的「加入日历」按钮外，还随信附带一份 iCalendar（.ics）附件。附件用于把活动直接写入收件人的 Outlook、QQ 邮箱日历或 Google 日历，无需打开网页。

## 1. 附件投递字段

| 字段 | 取值 | 说明 |
| --- | --- | --- |
| 文件名 | `{{ics_filename}}` | 纯 ASCII，形如 `example-salon-20260321.ics`。中文文件名在 Outlook 2016 与部分 QQ 邮箱客户端会乱码，因此不用中文。 |
| MIME 类型 | `text/calendar; charset=utf-8; method=REQUEST` | `method=REQUEST` 让客户端把它识别为「会议邀请」而不是普通日历文件，Outlook 才会显示接受/拒绝按钮。 |
| Content-Disposition | `attachment; filename="{{ics_filename}}"` | 用 `attachment` 而非 `inline`，避免 Gmail 直接把内容内联展示成一段乱码文本。 |
| Content-Transfer-Encoding | `base64` | 中文 SUMMARY 与 LOCATION 直接写 8bit 会破坏部分老客户端的行长度限制。 |
| 正文副本 | 见 `templates/result-confirmed.html` 的「日历附件字段」区块 | 邮件正文用表格列出文件名、类型、UID、SEQUENCE 四项，方便无法打开附件的收件人核对。 |

## 2. VEVENT 必填字段

| 字段 | 取值示例 | 为什么必须有 |
| --- | --- | --- |
| `BEGIN:VCALENDAR` / `END:VCALENDAR` | — | 顶层容器，缺失时客户端直接忽略附件 |
| `VERSION` | `2.0` | iCalendar 2.0 是 RFC 5545 现行版本 |
| `PRODID` | `-//Example Member Space//Event Mailer//CN` | 生成工具标识，客户端据此排查兼容问题 |
| `CALSCALE` | `GREGORIAN` | 显式声明公历，避免客户端按本地历法解析 |
| `METHOD` | `REQUEST` | 与 MIME 头的 method 一致；`PUBLISH` 不会触发 Outlook 的参会回复 |
| `BEGIN:VEVENT` / `END:VEVENT` | — | 单个日程事件 |
| `UID` | `{{ics_uid}}` | 事件唯一标识。同一活动必须固定不变，否则每次提醒都会新建一条日历，而不是更新原事件 |
| `SEQUENCE` | `{{ics_sequence}}` | 事件修订号。活动改时间或换场地时递增，客户端据此覆盖旧条目而不是并排显示两条 |
| `DTSTAMP` | `20260301T020000Z` | 生成本次 .ics 的 UTC 时间，必填 |
| `DTSTART` / `DTEND` | `DTSTART;TZID=Asia/Shanghai:20260321T140000` | 带 TZID 写本地时间，避免跨时区收件人看到偏移 8 小时的时间 |
| `SUMMARY` | `示例产业沙龙（虚构）` | 日历条目标题 |
| `LOCATION` | `示例会客厅 A 厅，示例路 1 号 3 层` | 场地与地址，虚构示例值 |
| `DESCRIPTION` | 活动简介 + 票号 + 报名页链接 | 用 `\n` 转义换行，不要写入真实手机号 |
| `STATUS` | `CONFIRMED` | 已确认；`TENTATIVE` 会让客户端显示为待定 |
| `ORGANIZER` | `mailto:` + 平台配置的发件地址 | 参会回复会回到该地址；模板内不写死真实邮箱，由发送平台注入 |
| `ATTENDEE` | `mailto:` + 收件人地址 | 可选。写入后收件人可在日历里直接回复出席状态 |

## 3. 完整示例

```
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Example Member Space//Event Mailer//CN
CALSCALE:GREGORIAN
METHOD:REQUEST
BEGIN:VEVENT
UID:salon-20260321-0000@example.com
SEQUENCE:0
DTSTAMP:20260301T020000Z
DTSTART;TZID=Asia/Shanghai:20260321T140000
DTEND;TZID=Asia/Shanghai:20260321T170000
SUMMARY:示例产业沙龙（虚构）
LOCATION:示例会客厅 A 厅\, 示例路 1 号 3 层
DESCRIPTION:签到 13:30 开放\n票号 EX-0321-042\n报名页 https://example.com/signup/0000
STATUS:CONFIRMED
ORGANIZER;CN=示例会员空间活动组:mailto:events@example.com
END:VEVENT
END:VCALENDAR
```

## 4. 实现注意

1. **行折叠**：RFC 5545 规定每行不超过 75 字节，超出部分用 `CRLF + 空格` 续行。中文按 UTF-8 每字 3 字节，`DESCRIPTION` 很容易超限，发送端必须折叠。
2. **换行符**：文件内一律用 `CRLF`，不是 `LF`；用 `LF` 时 Outlook 会把整份文件当成一行，表现为「附件无法打开」。
3. **时间与时区**：优先用 `TZID=Asia/Shanghai` 而不是 `Z` 后缀的 UTC 时间。用 UTC 时收件人若把日历时区设成别的地区，显示时间仍正确，但活动提醒的「当地时间」会误导。
4. **UID 稳定性**：UID 建议用 `活动 slug + 日期 + 报名编号 + 域名`，与数据库里的报名主键解耦；同一活动所有收件人共用同一 UID 是允许的，客户端按收件人分别保存。
5. **SEQUENCE 时机**：仅当时间、地点、标题变化时 +1，不要因为文案微调就递增，否则收件人的日历会反复闪「活动已更新」。
6. **取消**：活动取消时用同一 UID 发 `METHOD:CANCEL` 且 `SEQUENCE` 递增的 .ics，客户端才会移除条目；只发一封说明邮件不会清掉日历。
7. **附件体积**：单个 .ics 通常在 1 KB 以内，远小于 QQ 邮箱与 Gmail 的 25 MB 限制，无需压缩。
