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
  'invite-general': '品牌行+通用版标签、大标题含收件人称呼、活动名与时间地点席位卡、3 条亮点、嘉宾称呼、立即报名按钮、退订页脚',
  'invite-member': '会员专享徽标、会员层级标签、会员席位与优先说明、会员身份校验说明、会员价 0 元区块、3 条会员权益、会员通道报名按钮',
  'invite-closed-door': '闭门会标签、时间/席位/参会范围/地点披露说明/申请截止、提交申请按钮；无嘉宾与议程区块',
  'result-confirmed': '报名成功徽标、时间地点票号卡、168x168 签到二维码与票号、加入日历按钮、日历附件四字段表',
  'result-waitlist': '候补中徽标、候补序号大字 7、候补规则说明、最晚通知与确认时限、确认继续候补按钮',
  'result-pending': '待审核徽标、申请单号/审核时长/预计结果卡、补充材料说明、查看申请状态按钮',
  'result-rejected': '本次未能安排徽标、结论句与致谢句、推荐活动名/时间/说明卡、浏览其他活动按钮',
  'reminder-24h': '24 小时徽标、时间地点签到卡、签到须知段、交通指引段、查看签到码按钮',
  'reminder-2h': '2 小时徽标、到场指引/签到须知/座位/票号四项卡、查看签到码按钮',
  'thankyou': '感谢标题、资料包/演讲材料/回放/有效期卡、下载资料按钮、问卷链接、下次活动预告卡与报名链接',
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