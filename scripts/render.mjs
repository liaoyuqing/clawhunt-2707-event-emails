// 渲染与注入：模板是静态资产，变量一律经本文件注入。
// 约定：URL 类变量走 safeUrl（只放行 https），文本类变量走 escapeHtml（五种字符转义）。
// 用法：node scripts/render.mjs                          渲染全部变体的示例快照
//       node scripts/render.mjs --variant <id> --vars <json> --out <html>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = join(ROOT, 'templates', 'manifest.json');
// 本文件同时是库和命令行入口（npm run render）。只有被当作入口直接执行时才注入示例清单；
// 被 import 时（check.mjs / run-negative 副本 / 离线包）一律不注入，缺 env 就 fail-closed。
const IS_MAIN = Boolean(process.argv[1]) && pathToFileURL(process.argv[1]).href === import.meta.url;
if (IS_MAIN && !process.env.EMAIL_HOST_POLICY_NO_DEFAULT) {
  process.env.EMAIL_HOST_POLICY_FILE ||= join(ROOT, 'config', 'allowed-hosts.example.json');
}

// 实体用 charCode 拼出，避免被 Markdown/HTML 渲染器解码成裸引号
export const AMP = String.fromCharCode(38) + 'amp;';
export const APOS = String.fromCharCode(38) + '#x27;';
export const APOS_HTML = String.fromCharCode(38) + '#39;';
export const escapeHtml = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, APOS_HTML);
// 属性上下文专用：URL 变量只会落在 href / src / action 这类属性里，单引号也必须转成数字实体 APOS，
// 否则属性若被写成单引号或无引号形式，实体会在某些解析器里被还原成裸单引号而逃逸出属性。
export const escapeAttr = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, APOS);

// 主机白名单只从环境变量注入，代码里不留任何默认域名：
//   EMAIL_HOST_POLICY       内联 JSON
//   EMAIL_HOST_POLICY_FILE  指向一份 JSON 文件（不入库，示例见 config/allowed-hosts.example.json）
// 结构：static 精确主机（全等） / parents 允许其任意子域，边界必须是「.」+ 父域
//       （故 2024.<parent> 与 bjee.<parent> 直接可用，而 <parent>.evil.com 这类后缀伪装不通过）
//       / ticketing 第三方票务主机，运营审批后追加
//       / image_hosts 图片（含签到二维码）专用主机，QR 的 src 只认这一类
//       / calendar_hosts 日历附件（.ics）专用主机
//       / fallback_url 未登记主机的回落目标
// fail-closed：两者都没注入、JSON 非法、缺任一数组、主机名非法、fallback 非 https —— 任一情况抛错并非 0 退出。
const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
function loadHostPolicy() {
  const inline = process.env.EMAIL_HOST_POLICY;
  const file = process.env.EMAIL_HOST_POLICY_FILE;
  if (!inline && !file) throw new Error('拒绝渲染（fail-closed）：未注入 EMAIL_HOST_POLICY / EMAIL_HOST_POLICY_FILE');
  let raw;
  try {
    raw = JSON.parse(inline || readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error('主机白名单不可用（' + (err.code || err.message) + '），拒绝渲染（fail-closed）');
  }
  const list = (k) => {
    if (!Array.isArray(raw[k])) throw new Error('主机白名单缺少 ' + k + ' 数组，拒绝渲染（fail-closed）');
    return raw[k].map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  };
  const KEYS = ['static', 'parents', 'ticketing', 'image_hosts', 'calendar_hosts'];
  const policy = { static: list('static'), parents: list('parents'), ticketing: list('ticketing'), image_hosts: list('image_hosts'), calendar_hosts: list('calendar_hosts') };
  for (const k of KEYS) for (const h of policy[k]) {
    if (!HOST_RE.test(h)) throw new Error('主机白名单的 ' + k + ' 含非法主机名 ' + h + '，拒绝渲染（fail-closed）');
  }
  if (typeof raw.fallback_url !== 'string' || !/^https:\/\//.test(raw.fallback_url))
    throw new Error('主机白名单的 fallback_url 必须是 https 绝对地址，拒绝渲染（fail-closed）');
  policy.fallback_url = raw.fallback_url;
  policy.source = inline ? 'env:inline' : 'env:file';
  return policy;
}
export const HOST_POLICY = loadHostPolicy();
// 示例白名单的路径：只供 scripts/ 与 examples/ 的**入口**显式注入用，render 自身从不默认读取
export const EXAMPLE_POLICY_FILE = join(ROOT, 'config', 'allowed-hosts.example.json');
// 兼容旧调用方：导出扁平集合（static + ticketing 的精确项），仅用于展示与自检
export const ALLOWED_HOSTS = new Set([...HOST_POLICY.static, ...HOST_POLICY.ticketing]);
// 图片类变量（签到二维码）只认 image_hosts；日历附件只认 calendar_hosts；两者都不继承 static/parents
export const IMAGE_HOSTS = new Set(HOST_POLICY.image_hosts);
export const CALENDAR_HOSTS = new Set(HOST_POLICY.calendar_hosts);

// 主机判定三分支：精确 > 子域（带点边界）> 拒绝
export function isAllowedHost(host) {
  const h = String(host || '').trim().toLowerCase();
  if (!h) return false;
  if (ALLOWED_HOSTS.has(h)) return true;
  return HOST_POLICY.parents.some((p) => h.endsWith('.' + p));
}

// 未登记主机不破链路：回落到配置的 fallback_url（带 ref 便于统计），并打结构化 WARNING。
// 绝不返回空串，否则邮件里会出现空 href / 死链。
export function fallbackUrl(variant, field) {
  const u = new URL(HOST_POLICY.fallback_url);
  u.searchParams.set('ref', String(variant) + '-' + String(field));
  return u.href;
}

// 只放行 https + 白名单主机：先按 URL 规范解析（协议归一化为小写、去首尾空格），
// 再依次校验：长度 ≤1024、无控制字符、无 userinfo（https://good@evil 这类欺骗）、无 '//' 路径段、
// 协议必须 https、主机必须命中清单；相对路径、javascript:/data:/vbscript:/http: 一律抛错，不做静默降级。
// kind='image' 时主机必须命中 image_hosts，kind='calendar' 时必须命中 calendar_hosts（不继承 static/parents）。
export function safeUrl(value, kind) {
  const s = String(value).trim();
  if (s.length > 1024) throw new Error('URL 超过 1024 字符上限: ' + s.length);
  if (/[\u0000-\u001f\u007f]/.test(s)) throw new Error('URL 含控制字符: ' + JSON.stringify(s));
  let u;
  try { u = new URL(s); } catch (err) { throw new Error('URL 无法解析: ' + JSON.stringify(s.slice(0, 80))); }
  if (u.username || u.password) throw new Error('URL 不允许携带 userinfo: ' + u.username + '@' + u.hostname);
  if (u.protocol !== 'https:') throw new Error('URL 协议不允许: ' + u.protocol);
  if (!u.hostname) throw new Error('URL 缺少主机名: ' + JSON.stringify(s.slice(0, 80)));
  if (u.pathname.includes('//')) throw new Error('URL 路径不允许出现空段 //: ' + u.pathname);
  if (kind === 'image') {
    if (!IMAGE_HOSTS.has(u.hostname.toLowerCase())) throw new Error('图片主机不在 image_hosts 清单: ' + u.hostname);
  } else if (kind === 'calendar') {
    if (!CALENDAR_HOSTS.has(u.hostname.toLowerCase())) throw new Error('日历主机不在 calendar_hosts 清单: ' + u.hostname);
  } else if (!isAllowedHost(u.hostname)) throw new Error('URL 主机不在允许清单: ' + u.hostname);
  return u.href;
}

// 渲染期入口：合法 URL 原样返回；未登记主机回落 fallback 并打 WARNING（不抛错、不空串）
export function safeUrlOrFallback(value, variant, field) {
  try {
    return safeUrl(value, urlKind(field));
  } catch (err) {
    const host = (() => { try { return new URL(String(value).trim()).hostname.toLowerCase() || '(nohost)'; } catch { return '(unparsable)'; } })();
    console.error('WARN unlisted-host variant=' + variant + ' field=' + field + ' host=' + host + ' action=fallback');
    return fallbackUrl(variant, field);
  }
}

// 隐藏预览文本：三步提取，每步与属性顺序无关。
// ① /<div[^>]*>/gi 遍历所有 div 起始标签（属性顺序任意都能命中）
// ② 取 style 值、split(';') 成声明集合，逐条 trim+小写后按「名字:值」比对
// ③ 同时含 display:none、max-height:0、overflow:hidden 的那个起始标签即预览位，取其后到第一个 </div> 的文本
const DIV_TAG = /<div\b([^>]*)>/gi;
const STYLE_ATTR = /style\s*=\s*"([^"]*)"/i;
export const styleDecls = (value) => value.split(';').map((d) => d.replace(/\s+/g, '').toLowerCase()).filter(Boolean);
export const isHiddenPreheader = (ds) => ['display:none', 'max-height:0', 'overflow:hidden'].every((d) => ds.includes(d));

export function preheaderOf(html) {
  const re = new RegExp(DIV_TAG.source, 'gi');
  let m;
  while ((m = re.exec(html)) !== null) {
    const st = STYLE_ATTR.exec(m[1]);
    if (!st || !isHiddenPreheader(styleDecls(st[1]))) continue;
    const from = m.index + m[0].length;
    const to = html.indexOf('</div>', from);
    return to < 0 ? '' : html.slice(from, to).trim();
  }
  return '';
}

// 自检用：把预览 div 的 style 声明逆序重排（属性顺序变了，文本内容不变）
export function reversePreheaderStyle(html) {
  const re = new RegExp(DIV_TAG.source, 'gi');
  let m;
  while ((m = re.exec(html)) !== null) {
    const st = STYLE_ATTR.exec(m[1]);
    if (!st || !isHiddenPreheader(styleDecls(st[1]))) continue;
    const tag = m[0].replace(STYLE_ATTR, 'style="' + styleDecls(st[1]).reverse().join(';') + '"');
    return html.slice(0, m.index) + tag + html.slice(m.index + m[0].length);
  }
  return html;
}

// 变量名以 _url 结尾，或属于 IMAGE_VARS，按 URL 处理；其余按文本
const isUrlVar = (name) => name.endsWith('_url') || name === 'checkin_qr_url';
// URL 变量的专用白名单类别：二维码走 image_hosts，.ics 走 calendar_hosts，其余走通用清单
const urlKind = (name) => (name === 'checkin_qr_url' ? 'image' : (name === 'calendar_url' || name === 'calendar_ics_url' ? 'calendar' : undefined));
const SNAPSHOT_RELATIVE = new Set(['checkin_qr_url']);

function fill(template, vars, variant, opts) {
  return template.replace(/\{\{([a-z0-9_]+)\}\}/g, (whole, name) => {
    if (!Object.prototype.hasOwnProperty.call(vars, name)) {
      throw new Error(variant + ' 缺少变量 ' + name + ' 的值');
    }
    const raw = vars[name];
    if (isUrlVar(name)) {
      if (opts.snapshot && SNAPSHOT_RELATIVE.has(name)) return escapeAttr(String(raw));
      if (opts.strictUrl) return escapeAttr(safeUrl(raw, urlKind(name)));
      return escapeAttr(safeUrlOrFallback(raw, variant, name));
    }
    return escapeHtml(raw);
  });
}

export function renderVariant(id, vars, opts = {}) {
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const v = manifest.variants.find((x) => x.id === id);
  if (!v) throw new Error('未知变体 ' + id);
  const html = fill(readFileSync(join(ROOT, 'templates', id + '.html'), 'utf8'), vars, id, opts);
  const txt = fill(readFileSync(join(ROOT, 'templates', id + '.txt'), 'utf8'), vars, id, opts);
  // 变量值为空串时移除整行，避免留下空白段落
  return {
    html: html.replace(/\n +<tr>\n +<td class="px" style="padding:[^"]*">\s*<\/td>\n +<\/tr>/g, ''),
    txt: txt.replace(/\n{3,}/g, '\n\n'),
  };
}

function snapshotAll() {
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const outDir = join(ROOT, 'templates', 'rendered');
  mkdirSync(outDir, { recursive: true });
  const rows = [];
  for (const variant of manifest.variants) {
    const vars = {};
    for (const x of variant.variables) vars[x.name] = x.sample;
    if (variant.id === 'invite-general') vars.member_note = '';
    if (Object.prototype.hasOwnProperty.call(vars, 'checkin_qr_url')) vars.checkin_qr_url = '../../assets/checkin-qr-sample.png';
    const out = renderVariant(variant.id, vars, { snapshot: true });
    writeFileSync(join(outDir, variant.id + '.html'), out.html, 'utf8');
    writeFileSync(join(outDir, variant.id + '.txt'), out.txt, 'utf8');
    rows.push({ id: variant.id, category: variant.category, subject: variant.subject, preheader: variant.preheader, primary_button: variant.primary_button, html_bytes: Buffer.byteLength(out.html, 'utf8'), text_bytes: Buffer.byteLength(out.txt, 'utf8') });
    console.log('rendered ' + variant.id + '  html=' + Buffer.byteLength(out.html, 'utf8') + 'B  txt=' + Buffer.byteLength(out.txt, 'utf8') + 'B');
  }
  writeFileSync(join(outDir, 'index.json'), JSON.stringify({ note: '渲染快照：变量已替换为 manifest 中的虚构示例值，checkin_qr_url 指向仓库内示例二维码', variants: rows }, null, 2) + '\n', 'utf8');
  console.log('OK variants=' + rows.length);
}

// 仅在被当作脚本执行时跑 CLI；被 import 时只导出纯函数，便于测试
const isEntry = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
const argv = isEntry ? process.argv.slice(2) : [];
const arg = (k) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : null;
};
if (isEntry && argv.includes('--variant')) {
  const id = arg('--variant');
  const vars = JSON.parse(readFileSync(arg('--vars'), 'utf8'));
  const out = renderVariant(id, vars);
  const target = arg('--out');
  if (target) writeFileSync(target, out.html, 'utf8');
  console.log('rendered ' + id + '  html=' + Buffer.byteLength(out.html, 'utf8') + 'B  txt=' + Buffer.byteLength(out.txt, 'utf8') + 'B');
} else if (isEntry) {
  snapshotAll();
}
