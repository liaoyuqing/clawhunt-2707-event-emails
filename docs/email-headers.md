# 邮件安全响应头（发送侧配置）

本仓库交付的是**邮件正文模板**。HTTP 响应头（含 CSP）必须由发送/投递服务在自己的响应上设置——
模板里不放 `<meta http-equiv="Content-Security-Policy">`：Gmail、QQ 邮箱、Outlook.com 等主流客户端会
剥离或忽略 HTML 内的 meta 版 CSP，留在模板里只会造成「有防护」的错觉，属于假防护。

## 发送侧应设置的头

```
Content-Security-Policy: default-src 'none'; img-src https:; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
List-Unsubscribe: <https://events.example.com/u/0000>, <mailto:unsubscribe@example.com>
List-Unsubscribe-Post: List-Unsubscribe=One-Click
```

说明：

- `default-src 'none'`：邮件正文不需要任何默认加载能力；
- `img-src https:` 只放行 https 图片（签到二维码），`style-src 'unsafe-inline'` 是邮件内联样式的必需项；
- `frame-ancestors 'none'` 与 `X-Frame-Options: DENY` 双写，覆盖新旧浏览器；
- `form-action 'none'` + `base-uri 'none'`：模板里没有任何 `<form>`，也没有 `<base>`，双保险防注入后外发；
- `List-Unsubscribe` 与正文里的 `{{unsubscribe_url}}` 必须指向同一地址，否则一键退订会失效；
- 上述主机名是虚构示例域，交付后与 `scripts/render.mjs` 的 `ALLOWED_HOSTS` 一起替换为真实域名。

## 模板侧的两道静态防线

1. 渲染期：`scripts/render.mjs` 的 `safeUrl` 对每个 URL 变量做协议 + 主机精确比对（fail-closed，非 https 或主机不在白名单直接抛错）。
2. 静态审计：`scripts/audit-templates.mjs` 直接扫已生成的 `templates/*.html`，断言每个 `href`/`src` 只能是 `{{变量}}`、`https://白名单主机`、`#` 三类，且不含内联事件、`<form>`、`<script>`、`<iframe>`、meta 版 CSP。
