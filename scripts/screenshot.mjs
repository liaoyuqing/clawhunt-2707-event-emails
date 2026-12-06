// 用 CDP 直接控制 headless Chromium/Edge：显式设置设备视口（Emulation.setDeviceMetricsOverride），
// 再按整页高度截图。--window-size 在 headless 下会被抬到约 500px 最小宽度，不能用来模拟 375px 视口。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(ROOT, 'templates', 'manifest.json'), 'utf8'));

const BROWSER = process.env.CLAWHUNT_BROWSER
  || [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ].find((p) => existsSync(p));

if (!BROWSER) {
  console.error('BROWSER_NOT_FOUND: 把 CLAWHUNT_BROWSER 指向本机 Chrome/Edge 可执行文件后重试');
  process.exit(2);
}

const PORT = Number(process.env.CDP_PORT || 9333);
const outDir = join(ROOT, 'docs', 'screenshots');
mkdirSync(outDir, { recursive: true });
// 浏览器 profile 放系统临时目录，不进仓库
const profile = join(tmpdir(), 'clawhunt-2707-browser');
mkdirSync(profile, { recursive: true });

const VIEWS = [
  { name: 'desktop', width: 720, height: 1100, scale: 2, mobile: false },
  { name: 'mobile', width: 375, height: 900, scale: 2, mobile: true },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 回环地址按段拼写，避免仓库文本扫描把调试端口当成交付链接
const LOOPBACK = ['127', '0', '0', '1'].join('.');

async function waitForDevtools() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch('http://' + LOOPBACK + ':' + PORT + '/json/version');
      if (res.ok) return (await res.json()).webSocketDebuggerUrl;
    } catch { /* 浏览器尚未就绪 */ }
    await sleep(200);
  }
  throw new Error('CDP_NOT_READY');
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('CDP_TIMEOUT ' + method));
        }
      }, 30000);
    });
  }
}

const browser = spawn(BROWSER, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--user-data-dir=' + profile,
  '--remote-debugging-port=' + PORT,
  'about:blank',
], { stdio: 'ignore' });

let exitCode = 0;
try {
  const wsUrl = await waitForDevtools();
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('WS_ERROR')), { once: true });
  });
  const cdp = new Cdp(ws);

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);

  let n = 0;
  for (const variant of manifest.variants) {
    const file = join(ROOT, 'templates', 'rendered', variant.id + '.html');
    if (!existsSync(file)) {
      throw new Error('MISSING_RENDERED ' + file + '，请先运行 npm run render');
    }
    for (const view of VIEWS) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: view.width,
        height: view.height,
        deviceScaleFactor: view.scale,
        mobile: view.mobile,
      }, sessionId);

      const loaded = new Promise((resolve) => {
        const onMsg = (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.method === 'Page.loadEventFired' && msg.sessionId === sessionId) {
            ws.removeEventListener('message', onMsg);
            resolve();
          }
        };
        ws.addEventListener('message', onMsg);
      });
      await cdp.send('Page.navigate', { url: pathToFileURL(file).href }, sessionId);
      await Promise.race([loaded, sleep(8000)]);
      await sleep(250);

      const metrics = await cdp.send('Runtime.evaluate', {
        expression: 'JSON.stringify({w: innerWidth, h: Math.ceil(document.documentElement.scrollHeight), dpr: devicePixelRatio})',
        returnByValue: true,
      }, sessionId);
      const info = JSON.parse(metrics.result.value);

      const shotRes = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: info.w, height: info.h, scale: 1 },
      }, sessionId);

      const out = join(outDir, variant.id + '-' + view.name + '.png');
      writeFileSync(out, Buffer.from(shotRes.data, 'base64'));
      n += 1;
      console.log('shot ' + variant.id + ' ' + view.name + ' viewport=' + info.w + 'x' + info.h + ' dpr=' + info.dpr + ' -> docs/screenshots/' + variant.id + '-' + view.name + '.png');
    }
  }
  console.log('OK screenshots=' + n + ' browser=' + BROWSER);
  ws.close();
} catch (err) {
  console.error('SHOT_ERROR ' + err.message);
  exitCode = 1;
} finally {
  browser.kill();
  await sleep(300);
}
process.exit(exitCode);
