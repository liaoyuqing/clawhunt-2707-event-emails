// audit-templates.mjs —— 对「已生成的静态 HTML」做一次独立安全审计，不依赖 render.mjs。
// 渲染期 safeUrl 管的是「变量取值」，本审计管的是「模板里写死的东西」：协议白名单 + 主机白名单 + 禁内联事件/表单/脚本。
// 用法：node scripts/audit-templates.mjs   （违规非 0 退出，并打印文件与行号）
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'templates');
// 与 render.mjs 的 ALLOWED_HOSTS 同口径（精确集合，不做后缀通配）
const ALLOWED_HOSTS = ['example.com', 'www.example.com', 'events.example.com', 'forms.example.com'];
const BAD_PROTO = /^(javascript|data|vbscript|file):/i;
const viol = [];
const add = (file, line, why) => viol.push(file + ':' + line + ' ' + why);
const lineOf = (text, index) => text.slice(0, index).split('\n').length;

const files = readdirSync(DIR).filter((f) => f.endsWith('.html')).sort();
let hrefs = 0;
let srcs = 0;
for (const f of files) {
  const html = readFileSync(join(DIR, f), 'utf8');
  // ① 每个 href / src 的取值只允许三类：{{变量}}、https + 白名单主机、锚点 #
  for (const m of html.matchAll(/\b(href|src)="([^"]*)"/g)) {
    const attr = m[1];
    const value = m[2];
    if (attr === 'href') hrefs += 1; else srcs += 1;
    const at = lineOf(html, m.index);
    if (/^\{\{[a-z0-9_]+\}\}$/.test(value)) continue;
    if (value === '#') continue;
    if (value.startsWith('//')) { add(f, at, '协议相对链接 ' + value); continue; }
    if (BAD_PROTO.test(value)) { add(f, at, '危险协议 ' + value); continue; }
    if (!value.startsWith('https://')) { add(f, at, '非 https 且非变量 ' + value); continue; }
    const host = value.slice(8).split('/')[0].split(':')[0].toLowerCase();
    if (!ALLOWED_HOSTS.includes(host)) add(f, at, '主机不在白名单 ' + host);
  }
  // ② 禁内联事件属性 / 表单 / 脚本 / iframe（含用户可注入的 ng-* 不做，邮件不跑框架）
  for (const m of html.matchAll(/\son[a-z]+\s*=/gi)) add(f, lineOf(html, m.index), '内联事件 ' + m[0].trim());
  for (const m of html.matchAll(/<(form|script|iframe|object|embed)\b/gi)) add(f, lineOf(html, m.index), '禁用标签 ' + m[1]);
  // ③ 安全头由发送侧下发，模板内不得出现 meta 版 CSP（Gmail 等会忽略，属假防护）
  for (const m of html.matchAll(/<meta[^>]+http-equiv="?Content-Security-Policy"?/gi)) add(f, lineOf(html, m.index), '含 meta 版 CSP（应由发送侧响应头下发）');
}
if (viol.length) {
  console.log('FAIL audit templates=' + files.length + ' violations=' + viol.length);
  for (const v of viol) console.log('  ' + v);
} else {
  console.log('OK audit templates=' + files.length + ' hrefs=' + hrefs + ' srcs=' + srcs + ' violations=0');
}
process.exitCode = viol.length ? 1 : 0;
