// 生成截图索引：文件名、像素尺寸、字节数、画面要点。像素尺寸从 PNG 头里读，不靠记忆。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(ROOT, 'docs', 'screenshots');

function pngSize(buf) {
  if (buf.toString('ascii', 1, 4) !== 'PNG') throw new Error('not png');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

const NOTES = {
  'invite-general': '收件人称呼+活动名+活动类型、时间地点席位一行、3 条看点与嘉宾称呼、立即报名按钮、退订页脚',
  'invite-closed-door': '闭门会说明、席位/参会范围、地点披露与申请截止/审核时长、提交申请按钮；无嘉宾与议程',
  'result-confirmed': '成功说明、签到二维码 168x168 与签到须知、日历附件四字段、加入日历按钮',
  'result-waitlist': '候补序号 {{waitlist_no}}、候补规则、确认继续候补按钮',
  'result-pending': '申请单号、审核时长与预计结果、查看申请状态按钮',
  'result-rejected': '结论句、推荐活动名/时间/说明、浏览其他活动按钮',
  'reminder-24h': '明日开始说明、签到时间与须知、交通须知、签到二维码、查看签到码按钮',
  'reminder-2h': '2 小时后开始说明、座位与票号、到场/签到/交通三项须知、签到二维码、查看签到码按钮',
  'thankyou': '感谢出席、资料/讲义/回放与有效期、下载资料与填写问卷按钮、下一场预告',
};

const files = readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
const rows = [];
for (const f of files) {
  const buf = readFileSync(join(dir, f));
  const { w, h } = pngSize(buf);
  const [id, view] = f.replace('.png', '').split('-').reduce((acc, part) => {
    if (part === 'desktop' || part === 'mobile') { acc[1] = part; } else { acc[0] = acc[0] ? acc[0] + '-' + part : part; }
    return acc;
  }, ['', '']);
  rows.push({ file: f, variant: id, view, width: w, height: h, bytes: buf.length, note: NOTES[id] || '' });
}

const header = ['# 截图索引', '# 字段：文件 | 变体 | 视口 | 宽 | 高 | 字节 | 画面要点', ''];
const body = rows.map((r) => [r.file, r.variant, r.view, r.width, r.height, r.bytes, r.note].join(' | '));
writeFileSync(join(ROOT, 'docs', 'checks', 'screenshot-index.log'), header.concat(body).join('\n') + '\n', 'utf8');
for (const r of rows) console.log(r.file + '  ' + r.width + 'x' + r.height + '  ' + r.bytes + 'B');
console.log('OK shots=' + rows.length + ' desktop=' + rows.filter((r) => r.view === 'desktop').length + ' mobile=' + rows.filter((r) => r.view === 'mobile').length);