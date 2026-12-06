// examples/offline-selfcheck/run.mjs —— 拷走即跑：断网、只有 node，也只读本目录内文件
// 用法：cd examples/offline-selfcheck && node run.mjs
import { readFileSync, readdirSync } from 'node:fs';

const D = (import.meta.dirname || '.') + '/templates/';
const bad = [], ok = (c, m) => { if (!c) bad.push(m); };

// 隐藏预览 div：三步提取，每步都与 HTML 属性顺序无关
// ① 遍历所有 <div …> 起始标签 ② 取 style 值切成声明集合（去空白、转小写）
// ③ 同时含 display:none / max-height:0 / overflow:hidden 的就是预览位，取其标签之后到第一个 </div>
const TAG = /<div\b([^>]*)>/gi, STYLE = /style\s*=\s*"([^"]*)"/i;
const decls = (v) => v.split(';').map((d) => d.replace(/\s+/g, '').toLowerCase()).filter(Boolean);
const isPre = (ds) => ['display:none', 'max-height:0', 'overflow:hidden'].every((d) => ds.includes(d));
function preheaderOf(html) {
  const re = new RegExp(TAG.source, 'gi');
  let m;
  while ((m = re.exec(html)) !== null) {
    const st = STYLE.exec(m[1]);
    if (!st || !isPre(decls(st[1]))) continue;
    const from = m.index + m[0].length, to = html.indexOf('</div>', from);
    return to < 0 ? '' : html.slice(from, to).trim();
  }
  return '';
}
// 自检：把声明逆序拼回去，提取结果必须不变（证明不依赖声明顺序）
function reversed(html) {
  const re = new RegExp(TAG.source, 'gi');
  let m;
  while ((m = re.exec(html)) !== null) {
    const st = STYLE.exec(m[1]);
    if (!st || !isPre(decls(st[1]))) continue;
    const tag = m[0].replace(STYLE, 'style="' + decls(st[1]).reverse().join(';') + '"');
    return html.slice(0, m.index) + tag + html.slice(m.index + m[0].length);
  }
  return html;
}
const vars = (s) => [...new Set([...s.matchAll(/\{\{([a-z0-9_]+)\}\}/g)].map((m) => m[1]))].sort();
const manifest = JSON.parse(readFileSync(D + 'manifest.json', 'utf8'));
const byId = new Map(manifest.variants.map((v) => [v.id, v]));
const ids = readdirSync(D).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5)).sort();

ok(ids.length >= 9, '变体数不足 ' + ids.length);
ok(ids.length === readdirSync(D).filter((f) => f.endsWith('.txt')).length, 'html 与 txt 份数不等');
for (const id of ids) {
  const h = readFileSync(D + id + '.html', 'utf8'), t = readFileSync(D + id + '.txt', 'utf8');
  const v = byId.get(id);
  ok(v, id + ' 不在 manifest 里');
  const subj = h.slice(h.indexOf('<title>') + 7, h.indexOf('</title>'));
  const pre = preheaderOf(h);
  ok(subj && [...subj].length <= 25, id + ' 主题行缺失或超 25 字');
  ok(pre && [...pre].length <= 40, id + ' 预览缺失或超 40 字');
  ok(!pre.includes('<'), id + ' 预览文本含子标签');
  ok(preheaderOf(reversed(h)) === pre, id + ' 预览提取依赖 style 声明顺序');
  if (v) {
    ok(subj === v.subject, id + ' 主题行与 manifest 不一致');
    ok(pre === v.preheader, id + ' 预览与 manifest 不一致');
    ok(vars(t).every((n) => vars(h).includes(n)), id + ' 纯文本变量未出现在 HTML');
  }
}
const c = ['html', 'txt'].map((e) => readFileSync(D + 'invite-closed-door.' + e, 'utf8')).join('').toLowerCase();
for (const w of ['嘉宾', '议程', 'guest', 'agenda', 'highlight']) ok(!c.includes(w), '闭门会版含 ' + w);
ok(c.includes('提交申请') && !c.includes('立即报名'), '闭门会版按钮不是「提交申请」');
const n = (p) => ids.filter((x) => x.startsWith(p)).length;
ok(n('invite-') === 3, '邀请变体应为 3 个（通用 + 会员专享 + 闭门会），实际 ' + n('invite-'));
ok(n('result-') === 4, '报名结果变体应为 4 个');
ok(n('reminder-') === 2, '提醒变体应为 2 个');
const mem = byId.get('invite-member');
ok(mem && mem.coverage === 'member', '会员专享应为独立变体 invite-member');
ok(mem && mem.primary_button === '会员通道报名', '会员版按钮文案不符');

console.log(bad.length
  ? 'FAIL ' + bad.length + ' ' + bad.join(' | ')
  : 'OK offline variants=' + ids.length + ' invites=' + n('invite-') + ' results=' + n('result-') + ' reminders=' + n('reminder-') + ' subject<=25 preheader<=40 vars_sync=yes parser_order_independent=yes fails=0');
process.exitCode = bad.length ? 1 : 0;
