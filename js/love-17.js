/**
 * 恋爱纪念日 · 星座连线（2026-12-10 起，每年 12 月 10 日）
 *
 * 首页星盘里每一天是一颗点，每年 12 月 10 日那颗是金色的。
 * 这一天打开首页：星盘暗下来，只留金星；一根金线从 2009 年那颗起，
 * 一年一年连到月轮正上方"今天"那颗。连完金线留在盘上一整天，
 * 轻点任何一颗金星，看它是哪一年、第几周年。
 *
 * - 几何与 js/home.js 的 layoutDisc() 完全一致，改那边要同步这里。
 * - 当天第一次打开：星盘暗下、金星呼吸，月洞窗上一枚"点亮十七年"按钮，她点了才开始连；
 *   连过以后再打开直接显示连好的星座；顶栏"十七年"可重播。
 * - 点一下或按任意键跳到结尾；系统"减少动态效果"时直接显示结尾。
 * - 预览：?date=2026-12-10&love17=1 （每次都播）。
 * - 金线是直线，大多从月洞窗后面穿过；年份标签自动避开金线和别的星。
 */
(function () {
    'use strict';

    // 正式开关：true 时每年 12 月 10 日自动出现；false 时只有带 ?love17 才出现
    const LIVE = true;
    window.Love17Live = LIVE; // anniversary-effects.js 据此让出 12-10 的旧特效

    const START = new Date(2009, 11, 10);
    const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
    const SPIRAL_INNER = 0.292;   // 与 home.js 一致
    const RING_RADIUS = 0.255;    // 与 home.js 一致（占直径）
    const STORAGE_KEY = 'love-minnie-17';
    const HAN = '〇一二三四五六七八九';

    const params = new URLSearchParams(window.location.search);
    const preview = params.has('love17');

    const today = (() => {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.get('date') || '');
        const date = match ? new Date(+match[1], +match[2] - 1, +match[3]) : new Date();
        date.setHours(0, 0, 0, 0);
        return date;
    })();
    const isAnniversary = today.getMonth() === 11 && today.getDate() === 10;
    if (!preview && !(LIVE && isAnniversary)) return;

    const disc = document.getElementById('home-disc');
    const spin = disc && disc.querySelector('.home-spin');
    const status = document.getElementById('home-status');
    if (!disc || !spin || !status) return;

    const body = document.body;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const utcDay = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const daysBetween = (a, b) => Math.round((utcDay(b) - utcDay(a)) / 86400000);
    const pad = (n) => String(n).padStart(2, '0');
    const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const dayNumber = Math.max(1, daysBetween(START, today) + 1);
    const years = today.getFullYear() - 2009;               // 2026 → 17
    const hanNum = (n) => {
        if (n <= 10) return n === 10 ? '十' : HAN[n];
        if (n < 20) return `十${HAN[n - 10]}`;
        const t = Math.floor(n / 10);
        return `${HAN[t]}十${n % 10 ? HAN[n % 10] : ''}`;
    };
    const ordinal = (i) => (i === 0 ? '在一起的第一天' : `${hanNum(i)}周年`);

    // 往年的 12 月 10 日，从 2009 到去年；最后接上"今天"
    const stars = [];
    for (let y = 2009; y < today.getFullYear(); y++) {
        const k = daysBetween(new Date(y, 11, 10), today);
        if (k >= 1 && k < dayNumber) stars.push({ year: y, k });
    }
    const SEGMENTS = stars.length; // 2026：17 颗往年金星 + 今天 = 17 段

    // ------------------------------------------------------------
    // 画布：放在星盘点阵之上、月轮与月洞窗之下（线穿过窗时被窗挡住）
    // ------------------------------------------------------------
    const canvas = document.createElement('canvas');
    canvas.className = 'l17-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    spin.after(canvas);
    const ctx = canvas.getContext('2d');

    let size = 0;
    let pts = [];      // 屏幕坐标（星盘内），最后一个是今天
    let base = 1;
    let center = 0;

    function layout() {
        size = disc.clientWidth;
        const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
        canvas.width = Math.round(size * ratio);
        canvas.height = Math.round(size * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        center = size / 2;
        const outer = size / 2;
        const inner = size * SPIRAL_INNER;
        const spacing = Math.sqrt((Math.PI * (outer * outer - inner * inner)) / dayNumber);
        base = Math.max(0.42, spacing * 0.27);
        pts = stars.map(({ k }) => {
            const t = (k + 0.5) / dayNumber;
            const radius = Math.sqrt(inner * inner + (outer * outer - inner * inner) * t);
            const angle = k * GOLDEN_ANGLE - Math.PI / 2;
            return { x: center + Math.cos(angle) * radius, y: center + Math.sin(angle) * radius, r: radius, a: angle };
        });
        const r = size * RING_RADIUS;
        pts.push({ x: center, y: center - r, r, a: -Math.PI / 2 });
        placeLabels();
    }

    // ------------------------------------------------------------
    // 年份标签的位置：绕着星试 24 个方向，挑离金线、别的星、前两颗的标签都最远的那个；
    // 不进月洞窗和月轮（会被挡住），不碰外环刻字，不出画布
    // ------------------------------------------------------------
    let labels = [];
    const labelText = (i) => (i === 0 ? ['2009.12.10', '泉州 · 第一天'] : [String(stars[i].year), null]);
    const fontMain = () => `${Math.max(10, Math.round(size * 0.024))}px "Bodoni Moda", "LXGW WenKai Screen", serif`;
    const fontSub = () => `${Math.max(9, Math.round(size * 0.024) - 2)}px "LXGW WenKai Screen", serif`;

    function segDist(x, y, a, b) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
    }

    function placeLabels() {
        const fs = Math.max(10, Math.round(size * 0.024));
        const gap = Math.max(6, size * 0.012) + base * 2.5;
        labels = [];
        for (let i = 0; i < SEGMENTS; i++) {
            const [text, sub] = labelText(i);
            ctx.font = fontMain();
            let w = ctx.measureText(text).width;
            if (sub) {
                ctx.font = fontSub();
                w = Math.max(w, ctx.measureText(sub).width);
            }
            w += 6;
            const h = sub ? fs * 2.45 : fs * 1.25;
            const p = pts[i];
            let best = null;
            for (let c = 0; c < 24; c++) {
                const ang = (c / 24) * Math.PI * 2;
                const ux = Math.cos(ang);
                const uy = Math.sin(ang);
                const cx = p.x + ux * gap + (ux * w) / 2;
                const cy = p.y + uy * gap + (uy * h) / 2;
                let score = Infinity;
                for (let gx = -1; gx <= 1; gx++) {
                    for (let gy = -1; gy <= 1; gy++) {
                        const x = cx + (gx * w) / 2;
                        const y = cy + (gy * h) / 2;
                        if (x < 2 || y < 2 || x > size - 2 || y > size - 2) score -= 1000;
                        const rr = Math.hypot(x - center, y - center);
                        if (rr < size * 0.272) score -= 1000;
                        if (rr > size * 0.525) score -= 400;
                        for (let s = 0; s < SEGMENTS; s++) score = Math.min(score, segDist(x, y, pts[s], pts[s + 1]));
                        for (let j = 0; j < SEGMENTS; j++) {
                            if (j !== i) score = Math.min(score, Math.hypot(x - pts[j].x, y - pts[j].y) - base * 3);
                        }
                        for (let j = Math.max(0, i - 2); j < i; j++) {
                            const o = labels[j];
                            const ox = Math.max(0, Math.abs(x - o.x) - o.w / 2);
                            const oy = Math.max(0, Math.abs(y - o.y) - o.h / 2);
                            score = Math.min(score, Math.hypot(ox, oy) - 2);
                        }
                    }
                }
                if (!best || score > best.score) best = { score, x: cx, y: cy, w, h };
            }
            labels.push(best);
        }
    }

    // 第 i 段（pts[i] → pts[i+1]）上比例 f 处的点
    function along(i, f) {
        const p = pts[i];
        const q = pts[i + 1];
        return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
    }

    // ------------------------------------------------------------
    // 绘制：progress 是已经连好的段数（可带小数）
    // ------------------------------------------------------------
    let progress = 0;
    let dim = 0;            // 金星底光 0..1
    let settled = false;    // 结尾的安静状态
    const litAt = [];       // 每颗星被连上的时刻
    let raf = 0;

    const gold = (a) => `rgba(240, 207, 138, ${a.toFixed(3)})`;

    function strokePath(upto, alpha, width) {
        if (upto <= 0) return;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        const whole = Math.floor(upto);
        const steps = 1;
        for (let i = 0; i < Math.min(whole, SEGMENTS); i++) {
            for (let s = 1; s <= steps; s++) {
                const p = along(i, s / steps);
                ctx.lineTo(p.x, p.y);
            }
        }
        const frac = upto - whole;
        if (whole < SEGMENTS && frac > 0) {
            const n = Math.max(1, Math.ceil(steps * frac));
            for (let s = 1; s <= n; s++) {
                const p = along(whole, (frac * s) / n);
                ctx.lineTo(p.x, p.y);
            }
        }
        ctx.strokeStyle = gold(alpha);
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
    }

    function label(i, alpha) {
        if (alpha <= 0.01) return;
        const { x, y, h } = labels[i];
        const [text, sub] = labelText(i);
        const fs = Math.max(10, Math.round(size * 0.024));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4;
        ctx.strokeStyle = `rgba(20, 11, 32, ${(alpha * 0.92).toFixed(3)})`; // 字下垫一圈夜色，压住身后的点
        const ty = sub ? y - h / 2 + fs * 0.62 : y;
        ctx.font = fontMain();
        ctx.strokeText(text, x, ty);
        ctx.fillStyle = `rgba(255, 238, 200, ${alpha.toFixed(3)})`;
        ctx.fillText(text, x, ty);
        if (sub) {
            const sy = ty + fs * 1.3;
            ctx.font = fontSub();
            ctx.strokeText(sub, x, sy);
            ctx.fillStyle = `rgba(255, 238, 200, ${(alpha * 0.75).toFixed(3)})`;
            ctx.fillText(sub, x, sy);
        }
    }

    function draw(now) {
        ctx.clearRect(0, 0, size, size);
        if (!pts.length) return;

        // 金线：一层宽而淡的光，一层细而亮的线
        const lineAlpha = settled ? 0.5 : 0.85;
        ctx.save();
        ctx.shadowColor = 'rgba(236, 192, 111, 0.6)';
        ctx.shadowBlur = settled ? 4 : 8;
        strokePath(progress, lineAlpha * 0.35, Math.max(2.2, size * 0.006));
        ctx.restore();
        strokePath(progress, lineAlpha, Math.max(0.9, size * 0.0019));

        // 金星（不含今天：今天是月轮上那颗 DOM 点）
        for (let i = 0; i < SEGMENTS; i++) {
            const p = pts[i];
            const lit = litAt[i] !== undefined;
            const since = lit ? now - litAt[i] : Infinity;
            const flare = lit && since < 700 && !reduced.matches ? Math.sin((since / 700) * Math.PI) : 0;
            const r = base * (lit ? 2.1 : 1.8) * (1 + flare * 1.6);
            const a = lit ? (settled ? 0.95 : 1) : 0.55 * dim + 0.25 * dim * Math.sin(now / 520 + i);
            if (a <= 0) continue;
            const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * (lit ? 5 : 3.5));
            halo.addColorStop(0, `rgba(255, 226, 160, ${(a * (lit ? 0.45 : 0.25)).toFixed(3)})`);
            halo.addColorStop(1, 'rgba(255, 226, 160, 0)');
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r * (lit ? 5 : 3.5), 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(255, 236, 190, ${Math.min(1, a).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fill();
        }

        // 年份：连上时浮出来，停一下再淡去；第一颗多停一会儿
        if (!settled) {
            for (let i = 0; i < SEGMENTS; i++) {
                if (litAt[i] === undefined) continue;
                const since = now - litAt[i];
                const hold = i === 0 ? 2600 : 1500;
                const alpha = since < 260 ? since / 260 : since < 260 + hold ? 1 : Math.max(0, 1 - (since - 260 - hold) / 600);
                label(i, i === 0 ? alpha : alpha * 0.92);
            }
        }
    }

    // ------------------------------------------------------------
    // 时间线
    // ------------------------------------------------------------
    // 每段稍稍加快（最后一段除外：到"今天"要慢下来）。全程约 16 秒，点一下可跳到结尾
    const segDur = (i) => (i === SEGMENTS - 1 ? 1900 : Math.max(580, 1050 * Math.pow(0.955, i)));
    const ease = (t) => 1 - Math.pow(1 - t, 3);

    let playing = false;
    let swallowClick = false;
    const statusLine = `${hanNum(years)}年了。`;

    function setPhase(phase) {
        body.classList.toggle('l17-waiting', phase === 'waiting');
        body.classList.toggle('l17-playing', phase === 'playing');
        body.classList.toggle('l17-done', phase === 'done');
    }

    // 等她点：金星在暗下去的星盘上慢慢呼吸
    function wait() {
        cancelAnimationFrame(raf);
        setPhase('waiting');
        startBtn.hidden = false;
        requestAnimationFrame(() => startBtn.classList.add('is-shown'));
        const t0 = performance.now();
        const breathe = (now) => {
            if (!body.classList.contains('l17-waiting')) return;
            dim = Math.min(1, (now - t0) / 1000);
            draw(now);
            raf = requestAnimationFrame(breathe);
        };
        raf = requestAnimationFrame(breathe);
    }

    function hideStart() {
        startBtn.classList.remove('is-shown');
        setTimeout(() => { if (!startBtn.classList.contains('is-shown')) startBtn.hidden = true; }, 400);
    }

    function play() {
        cancelAnimationFrame(raf);
        closeCard();
        hideStart();
        settled = false;
        progress = 0;
        dim = 0;
        litAt.length = 0;
        playing = true;
        setPhase('playing');
        note.classList.remove('is-shown');

        const DIM_MS = 1000;
        const FIRST_HOLD = 1600;
        const t0 = performance.now();
        const segStart = [];
        let acc = t0 + DIM_MS + FIRST_HOLD;
        for (let i = 0; i < SEGMENTS; i++) {
            segStart.push(acc);
            acc += segDur(i);
        }
        const end = acc;

        const step = (now) => {
            if (!playing) return;
            dim = Math.min(1, (now - t0) / DIM_MS);
            if (now >= t0 + DIM_MS && litAt[0] === undefined) litAt[0] = now;
            let p = 0;
            for (let i = 0; i < SEGMENTS; i++) {
                if (now < segStart[i]) break;
                const f = Math.min(1, (now - segStart[i]) / segDur(i));
                p = i + (i === SEGMENTS - 1 ? ease(f) : f);
                if (f >= 1 && i + 1 < SEGMENTS && litAt[i + 1] === undefined) litAt[i + 1] = segStart[i] + segDur(i);
            }
            progress = p;
            draw(now);
            if (now >= end) {
                finish(true);
                return;
            }
            raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
    }

    // arrived：是真的连到了今天（有一点光），还是跳过 / 直接显示
    function finish(arrived) {
        cancelAnimationFrame(raf);
        hideStart();
        playing = false;
        progress = SEGMENTS;
        dim = 1;
        for (let i = 0; i < SEGMENTS; i++) if (litAt[i] === undefined) litAt[i] = -1e9;
        setPhase('done');
        if (arrived && !reduced.matches) {
            body.classList.add('l17-arrive');
            setTimeout(() => body.classList.remove('l17-arrive'), 1600);
        }
        // 先把线留在最亮处一会儿，再退成安静的样子
        draw(performance.now());
        setTimeout(() => {
            settled = true;
            draw(performance.now());
        }, arrived ? 1200 : 0);
        applyStatus(true);
        note.classList.add('is-shown');
        // 预览（?love17）不记"看过"，免得测试时用的日期到了正式那天被当成已看
        if (!preview) {
            try { localStorage.setItem(STORAGE_KEY, iso); } catch (err) { /* 隐私模式：下次再播一遍也无妨 */ }
        }
    }

    // ------------------------------------------------------------
    // 问候语："熊老婆，十七年了。"（转月轮离开今天时，home.js 会换回原文，回来再换上）
    // ------------------------------------------------------------
    const DEFAULT_LINES = ['今天的画信到了。', '今天这封还在路上。'];
    let applying = false;
    function applyStatus(fade) {
        if (!body.classList.contains('l17-done') || body.classList.contains('is-away')) return;
        if (!DEFAULT_LINES.includes(status.textContent.trim())) return;
        applying = true;
        if (fade && !reduced.matches) {
            status.classList.add('is-pending');
            setTimeout(() => {
                status.textContent = statusLine;
                status.classList.remove('is-pending');
                applying = false;
            }, 200);
        } else {
            status.textContent = statusLine;
            applying = false;
        }
    }
    new MutationObserver(() => { if (!applying) applyStatus(false); })
        .observe(status, { childList: true, characterData: true, subtree: true });
    new MutationObserver(() => applyStatus(false)).observe(body, { attributes: true, attributeFilter: ['class'] });

    // 外环刻字
    const orbit = document.getElementById('home-orbit-text');
    if (orbit) {
        const dotted = (d) => `${d.getFullYear()} · ${pad(d.getMonth() + 1)} · ${pad(d.getDate())}`;
        orbit.textContent = `${dotted(START)} — ${years} YEARS — ${dayNumber} DAYS — EVERY DAY IS A STAR — ${dotted(today)} — LOVE MINNIE —`;
    }

    // 一行小注：告诉她金星能点
    const note = document.createElement('p');
    note.className = 'l17-note';
    note.innerHTML = `<span class="ts-u">${hanNum(SEGMENTS)}颗金星，</span><span class="ts-u">各是一个 12 月 10 日。</span><wbr><span class="ts-u">轻点一颗，</span><span class="ts-u">看看是哪一年。</span>`;
    (document.getElementById('home-meta') || status).after(note);

    // ------------------------------------------------------------
    // 轻点金星：是哪一年、第几周年
    // ------------------------------------------------------------
    const card = document.createElement('div');
    card.className = 'l17-card';
    card.setAttribute('role', 'status');
    card.hidden = true;
    disc.appendChild(card);
    let cardFor = -1;

    function closeCard() {
        card.classList.remove('is-open');
        card.hidden = true;
        cardFor = -1;
    }

    function openCard(i) {
        const p = pts[i];
        card.innerHTML =
            `<span class="l17-card-year num">${stars[i].year}<span class="l17-card-md">.12.10</span></span>` +
            `<span class="l17-card-ord">${ordinal(i)}</span>`;
        const right = p.x > center;
        const below = p.y < center;
        card.style.left = `${((p.x / size) * 100).toFixed(2)}%`;
        card.style.top = `${((p.y / size) * 100).toFixed(2)}%`;
        // 卡片往星盘中心那一侧展开，不出盘
        card.style.transform = `translate(${right ? 'calc(-100% - 14px)' : '14px'}, ${below ? '-6px' : 'calc(-100% + 6px)'})`;
        card.hidden = false;
        cardFor = i;
        requestAnimationFrame(() => card.classList.add('is-open'));
    }

    function hitStar(event) {
        const rect = disc.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const reach = Math.max(16, size * 0.04);
        let best = -1;
        let bestD = reach;
        for (let i = 0; i < SEGMENTS; i++) {
            const d = Math.hypot(pts[i].x - x, pts[i].y - y);
            if (d < bestD) { bestD = d; best = i; }
        }
        return best;
    }

    // 捕获阶段先拦：播放中点哪儿都是"跳到结尾"；播完后点中金星就不让星盘当成转月轮
    document.addEventListener('pointerdown', (event) => {
        if (playing) {
            event.stopPropagation();
            event.preventDefault();
            swallowClick = true;
            finish(false);
            return;
        }
        if (!body.classList.contains('l17-done')) return;
        if (card.contains(event.target)) { event.stopPropagation(); return; }
        const moon = document.getElementById('home-moon');
        if (disc.contains(event.target) && !(moon && moon.contains(event.target))) {
            const i = hitStar(event);
            if (i >= 0) {
                event.stopPropagation();
                if (i === cardFor) closeCard(); else openCard(i);
                return;
            }
        }
        closeCard();
    }, true);
    document.addEventListener('click', (event) => {
        if (!swallowClick) return;
        swallowClick = false;
        event.stopPropagation();
        event.preventDefault();
    }, true);
    document.addEventListener('keydown', (event) => {
        if (playing) {
            event.stopPropagation();
            event.preventDefault();
            finish(false);
        } else if (event.key === 'Escape') closeCard();
    }, true);

    // 开始按钮：盖在月洞窗正中
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'l17-start';
    startBtn.hidden = true;
    startBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9z"/></svg>' +
        `<span>点亮${hanNum(years)}年</span>`;
    // 不让星盘把这一下当成转月轮
    startBtn.addEventListener('pointerdown', (event) => event.stopPropagation());
    startBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (reduced.matches) finish(false);
        else play();
    });
    disc.appendChild(startBtn);

    // 重播
    document.querySelectorAll('.home-top-end, .home-foot-nav').forEach((bar) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = bar.classList.contains('home-top-end') ? 'home-archive l17-replay' : 'home-foot-link l17-replay';
        btn.textContent = `${hanNum(years)}年`;
        btn.setAttribute('aria-label', `再看一遍${hanNum(years)}年的连线`);
        btn.addEventListener('click', (event) => {
            event.stopPropagation();
            if (reduced.matches) return;
            play();
        });
        bar.appendChild(btn);
    });

    // ------------------------------------------------------------
    // 尺寸变化时重排；字体就绪后标签重画
    // ------------------------------------------------------------
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            if (disc.clientWidth === size) return;
            closeCard();
            layout();
            draw(performance.now());
        }, 140);
    });

    document.fonts?.ready.then(() => {
        if (!size) return;
        layout();
        draw(performance.now());
    });

    function start() {
        layout();
        let seen = false;
        try { seen = localStorage.getItem(STORAGE_KEY) === iso; } catch (err) { /* 读不到就当没看过 */ }
        if (seen && !preview) {
            finish(false);
            return;
        }
        wait();
    }

    // 等首页版面就位（home.js 加上 is-ready），再留一口气
    const begin = () => setTimeout(() => {
        if (document.hidden) {
            document.addEventListener('visibilitychange', function once() {
                if (document.hidden) return;
                document.removeEventListener('visibilitychange', once);
                start();
            });
            return;
        }
        start();
    }, 700);
    if (body.classList.contains('is-ready')) begin();
    else {
        const watch = new MutationObserver(() => {
            if (!body.classList.contains('is-ready')) return;
            watch.disconnect();
            begin();
        });
        watch.observe(body, { attributes: true, attributeFilter: ['class'] });
    }

    window.Love17 = { replay: play, live: LIVE };
})();
