// 渲染与注入：模板是静态资产，变量一律经本文件注入。
// 约定：URL 类变量走 safeUrl（只放行 https），文本类变量走 escapeHtml（五种字符转义）。
// 用法：node scripts/render.mjs                          渲染全部变体的示例快照
//       node scripts/render.mjs --variant <id> --vars <json> --out <html>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = join(ROOT, 'templates', 'manifest.json');

export const escapeHtml = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// 允许的主机名清单：示例邮件用的全是虚构域名，实际部署时由客户替换成自己的域名。
// 必须用集合精确匹配，不能用 endsWith('.example.com')：那会把 evil-example.com 放进来。
export const ALLOWED_HOSTS = new Set([
  'example.com',
  'www.example.com',
  'events.example.com',
  'forms.example.com',
]);

// 只放行 https + 白名单主机：先按 URL 规范解析（协议归一化为小写、去首尾空格），
// 再校验协议与主机名；相对路径、javascript:/data:/vbscript:/http:、主机不在清单一律抛错，不做静默降级
export function safeUrl(value) {
  const s = String(value).trim();
  if (/[\u0000-\u001f\u007f]/.test(s)) throw new Error('URL 含控制字符: ' + JSON.stringify(s));
  let u;
  try { u = new URL(s); } catch (err) { throw new Error('URL 无法解析: ' + JSON.stringify(s.slice(0, 80))); }
  if (u.protocol !== 'https:') throw new Error('URL 协议不允许: ' + u.protocol);
  if (!u.hostname) throw new Error('URL 缺少主机名: ' + JSON.stringify(s.slice(0, 80)));
  if (!ALLOWED_HOSTS.has(u.hostname.toLowerCase())) throw new Error('URL 主机不在允许清单: ' + u.hostname);
  return u.href;
}

// 变量名以 _url 结尾，或属于 IMAGE_VARS，按 URL 处理；其余按文本
const isUrlVar = (name) => name.endsWith('_url') || name === 'checkin_qr_url';
const SNAPSHOT_RELATIVE = new Set(['checkin_qr_url']);

function fill(template, vars, variant, opts) {
  return template.replace(/\{\{([a-z0-9_]+)\}\}/g, (whole, name) => {
    if (!Object.prototype.hasOwnProperty.call(vars, name)) {
      throw new Error(variant + ' 缺少变量 ' + name + ' 的值');
    }
    const raw = vars[name];
    if (isUrlVar(name)) {
      if (opts.snapshot && SNAPSHOT_RELATIVE.has(name)) return escapeHtml(String(raw));
      return escapeHtml(safeUrl(raw));
    }
    return escapeHtml(raw);
  });
}

export function renderVariant(id, vars, opts = {}) {
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const v = manifest.variants.find((x) => x.id === id);
  if (!v) throw new Error('未知变体 ' + id);
  const html = fill(readFileSync(join(ROOT, 'templates', id + '.html'), 'utf8'), vars, id, opts);
  const txt = fill(readFileSync(join(ROOT, 'templates', id + '.txt'), 'utf8'), vars, id, opts);
  // 变量值为空串时移除整行，避免留下空白段落
  return {
    html: html.replace(/\n +<tr>\n +<td class="px" style="padding:[^"]*">\s*<\/td>\n +<\/tr>/g, ''),
    txt: txt.replace(/\n{3,}/g, '\n\n'),
  };
}

function snapshotAll() {
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const outDir = join(ROOT, 'templates', 'rendered');
  mkdirSync(outDir, { recursive: true });
  const rows = [];
  for (const variant of manifest.variants) {
    const vars = {};
    for (const x of variant.variables) vars[x.name] = x.sample;
    if (variant.id === 'invite-general' || variant.id === 'invite-member') vars.member_note = '';
    if (Object.prototype.hasOwnProperty.call(vars, 'checkin_qr_url')) vars.checkin_qr_url = '../../assets/checkin-qr-sample.png';
    const out = renderVariant(variant.id, vars, { snapshot: true });
    writeFileSync(join(outDir, variant.id + '.html'), out.html, 'utf8');
    writeFileSync(join(outDir, variant.id + '.txt'), out.txt, 'utf8');
    rows.push({ id: variant.id, category: variant.category, subject: variant.subject, preheader: variant.preheader, primary_button: variant.primary_button, html_bytes: Buffer.byteLength(out.html, 'utf8'), text_bytes: Buffer.byteLength(out.txt, 'utf8') });
    console.log('rendered ' + variant.id + '  html=' + Buffer.byteLength(out.html, 'utf8') + 'B  txt=' + Buffer.byteLength(out.txt, 'utf8') + 'B');
  }
  writeFileSync(join(outDir, 'index.json'), JSON.stringify({ note: '渲染快照：变量已替换为 manifest 中的虚构示例值，checkin_qr_url 指向仓库内示例二维码', variants: rows }, null, 2) + '\n', 'utf8');
  console.log('OK variants=' + rows.length);
}

// 仅在被当作脚本执行时跑 CLI；被 import 时只导出纯函数，便于测试
const isEntry = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
const argv = isEntry ? process.argv.slice(2) : [];
const arg = (k) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : null;
};
if (isEntry && argv.includes('--variant')) {
  const id = arg('--variant');
  const vars = JSON.parse(readFileSync(arg('--vars'), 'utf8'));
  const out = renderVariant(id, vars);
  const target = arg('--out');
  if (target) writeFileSync(target, out.html, 'utf8');
  console.log('rendered ' + id + '  html=' + Buffer.byteLength(out.html, 'utf8') + 'B  txt=' + Buffer.byteLength(out.txt, 'utf8') + 'B');
} else if (isEntry) {
  snapshotAll();
}
