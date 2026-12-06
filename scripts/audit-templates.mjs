// audit-templates.mjs —— 对「已生成的静态 HTML」做一次独立安全审计，不依赖 render.mjs。
// 渲染期 safeUrl 管的是「变量取值」，本审计管的是「模板里写死的东西」：协议白名单 + 主机白名单 + 禁内联事件/表单/脚本 + 不出现空 href。
// 主机白名单与渲染期同源：只从 EMAIL_HOST_POLICY / EMAIL_HOST_POLICY_FILE 读
// （static 精确 / parents 子域带点边界 / ticketing 审批追加 / image_hosts 二维码等图片 / calendar_hosts .ics 日历）。
// 用法：node scripts/audit-templates.mjs   （违规非 0 退出，并打印文件、行号与字段）
import './_policy-env.mjs'; // 必须第一条：在读取白名单之前注入示例配置（部署时改用真实 env）
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'templates');
// 白名单只从环境变量读（与渲染期同源、同策略）：EMAIL_HOST_POLICY 内联 JSON 或 EMAIL_HOST_POLICY_FILE 文件路径。
// 本文件不设默认路径、不读 config/allowed-hosts.example.json —— 示例注入由入口脚本负责。
const CONFIGS = { inline: process.env.EMAIL_HOST_POLICY, file: process.env.EMAIL_HOST_POLICY_FILE };
const BAD_PROTO = /^(javascript|data|vbscript|file):/i;
const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

// 与渲染期同源、同策略：配置缺失或不合规一律非 0 退出（fail-closed），不回落到内置默认值。
function policy() {
  if (!CONFIGS.inline && !CONFIGS.file) {
    console.log('FAIL audit 未注入 EMAIL_HOST_POLICY / EMAIL_HOST_POLICY_FILE，审计中止（fail-closed）');
    process.exit(1);
  }
  let raw;
  try {
    raw = JSON.parse(CONFIGS.inline || readFileSync(CONFIGS.file, 'utf8'));
  } catch (err) {
    console.log('FAIL audit 主机白名单不可用（' + (err.code || err.message) + '），审计中止（fail-closed）');
    process.exit(1);
  }
  const list = (k) => {
    if (!Array.isArray(raw[k])) { console.log('FAIL audit 主机白名单缺少 ' + k + ' 数组（fail-closed）'); process.exit(1); }
    return raw[k].map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  };
  const KEYS = ['static', 'parents', 'ticketing', 'image_hosts', 'calendar_hosts'];
  const out = { static: list('static'), parents: list('parents'), ticketing: list('ticketing'), image_hosts: list('image_hosts'), calendar_hosts: list('calendar_hosts') };
  for (const k of KEYS) for (const h of out[k]) {
    if (!HOST_RE.test(h)) { console.log('FAIL audit 主机白名单的 ' + k + ' 含非法主机名 ' + h + '（fail-closed）'); process.exit(1); }
  }
  return out;
}
const P = policy();
const exact = new Set([...P.static, ...P.ticketing]);
const isAllowed = (host) => exact.has(host) || P.parents.some((p) => host.endsWith('.' + p));
// 专用清单不继承 static / parents：二维码只认 image_hosts，.ics 只认 calendar_hosts
const imgHosts = new Set(P.image_hosts);
const calHosts = new Set(P.calendar_hosts);
// 与渲染期 safeUrl 对齐的四条静态检查（返回违规原因，无违规则 undefined）
const urlShape = (value) => {
  if (value.length > 1024) return 'URL 超过 1024 字符上限（' + value.length + '）';
  try {
    const u = new URL(value);
    if (u.username || u.password) return 'URL 携带 userinfo（' + u.username + '@' + u.hostname + '），存在主机欺骗面';
    if (u.pathname.includes('//')) return 'URL 路径含空段 //（' + u.pathname + '）';
  } catch (err) { return 'URL 无法解析（' + value + '）'; }
  return undefined;
};

const viol = [];
const add = (file, line, why) => viol.push(file + ':' + line + ' ' + why);
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const seenHosts = new Set();

const files = readdirSync(DIR).filter((f) => f.endsWith('.html')).sort();
let hrefs = 0;
let srcs = 0;
for (const f of files) {
  const html = readFileSync(join(DIR, f), 'utf8');
  // ① 每个 href / src：{{变量}} 或 https+白名单主机；空值、协议相对、危险协议、未登记主机一律 FAIL
  for (const m of html.matchAll(/\b(href|src)="([^"]*)"/g)) {
    const attr = m[1];
    const value = m[2];
    if (attr === 'href') hrefs += 1; else srcs += 1;
    const at = lineOf(html, m.index);
    if (/^\{\{[a-z0-9_]+\}\}$/.test(value)) continue;
    if (value === '#') continue;
    if (value.trim() === '') { add(f, at, '空 ' + attr + '（会产生死链）'); continue; }
    if (value.startsWith('//')) { add(f, at, '协议相对链接 ' + value); continue; }
    if (BAD_PROTO.test(value)) { add(f, at, '危险协议 ' + value); continue; }
    if (!value.startsWith('https://')) { add(f, at, '非 https 且非变量 ' + value); continue; }
    const shape = urlShape(value);
    if (shape) { add(f, at, shape); continue; }
    const host = value.slice(8).split('/')[0].split(':')[0].toLowerCase();
    seenHosts.add(host);
    // src 只可能是图片位（签到二维码），必须命中 image_hosts，不走通用清单
    if (attr === 'src' && !imgHosts.has(host)) { add(f, at, '图片主机不在 image_hosts（' + value + '）'); continue; }
    if (attr === 'href' && !isAllowed(host)) add(f, at, '主机不在白名单（' + attr + ' 字段 ' + value + '）');
  }
  // ①b 属性上下文：href / src / action 的取值必须被双引号包裹。
  // 否则变量值即使转义过，也可能因属性无引号被空格或单引号截断（escapeAttr 已把 ' 转成 &#x27; 兜底）。
  for (const m of html.matchAll(/\b(href|src|action)=([^"'][^\s>]*)/g)) {
    add(f, lineOf(html, m.index), '属性值未被双引号包裹 ' + m[1] + '=' + m[2].slice(0, 40));
  }
  // ①c 外链锚点安全：每个 <a href> 必须同时带 rel="noopener noreferrer" 与 target="_blank"。
  // rel 防 window.opener 反向导航，target=_blank 让邮件客户端在新窗口打开、不劫持阅读上下文。
  for (const m of html.matchAll(/<a\s[^>]*>/g)) {
    const tag = m[0];
    const at = lineOf(html, m.index);
    if (!/href\s*=/.test(tag)) continue;
    if (!/rel="noopener noreferrer"/.test(tag)) add(f, at, '锚点缺 rel="noopener noreferrer" ' + tag.slice(0, 60));
    if (!/target="_blank"/.test(tag)) add(f, at, '锚点缺 target="_blank" ' + tag.slice(0, 60));
  }
  // ② 禁内联事件属性 / 表单 / 脚本 / iframe
  for (const m of html.matchAll(/\son[a-z]+\s*=/gi)) add(f, lineOf(html, m.index), '内联事件 ' + m[0].trim());
  for (const m of html.matchAll(/<(form|script|iframe|object|embed)\b/gi)) add(f, lineOf(html, m.index), '禁用标签 ' + m[1]);
  // ③ 安全头由发送侧下发，模板内不得出现 meta 版 CSP（Gmail 等会忽略，属假防护）
  for (const m of html.matchAll(/<meta[^>]+http-equiv="?Content-Security-Policy"?/gi)) add(f, lineOf(html, m.index), '含 meta 版 CSP（应由发送侧响应头下发）');
}
// ④ 注入层：manifest 里每个 *_url 变量的示例值也必须命中白名单，
// 这样「新域名」在 CI 阶段就暴露，而不是发送时才发现（模板里是占位符，看不到真实主机）。
const manifestFile = join(ROOT, 'templates', 'manifest.json');
if (existsSync(manifestFile)) {
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  for (const v of manifest.variants) {
    for (const x of v.variables) {
      if (!String(x.name).endsWith('_url')) continue;
      const raw = String(x.sample || '').trim();
      if (!raw) { viol.push('templates/manifest.json ' + v.id + '.' + x.name + ' 示例值为空（会产生死链）'); continue; }
      if (!raw.startsWith('https://')) { viol.push('templates/manifest.json ' + v.id + '.' + x.name + ' 非 https：' + raw); continue; }
      const shape = urlShape(raw);
      if (shape) { viol.push('templates/manifest.json ' + v.id + '.' + x.name + ' ' + shape); continue; }
      const host = raw.slice(8).split('/')[0].split(':')[0].toLowerCase();
      seenHosts.add(host);
      // 与渲染期同一分流：二维码走 image_hosts，.ics 走 calendar_hosts，其余走通用清单
      if (x.name === 'checkin_qr_url') {
        if (!imgHosts.has(host)) viol.push('templates/manifest.json ' + v.id + '.' + x.name + ' 主机不在 image_hosts：' + host);
      } else if (x.name === 'calendar_url' || x.name === 'calendar_ics_url') {
        if (!calHosts.has(host)) viol.push('templates/manifest.json ' + v.id + '.' + x.name + ' 主机不在 calendar_hosts：' + host);
      } else if (!isAllowed(host)) viol.push('templates/manifest.json ' + v.id + '.' + x.name + ' 主机不在白名单：' + host);
    }
  }
}

if (P.ticketing.length === 0) console.log('NOTE ticketing=0：外部票务/直播主机需运营审批后追加到 EMAIL_HOST_POLICY(_FILE) 指向的清单');
const hosts = [...seenHosts].sort().join(',');
if (viol.length) {
  console.log('FAIL audit templates=' + files.length + ' violations=' + viol.length + ' attrs_quoted=' + (viol.some((x) => x.includes('未被双引号包裹')) ? 'no' : 'yes') + ' hosts=[' + hosts + ']');
  for (const v of viol) console.log('  ' + v);
} else {
  console.log('OK audit templates=' + files.length + ' hrefs=' + hrefs + ' srcs=' + srcs + ' attrs_quoted=yes violations=0');
  console.log('hosts=[' + hosts + '] policy static=' + P.static.length + ' parents=' + P.parents.join('|') + ' ticketing=' + P.ticketing.length + ' image=' + P.image_hosts.length + ' calendar=' + P.calendar_hosts.length);
}
process.exitCode = viol.length ? 1 : 0;
