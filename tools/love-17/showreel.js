const { chromium, devices } = require('playwright');
const BASE = 'https://coriaxu.github.io/love-Minnie-pictures/';
(async () => {
  const dir = process.argv[2];
  const b = await chromium.launch({ args: ['--force-device-scale-factor=3'] });
  const ctx = await b.newContext({ ...devices['iPhone 15 Pro'], timezoneId: 'Asia/Shanghai', locale: 'zh-CN',
  });
  const p = await ctx.newPage();
  const fs = require('fs');
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await ctx.newCDPSession(p);
  const frames = [];
  let n = 0;
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    const file = `${dir}/f${String(n++).padStart(5, '0')}.jpg`;
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    frames.push({ file, t: metadata.timestamp });
    try { await cdp.send('Page.screencastFrameAck', { sessionId }); } catch (e) {}
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1179, maxHeight: 2556, everyNthFrame: 1 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  // 点按位置的小光圈，让看视频的人知道手指点在哪
  // 角落里一个看不见的小动画，让浏览器一直出帧（静止画面也录得到）
  await p.addInitScript(() => {
    const add = () => {
      const k = document.createElement('style');
      k.textContent = '@keyframes __kick{from{opacity:.002}to{opacity:.004}}#__kick{position:fixed;left:0;top:0;width:2px;height:2px;background:#000;z-index:99999;pointer-events:none;animation:__kick .1s linear infinite alternate}';
      document.head.appendChild(k);
      const d = document.createElement('div'); d.id = '__kick'; document.body.appendChild(d);
    };
    if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
  });
  await p.addInitScript(() => {
    window.__tap = (x, y) => {
      const d = document.createElement('div');
      d.style.cssText = `position:fixed;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;border-radius:50%;
        background:rgba(255,240,210,.35);border:2px solid rgba(255,240,210,.85);z-index:99999;pointer-events:none;
        transform:scale(.6);opacity:1;transition:transform .5s ease-out,opacity .6s ease-out .15s`;
      document.body.appendChild(d);
      requestAnimationFrame(() => { d.style.transform = 'scale(1.4)'; d.style.opacity = '0'; });
      setTimeout(() => d.remove(), 900);
    };
  });
  const tapOn = async (sel) => {
    const box = await p.locator(sel).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await p.evaluate(([x, y]) => window.__tap(x, y), [x, y]);
    await p.waitForTimeout(350);
    await p.touchscreen.tap(x, y);
  };
  await p.goto(BASE, { waitUntil: 'load' });
  await p.waitForTimeout(4500);              // 等待画面：金星呼吸、按钮
  await tapOn('.l17-start');
  await p.waitForTimeout(19500);             // 连线全程
  await p.waitForTimeout(3000);              // 停在"十七年了"
  await tapOn('#home-moon');                 // 拆开今天的画信
  await p.waitForURL(/gallery/);
  await p.waitForFunction(() => {
    const img = [...document.images].find(i => i.currentSrc.includes('20261210') && i.closest('#today-hero'));
    return img && img.complete && img.naturalWidth > 0;
  }, null, { timeout: 20000 });
  await p.waitForTimeout(3500);              // 先看画
  await p.evaluate(() => {
    const card = document.querySelector('#today-hero .hero-letter');
    const top = card.getBoundingClientRect().top + scrollY - 70;
    window.scrollTo({ top, behavior: 'smooth' });
  });
  await p.waitForTimeout(5500);              // 停在今天的画信卡片
  await cdp.send('Page.stopScreencast');
  const end = Date.now() / 1000;
  let list = '';
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].t : end;
    list += `file '${f.file.split('/').pop()}'\nduration ${Math.max(0.001, next - f.t).toFixed(4)}\n`;
  });
  list += `file '${frames[frames.length - 1].file.split('/').pop()}'\n`;
  fs.writeFileSync(`${dir}/list.txt`, list);
  console.log(JSON.stringify({ errs, url: p.url(), frames: frames.length }));
  await ctx.close(); await b.close();
})();
