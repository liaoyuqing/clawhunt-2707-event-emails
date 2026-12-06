// 反向对照：按 docs/checks/neg-cases.json 的声明破坏 manifest，在内存里喂给 check.mjs，
// 确认期望的断言真的由 PASS 变 FAIL；永远全绿的用例等于没有用例。
import { readFileSync, writeFileSync } from 'node:fs';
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
    } else if (m.op === 'set_variable_sample') {
      v.variables.find((x) => x.name === m.name).sample = m.value;
    } else {
      throw new Error('未知改动 op=' + m.op);
    }
  }
  return manifest;
}

const dir = join(tmpdir(), 'clawhunt-2707-neg');
const fs = await import('node:fs');
fs.mkdirSync(dir, { recursive: true });

const rows = [];
let bad = 0;
for (const c of specs.cases) {
  const mutated = apply(clone(), c.mutate);
  const file = join(dir, c.id + '.json');
  writeFileSync(file, JSON.stringify(mutated, null, 2), 'utf8');
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'check.mjs')], {
    cwd: ROOT,
    env: { ...process.env, CLAWHUNT_MANIFEST: file },
    encoding: 'utf8',
  });
  const hit = (r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('FAIL') && l.includes(c.expect_fail));
  const verdict = r.status !== 0 && hit ? 'RED_AS_EXPECTED' : 'STILL_GREEN_BAD';
  if (verdict !== 'RED_AS_EXPECTED') bad += 1;
  console.log('CASE ' + c.id + '  exit=' + r.status + '  ' + verdict);
  console.log('  scenario: ' + c.desc);
  if (hit) console.log('  ' + hit.trim());
  rows.push({ id: c.id, scenario: c.desc, exit: r.status, verdict, failed_line: hit ? hit.trim() : null });
}

console.log('');
console.log('SUMMARY negative=' + rows.length + ' red=' + rows.filter((x) => x.verdict === 'RED_AS_EXPECTED').length + ' unexpected_green=' + bad);
process.exit(bad > 0 ? 1 : 0);