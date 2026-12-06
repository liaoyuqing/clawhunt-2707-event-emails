// verify-standalone.mjs —— 独立校验：只读 templates/，不 import 仓库任何脚本
import { readFileSync } from 'node:fs';
const D = 'templates/', bad = [], ok = (c, m) => { if (!c) bad.push(m); };
const man = JSON.parse(readFileSync(D + 'manifest.json', 'utf8')).variants;
ok(man.length >= 9, '变体数不足');
for (const v of man) {
  ok([...v.subject].length <= 25, v.id + ' 主题行 >25');
  ok([...v.preheader].length <= 40, v.id + ' 预览 >40');
  ok(v.trigger && v.trigger.event && v.trigger.to && v.trigger.condition && v.timing, v.id + ' 缺触发/时机');
  const t = readFileSync(D + v.id + '.html', 'utf8') + readFileSync(D + v.id + '.txt', 'utf8');
  const used = [...new Set([...t.matchAll(/\{\{([a-z0-9_]+)\}\}/g)].map((m) => m[1]))].sort();
  ok(JSON.stringify(used) === JSON.stringify(v.variables.map((x) => x.name).sort()), v.id + ' 变量清单不一致');
}
const id = man.map((v) => v.id);
for (const n of ['invite-general','invite-member','invite-closed-door','result-confirmed','result-waitlist','result-pending','result-rejected','reminder-24h','reminder-2h','thankyou'])
  ok(id.includes(n), '缺 ' + n);
const cd = readFileSync(D + 'invite-closed-door.html', 'utf8') + readFileSync(D + 'invite-closed-door.txt', 'utf8');
for (const w of ['嘉宾','议程','guest','agenda','highlight']) ok(!cd.toLowerCase().includes(w), '闭门会版含 ' + w);
ok(cd.includes('提交申请') && !cd.includes('立即报名'), '闭门会版按钮不是「提交申请」');
const all = man.map((v) => readFileSync(D + v.id + '.html', 'utf8') + readFileSync(D + v.id + '.txt', 'utf8')).join('');
for (const r of [/(?<!\d)1[3-9]\d{9}(?!\d)/, /[\w.+-]+@(?!example\.)[\w-]+\.[a-z]{2,}/i, /0\d{2,3}-\d{7,8}/]) ok(!r.test(all), '命中真实信息 ' + r);
console.log(bad.length ? 'FAIL ' + bad.join(' | ') : 'OK variants=' + man.length + ' fails=0');
process.exitCode = bad.length ? 1 : 0;