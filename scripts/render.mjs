import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(ROOT, 'templates', 'manifest.json'), 'utf8'));

const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 渲染快照用 manifest 里的虚构示例值；checkin_qr_url 指向仓库内示例二维码，避免截图出现破图
function sampleFor(variant) {
  const data = {};
  for (const v of variant.variables) data[v.name] = v.sample;
  if (variant.id === 'invite-public') data.member_note = '';
  if (Object.prototype.hasOwnProperty.call(data, 'checkin_qr_url')) {
    data.checkin_qr_url = '../../assets/checkin-qr-sample.png';
  }
  return data;
}

const fillHtml = (html, data) => {
  let out = html.replace(/\{\{([a-z0-9_]+)\}\}/g, (m, name) =>
    (Object.prototype.hasOwnProperty.call(data, name) ? escapeHtml(data[name]) : m));
  // 变量值为空串时移除整行，避免留下空白段落
  out = out.replace(/\n {8}<tr>\n {10}<td class="px" style="padding:[^"]*">\s*<\/td>\n {8}<\/tr>/g, '');
  return out;
};

const fillText = (text, data) => {
  let out = text.replace(/\{\{([a-z0-9_]+)\}\}/g, (m, name) =>
    (Object.prototype.hasOwnProperty.call(data, name) ? data[name] : m));
  // 纯文本同理：空值行连同随之而来的连续空行一起压缩为一个
  out = out.replace(/\n{3,}/g, '\n\n');
  return out;
};

const outDir = join(ROOT, 'templates', 'rendered');
mkdirSync(outDir, { recursive: true });

const rendered = [];
for (const variant of manifest.variants) {
  const data = sampleFor(variant);
  const html = readFileSync(join(ROOT, 'templates', variant.id + '.html'), 'utf8');
  const txt = readFileSync(join(ROOT, 'templates', variant.id + '.txt'), 'utf8');
  const htmlOut = fillHtml(html, data);
  const txtOut = fillText(txt, data);
  writeFileSync(join(outDir, variant.id + '.html'), htmlOut, 'utf8');
  writeFileSync(join(outDir, variant.id + '.txt'), txtOut, 'utf8');
  rendered.push({
    id: variant.id,
    category: variant.category,
    subject: variant.subject,
    preheader: variant.preheader,
    primary_button: variant.primary_button,
    html_bytes: Buffer.byteLength(htmlOut, 'utf8'),
    text_bytes: Buffer.byteLength(txtOut, 'utf8'),
  });
  console.log('rendered ' + variant.id + '  html=' + Buffer.byteLength(htmlOut, 'utf8') + 'B  txt=' + Buffer.byteLength(txtOut, 'utf8') + 'B');
}
writeFileSync(join(outDir, 'index.json'), JSON.stringify({
  note: '渲染快照：变量已替换为 manifest 中的虚构示例值，checkin_qr_url 指向仓库内示例二维码',
  variants: rendered,
}, null, 2) + '\n', 'utf8');
console.log('OK variants=' + rendered.length);
