#!/usr/bin/env node
// 逐字节核对工具：把一个变体与基准模板做真实的逐行 diff（不是只给行号），
// 并打印 10 份 HTML 的字节数与 sha256，供评审在本地复算。
// 用法：node scripts/diff-variant.mjs <variant-id> [baseline-id]
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'templates');
const BASELINE = 'result-pending';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const lines = (text) => text.replace(/\r\n/g, '\n').split('\n');

// LCS 行级 diff：输出与 unified diff 同形的全文（- 基准侧 / + 变体侧 / 空格 相同行）
function diffLines(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push(' ' + a[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push('-[' + (i + 1) + '] ' + a[i]); i++; }
    else { out.push('+[' + (j + 1) + '] ' + b[j]); j++; }
  }
  while (i < n) { out.push('-[' + (i + 1) + '] ' + a[i]); i++; }
  while (j < m) { out.push('+[' + (j + 1) + '] ' + b[j]); j++; }
  return out;
}

const all = readdirSync(DIR).filter((f) => f.endsWith('.html')).sort();
console.log('== 10 份 HTML：字节数 / sha256 ==');
for (const f of all) {
  const buf = readFileSync(join(DIR, f));
  console.log(f.replace(/\.html$/, '').padEnd(20) + ' ' + String(buf.length).padStart(6) + '  ' + sha256(buf));
}

const target = process.argv[2];
const base = process.argv[3] || BASELINE;
if (!target) {
  console.log('');
  console.log('用法：node scripts/diff-variant.mjs <variant-id> [baseline-id]（默认基准 ' + BASELINE + '）');
  process.exit(0);
}
if (!all.includes(target + '.html')) {
  console.error('没有这个变体：' + target + '；可选 ' + all.map((f) => f.replace(/\.html$/, '')).join(' '));
  process.exit(2);
}
if (!all.includes(base + '.html')) {
  console.error('没有这个基准：' + base);
  process.exit(2);
}
const A = readFileSync(join(DIR, base + '.html'));
const B = readFileSync(join(DIR, target + '.html'));
const la = lines(A.toString('utf8'));
const lb = lines(B.toString('utf8'));
const d = diffLines(la, lb);
const minus = d.filter((x) => x.startsWith('-[')).length;
const plus = d.filter((x) => x.startsWith('+[')).length;
const same = d.filter((x) => x.startsWith(' ')).length;
console.log('');
console.log('== 逐行 diff：' + target + '.html  vs  基准 ' + base + '.html ==');
console.log('baseline bytes=' + A.length + ' sha256=' + sha256(A));
console.log('target   bytes=' + B.length + ' sha256=' + sha256(B));
console.log('lines  baseline=' + la.length + '  target=' + lb.length + '  same=' + same + '  -' + minus + '  +' + plus);
for (const l of d) console.log(l);
