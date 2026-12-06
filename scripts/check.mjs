// 校验脚本：把需求里的硬约束变成可复跑断言。
// 只读 templates/ 与 docs/，不联网；每条用例打印 PASS/FAIL 与实测值。
// 用法：node scripts/check.mjs [--only=关键字]  只跑名字里含该关键字的用例（大小写不敏感）。
import './_policy-env.mjs'; // 必须第一条：在 render.mjs 求值前注入示例白名单（部署时改用真实 env）
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeHtml, escapeAttr, safeUrl, safeUrlOrFallback, renderVariant, ALLOWED_HOSTS, IMAGE_HOSTS, CALENDAR_HOSTS, HOST_POLICY, isAllowedHost, preheaderOf, reversePreheaderStyle } from './render.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const manifestPath = join(ROOT, 'templates', 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
// 导出供反向对照脚本复用：脚本把仓库复制到临时目录后改副本，本文件不读任何环境变量

let pass = 0;
const failures = [];

function test(name, fn) {
  if (ONLY && !name.toLowerCase().includes(ONLY)) {
    skipped += 1;
    console.log('SKIP  ' + name);
    return;
  }
  try {
    const detail = fn();
    pass += 1;
    console.log('PASS  ' + name + (detail ? '  [' + detail + ']' : ''));
  } catch (err) {
    failures.push({ name, message: err.message });
    console.log('FAIL  ' + name + '  -> ' + err.message);
  }
}

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const cjkLen = (s) => [...s].length;

// --only 过滤：给单条 AC 做定点复跑用，被跳过的用例既不计 PASS 也不计 FAIL
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).toLowerCase();
let skipped = 0;

const variants = manifest.variants;
const byId = new Map(variants.map((v) => [v.id, v]));

// ---------- 结构：变体数量与四件套齐全 ----------
test('AC-整体：变体数不少于 9 个', () => {
  assert(variants.length >= 9, '实际 ' + variants.length + ' 个');
  return 'variants=' + variants.length;
});

test('AC-整体：四类邮件齐全（邀请 / 报名结果 / 提醒 / 会后感谢）', () => {
  const need = ['invitation', 'result', 'reminder', 'thankyou'];
  const got = [...new Set(variants.map((v) => v.category))];
  for (const c of need) assert(got.includes(c), '缺少类别 ' + c);
  return got.join(',');
});

test('AC-整体：每个变体都有 HTML 与纯文本两份', () => {
  for (const v of variants) {
    for (const ext of ['html', 'txt']) {
      const p = join(ROOT, 'templates', v.id + '.' + ext);
      assert(existsSync(p), '缺少文件 ' + v.id + '.' + ext);
      assert(statSync(p).size > 200, v.id + '.' + ext + ' 过小');
    }
  }
  return 'files=' + variants.length * 2;
});

// ---------- AC1：报名结果 4 种结果各有独立模板 ----------
test('AC1：报名结果覆盖 confirmed / waitlisted / pending_review / rejected 四种', () => {
  const results = variants.filter((v) => v.category === 'result');
  const kinds = results.map((v) => v.result_kind).sort();
  const need = ['confirmed', 'pending_review', 'rejected', 'waitlisted'];
  assert(JSON.stringify(kinds) === JSON.stringify(need), '实际 ' + kinds.join(','));
  return 'kinds=' + kinds.length;
});

test('AC1：候补模板显示 {{waitlist_no}} 变量', () => {
  const v = byId.get('result-waitlist');
  assert(v, '缺少 result-waitlist 变体');
  const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
  const txt = readFileSync(join(ROOT, 'templates', v.id + '.txt'), 'utf8');
  assert(html.includes('{{waitlist_no}}'), 'HTML 缺少 {{waitlist_no}}');
  assert(txt.includes('{{waitlist_no}}'), '纯文本缺少 {{waitlist_no}}');
  return 'waitlist_no in html+txt';
});

test('AC1：报名成功模板含签到二维码图片位', () => {
  const html = readFileSync(join(ROOT, 'templates', 'result-confirmed.html'), 'utf8');
  assert(/<img\s[^>]*src="\{\{checkin_qr_url\}\}"/.test(html), '缺少 img 图片位');
  assert(/alt="[^"]*二维码[^"]*"/.test(html), '缺少二维码替代文本');
  assert(html.includes('width="168"') && html.includes('height="168"'), '图片位未固定为 1:1 尺寸');
  return 'img 168x168 + alt';
});

test('AC1：报名成功模板含 .ics 附件字段说明（文件名/类型/UID/SEQUENCE）', () => {
  const html = readFileSync(join(ROOT, 'templates', 'result-confirmed.html'), 'utf8');
  for (const key of ['{{ics_filename}}', 'text/calendar', '{{ics_uid}}', '{{ics_sequence}}']) {
    assert(html.includes(key), '缺少字段 ' + key);
  }
  return '4 fields';
});

test('AC1：审核未通过含其他活动推荐位', () => {
  const html = readFileSync(join(ROOT, 'templates', 'result-rejected.html'), 'utf8');
  assert(html.includes('{{recommend_event_name}}'), '缺少推荐活动名称');
  assert(html.includes('{{recommend_url}}'), '缺少推荐活动链接');
  assert(variants.find((v) => v.id === 'result-rejected').primary_button === '浏览其他活动', '推荐按钮文案不符');
  return 'recommend block';
});

// ---------- AC-类型覆盖：3 种活动类型各有独立邀请位 ----------
test('AC-整体：3 种活动类型都有对应邀请变体', () => {
  const kinds = ['public', 'member', 'closed_door'];
  for (const k of kinds) {
    const hit = variants.filter((v) => v.category === 'invitation' && (v.applicable_event_types || []).includes(k));
    assert(hit.length >= 1, '活动类型 ' + k + ' 没有对应邀请变体');
  }
  // 工单要求的「通用版邀请」必须是一个可识别的变体，而不是某种活动专用的那一版
  const g = byId.get('invite-general');
  assert(g, '缺少 invite-general（通用版邀请）');
  assert(g.coverage === 'general', 'invite-general 的 coverage = ' + g.coverage);
  // 通用版必须覆盖全部三类活动：公开、会员专享、闭门会
  for (const k of kinds) {
    assert(g.applicable_event_types.includes(k), '通用版邀请未覆盖活动类型 ' + k);
  }
  // 闭门会另有专用版：通用版覆盖闭门会不等于专用版可以缺位
  const closed = byId.get('invite-closed-door');
  assert(closed && closed.applicable_event_types.includes('closed_door'), '闭门会专用版缺失或未覆盖 closed_door');
  assert(closed.primary_button === '提交申请', '闭门会专用版按钮为 ' + closed.primary_button);
  const invites = variants.filter((v) => v.category === 'invitation');
  assert(invites.length >= 2, '邀请变体只有 ' + invites.length + ' 个');
  return 'invitations=' + invites.length + ' general=3types closed-door=separate';
});

test('AC-整体：每类邮件都标注了适用的活动类型', () => {
  for (const v of variants) {
    assert(Array.isArray(v.applicable_event_types) && v.applicable_event_types.length > 0, v.id + ' 未标注适用活动类型');
    for (const k of v.applicable_event_types) assert(['public', 'member', 'closed_door'].includes(k), v.id + ' 类型非法 ' + k);
  }
  return 'variants=' + variants.length;
});

// 会员专享是**独立变体**（invite-member），不是通用版换一个变量值：
// 5 处差异逐条可 grep——主题行、预览、CTA 文案、会员身份校验说明、会员权益区块与徽标。
test('AC2：会员专享为独立邀请变体，与通用版有 5 处可核差异', () => {
  const invites = variants.filter((v) => v.category === 'invitation').map((v) => v.id).sort();
  assert(invites.length === 3, '邀请变体应为 3 个，实际 ' + invites.join(','));
  assert(invites.join(',') === 'invite-closed-door,invite-general,invite-member', '邀请变体为 ' + invites.join(','));
  const g = byId.get('invite-general');
  const m = byId.get('invite-member');
  assert(m, '缺少 invite-member');
  assert(m.coverage === 'member', 'invite-member 的 coverage = ' + m.coverage);
  assert(JSON.stringify(m.applicable_event_types) === '["member"]', 'invite-member 适用类型 = ' + m.applicable_event_types);
  // ① 主题行与预览都不同
  assert(m.subject !== g.subject, '会员版与通用版主题行相同');
  assert(m.preheader !== g.preheader, '会员版与通用版预览相同');
  // ② CTA 文案不同
  assert(g.primary_button === '立即报名', '通用版按钮 = ' + g.primary_button);
  assert(m.primary_button === '会员通道报名', '会员版按钮 = ' + m.primary_button);
  const mh = readFileSync(join(ROOT, 'templates', 'invite-member.html'), 'utf8');
  const gh = readFileSync(join(ROOT, 'templates', 'invite-general.html'), 'utf8');
  assert(mh.includes('会员通道报名'), '会员版 HTML 缺按钮文案「会员通道报名」');
  assert(!gh.includes('会员通道报名'), '通用版混入了「会员通道报名」');
  // ③ 会员身份校验说明只在会员版
  const VERIFY = '报名需登录会员账号，非会员将提示升级。';
  assert(mh.includes(VERIFY), '会员版缺身份校验说明');
  assert(!gh.includes(VERIFY), '通用版混入了会员身份校验说明');
  // ④ 会员权益区块只在会员版
  for (const kw of ['会员席位由会员企业权益覆盖', '会员专享权益']) assert(mh.includes(kw), '会员版缺「' + kw + '」');
  assert(!gh.includes('会员席位由会员企业权益覆盖') && !gh.includes('会员专享权益'), '通用版混入了会员权益区块');
  // ⑤ 会员徽标与层级标签只在会员版
  assert(/background:#fef3c7[^"]*">会员专享</.test(mh), '会员版缺「会员专享」徽标');
  assert(!/background:#fef3c7[^"]*">会员专享</.test(gh), '通用版混入了「会员专享」徽标');
  assert(m.variables.some((x) => x.name === 'member_tier_label'), '会员版缺 member_tier_label');
  return 'invites=3 member_variant=distinct(5 diffs) btn=' + m.primary_button;
});

// 工单原文「邀请 2」的第一版是通用版（不限定活动类型），
// 因此通用版必须覆盖全部三类活动，而不是只服务其中一类或两类。
test('AC2：通用版邀请的 coverage=general 且覆盖全部三类活动', () => {
  const g = byId.get('invite-general');
  assert(g, '缺少 invite-general 变体');
  assert(g.coverage === 'general', 'coverage = ' + g.coverage);
  const types = g.applicable_event_types.slice().sort();
  assert(types.length === 3, '适用类型数 = ' + types.length);
  assert(types.join('/') === 'closed_door/member/public', '适用类型 = ' + types.join('/'));
  const desc = (g.description || '') + (g.title || '');
  for (const kw of ['通用版', '公开', '会员专享']) assert(desc.includes(kw), '标题与说明未写明 ' + kw);
  return 'coverage=general types=' + types.join('+');
});

// ---------- 安全：变量注入必须转义，URL 必须白名单 ----------
test('安全：escapeHtml 转义 & < > " \' 五个字符', () => {
  const out = escapeHtml('<img src=x onerror=alert(1)>"\'&');
  assert(!out.includes('<'), '输出仍含裸 <');
  assert(!out.includes('"'), '输出仍含裸双引号');
  assert(out.includes('&lt;img'), '未转义 <');
  return 'escaped=' + out.length + 'B';
});

test('安全：属性上下文用 escapeAttr，单引号转成数字实体 &#x27;（不留给单引号属性）', () => {
  const out = escapeAttr("a'b\"c<d>&e");
  assert(!out.includes("'"), '输出仍含裸单引号');
  assert(!out.includes('"'), '输出仍含裸双引号');
  assert(out.includes('&#x27;'), '未把单引号转成 &#x27;');
  assert(out.includes('&amp;') && out.includes('&lt;'), '基础转义丢失');
  return 'attr_escaped=' + out.length + 'B';
});

test('安全：渲染后的 href / src 值里注入单引号也逃不出属性（URL 变量走 escapeAttr）', () => {
  const v = variants.find((x) => x.id === 'result-confirmed');
  const vars = {};
  for (const x of v.variables) vars[x.name] = x.sample;
  // 用一个合法 https 主机但路径里带单引号与双引号，模拟上游拼接
  vars.checkin_qr_url = "https://events.example.com/qr.png?a=1'b\"c";
  const html = renderVariant('result-confirmed', vars, { snapshot: true }).html;
  assert(!/src="[^"]*'/.test(html), 'src 属性里出现裸单引号');
  assert(html.includes('&#x27;') || !html.includes("a=1'"), '单引号未被转义');
  return "src quote-safe, escaped entities present";
});

test('安全：静态审计断言——所有 href / src / action 取值都被双引号包裹', () => {
  let bad = 0;
  const rows = [];
  for (const f of readdirSync(join(ROOT, 'templates')).filter((x) => x.endsWith('.html')).sort()) {
    const html = readFileSync(join(ROOT, 'templates', f), 'utf8');
    for (const m of html.matchAll(/\b(href|src|action)=([^"'][^\s>]*)/g)) { bad += 1; rows.push(f + ' ' + m[1] + '=' + m[2].slice(0, 30)); }
  }
  assert(bad === 0, '未被双引号包裹的属性 ' + bad + ' 处：' + rows.slice(0, 5).join(' | '));
  return 'attrs_quoted=yes templates=' + readdirSync(join(ROOT, 'templates')).filter((x) => x.endsWith('.html')).length;
});

test('安全：safeUrl 拒绝 javascript: / data: / vbscript: / 相对路径 / http: 五种输入', () => {
  const bads = ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)', '/relative/path', 'http://example.com/a'];
  for (const b of bads) {
    let threw = false;
    try { safeUrl(b); } catch (err) { threw = true; }
    assert(threw, 'safeUrl 放行了 ' + b);
  }
  assert(safeUrl('https://example.com/a?b=1') === 'https://example.com/a?b=1', '合法 https 被改写');
  return 'rejected=' + bads.length;
});

test('安全：safeUrl 拒绝后缀欺骗主机 example.com.evil.com', () => {
  // 评审点名的绕过：不能只判 endsWith('.example.com')，否则 example.com.evil.com 会被放行
  const bads = ['https://example.com.evil.com/x', 'https://events.example.com.evil.com/x', 'https://evil-example.com/x'];
  for (const b of bads) {
    let threw = false;
    try { safeUrl(b); } catch (err) { threw = true; }
    assert(threw, 'safeUrl 放行了后缀欺骗主机 ' + b);
  }
  return 'rejected=' + bads.length + ' suffix-trick';
});

test('安全：safeUrl 拒绝白名单之外的主机（含后缀伪装）', () => {
  // 白名单分三级：static 精确、parents 只放行「.」+父域的子域、ticketing 审批后追加。
  // 因此未登记的外部域、后缀伪装域一律拒绝；而 example.com 的子域按设计可以通过。
  const bads = ['https://evil.com/x', 'https://example.com.evil.com/x', 'https://example.com.cn/x', 'https://notexample.com/x'];
  for (const b of bads) {
    let threw = false;
    try { safeUrl(b); } catch (err) { threw = true; }
    assert(threw, 'safeUrl 放行了未登记主机 ' + b);
  }
  return 'rejected=' + bads.length + ' not-listed';
});

test('安全：safeUrl 放行 static 精确主机与 parents 下的新子域（无需改代码）', () => {
  for (const ok of ['https://events.example.com/x?a=1', 'https://forms.example.com/s/0000', 'https://www.example.com/p/0000', 'https://2024.example.com/x', 'https://bjee.example.com/x']) {
    assert(safeUrl(ok) === ok, '白名单主机被拒绝 ' + ok);
  }
  return 'allowed=' + [...ALLOWED_HOSTS].join(',') + ' parents=' + HOST_POLICY.parents.join(',');
});

test('安全：safeUrl 接受大写协议 HTTPS:// 并归一化为 https:', () => {
  // new URL() 会把协议段转小写，因此大写写法属于合法输入而不是需拒绝的边界
  const out = safeUrl('HTTPS://example.com/a');
  assert(out === 'https://example.com/a', '归一化结果 = ' + out);
  assert(safeUrl('HtTpS://example.com/b?x=1') === 'https://example.com/b?x=1', '混合大小写协议未归一化');
  return 'uppercase scheme -> ' + out;
});

test('安全：safeUrl 接受前后空格输入并返回 trim 后的 href', () => {
  const out = safeUrl('  https://example.com/a  ');
  assert(out === 'https://example.com/a', 'trim 后 href = ' + out);
  assert(!/\s/.test(out), '返回值仍含空白字符');
  return 'trimmed -> ' + out;
});

test('安全：renderVariant 遇到 javascript: 等危险协议仍抛错（strictUrl）', () => {
  const v = byId.get('invite-general');
  const vars = {};
  for (const x of v.variables) vars[x.name] = x.sample;
  vars.signup_url = 'javascript:alert(1)';
  let msg = '';
  try { renderVariant('invite-general', vars, { strictUrl: true }); } catch (err) { msg = err.message; }
  assert(/协议不允许/.test(msg), '未抛出协议错误，实际: ' + (msg || '无错误'));
  return 'blocked javascript:';
});

test('安全：未登记主机的链接回落到 fallback 且不产生空 href', () => {
  const v = byId.get('invite-general');
  const vars = {};
  for (const x of v.variables) vars[x.name] = x.sample;
  vars.signup_url = 'https://ticketing.partner-site.com/e/9931';
  const out = renderVariant('invite-general', vars).html;
  assert(!/href=""/.test(out), '渲染结果出现空 href');
  assert(!out.includes('ticketin'), '未登记主机被原样写进邮件');
  assert(/href="https:\/\/example\.com\/events\/fallback\?ref=invite-general-signup_url"/.test(out), '未回落到 fallback_url');
  return 'fallback href ok, no empty href';
});

test('安全：isAllowedHost 三分支（精确 / 子域带点边界 / 拒绝）', () => {
  assert(isAllowedHost('events.example.com') && isAllowedHost('forms.example.com'), 'static 精确主机被拒');
  assert(isAllowedHost('2024.example.com') && isAllowedHost('bjee.example.com'), 'parents 子域被拒');
  for (const h of ['example.com.evil.com', 'notexample.com', 'evil.com', 'example.com.cn']) {
    assert(!isAllowedHost(h), '后缀伪装主机被放行 ' + h);
  }
  return 'static+parents pass, ' + HOST_POLICY.parents.join(',') + ' 子域可用，后缀伪装拒绝';
});

test('安全：收件人姓名注入 HTML 标签会被转义', () => {
  const v = byId.get('invite-general');
  const vars = {};
  for (const x of v.variables) vars[x.name] = x.sample;
  vars.recipient_name = '<img src=x onerror=alert(1)>';
  const out = renderVariant('invite-general', vars).html;
  assert(!out.includes('<img src=x onerror'), '标签被原样注入');
  assert(out.includes('&lt;img src=x onerror=alert(1)&gt;'), '未按实体转义输出');
  return 'name escaped';
});

test('安全：仓库脚本不读环境变量注入的清单路径', () => {
  const src = readFileSync(join(ROOT, 'scripts', 'check.mjs'), 'utf8');
  assert(!/process\.env\.CLAWHUNT_MANIFEST/.test(src), 'check.mjs 仍读取外部清单路径');
  const neg = readFileSync(join(ROOT, 'scripts', 'run-negative.mjs'), 'utf8');
  assert(!/process\.env\.CLAWHUNT_MANIFEST/.test(neg), 'run-negative.mjs 仍传递外部清单路径');
  return 'no env input';
});

// 结果态的类型标注守口径：四种报名结果对三种活动类型一视同仁，
// 不能因为模板文案里有「申请」字样就把它绑死到闭门会。
test('AC1：<四态> 报名结果对三种活动类型均适用', () => {
  const results = variants.filter((v) => v.category === 'result');
  assert(results.length === 4, '报名结果变体为 ' + results.length + ' 个');
  for (const v of results) {
    assert(v.applicable_event_types.length === 3, v.id + ' 只标了 ' + v.applicable_event_types.join('/'));
    const missing = ['public', 'member', 'closed_door'].filter((k) => !v.applicable_event_types.includes(k));
    assert(missing.length === 0, v.id + ' 缺少类型 ' + missing.join(','));
  }
  // 文档口径同上：pending/rejected 不得再被写成「仅限闭门会」
  const rows = readFileSync(join(ROOT, 'docs', 'subjects.md'), 'utf8')
    .split('\n').filter((l) => /^\| \d+ \| result-(pending|rejected) /.test(l));
  assert(rows.length === 2, '主题行表里 pending/rejected 行数为 ' + rows.length);
  for (const row of rows) assert(/三种活动类型通用/.test(row), '主题行表未注明全类型适用: ' + row);
  for (const row of rows) assert(!/仅限闭门会|only closed-door/.test(row), '文档仍把结果态绑到闭门会: ' + row);
  return 'four result kinds x 3 types';
});
// ---------- AC2：闭门会不展示嘉宾与议程，按钮为「提交申请」 ----------
test('AC2：闭门会邀请按钮文案为「提交申请」', () => {
  const v = byId.get('invite-closed-door');
  assert(v, '缺少 invite-closed-door 变体');
  assert(v.primary_button === '提交申请', 'manifest 按钮为 ' + v.primary_button);
  const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
  // 邮件按钮写两遍：Outlook 走 VML roundrect，其余客户端走 <a>，两处文案必须一致
  const hits = (html.match(/>提交申请</g) || []).length;
  assert(hits === 2, 'VML 与 <a> 两处应各有一处「提交申请」，实际 ' + hits + ' 处');
  // 文件里不止一个 MSO 条件块（head 里还有一个 PixelsPerInch），只挑按钮那个 v:roundrect 块
  const vml = [...html.matchAll(/<!--\[if mso\]>[\s\S]*?<!\[endif\]-->/g)]
    .map((m) => m[0])
    .find((block) => block.includes('v:roundrect'));
  assert(vml, '缺少 VML roundrect 按钮块');
  assert(vml.includes('提交申请'), 'VML 按钮文案不是「提交申请」');
  return 'primary_button=提交申请 x' + hits;
});

test('AC2：闭门会模板不含嘉宾与议程内容', () => {
  const v = byId.get('invite-closed-door');
  const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
  const txt = readFileSync(join(ROOT, 'templates', v.id + '.txt'), 'utf8');
  const banned = ['嘉宾', '议程', 'guest', 'agenda', 'highlight_', '讲者', '圆桌'];
  for (const word of banned) {
    assert(!html.toLowerCase().includes(word.toLowerCase()), 'HTML 命中禁用词 ' + word);
    assert(!txt.toLowerCase().includes(word.toLowerCase()), '纯文本命中禁用词 ' + word);
  }
  return 'banned=' + banned.length;
});

test('AC2：闭门会模板变量清单也不含嘉宾/议程变量', () => {
  const v = byId.get('invite-closed-door');
  const names = v.variables.map((x) => x.name);
  for (const bad of ['guest_honorific', 'highlight_1', 'highlight_2', 'highlight_3']) {
    assert(!names.includes(bad), '变量清单残留 ' + bad);
  }
  return 'vars=' + names.length;
});

test('AC2：通用邀请版四要素齐备（活动名/时间地点/亮点 3 条/嘉宾称呼）且按钮为「立即报名」', () => {
  const v = byId.get('invite-general');
  assert(v, '缺少 invite-general 变体');
  const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
  assert(v.primary_button === '立即报名', '按钮为 ' + v.primary_button);
  for (const key of ['{{event_name}}', '{{event_datetime}}', '{{event_venue}}']) {
    assert(html.includes(key), '缺少 ' + key);
  }
  // 亮点恰为 3 条：清单里必须有 highlight_1..3，且不得出现 highlight_4
  const names = v.variables.map((x) => x.name);
  for (const key of ['highlight_1', 'highlight_2', 'highlight_3']) {
    assert(names.includes(key), '清单缺少变量 ' + key);
    assert(html.includes('{{' + key + '}}'), '模板缺少标记 {{' + key + '}}');
  }
  assert(!names.includes('highlight_4'), '亮点超过 3 条');
  assert(names.includes('guest_honorific'), '清单缺少 guest_honorific（嘉宾称呼占位）');
  assert(html.includes('{{guest_honorific}}'), '模板缺少 {{guest_honorific}}');
  return 'general: event/datetime/venue + 3 highlights + guest + 立即报名';
});

// ---------- AC3：提醒 24h 与 2h ----------
test('AC3：开始前提醒同时存在 24 小时与 2 小时版本', () => {
  const offsets = variants.filter((v) => v.category === 'reminder').map((v) => v.reminder_offset).sort();
  assert(offsets.length === 2, '提醒变体数为 ' + offsets.length);
  assert(offsets.includes('24h') && offsets.includes('2h'), '偏移量 = ' + offsets.join(','));
  return 'offsets=' + offsets.join(',');
});

test('AC3：reminder 两版的「变量—txt 行—html 行」逐行可核（行号写死，不许推断）', () => {
  // 期望表：变量名 → [txt 行号, html 行号]，与本文件同目录的产物逐行比对（改模板会让这条立刻红）
  const want = {
    'reminder-24h': { transport_note: [15, 82], checkin_open_time: [8, 67], checkin_note: [12, 76], ticket_no: [9, 67] },
    'reminder-2h': { arrival_note: [5, 59], transport_note: [6, 64], checkin_note: [7, 68], seat_note: [8, 72] },
  };
  const out = [];
  for (const [id, map] of Object.entries(want)) {
    const txtL = readFileSync(join(ROOT, 'templates', id + '.txt'), 'utf8').split(/\r?\n/);
    const htmlL = readFileSync(join(ROOT, 'templates', id + '.html'), 'utf8').split(/\r?\n/);
    for (const [name, [tl, hl]] of Object.entries(map)) {
      assert((txtL[tl - 1] || '').includes('{{' + name + '}}'), id + '.txt:' + tl + ' 不是 {{' + name + '}} 所在行');
      assert((htmlL[hl - 1] || '').includes('{{' + name + '}}'), id + '.html:' + hl + ' 不是 {{' + name + '}} 所在行');
    }
    out.push(id + ' txt[' + Object.entries(map).map(([n, v]) => n + ':' + v[0]).join(',') + '] html[' + Object.entries(map).map(([n, v]) => n + ':' + v[1]).join(',') + ']');
  }
  // 两版的口径差异：24h 说「明天见」= T-24h；2h 说「将在 2 小时后开始」= T-2h
  const t24 = readFileSync(join(ROOT, 'templates', 'reminder-24h.txt'), 'utf8');
  const t2 = readFileSync(join(ROOT, 'templates', 'reminder-2h.txt'), 'utf8');
  assert(t24.includes('明天见'), '24h 版缺少「明天见」口径');
  assert(t2.includes('将在 2 小时后开始'), '2h 版缺少「将在 2 小时后开始」口径');
  assert(!t2.includes('明天见'), '2h 版误用了 24h 的「明天见」口径');
  return 'line-pinned ' + out.join(' | ');
});

test('AC3：两版提醒都含交通与签到须知占位（变量清单 + 两份产物都要有）', () => {
  for (const id of ['reminder-24h', 'reminder-2h']) {
    const v = byId.get(id);
    const names = v.variables.map((x) => x.name);
    assert(names.includes('transport_note'), id + ' 变量清单缺少 transport_note（交通须知）');
    assert(names.some((n) => n.includes('checkin')), id + ' 变量清单缺少 checkin 类变量（签到须知）');
    const html = readFileSync(join(ROOT, 'templates', id + '.html'), 'utf8');
    const txt = readFileSync(join(ROOT, 'templates', id + '.txt'), 'utf8');
    assert(html.includes('{{transport_note}}'), id + '.html 正文缺少 {{transport_note}} 占位');
    assert(txt.includes('{{transport_note}}'), id + '.txt 正文缺少 {{transport_note}} 占位');
    assert(/\{\{checkin[a-z_]*\}\}/.test(html), id + '.html 正文缺少 checkin 类占位');
    assert(/\{\{checkin[a-z_]*\}\}/.test(txt), id + '.txt 正文缺少 checkin 类占位');
  }
  return '24h=transport_note+checkin_open_time+checkin_note, 2h=transport_note+checkin_note';
});

test('AC3：提醒发送时机分别写明 T-24h 与 T-2h', () => {
  assert(/24 小时/.test(byId.get('reminder-24h').timing), '24h timing 未写明');
  assert(/2 小时/.test(byId.get('reminder-2h').timing), '2h timing 未写明');
  return 'timing ok';
});

// ---------- AC4：每个变体都有主题行/预览文本/变量/触发事件/时机 ----------
test('AC4：每个变体都有主题行且不超过 25 字', () => {
  const rows = [];
  for (const v of variants) {
    assert(typeof v.subject === 'string' && v.subject.length > 0, v.id + ' 缺少主题行');
    const n = cjkLen(v.subject);
    assert(n <= 25, v.id + ' 主题行 ' + n + ' 字，超过 25');
    rows.push(v.id + '=' + n);
  }
  return rows.join(' ');
});

test('AC4：每个变体都有预览文本且不超过 40 字', () => {
  const rows = [];
  for (const v of variants) {
    assert(typeof v.preheader === 'string' && v.preheader.length > 0, v.id + ' 缺少预览文本');
    const n = cjkLen(v.preheader);
    assert(n <= 40, v.id + ' 预览文本 ' + n + ' 字，超过 40');
    rows.push(v.id + '=' + n);
  }
  return rows.join(' ');
});

test('AC4：每个变体都写明触发事件与发送时机', () => {
  for (const v of variants) {
    assert(v.trigger && typeof v.trigger.event === 'string' && v.trigger.event.length > 0, v.id + ' 缺少触发事件');
    assert(typeof v.trigger.to === 'string' && v.trigger.to.length > 0, v.id + ' 缺少触发事件的目标值（字段 → 目标值）');
    assert(v.trigger.condition && v.trigger.condition.length > 8, v.id + ' 触发条件过于简略');
    assert(typeof v.timing === 'string' && v.timing.length > 8, v.id + ' 缺少发送时机');
  }
  return variants.map((v) => v.id + '=' + v.trigger.event + '→' + v.trigger.to).slice(0, 4).join(' ') + ' … ' + variants.length + ' 条';
});

test('AC4：10 个变体的触发事件两两不同（event→to 组合唯一，会员专享版不走通用版链路）', () => {
  const seen = new Map();
  for (const v of variants) {
    const key = v.trigger.event + '→' + v.trigger.to;
    assert(!seen.has(key), v.id + ' 与 ' + seen.get(key) + ' 共用触发事件 ' + key + '，无法视为独立变体');
    seen.set(key, v.id);
  }
  assert(seen.size === variants.length, '触发事件组合数 ' + seen.size + ' ≠ 变体数 ' + variants.length);
  return [...seen.entries()].slice(0, 3).map(([k, id]) => id + '=' + k).join(' ') + ' … 唯一 ' + seen.size + '/' + variants.length;
});

test('AC4：每个变体的变量清单非空且字段完整', () => {
  for (const v of variants) {
    assert(Array.isArray(v.variables) && v.variables.length >= 5, v.id + ' 变量数量不足');
    for (const x of v.variables) {
      assert(typeof x.name === 'string' && /^[a-z0-9_]+$/.test(x.name), v.id + ' 变量名不合法：' + x.name);
      assert(typeof x.sample === 'string', v.id + ' 变量 ' + x.name + ' 缺少示例值');
      assert(typeof x.note === 'string' && x.note.length > 0, v.id + ' 变量 ' + x.name + ' 缺少说明');
    }
    const dup = v.variables.map((x) => x.name).filter((n, i, a) => a.indexOf(n) !== i);
    assert(dup.length === 0, v.id + ' 变量重复：' + dup.join(','));
  }
  return 'min_vars=' + Math.min(...variants.map((v) => v.variables.length));
});

test('AC4：模板里的变量标记与 manifest 变量清单逐一对应（双向）', () => {
  const detail = [];
  for (const v of variants) {
    const declared = new Set(v.variables.map((x) => x.name));
    const used = new Set();
    for (const ext of ['html', 'txt']) {
      const body = readFileSync(join(ROOT, 'templates', v.id + '.' + ext), 'utf8');
      for (const m of body.matchAll(/\{\{([a-z0-9_]+)\}\}/g)) used.add(m[1]);
    }
    for (const name of declared) assert(used.has(name), v.id + ' 声明了 ' + name + ' 但模板未使用');
    for (const name of used) assert(declared.has(name), v.id + ' 模板用了 ' + name + ' 但清单未声明');
    detail.push(v.id + '=' + used.size);
  }
  return detail.join(' ');
});

// ---------- AC5：示例数据全部虚构 ----------
test('AC5：示例活动名固定为「示例产业沙龙（虚构）」', () => {
  assert(manifest.demo_event.name === '示例产业沙龙（虚构）', '演示活动名 = ' + manifest.demo_event.name);
  for (const v of variants) {
    const hit = v.variables.some((x) => x.sample.includes('示例产业沙龙（虚构）'));
    assert(hit, v.id + ' 未使用统一的示例活动名');
  }
  return 'demo_event ok';
});

test('AC5：所有示例变量值都带虚构标记且不含真实联系方式', () => {
  const bad = [
    /1[3-9]\d{9}/,                       // 手机号
    /[\w.+-]+@(?!example\.com|example\.org)[\w-]+\.[a-z]{2,}/i,  // 非 example 域邮箱
    /0\d{2,3}-\d{7,8}/,                 // 座机
    /[\u4e00-\u9fa5]{2,}(省|市)([\u4e00-\u9fa5]{2,})(区|县)/,      // 真实行政区划
  ];
  for (const v of variants) {
    for (const x of v.variables) {
      for (const re of bad) {
        assert(!re.test(x.sample), v.id + '.' + x.name + ' 命中真实信息模式：' + String(re));
      }
    }
  }
  return 'patterns=' + bad.length;
});

test('AC5：所有示例值不含真实客户名与真实域名', () => {
  const banned = ['微信', '腾讯', '阿里巴巴', '字节跳动', '华为', '美团', '京东'];
  for (const v of variants) {
    for (const x of v.variables) {
      for (const b of banned) assert(!x.sample.includes(b), v.id + '.' + x.name + ' 出现 ' + b);
    }
  }
  return 'banned=' + banned.length;
});

// 主题行与预览文本都靠变量撑起具体信息，示例文案里写死日期会跟「用变量占位」自相矛盾，
// 而且换一场活动就得改模板；这里把所有绝对日期形态拦下来（3 月 21 日 / 2026-03-21 / 14:00）。
const DATE_PATTERNS = [
  /d{1,2}s*月s*d{1,2}s*日/,      // 3 月 21 日
  /d{4}s*[-/.年]s*d{1,2}/,        // 2026-03 / 2026年3月
  /d{1,2}s*周[一二三四五六日]/,      // 21 日（周六）
  /d{1,2}:d{2}/,                    // 14:00
];

test('AC5：主题行与预览文本不写死绝对日期时间', () => {
  for (const v of variants) {
    for (const [field, text] of [['subject', v.subject], ['preheader', v.preheader]]) {
      for (const re of DATE_PATTERNS) {
        assert(!re.test(text), v.id + '.' + field + ' 写死了日期时间：' + text + '（命中 ' + String(re) + '）');
      }
      assert(!/{{/.test(text), v.id + '.' + field + ' 在主题行里塞了未渲染的变量占位：' + text);
    }
  }
  return 'patterns=' + DATE_PATTERNS.length + ' variants=' + variants.length;
});

test('AC5：模板 <title> 与隐藏预览 div 与 manifest 逐字一致', () => {
  for (const v of variants) {
    const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
    const title = html.slice(html.indexOf('<title>') + 7, html.indexOf('</title>'));
    assert(title !== '', v.id + ' 没有 title 标签');
    assert(title === v.subject, v.id + ' title 与 manifest 主题行不一致：' + title);
    const pv = preheaderOf(html);
    assert(pv !== '', v.id + ' 缺少隐藏预览 div');
    assert(pv === v.preheader, v.id + ' 预览 div 与 manifest 不一致：' + pv);
  }
  return 'title/preheader in sync';
});

test('AC4：预览文本解析器与 style 声明顺序无关（乱序后取到同一文本）', () => {
  let checked = 0;
  for (const v of variants) {
    const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
    const before = preheaderOf(html);
    const shuffled = reversePreheaderStyle(html);
    assert(shuffled !== html, v.id + ' 未找到可逆序的预览 div');
    assert(preheaderOf(shuffled) === before, v.id + ' 预览提取依赖 style 声明顺序：' + preheaderOf(shuffled));
    assert(preheaderOf(shuffled) === v.preheader, v.id + ' 乱序后与 manifest 预览不一致');
    checked += 1;
  }
  return 'parser order independent x ' + checked;
});

test('AC4：预览文本无子标签且未被整块正文截断', () => {
  let maxLen = 0;
  for (const v of variants) {
    const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
    const pv = preheaderOf(html);
    assert(!pv.includes('<') && !pv.includes('>'), v.id + ' 预览文本含标签字符：' + pv);
    assert(cjkLen(pv) === cjkLen(v.preheader), v.id + ' 预览长度与 manifest 不一致');
    assert((html.match(/overflow:hidden/g) || []).length === 1, v.id + ' 隐藏预览 div 不唯一');
    maxLen = Math.max(maxLen, cjkLen(pv));
  }
  return 'preheader plain text, max chars=' + maxLen;
});

test('证据：离线自检包的 templates 副本与主目录逐字节相等（防漂移）', () => {
  const main = join(ROOT, 'templates');
  const copy = join(ROOT, 'examples', 'offline-selfcheck', 'templates');
  const expected = readdirSync(main).filter((f) => /\.(html|txt)$/.test(f) || f === 'manifest.json').sort();
  const actual = readdirSync(copy).sort();
  assert(expected.join(',') === actual.join(','), '两份文件清单不一致：' + actual.join(','));
  for (const f of expected) {
    const a = readFileSync(join(main, f));
    const b = readFileSync(join(copy, f));
    assert(a.equals(b), f + ' 副本与主目录不一致（改模板后需同步离线包）');
  }
  return 'offline copy in sync: ' + expected.length + ' files';
});

// ---------- 框架：HTML 邮件技术约束 ----------
test('框架：600px 宽 + table 布局 + 内联样式 + 移动端媒体查询', () => {
  for (const v of variants) {
    const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
    assert(/<table role="presentation"/.test(html), v.id + ' 未用 table 布局');
    assert(/width="600"/.test(html) && /max-width:600px/.test(html), v.id + ' 缺少 600px 固定宽');
    assert(/@media only screen and \(max-width:600px\)/.test(html), v.id + ' 缺少移动端媒体查询');
    assert(/<style>/.test(html) === true, v.id + ' 缺少 head 内样式块');
    const inlineCount = (html.match(/style="/g) || []).length;
    assert(inlineCount > 30, v.id + ' 内联样式仅 ' + inlineCount + ' 处');
    assert(/<!--\[if mso\]>/.test(html), v.id + ' 缺少 Outlook 条件注释');
    assert(html.includes('role="presentation"'), v.id + ' 缺少无障碍表格角色');
  }
  return 'html framework ok';
});

test('框架：正文不写死真实邮箱与电话，发件信息由平台注入', () => {
  for (const v of variants) {
    for (const ext of ['html', 'txt']) {
      const body = readFileSync(join(ROOT, 'templates', v.id + '.' + ext), 'utf8');
      assert(!/mailto:/i.test(body), v.id + ' 含 mailto 链接');
      assert(!/tel:/i.test(body), v.id + '. 含 tel 链接');
    }
  }
  return 'no mailto/tel';
});

test('框架：纯文本版为 UTF-8 且不含 HTML 标签', () => {
  for (const v of variants) {
    const txt = readFileSync(join(ROOT, 'templates', v.id + '.txt'), 'utf8');
    assert(!/<[a-z/][^>]*>/i.test(txt), v.id + '.txt 混入 HTML 标签');
    assert(txt.trim().length > 150, v.id + '.txt 过短');
    assert(!/\r\n/.test(txt), v.id + '.txt 含 CRLF，统一用 LF');
  }
  return 'txt clean';
});

test('AC-整体：10 份 HTML 共用同一段骨架，仅 title 与隐藏预览逐变体不同', () => {
  const heads = variants.map((v) => readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8').split('\n').slice(0, 33));
  const ref = heads[0];
  // 骨架 = 第 1-7 行、第 9-28 行（head 与 CSS）、第 30-33 行（body 与 600px 容器外壳）
  for (const idx of [0, 1, 2, 3, 4, 5, 6]) assert(heads.every((h) => h[idx] === ref[idx]), '第 ' + (idx + 1) + ' 行跨变体不一致');
  for (let i = 8; i <= 27; i += 1) assert(heads.every((h) => h[i] === ref[i]), '第 ' + (i + 1) + ' 行跨变体不一致');
  for (let i = 29; i <= 32; i += 1) assert(heads.every((h) => h[i] === ref[i]), '第 ' + (i + 1) + ' 行跨变体不一致');
  // 第 8 行是 title、第 29 行是隐藏预览，必须各自等于清单里的主题行与预览文本
  for (let k = 0; k < variants.length; k += 1) {
    const v = variants[k];
    assert('<' + 'title>' + v.subject + '</' + 'title>' === heads[k][7], v.id + ' 的 title 与主题行不一致');
    assert(heads[k][28].endsWith('>' + v.preheader + '</div>'), v.id + ' 的隐藏预览与预览文本不一致');
  }
  // 骨架本身必须是真文件里的真片段：第 1-33 行的字符数可与仓库自证
  return 'shared skeleton=33 lines, title+preheader vary x' + variants.length + ', head chars=' + ref.join('\n').length;
});

// ---------- 安全：邮件模板的展示层防护 ----------
test('安全：全部模板的主机地址都是 https 白名单链接', () => {
  const seen = new Set();
  for (const v of variants) {
    const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    assert(hrefs.length > 0, v.id + ' 没有任何 href');
    for (const h of hrefs) {
      if (!h.includes('{{')) { assert(h.startsWith('https:'), v.id + ' 含非 https 链接 ' + h); continue; }
      if (!/\}\}$/.test(h)) throw new Error(v.id + ' 链接不是纯变量 ' + h);
      seen.add(h);
    }
  }
  return 'href vars=' + seen.size + ' all https';
});

test('安全：全部外链锚点带 rel=noopener noreferrer 与 target=_blank', () => {
  let n = 0;
  for (const v of variants) {
    const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
    const anchors = html.match(/<a\s[^>]*>/g) || [];
    assert(anchors.length > 0, v.id + ' 没有锚点');
    for (const a of anchors) {
      n += 1;
      assert(/rel="noopener noreferrer"/.test(a), v.id + ' 锚点缺 rel: ' + a.slice(0, 90));
      assert(/target="_blank"/.test(a), v.id + ' 锚点缺 target=_blank: ' + a.slice(0, 90));
      assert(/href="/.test(a), v.id + ' 锚点缺双引号 href: ' + a.slice(0, 90));
    }
  }
  return 'anchors=' + n + ' rel+target ok';
});

test('安全：图片位带 referrerpolicy=no-referrer 且不加载第三方脚本', () => {
  let imgs = 0;
  for (const v of variants) {
    const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
    const tags = html.match(/<img\s[^>]*>/g) || [];
    for (const t of tags) {
      imgs += 1;
      assert(/referrerpolicy="no-referrer"/.test(t), v.id + ' 图片缺 referrerpolicy: ' + t.slice(0, 80));
      assert(/^<img\s[^>]*src="\{\{[a-z0-9_]+\}\}"/.test(t), v.id + ' 图片 src 不是变量: ' + t.slice(0, 80));
    }
    assert(!/<script/i.test(html), v.id + ' 含 <script>');
    assert(!/\son[a-z]+=/i.test(html), v.id + ' 含内联事件处理器');
  }
  return 'imgs=' + imgs + ' script=0 onhandlers=0';
});

test('安全：模板内不内置 meta 版 CSP（安全头由发送侧响应头下发）', () => {
  for (const v of variants) {
    const html = readFileSync(join(ROOT, 'templates', v.id + '.html'), 'utf8');
    assert(!/http-equiv="Content-Security-Policy"/i.test(html), v.id + ' 仍内联 meta 版 CSP：Gmail 等客户端会忽略，属假防护');
  }
  const doc = join(ROOT, 'docs', 'email-headers.md');
  assert(existsSync(doc), '缺少 docs/email-headers.md（发送侧安全头说明）');
  const md = readFileSync(doc, 'utf8');
  for (const h of ['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options', 'List-Unsubscribe'])
    assert(md.includes(h), 'email-headers.md 未给出 ' + h);
  assert(/default-src 'none'/.test(md) && /frame-ancestors 'none'/.test(md), 'email-headers.md 的 CSP 值缺关键指令');
  assert(/Gmail/.test(md), 'email-headers.md 未说明主流客户端忽略 meta 版 CSP');
  return 'no meta csp x' + variants.length + ' headers_doc=ok';
});

test('安全：签到二维码与日历附件链接走同一份白名单（QR / .ics 无例外）', () => {
  const v = byId.get('result-confirmed');
  const names = v.variables.map((x) => x.name);
  assert(names.includes('checkin_qr_url'), '缺少 checkin_qr_url');
  assert(names.includes('calendar_url'), '缺少 calendar_url');
  const vars = Object.fromEntries(v.variables.map((x) => [x.name, x.sample]));
  for (const field of ['checkin_qr_url', 'calendar_url']) {
    const bad = Object.assign({}, vars);
    bad[field] = 'https://evil-site.example.net/qr.png';
    const out = renderVariant('result-confirmed', bad);
    const both = out.html + out.txt;
    assert(both.includes('ref=result-confirmed-' + field), field + ' 未回落到白名单地址');
    assert(!both.includes('evil-site.example.net'), field + ' 把未登记主机渲染进了邮件');
    let threw = false;
    try { renderVariant('result-confirmed', bad, { strictUrl: true }); } catch (err) { threw = true; }
    assert(threw, field + ' 在 strictUrl 下没有抛错');
  }
  return 'qr+ics both whitelisted, fallback+strict verified';
});

test('安全：签到二维码只认 image_hosts、日历附件只认 calendar_hosts（不继承 static / parents）', () => {
  const expectThrow = (value, kind, why) => { let threw = false; try { safeUrl(value, kind); } catch (err) { threw = true; } assert(threw, why + '：' + kind + ' 类 URL 未被拒 ' + value); };
  // example.com 在 static 里，但不在 image_hosts：图片位不能借道通用清单
  expectThrow('https://example.com/qr/x.png', 'image', '图片借道 static 主机');
  // forms.example.com 在 image_hosts 里，但不在 calendar_hosts
  expectThrow('https://forms.example.com/cal/x.ics', 'calendar', '.ics 借道 image_hosts 主机');
  assert(safeUrl('https://events.example.com/qr/x.png', 'image').includes('/qr/x.png'), 'image_hosts 内的二维码被误拒');
  assert(safeUrl('https://events.example.com/cal/x.ics', 'calendar').includes('.ics'), 'calendar_hosts 内的 .ics 被误拒');
  return 'image_hosts=' + IMAGE_HOSTS.size + ' calendar_hosts=' + CALENDAR_HOSTS.size + ' classes not inherited';
});

test('安全：safeUrl 拒绝 javascript: / data: / userinfo / 空段 // / 超长 URL', () => {
  const expectThrow = (value, needle, why) => {
    let err = null;
    try { safeUrl(value); } catch (e) { err = e; }
    assert(err, why + '：safeUrl 未拒绝 ' + value);
    assert(String(err.message).includes(needle), why + '：拒绝理由应为『' + needle + '』，实际『' + err.message + '』');
  };
  expectThrow('javascript:alert(1)', '协议不允许', '未拒绝 javascript:');
  expectThrow('data:text/html,<script>alert(1)</script>', '协议不允许', '未拒绝 data:');
  expectThrow('https://events.example.com@evil.com/x', '不允许携带 userinfo', '未拒绝 userinfo');
  expectThrow('https://events.example.com//x', '路径不允许出现空段', '未拒绝路径空段');
  expectThrow('https://events.example.com/' + 'a'.repeat(1100), '1024', '未拒绝超长 URL');
  return 'rejected: javascript / data / userinfo / //path / >1024';
});

test('安全：变量值注入 HTML 特殊字符后经 fill() 全部转义，产物不残留原始标签与引号', () => {
  const v = byId.get('invite-general');
  const base = Object.fromEntries(v.variables.map((x) => [x.name, x.sample]));
  const payload = '<script>alert("x")</script> & \'q\'';
  for (const name of ['recipient_name', 'event_name', 'org_name', 'contact_note']) {
    const bad = Object.assign({}, base);
    bad[name] = payload;
    const out = renderVariant('invite-general', bad);
    for (const doc of [out.html, out.txt]) {
      assert(!doc.includes('<script>'), name + ' 未转义：产物里出现原始 <script>');
      assert(!doc.includes('alert("'), name + ' 未转义：产物里出现原始双引号');
    }
    assert(out.html.includes('&lt;script&gt;'), name + ' 未见转义结果 &lt;script&gt;');
  }
  return 'escaped payload x4 fields, no raw <script> or quote';
});
test('安全：静态模板独立审计（协议白名单 + 主机白名单 + 禁内联事件/表单/脚本）', () => {
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'audit-templates.mjs')], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, EMAIL_HOST_POLICY_NO_DEFAULT: '1' } });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  assert(r.status === 0, 'audit-templates 非 0 退出：' + out);
  assert(/violations=0/.test(out), 'audit-templates 报违规：' + out);
  const m = out.match(/templates=(\d+) hrefs=(\d+) srcs=(\d+)/);
  assert(m, 'audit 输出格式不符：' + out);
  assert(Number(m[1]) === variants.length, 'audit 扫描模板数 ' + m[1] + ' != 变体数 ' + variants.length);
  assert(/hosts=\[[^\]]*\]/.test(out), 'audit 未打印实际用到的 host 集合：' + out);
  assert(/policy static=\d+ parents=/.test(out), 'audit 未打印白名单策略来源：' + out);
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config', 'allowed-hosts.example.json'), 'utf8'));
  for (const k of ['static', 'parents', 'ticketing', 'image_hosts', 'calendar_hosts']) assert(Array.isArray(cfg[k]), 'allowed-hosts.example.json 缺少 ' + k + ' 数组');
  assert(cfg.image_hosts.length > 0 && cfg.calendar_hosts.length > 0, 'image_hosts / calendar_hosts 不能为空');
  assert(/image=\d+ calendar=\d+/.test(out), 'audit 未打印 image_hosts / calendar_hosts 规模：' + out);
  assert(typeof cfg.fallback_url === 'string' && cfg.fallback_url.startsWith('https://'), 'config 的 fallback_url 必须是 https 绝对地址');
  return 'audit templates=' + m[1] + ' hrefs=' + m[2] + ' srcs=' + m[3] + ' violations=0 hosts=' + (out.match(/hosts=\[([^\]]*)\]/) || [])[1] + ' config=ok';
});

test('安全：.ics 文件名是纯 ASCII 基名且不含路径分隔符', () => {
  const v = byId.get('result-confirmed');
  const name = v.variables.find((x) => x.name === 'ics_filename').sample;
  assert(!/[/]/.test(name), 'ics 文件名含路径分隔符，会被客户端当成子目录：' + name);
  assert(!/^[a-zA-Z]:/.test(name), 'ics 文件名是绝对路径：' + name);
  assert(/^[ -~]+$/.test(name), 'ics 文件名含非 ASCII 字符，Outlook/QQ 邮箱会乱码：' + name);
  assert(/^[A-Za-z0-9._-]{1,64}$/.test(name), 'ics 文件名不合规（只允许字母数字点下划线连字符，最长 64）：' + name);
  return 'ics_filename=' + name;
});

test('安全：ALLOWED_HOSTS 只含虚构示例域，不含内部主机名', () => {
  const hosts = [...ALLOWED_HOSTS];
  assert(hosts.length > 0, '白名单为空');
  const internal = /(^|.)(localhost|local|internal|intranet|corp|lan|home|test|dev|staging)(.|$)/;
  for (const h of hosts) {
    assert(!internal.test(h), '白名单含内部/环境主机名：' + h);
    assert(/(^|.)example.(com|org)$/.test(h), '白名单含非虚构示例域，可能泄露真实域名：' + h);
    assert(h === h.toLowerCase(), '白名单主机名未小写：' + h);
    assert(!/^d+.d+.d+.d+$/.test(h), '白名单含裸 IP：' + h);
  }
  assert(!hosts.some((h) => h.startsWith('.')), '白名单含通配后缀，无法精确匹配');
  return 'hosts=' + hosts.length + ' all *.example.com';
});

test('安全：白名单只从环境变量读，代码里无默认域名且两脚本都 fail-closed', () => {
  for (const f of ['scripts/render.mjs', 'scripts/audit-templates.mjs']) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    assert(/fail-closed/.test(src), f + ' 未声明 fail-closed 策略');
    assert(!/DEFAULT_HOSTS|using built-in defaults/.test(src), f + ' 仍存在内置默认白名单回落');
    assert(!/example\.(com|org)/.test(src), f + ' 代码里写死了默认示例域名');
    assert(!/allowed-hosts\.json/.test(src), f + ' 代码里仍硬编码默认配置路径');
    assert(/EMAIL_HOST_POLICY/.test(src), f + ' 未从 EMAIL_HOST_POLICY / EMAIL_HOST_POLICY_FILE 读取');
  }
  const envSrc = readFileSync(join(ROOT, 'scripts', 'render.mjs'), 'utf8');
  assert(/process\.env\.EMAIL_HOST_POLICY\b/.test(envSrc) && /process\.env\.EMAIL_HOST_POLICY_FILE/.test(envSrc), 'render.mjs 未读两个环境变量');
  assert(/未注入 EMAIL_HOST_POLICY \/ EMAIL_HOST_POLICY_FILE/.test(envSrc), 'render.mjs 缺「未注入即拒绝」的 throw');
  for (const p of ['config/allowed-hosts.example.json', '.env.example']) assert(existsSync(join(ROOT, p)), '缺少示例文件 ' + p);
  const host = JSON.parse(readFileSync(join(ROOT, 'config', 'allowed-hosts.example.json'), 'utf8'));
  assert(Array.isArray(host.static) && Array.isArray(host.parents) && Array.isArray(host.ticketing), '示例配置结构不合规');
  return 'env-only: EMAIL_HOST_POLICY / EMAIL_HOST_POLICY_FILE, no default domain, example cfg ok';
});

test('安全：两个环境变量都没注入时渲染与审计都拒绝工作（neg-16 的断言层）', () => {
  // 用干净 env（去掉两个变量与示例注入开关）分别跑 render 与 audit，要求非 0 退出且报错含 fail-closed 与变量名
  const bare = { ...process.env };
  delete bare.EMAIL_HOST_POLICY;
  delete bare.EMAIL_HOST_POLICY_FILE;
  bare.EMAIL_HOST_POLICY_NO_DEFAULT = '1';
  const probe = 'process.env.EMAIL_HOST_POLICY_NO_DEFAULT="1";delete process.env.EMAIL_HOST_POLICY;delete process.env.EMAIL_HOST_POLICY_FILE;';
  for (const f of ['scripts/render.mjs', 'scripts/audit-templates.mjs']) {
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', probe + 'await import(' + JSON.stringify('./' + f) + ');'], { cwd: ROOT, encoding: 'utf8', env: bare });
    const text = (r.stdout || '') + (r.stderr || '');
    assert(r.status !== 0, f + ' 在没有环境变量时仍然退出 0');
    assert(/fail-closed/.test(text), f + ' 报错缺少 fail-closed');
    assert(/EMAIL_HOST_POLICY/.test(text), f + ' 报错缺少 EMAIL_HOST_POLICY 变量名');
  }
  return 'render+audit both exit!=0 with fail-closed + EMAIL_HOST_POLICY when env absent';
});

// ---------- 证据：截图与文档 ----------
test('证据：每个变体各有 desktop 与 mobile 两组截图', () => {
  const dir = join(ROOT, 'docs', 'screenshots');
  assert(existsSync(dir), '缺少 docs/screenshots');
  for (const v of variants) {
    for (const view of ['desktop', 'mobile']) {
      const p = join(dir, v.id + '-' + view + '.png');
      assert(existsSync(p), '缺少截图 ' + v.id + '-' + view + '.png');
      assert(statSync(p).size > 8000, v.id + '-' + view + '.png 过小，可能空白');
    }
  }
  return 'screenshots=' + variants.length * 2;
});

test('证据：变量说明与 .ics 说明文档存在', () => {
  for (const p of ['docs/variables.md', 'docs/ics-attachment.md', 'docs/subjects.md', 'README.md']) {
    assert(existsSync(join(ROOT, p)), '缺少 ' + p);
  }
  return 'docs ok';
});

// ---------- 语气指南 ----------
test('语气：不使用感叹号连用与催单话术', () => {
  const banned = ['!!!', '！！', '限时', '最后机会', '仅剩', '速抢', '手慢无'];
  for (const v of variants) {
    for (const ext of ['html', 'txt']) {
      const body = readFileSync(join(ROOT, 'templates', v.id + '.' + ext), 'utf8');
      for (const b of banned) assert(!body.includes(b), v.id + '.' + ext + ' 命中 ' + b);
    }
  }
  return 'banned=' + banned.length;
});

const total = pass + failures.length;
console.log('');
console.log('TOTAL ' + total + '  PASS ' + pass + '  FAIL ' + failures.length + (skipped ? '  SKIP ' + skipped : ''));
if (failures.length > 0) {
  console.log('FAILED CASES:');
  for (const f of failures) console.log('  - ' + f.name + ' :: ' + f.message);
  process.exit(1);
}
process.exit(0);
