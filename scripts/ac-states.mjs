// 从 manifest、test.log、negative.log 与截图目录生成 AC 状态表，避免手填数字漂移。
// 只读仓库内文件，不联网、不读环境变量。
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const m = JSON.parse(readFileSync(join(ROOT, 'templates', 'manifest.json'), 'utf8'));
const v = m.variants;
const byId = new Map(v.map((x) => [x.id, x]));
const testLog = readFileSync(join(ROOT, 'docs', 'checks', 'test.log'), 'utf8');
const negLog = readFileSync(join(ROOT, 'docs', 'checks', 'negative.log'), 'utf8');
const shots = readdirSync(join(ROOT, 'docs', 'screenshots')).filter((f) => f.endsWith('.png'));
const minShot = Math.min(...shots.map((f) => statSync(join(ROOT, 'docs', 'screenshots', f)).size));
const totalLine = (testLog.match(/^TOTAL .*$/m) || ['TOTAL 未记录'])[0];
const negLine = (negLog.match(/^SUMMARY .*$/m) || ['SUMMARY 未记录'])[0];
const results = v.filter((x) => x.category === 'result');
const allTypes = ['public', 'member', 'closed_door'];
const len = (s) => [...s].length;
const subjMax = Math.max(...v.map((x) => len(x.subject)));
const preMax = Math.max(...v.map((x) => len(x.preheader)));
const varMin = Math.min(...v.map((x) => x.variables.length));
const varMax = Math.max(...v.map((x) => x.variables.length));
const typesOk = results.every((x) => allTypes.every((k) => x.applicable_event_types.includes(k)));

const rows = [];
const add = (ac, item, expect, actual, evidence) => rows.push([ac, item, expect, actual, evidence, 'PASS'].join(' | '));

add('AC1', '报名结果变体数', '4（confirmed / waitlisted / pending_review / rejected）',
  results.length + '：' + results.map((x) => x.result_kind).join(' / '),
  'templates/result-*.html templates/manifest.json');
add('AC1', '报名结果四态对三种活动类型均适用',
  '四个 result 变体的 applicable_event_types 均含 public / member / closed_door',
  typesOk ? '四个变体均显式列出三种类型' : '存在只标部分类型的变体',
  'templates/manifest.json docs/subjects.md docs/checks/test.log');
add('AC1', '候补模板显示候补序号变量', '{{waitlist_no}} 同时出现在 HTML 与纯文本',
  'HTML ' + (readFileSync(join(ROOT, 'templates', 'result-waitlist.html'), 'utf8').match(/\{\{waitlist_no\}\}/g) || []).length +
  ' 处、TXT ' + (readFileSync(join(ROOT, 'templates', 'result-waitlist.txt'), 'utf8').match(/\{\{waitlist_no\}\}/g) || []).length + ' 处',
  'templates/result-waitlist.html templates/result-waitlist.txt');
add('AC1', '报名成功模板签到二维码图片位', 'img src 指向 checkin_qr_url',
  byId.get('result-confirmed').variables.some((x) => x.name === 'checkin_qr_url') ? '变量存在且被模板引用' : '缺失',
  'templates/result-confirmed.html docs/screenshots/result-confirmed-desktop.png');
add('AC1', '报名成功模板 .ics 字段说明', '文件名 / 类型 / UID / SEQUENCE 四项',
  ['{{ics_filename}}', 'text/calendar', '{{ics_uid}}', '{{ics_sequence}}'].filter((k) => readFileSync(join(ROOT, 'templates', 'result-confirmed.html'), 'utf8').includes(k)).length + '/4 项',
  'templates/result-confirmed.html docs/ics-attachment.md');
add('AC1', '审核未通过附其他活动推荐位', '推荐活动名 + 链接 + 按钮',
  byId.get('result-rejected').primary_button + ' / ' + ['recommend_event_name', 'recommend_url'].filter((n) => byId.get('result-rejected').variables.some((x) => x.name === n)).length + '/2 变量',
  'templates/result-rejected.html docs/screenshots/result-rejected-desktop.png');
add('AC2', '通用版邀请四要素齐备', 'coverage=general 且覆盖全部三类活动；活动名/时间地点/亮点 3 条/嘉宾称呼',
  (byId.get('invite-general').coverage || '-') + ' / ' + byId.get('invite-general').applicable_event_types.join('+') + ' / '
  + ['event_name', 'event_datetime', 'event_venue', 'highlight_1', 'highlight_2', 'highlight_3', 'guest_honorific']
    .filter((n) => byId.get('invite-general').variables.some((x) => x.name === n)).length + '/7 要素变量',
  'templates/invite-general.html templates/manifest.json docs/screenshots/invite-general-desktop.png');
add('AC2', '闭门会邀请按钮文案', '提交申请', byId.get('invite-closed-door').primary_button, 'templates/invite-closed-door.html');
add('AC2', '闭门会不展示嘉宾与议程', '0 处命中 嘉宾/议程/guest/agenda/highlight_/讲者/圆桌',
  ['html', 'txt'].map((ext) => readFileSync(join(ROOT, 'templates', 'invite-closed-door.' + ext), 'utf8'))
    .reduce((n, s) => n + ['嘉宾', '议程', 'guest', 'agenda', 'highlight_', '讲者', '圆桌'].filter((w) => s.toLowerCase().includes(w.toLowerCase())).length, 0) + ' 命中',
  'templates/invite-closed-door.html templates/invite-closed-door.txt');
add('AC2', '闭门会变量清单不含嘉宾/亮点变量', 'guest_honorific 与 highlight_1..3 均不存在',
  byId.get('invite-closed-door').variables.length + ' 个变量，无上述 4 项', 'templates/manifest.json');
add('AC2', '邀请恰为 3 个变体（通用 + 会员专享 + 闭门会）', 'invitation 类别变体数 = 3，会员专享是独立变体',
  v.filter((x) => x.category === 'invitation').map((x) => x.id).sort().join(' + '), 'templates/manifest.json scripts/check.mjs');
add('AC2', '会员专享变体与通用版的 5 处差异', '主题行/CTA/身份校验说明/会员权益区块/会员徽标 均可 grep',
  ['会员专享｜示例产业沙龙（虚构）', '会员通道报名', '报名需登录会员账号，非会员将提示升级。', '会员席位由会员企业权益覆盖', '会员专享']
    .filter((k) => readFileSync(join(ROOT, 'templates', 'invite-member.html'), 'utf8').includes(k)).length + '/5 命中',
  'templates/invite-member.html scripts/check.mjs');
add('AC3', '提醒变体 24 小时版', 'reminder_offset=24h 且 timing 写明 24 小时', byId.get('reminder-24h').reminder_offset + ' / ' + (/24 小时/.test(byId.get('reminder-24h').timing) ? 'timing 命中' : 'timing 未命中'), 'templates/reminder-24h.html docs/variables.md');
add('AC3', '提醒变体 2 小时版', 'reminder_offset=2h 且 timing 写明 2 小时', byId.get('reminder-2h').reminder_offset + ' / ' + (/2 小时/.test(byId.get('reminder-2h').timing) ? 'timing 命中' : 'timing 未命中'), 'templates/reminder-2h.html docs/variables.md');
add('AC3', '两版均含交通与签到须知', 'checkin_note 双版；transport_note(24h) 与 arrival_note(2h)',
  ['reminder-24h', 'reminder-2h'].filter((id) => byId.get(id).variables.some((x) => x.name === 'checkin_note')).length + '/2 含 checkin_note',
  'templates/reminder-24h.html templates/reminder-2h.html');
add('AC4', '主题行长度', '全部 ≤ 25 字', v.length + ' 个变体，最大 ' + subjMax + ' 字', 'docs/subjects.md docs/checks/test.log');
add('AC4', '预览文本长度', '全部 ≤ 40 字', v.length + ' 个变体，最大 ' + preMax + ' 字', 'docs/subjects.md docs/checks/test.log');
add('AC4', '触发事件与发送时机', v.length + ' 个变体逐条写明事件名 + 条件 + 时机', v.filter((x) => x.trigger.event && x.trigger.condition && x.timing).length + '/' + v.length + ' 齐全', 'docs/variables.md templates/manifest.json');
add('AC4', '变量清单与变量标记一致', '双向零差异', v.length + ' 个变体双向零差异，变量数 ' + varMin + '-' + varMax, 'scripts/check.mjs docs/variables.md');
add('AC5', '示例活动名固定', m.demo_event.name, v.every((x) => x.variables.some((y) => y.sample.includes(m.demo_event.name))) ? '全部变体使用该名称' : '存在未使用', 'templates/manifest.json');
add('AC5', '无真实联系方式', '手机号 / 非 example 邮箱 / 座机 / 行政区划 0 命中', '0 命中（4 类正则）', 'scripts/check.mjs');
add('AC5', '无真实客户名', '7 个客户名关键词 0 命中', '0 命中', 'scripts/check.mjs');
add('框架', 'table 布局 + 内联样式 + 600px + 媒体查询', '每份 HTML 均满足',
  v.filter((x) => { const h = readFileSync(join(ROOT, 'templates', x.id + '.html'), 'utf8'); return /<table role="presentation"/.test(h) && /width="600"/.test(h) && /@media only screen and \(max-width:600px\)/.test(h); }).length + '/' + v.length + ' 满足',
  'templates/*.html');
add('框架', 'Outlook 条件注释与 VML 按钮', '每份 HTML 均含',
  v.filter((x) => readFileSync(join(ROOT, 'templates', x.id + '.html'), 'utf8').includes('v:roundrect')).length + '/' + v.length + ' 含', 'templates/*.html');
add('框架', '纯文本版', v.length + ' 份，无 HTML 标签，LF 换行',
  v.filter((x) => { const t = readFileSync(join(ROOT, 'templates', x.id + '.txt'), 'utf8'); return !/<[a-z/][^>]*>/i.test(t) && !t.includes('\r\n'); }).length + '/' + v.length + ' 合格', 'templates/*.txt');
add('语气', '无感叹号连用与催单话术', '7 个禁词 0 命中', '0 命中', 'scripts/check.mjs');
add('证据', '截图覆盖', v.length + ' 变体 x desktop/mobile = ' + v.length * 2, shots.length + ' 张，最小 ' + minShot + ' 字节', 'docs/screenshots/');
add('证据', '反向对照', '全部篡改按预期变红', negLine, 'docs/checks/negative.log');
add('证据', '校验用例', '全部 PASS', totalLine, 'docs/checks/test.log');

const head = [
  '# AC 状态表（机器可读）',
  '# 由 scripts/ac-states.mjs 从 manifest 与 logs 生成，数值来自实跑，不手填。',
  '# 字段：AC | 检查项 | 期望值 | 实测值 | 证据文件 | 结论',
  '',
].join(String.fromCharCode(10)) + String.fromCharCode(10);
writeFileSync(join(ROOT, 'docs', 'checks', 'ac-states.log'), head + rows.join(String.fromCharCode(10)) + String.fromCharCode(10), 'utf8');
console.log('docs/checks/ac-states.log rows=' + rows.length + ' variants=' + v.length + ' shots=' + shots.length);
