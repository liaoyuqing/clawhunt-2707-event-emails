// check-inline.mjs —— 独立复核：只读 templates/ 下的 HTML 与 TXT，不读 manifest.json、不 import 仓库脚本
import { readFileSync, readdirSync } from 'node:fs';
const D = 'templates/', bad = [], ok = (c, m) => { if (!c) bad.push(m); };
// 切片取值，不用正则，属性顺序/文本里的 < > 都不会误判；取不到即失败，不静默通过
const cut = (s, a, b) => { const i = s.indexOf(a); const j = i < 0 ? -1 : s.indexOf(b, i + a.length); return j < 0 ? '' : s.slice(i + a.length, j); };
const vs = (s) => [...new Set([...s.matchAll(/\{\{([a-z0-9_]+)\}\}/g)].map((m) => m[1]))].sort();
const ids = readdirSync(D).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5)).sort();
ok(ids.length >= 9, '变体数不足 ' + ids.length);
for (const id of ids) {
  const h = readFileSync(D + id + '.html', 'utf8'), t = readFileSync(D + id + '.txt', 'utf8');
  const subj = cut(h, '<title>', '</title>'), k = h.indexOf('overflow:hidden');
  const pre = k < 0 ? '' : cut(h.slice(h.indexOf('>', k)), '>', '</div>');
  ok(subj && [...subj].length <= 25, id + ' 主题行缺失或超 25 字');
  ok(pre && [...pre].length <= 40, id + ' 预览缺失或超 40 字');
  ok((h.match(/overflow:hidden/g) || []).length === 1, id + ' 隐藏预览 div 不唯一');
  ok(vs(t).every((n) => vs(h).includes(n)), id + ' 纯文本变量未出现在 HTML');
  ok(h.includes("Content-Security-Policy") && h.includes('frame-ancestors'), id + ' 缺 CSP 或未禁嵌入');
  for (const a of h.match(/<a\s[^>]*>/g) || []) ok(a.includes('rel="noopener noreferrer"'), id + ' 锚点缺 rel');
  for (const g of h.match(/<img\s[^>]*>/g) || []) ok(g.includes('referrerpolicy="no-referrer"'), id + ' 图片缺 referrerpolicy');
  ok(!/<script|onerror=|onclick=/i.test(h), id + ' 含脚本或内联事件');
}
const cd = ['html', 'txt'].map((e) => readFileSync(D + 'invite-closed-door.' + e, 'utf8')).join('').toLowerCase();
for (const w of ['嘉宾', '议程', 'guest', 'agenda', 'highlight']) ok(!cd.includes(w), '闭门会版含 ' + w);
ok(cd.includes('提交申请') && !cd.includes('立即报名'), '闭门会版按钮不是「提交申请」');
const n = (p) => ids.filter((x) => x.startsWith(p)).length;
ok(n('invite-') === 2, '邀请变体应为 2 个');
ok(n('result-') === 4, '报名结果变体应为 4 个');
ok(n('reminder-') === 2, '提醒变体应为 2 个');
ok(ids.length === readdirSync(D).filter((f) => f.endsWith('.txt')).length, 'html 与 txt 份数不等');
console.log(bad.length ? 'FAIL ' + bad.length + ' ' + bad.join(' | ') : 'OK variants=' + ids.length + ' invites=2 results=4 reminders=2 fails=0');
process.exitCode = bad.length ? 1 : 0;
