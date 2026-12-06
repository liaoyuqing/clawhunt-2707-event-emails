# 主题行与预览文本表

全部主题行 ≤ 25 字、预览文本（preheader）≤ 40 字，字符数按 Unicode 码点计（含标点），由 `scripts/check.mjs` 实测输出。

| # | 变体 | 类别 | 适用活动类型 | 主题行 | 字数 | 预览文本 | 字数 | 主按钮 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | invite-public | ① 活动邀请 | public | 邀请｜示例产业沙龙（虚构）3 月 21 日 | 21 | 3 月 21 日 14:00，示例会客厅 A 厅，3 位嘉宾与 3 个议题。 | 38 | 立即报名 |
| 2 | invite-member | ① 活动邀请 | member | 会员专享｜示例产业沙龙（虚构） | 15 | 会员席位提前 48 小时开放，登录会员账号即可锁定。 | 26 | 立即报名 |
| 3 | invite-closed-door | ① 活动邀请 | closed_door | 闭门会邀请｜示例产业沙龙（虚构） | 16 | 限邀约制，需提交申请，审核通过后告知地点。 | 21 | 提交申请 |
| 4 | result-confirmed | ② 报名结果 | public / member / closed_door | 报名成功｜示例产业沙龙（虚构） | 15 | 签到二维码已生成，可加入日历。 | 15 | 加入日历 |
| 5 | result-waitlist | ② 报名结果 | public / member / closed_door | 已进入候补｜示例产业沙龙（虚构） | 16 | 您的候补序号为 7，有空位会第一时间通知。 | 21 | 确认继续候补 |
| 6 | result-pending | ② 报名结果 | closed_door | 申请已提交｜示例产业沙龙（虚构） | 16 | 我们会在 2 个工作日内告知审核结果。 | 19 | 查看申请状态 |
| 7 | result-rejected | ② 报名结果 | closed_door / member | 关于您的申请｜示例产业沙龙（虚构） | 17 | 本次席位已满，另一场活动仍可报名。 | 17 | 浏览其他活动 |
| 8 | reminder-24h | ③ 开始前提醒 | public / member / closed_door | 明日 14:00 开始｜示例产业沙龙（虚构） | 22 | 签到 13:30 开放，附交通与入场须知。 | 21 | 查看签到码 |
| 9 | reminder-2h | ③ 开始前提醒 | public / member / closed_door | 2 小时后开始｜示例产业沙龙（虚构） | 18 | 会场已就绪，出示二维码即可签到。 | 16 | 查看签到码 |
| 10 | thankyou | ④ 会后感谢 | public / member / closed_door | 感谢出席｜示例产业沙龙（虚构） | 15 | 资料已上传，1 分钟问卷帮我们做得更好。 | 20 | 下载资料 |

> 预览文本写在正文最前的隐藏 div 中，桌面阅读窗格与移动端通知栏都会显示。
> 隐藏方式为 font-size:1px / line-height:1px / max-height:0 / opacity:0，不用 display:none —— 后者会让 Gmail 连预览文本一起丢弃。
