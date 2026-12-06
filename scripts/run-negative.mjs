// 反向对照：按 docs/checks/neg-cases.json 的声明破坏 manifest，
// 在仓库的临时副本里跑 check.mjs，确认期望的断言真的由 PASS 变 FAIL；
// 永远全绿的用例等于没有用例。脚本不读任何环境变量、不接受外部清单路径输入。
import './_policy-env.mjs'; // 必须第一条：本进程与派生的子进程都需要白名单（部署时改用真实 env）
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';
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
    } else if (m.op === 'replace_in_file' || m.op === 'remove_file') {
      // 文件级改动：用于证明安全用例能抓住未转义的渲染实现 / 配置缺失时 fail-closed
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
  // 文件级移除：把副本里的某个文件挪走（用于证明 fail-closed 生效），不需要用字符串替换伪造
  for (const m of c.mutate) {
    if (m.op !== 'remove_file') continue;
    const target = join(dir, m.file);
    if (!existsSync(target)) throw new Error(c.id + ' 待移除文件不存在: ' + m.file);
    rmSync(target, { force: true });
  }
  // 两条独立命令各自取退出码与输出：check 是主回归，第二条用于验证「白名单文件缺失时渲染/审计必须拒绝工作」
  // 子进程的白名单必须指向「副本自己」的配置，否则删副本里的文件对子进程无效；
  // env_unset 的用例则把两个变量都摘掉，验证没有注入时两条脚本都拒绝工作。
  const childEnv = () => {
    const e = { ...process.env };
    if (c.env_unset) {
      delete e.EMAIL_HOST_POLICY;
      delete e.EMAIL_HOST_POLICY_FILE;
      e.EMAIL_HOST_POLICY_NO_DEFAULT = '1';
    } else {
      e.EMAIL_HOST_POLICY_FILE = join(dir, 'config', 'allowed-hosts.example.json');
    }
    return e;
  };
  const run = (script) => spawnSync(process.execPath, [join(dir, 'scripts', script)], { cwd: dir, encoding: 'utf8', env: childEnv() });
  const r = run('check.mjs');
  const extra = c.expect_command ? run(c.expect_command) : null;
  const combined = (r.stdout || '') + (r.stderr || '');
  const all = combined.split(/\r?\n/);
  const allCmd = extra ? ((extra.stdout || '') + (extra.stderr || '')).split(/\r?\n/) : [];
  const hit = allCmd.find((l) => l.includes(c.expect_command_fail || '\u0000')) || all.find((l) => l.startsWith('FAIL') && l.includes(c.expect_fail)) || all.find((l) => l.includes(c.expect_fail));
  const cmdText = (extra && ((extra.stdout || '') + (extra.stderr || ''))) || '';
  const cmdOk = !c.expect_command || (extra.status !== 0 && cmdText.includes(c.expect_command_fail || c.expect_fail) && r.status !== 0);
  const verdict = r.status !== 0 && hit && cmdOk ? 'RED_AS_EXPECTED' : 'STILL_GREEN_BAD';
  if (verdict !== 'RED_AS_EXPECTED') bad += 1;
  console.log('CASE ' + c.id + '  exit=' + r.status + (extra ? '  ' + c.expect_command + ' exit=' + extra.status : '') + '  ' + verdict);
  console.log('  scenario: ' + c.desc);
  if (hit) console.log('  ' + hit.trim());
  rows.push({ id: c.id, scenario: c.desc, exit: r.status, verdict, failed_line: hit ? hit.trim() : null });
  rmSync(dir, { recursive: true, force: true });
}

console.log('');
console.log('SUMMARY negative=' + rows.length + ' red=' + rows.filter((x) => x.verdict === 'RED_AS_EXPECTED').length + ' unexpected_green=' + bad);
process.exit(bad > 0 ? 1 : 0);
