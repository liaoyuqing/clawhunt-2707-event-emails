// 入口脚本专用：在 render.mjs / audit-templates.mjs 求值之前，把「示例白名单」注入环境变量。
// 只在 scripts/ 与 examples/ 的入口被 import（必须是第一条 import，ESM 按声明顺序求值）。
// render.mjs 与 audit-templates.mjs 自身不设置任何默认值：两者都没注入环境变量时一律 fail-closed。
// 部署环境请改用 EMAIL_HOST_POLICY（内联 JSON）或 EMAIL_HOST_POLICY_FILE（指向不入库的真实清单）。
// 设 EMAIL_HOST_POLICY_NO_DEFAULT=1 可关掉这条注入，用于验证「未注入即拒绝工作」（反向对照 neg-16）。
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.EMAIL_HOST_POLICY_NO_DEFAULT) {
  process.env.EMAIL_HOST_POLICY_FILE ||= join(ROOT, 'config', 'allowed-hosts.example.json');
}
