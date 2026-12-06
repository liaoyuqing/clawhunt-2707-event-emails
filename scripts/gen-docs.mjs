// 从 manifest 生成主题行表与变量说明，保证文档与模板不会漂移
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const m = JSON.parse(readFileSync(join(ROOT, 'templates', 'manifest.json'), 'utf8'));
const len = (s) => [...s].length;
const BT = String.fromCharCode(96);
const catLabel = { invitation: '① 活动邀请', result: '② 报名结果', reminder: '③ 开始前提醒', thankyou: '④ 会后感谢' };
const allTypes = ['public', 'member', 'closed_door'];
// 适用活动类型的展示口径：三种类型全适当时写「三种活动类型通用」，
// 避免读者把「result-pending 出现在实例里」误读成「该状态只属于某一种活动」。
const typeLabel = (v) => (allTypes.every((k) => v.applicable_event_types.includes(k)) && v.applicable_event_types.length === allTypes.length
  ? '三种活动类型通用'
  : v.applicable_event_types.join(' / '));

// ---------- 主题行与预览文本表 ----------
let subjects = '# 主题行与预览文本表' + String.fromCharCode(10) + String.fromCharCode(10);
subjects += '全部主题行 ≤ 25 字、预览文本（preheader）≤ 40 字，字符数按 Unicode 码点计（含标点），由 ' + BT + 'scripts/check.mjs' + BT + ' 实测输出。' + String.fromCharCode(10) + String.fromCharCode(10);
subjects += '| # | 变体 | 类别 | 适用活动类型 | 主题行 | 字数 | 预览文本 | 字数 | 主按钮 |';
subjects += String.fromCharCode(10) + '| --- | --- | --- | --- | --- | --- | --- | --- | --- |' + String.fromCharCode(10);
m.variants.forEach((v, i) => {
  subjects += '| ' + (i + 1) + ' | ' + v.id + ' | ' + catLabel[v.category] + ' | ' + typeLabel(v) + ' | ' + v.subject + ' | ' + len(v.subject) + ' | ' + v.preheader + ' | ' + len(v.preheader) + ' | ' + v.primary_button + ' |' + String.fromCharCode(10);
});
subjects += String.fromCharCode(10) + '> 预览文本写在正文最前的隐藏 div 中，桌面阅读窗格与移动端通知栏都会显示。';
subjects += String.fromCharCode(10) + '> 隐藏方式为 font-size:1px / line-height:1px / max-height:0 / opacity:0，不用 display:none —— 后者会让 Gmail 连预览文本一起丢弃。' + String.fromCharCode(10);
writeFileSync(join(ROOT, 'docs', 'subjects.md'), subjects, 'utf8');

// ---------- 变量与触发事件说明 ----------
const NL = String.fromCharCode(10);
let vars = '# 变量与触发事件说明' + NL + NL;
vars += '本文件由 ' + BT + 'scripts/gen-docs.mjs' + BT + ' 从 ' + BT + 'templates/manifest.json' + BT + ' 生成，与模板变量标记、校验脚本同源，不手工维护。' + NL + NL;
vars += '> **强制注入约定**：模板是静态资产，变量标记未替换，必须经 ' + BT + 'scripts/render.mjs' + BT + ' 注入。文本类变量走 ' + BT + 'escapeHtml' + BT + '（转义 & < > 双引号 单引号），' + BT + '_url' + BT + ' 类变量走 ' + BT + 'safeUrl' + BT + '（只放行 https 绝对地址，主机按 ' + BT + 'EMAIL_HOST_POLICY(_FILE)' + BT + ' 注入的清单三级判定：static 精确全等、parents 允许其任意子域但边界必须是点（故 2024.example.com 可用而 example.com.evil.com 不通过）、ticketing 为运营审批后追加的第三方票务主机；checkin_qr_url 只认 image_hosts、calendar_url 只认 calendar_hosts，两类都不继承 static/parents；另有四道形态检查：长度 ≤1024、无控制字符、无 userinfo、路径无空段 //；其余协议与未登记主机抛错）。' + NL + NL;
vars += '> **未登记主机不破链路**：渲染期遇到白名单外的主机不丢弃链接，改为输出一行 ' + BT + 'WARN unlisted-host variant=<id> field=<name> host=<host> action=fallback' + BT + ' 并把该链接回落到配置里的 ' + BT + 'fallback_url' + BT + '（携带 ?ref=）——邮件照发、按钮始终有有效目标，永远不产生空 href；严格模式可用 ' + BT + 'renderVariant(id, vars, { strictUrl: true })' + BT + '。这类主机在 ' + BT + 'npm run audit' + BT + ' 的静态审计阶段即 FAIL 并列出 host。' + NL + NL;
vars += '> **白名单只从环境变量读（fail-closed）**：' + BT + 'scripts/render.mjs' + BT + ' 与 ' + BT + 'scripts/audit-templates.mjs' + BT + ' 只读 ' + BT + 'EMAIL_HOST_POLICY' + BT + '（内联 JSON）或 ' + BT + 'EMAIL_HOST_POLICY_FILE' + BT + '（文件路径），代码里没有任何内置默认域名、也不默认读仓库内的配置文件（' + BT + 'config/allowed-hosts.example.json' + BT + ' 只是示例，部署时由入口脚本或部署环境注入）。两个变量都没注入、文件缺失、不是合法 JSON、缺 static/parents/ticketing/image_hosts/calendar_hosts 任一数组、主机名不合规、fallback_url 非 https —— 任一情况 ' + BT + 'scripts/render.mjs' + BT + ' 与 ' + BT + 'scripts/audit-templates.mjs' + BT + ' 都直接抛错 / 非 0 退出，**不存在内置默认白名单**；由反向对照 neg-15（示例清单被删）与 neg-16（两个环境变量都摘掉）逐次验证。' + NL + NL;
vars += '> 直接把原始变量拼进 HTML 会让模板具备 stored XSS 攻击面：' + BT + '{{member_org_name}}' + BT + ' 里一个 ' + BT + '<img src=x onerror=...>' + BT + ' 就能在收件人客户端执行。' + BT + 'npm test' + BT + ' 的对抗用例（HTTPS 协议、后缀欺骗主机、未登记主机回落、空 href、isAllowedHost 三分支、userinfo 欺骗、路径空段、超长 URL、二维码借道通用清单）就是在守住这条线。' + NL + NL;
vars += '约定：变量标记统一写作 ' + BT + '{{snake_case}}' + BT + '；发送端必须为每个变量提供非空值，缺值会抛错而不是静默留空。' + NL + NL;
vars += '## 汇总' + NL + NL;
vars += '| 变体 | 类别 | 主题行 | 变量数 | 触发事件 | 发送时机 |' + NL + '| --- | --- | --- | --- | --- | --- |' + NL;
for (const v of m.variants) {
  vars += '| ' + v.id + ' | ' + catLabel[v.category] + ' | ' + v.subject + ' | ' + v.variables.length + ' | ' + BT + v.trigger.event + ' → ' + v.trigger.to + BT + ' | ' + v.timing + ' |' + NL;
}

for (const v of m.variants) {
  vars += NL + '## ' + v.id + ' — ' + v.title + NL + NL;
  vars += '- 类别：' + catLabel[v.category] + NL;
  vars += '- 主题行：' + v.subject + '（' + len(v.subject) + ' 字）' + NL;
  vars += '- 预览文本：' + v.preheader + '（' + len(v.preheader) + ' 字）' + NL;
  vars += '- 主按钮：' + v.primary_button + NL;
  vars += '- 触发事件：' + BT + v.trigger.event + ' → ' + v.trigger.to + BT + NL;
  vars += '- 触发条件：' + v.trigger.condition + NL;
  vars += '- 发送时机：' + v.timing + NL;
  vars += '- 适用活动类型：' + typeLabel(v) + NL + NL;
  vars += '| 变量 | 示例值（虚构） | 说明 |' + NL + '| --- | --- | --- |' + NL;
  for (const x of v.variables) {
    vars += '| ' + BT + '{{' + x.name + '}}' + BT + ' | ' + x.sample + ' | ' + x.note + ' |' + NL;
  }
}
writeFileSync(join(ROOT, 'docs', 'variables.md'), vars, 'utf8');
console.log('docs/subjects.md ' + Buffer.byteLength(subjects, 'utf8') + 'B, docs/variables.md ' + Buffer.byteLength(vars, 'utf8') + 'B');
