// fold.mjs —— 把某个变体 HTML 的 <body> 段投影成「可贴进字符预算的折叠视图」。
// 折叠是单向、确定性的三步（R1/R2/R3），只抹掉与「结构+文案」无关的东西：
//   R1 去掉每行行首缩进（模板用 2 空格层级，视图内统一左对齐）
//   R2 每个 style="…" 的属性值替换成单个 ·（样式值见仓库文件与附件直链）
//   R3 删除空行
// 结构与文案（标签、属性名、class、href/src 的 {{变量}}、可见文字）逐字保留，
// 故折叠后仍可数标签、可 grep 变量、可核对按钮文案；样式值不在视图内，需看原文件。
// 用法：node scripts/fold.mjs <variant>   （打印折叠后的 body 段，供交付正文内嵌）
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const bodyOf = (html) => {
  const i = html.indexOf('<body');
  const j = html.indexOf('</body>');
  if (i < 0 || j < 0) throw new Error('找不到 <body> 段');
  return html.slice(i, j + '</body>'.length);
};

export const foldBody = (html) => bodyOf(html)
  .replace(/ style="[^"]*"/g, ' style="·"')
  .split('\n')
  .map((l) => l.replace(/^\s+/, ''))
  .filter((l) => l.trim() !== '')
  .join('\n');

const isEntry = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isEntry) {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
  const id = process.argv[2];
  if (!id) { console.error('用法: node scripts/fold.mjs <variant>'); process.exit(2); }
  const html = readFileSync(join(ROOT, 'templates', id + '.html'), 'utf8');
  const out = foldBody(html);
  process.stdout.write(out + '\n');
}
