// check-inline.mjs —— 独立复核：只读 templates/ 下的 HTML 与 TXT，不读 manifest.json、不 import 仓库脚本
import { readFileSync, readdirSync } from 'node:fs';
const D = 'templates/', bad = [], ok = (c, m) => { if (!c) bad.push(m); };
const cut = (s, a, b) => { const i = s.indexOf(a); const j = i < 0 ? -1 : s.indexOf(b, i + a.length); return j < 0 ? '' : s.slice(i + a.length, j); };
const vs = (s) => [...new Set([...s.matchAll(/\{\{([a-z0-9_]+)\}\}/g)].map((m) => m[1]))].sort();
// 隐藏预览 div：三步提取，每步与属性顺序无关——① 遍历所有 div 起始标签 ② 取 style 值切成声明集合（空白归一化）
// ③ 同时含 display:none / max-height:0 / overflow:hidden 者即为预览位，取其标签之后到第一个 </div> 的文本
const TAG = /<div\b([^>]*)>/gi, STYLE = /style\s*=\s*"([^"]*)"/i;
const decls = (v) => v.split(';').map((d) => d.replace(/\s+/g, '').toLowerCase()).filter(Boolean);
const isPre = (ds) => ['display:none', 'max-height:0', 'overflow:hidden'].every((d) => ds.includes(d));
function preheaderOf(html) {
  const re = new RegExp(TAG.source, 'gi');
  let m;
  while ((m = re.exec(html)) !== null) {
    const s = STYLE.exec(m[1]);
    if (!s || !isPre(decls(s[1]))) continue;
    const from = m.index + m[0].length, to = html.indexOf('</div>', from);
    return to < 0 ? '' : html.slice(from, to).trim();
  }
  return '';
}
// 把预览 div 的 style 声明逆序重排，用于证明提取与声明顺序无关
function reversed(html) {
  const re = new RegExp(TAG.source, 'gi');
  let m;
  while ((m = re.exec(html)) !== null) {
    const s = STYLE.exec(m[1]);
    if (!s || !isPre(decls(s[1]))) continue;
    const tag = m[0].replace(STYLE, 'style="' + decls(s[1]).reverse().join(';') + '"');
    return html.slice(0, m.index) + tag + html.slice(m.index + m[0].length);
  }
  return html;
}
const ids = readdirSync(D).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5)).sort();
ok(ids.length >= 9, '变体数不足 ' + ids.length);
for (const id of ids) {
  const h = readFileSync(D + id + '.html', 'utf8'), t = readFileSync(D + id + '.txt', 'utf8');
  const subj = cut(h, '<title>', '</title>'), pre = preheaderOf(h);
  ok(subj && [...subj].length <= 25, id + ' 主题行缺失或超 25 字');
  ok(pre && [...pre].length <= 40, id + ' 预览缺失或超 40 字');
  ok((h.match(/overflow:hidden/g) || []).length === 1, id + ' 隐藏预览 div 不唯一');
  ok(preheaderOf(reversed(h)) === pre, id + ' 预览提取依赖 style 声明顺序');
  ok(!pre.includes('<'), id + ' 预览文本含子标签');
  ok(vs(t).every((n) => vs(h).includes(n)), id + ' 纯文本变量未出现在 HTML');
  // 安全头由发送侧在 HTTP 响应头下发；Gmail 等客户端忽略 HTML 内的 meta 版 CSP，模板内不得出现
  ok(!/http-equiv="Content-Security-Policy"/i.test(h), id + ' 模板内不应内置 meta 版 CSP');
  for (const a of h.match(/<a\s[^>]*>/g) || []) ok(a.includes('rel="noopener noreferrer"'), id + ' 锚点缺 rel');
  for (const g of h.match(/<img\s[^>]*>/g) || []) ok(g.includes('referrerpolicy="no-referrer"'), id + ' 图片缺 referrerpolicy');
  ok(!/<script|onerror=|onclick=/i.test(h), id + ' 含脚本或内联事件');
  ok(!/(href|src)="(javascript|data|vbscript):/i.test(h), id + ' 含危险协议');
  ok(!/(href|src)="\/\//i.test(h), id + ' 含协议相对链接');
  ok(!/<(form|iframe)\b/i.test(h), id + ' 含表单或 iframe');
}
const cd = ['html', 'txt'].map((e) => readFileSync(D + 'invite-closed-door.' + e, 'utf8')).join('').toLowerCase();
for (const w of ['嘉宾', '议程', 'guest', 'agenda', 'highlight']) ok(!cd.includes(w), '闭门会版含 ' + w);
ok(cd.includes('提交申请') && !cd.includes('立即报名'), '闭门会版按钮不是「提交申请」');
const n = (p) => ids.filter((x) => x.startsWith(p)).length;
ok(n('invite-') === 3, '邀请变体应为 3 个（通用 + 会员专享 + 闭门会）');
ok(n('result-') === 4, '报名结果变体应为 4 个');
ok(n('reminder-') === 2, '提醒变体应为 2 个');
ok(ids.length === readdirSync(D).filter((f) => f.endsWith('.txt')).length, 'html 与 txt 份数不等');
console.log(bad.length ? 'FAIL ' + bad.length + ' ' + bad.join(' | ') : 'OK variants=' + ids.length + ' invites=' + n('invite-') + ' results=' + n('result-') + ' reminders=' + n('reminder-') + ' parser_order_independent=yes fails=0');
process.exitCode = bad.length ? 1 : 0;
