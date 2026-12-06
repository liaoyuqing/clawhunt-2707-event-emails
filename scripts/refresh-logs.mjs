// 重新生成 docs/checks/ 下的两份日志：统一 LF、无 BOM，避免 Windows 重定向带出 CRLF/BOM。
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function runAndSave(script, outFile) {
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', script)], { cwd: ROOT, encoding: 'utf8' });
  const stdout = (r.stdout || '').replace(/\r\n/g, '\n');
  writeFileSync(join(ROOT, 'docs', 'checks', outFile), stdout, 'utf8');
  console.log(outFile + '  exit=' + r.status + '  lines=' + stdout.replace(/\n$/, '').split('\n').length);
  return r.status;
}

const a = runAndSave('check.mjs', 'test.log');
const b = runAndSave('run-negative.mjs', 'negative.log');
process.exit(a === 0 && b === 0 ? 0 : 1);