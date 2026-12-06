// 反向对照：按 docs/checks/neg-cases.json 的声明破坏 manifest，
// 在仓库的临时副本里跑 check.mjs，确认期望的断言真的由 PASS 变 FAIL；
// 永远全绿的用例等于没有用例。脚本不读任何环境变量、不接受外部清单路径输入。
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = JSON.parse(readFileSync(join(ROOT, 'templates', 'manifest.json'), 'utf8'));
const specs = JSON.parse(readFileSync(join(ROOT, 'docs', 'checks', 'neg-cases.json'), 'utf8'));

const clone = () => JSON.parse(JSON.stringify(base));

function apply(manifest, mutations) {
  for (const m of mutations) {
    const v = manifest.variants.find((x) => x.id === m.variant);
    if (m.op === 'remove_variant') {
      manifest.variants = manifest.variants.filter((x) => x.id !== m.variant);
    } else if (m.op === 'set_primary_button') {
      v.primary_button = m.value;
    } else if (m.op === 'set_subject') {
      v.subject = m.value;
    } else if (m.op === 'add_variable') {
      v.variables.push(m.value);
    } else if (m.op === 'remove_variable') {
      v.variables = v.variables.filter((x) => x.name !== m.name);
    } else if (m.op === 'set_variable_sample') {
      v.variables.find((x) => x.name === m.name).sample = m.value;
    } else if (m.op === 'set_applicable_types') {
      v.applicable_event_types = m.value;
    } else if (m.op === 'replace_in_file') {
      // 文件级改动：用于证明安全用例能抓住未转义的渲染实现
      continue;
    } else {
      throw new Error('未知改动 op=' + m.op);
    }
  }
  return manifest;
}

// 每个用例一份仓库副本，只改副本里的清单；源仓库保持只读
const workDir = join(tmpdir(), 'clawhunt-2707-neg');
rmSync(workDir, { recursive: true, force: true });
mkdirSync(workDir, { recursive: true });

const rows = [];
let bad = 0;
for (const c of specs.cases) {
  const dir = join(workDir, c.id);
  cpSync(ROOT, dir, {
    recursive: true,
    filter: (p) => !p.includes('node_modules') && !p.includes('.git') && !p.includes('screenshots') && !p.includes('rendered'),
  });
  const target = join(dir, 'templates', 'manifest.json');
  const nextManifest = apply(clone(), c.mutate);
  writeFileSync(target, JSON.stringify(nextManifest, null, 2) + '\n', 'utf8');
  // 文件级改动：把副本里的实现改坏，验证对应用例确实会红
  for (const m of c.mutate) {
    if (m.op !== 'replace_in_file') continue;
    const file = join(dir, m.file);
    const src = readFileSync(file, 'utf8');
    if (!src.includes(m.from)) throw new Error(c.id + ' 找不到待篡改片段: ' + m.from);
    writeFileSync(file, src.split(m.from).join(m.to), 'utf8');
  }
  const r = spawnSync(process.execPath, [join(dir, 'scripts', 'check.mjs')], { cwd: dir, encoding: 'utf8' });
  const hit = (r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('FAIL') && l.includes(c.expect_fail));
  const verdict = r.status !== 0 && hit ? 'RED_AS_EXPECTED' : 'STILL_GREEN_BAD';
  if (verdict !== 'RED_AS_EXPECTED') bad += 1;
  console.log('CASE ' + c.id + '  exit=' + r.status + '  ' + verdict);
  console.log('  scenario: ' + c.desc);
  if (hit) console.log('  ' + hit.trim());
  rows.push({ id: c.id, scenario: c.desc, exit: r.status, verdict, failed_line: hit ? hit.trim() : null });
  rmSync(dir, { recursive: true, force: true });
}

console.log('');
console.log('SUMMARY negative=' + rows.length + ' red=' + rows.filter((x) => x.verdict === 'RED_AS_EXPECTED').length + ' unexpected_green=' + bad);
process.exit(bad > 0 ? 1 : 0);
