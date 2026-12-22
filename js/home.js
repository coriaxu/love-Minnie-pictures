/**
 * 首页 · 星夜园林（2026-10 改版）
 *
 * - 版式：左边是时间，中间是画，右边是话（手机上话在上、画在下）。
 * - 星盘：在一起的每一天是一颗点，按黄金角（≈137.5°）排成向日葵花盘，越往外越早；
 *   每年 12 月 10 日与 9 月 22 日稍亮一些。
 * - 月轮：月洞窗外一圈 30 颗点，是最近三十天，今天在正上方，逆时针往回。
 *   手指沿月轮转（或前一天 / 后一天按钮、键盘 ← →），窗里的画和文字跟着换。
 * - 月洞窗：隔着"窗纸"看见那天的画。点一下直接拆开；按住 1.1 秒，雾散尽后拆开。
 *   今天的画还没上传时窗里是一轮满月，文案改成"还在路上"。
 * - 预览：URL 加 ?date=YYYY-MM-DD 可把"今天"换成指定日期（画廊页同样支持）。
 */
(function () {
    'use strict';

    const START = new Date(2009, 11, 10);        // 在一起的第 1 天
    const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
    const WEEKDAYS = '日一二三四五六';
    const RING_DAYS = 30;
    const RING_STEP = 360 / RING_DAYS;           // 月轮上一天 12°
    const RING_RADIUS = 25.5;                    // 月轮半径，占星盘直径的百分比
    const SPIRAL_INNER = 0.292;                  // 星盘最里圈半径，占直径的比例（给月轮让位）
    const HOLD_MS = 1100;                        // 按住多久雾散尽
    const TAP_MS = 260;                          // 短于这个算"点一下"
    const SYNODIC = 29.530588853;                // 朔望月（天）
    const NEW_MOON_REF = Date.UTC(2000, 0, 6, 18, 14);
    const THEME_STORAGE_KEY = 'love-minnie-theme-v3'; // 与画廊的季节设置共用
    const SEASONS = {
        // 图标和画廊的季节标同一套
        spring: { name: '春', flower: '海棠', icon: '<circle cx="6" cy="3.1" r="2"/><circle cx="8.9" cy="6" r="2"/><circle cx="6" cy="8.9" r="2"/><circle cx="3.1" cy="6" r="2"/>' },
        summer: { name: '夏', flower: '荷', icon: '<path d="M6 1.2a4.8 4.8 0 1 0 4.8 4.8H6z"/>' },
        autumn: { name: '秋', flower: '桂', icon: '<circle cx="6" cy="3" r="1.6"/><circle cx="3" cy="7" r="1.6"/><circle cx="9" cy="7" r="1.6"/><circle cx="6" cy="9.6" r="1.2"/>' },
        winter: { name: '冬', flower: '梅', icon: '<circle cx="6" cy="2.8" r="1.7"/><circle cx="9.1" cy="5.1" r="1.7"/><circle cx="7.9" cy="8.8" r="1.7"/><circle cx="4.1" cy="8.8" r="1.7"/><circle cx="2.9" cy="5.1" r="1.7"/>' }
    };

    const params = new URLSearchParams(window.location.search);
    const { preference = matchMedia('(prefers-reduced-motion: reduce)'), enter = () => {}, play = () => {}, settle = () => {},
        swap = (el, update) => update() } = window.LoveMotion || {};

    const today = (() => {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.get('date') || '');
        const date = match ? new Date(+match[1], +match[2] - 1, +match[3]) : new Date();
        date.setHours(0, 0, 0, 0);
        return date;
    })();

    const utcDay = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const daysBetween = (a, b) => Math.round((utcDay(b) - utcDay(a)) / 86400000);
    const pad = (n) => String(n).padStart(2, '0');
    const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const addDays = (d, n) => {
        const next = new Date(d);
        next.setDate(next.getDate() + n);
        return next;
    };

    const dayNumber = Math.max(1, daysBetween(START, today) + 1);
    const todayISO = isoOf(today);
    const previewStars = params.has('love17') || params.get('anniversary') === 'love-anniversary';
    const anniversary = todayISO.endsWith('-12-10') && !params.has('anniversary');
    const showStars = (previewStars || anniversary) && !params.has('d6k') && today.getFullYear() > START.getFullYear();

    // 预览日期要带到画廊（放在 # 之前）
    const withPreview = (href) => {
        if (!params.has('date')) return href;
        const [path, hash] = href.split('#');
        const joiner = path.includes('?') ? '&' : '?';
        return `${path}${joiner}date=${encodeURIComponent(params.get('date'))}${hash ? `#${hash}` : ''}`;
    };

    const body = document.body;
    const skyCanvas = document.getElementById('home-sky');
    const skyCtx = skyCanvas.getContext('2d');
    const discCanvas = document.getElementById('home-disc-canvas');
    const discCtx = discCanvas.getContext('2d');
    const disc = document.getElementById('home-disc');
    const ringEl = document.getElementById('home-ring');
    const moon = document.getElementById('home-moon');
    const status = document.getElementById('home-status');
    const meta = document.getElementById('home-meta').firstElementChild;
    const cta = document.getElementById('home-cta');
    const ctaLabel = document.getElementById('home-cta-label');
    const prevBtn = document.getElementById('home-prev');
    const nextBtn = document.getElementById('home-next');
    const backBtns = document.querySelectorAll('.js-back');
    const dayNumEl = document.getElementById('home-day-num');
    const letterLine = document.getElementById('home-letter-line');
    const letterNumEl = document.getElementById('home-letter-num');
    const moonPhaseEl = document.getElementById('home-moon-phase');
    const moonNameEl = document.getElementById('home-moon-name');
    const moonLine = document.getElementById('home-moon-line');
    const letterText = document.getElementById('home-letter-text');

    body.classList.toggle('is-reduced', preference.matches);

    document.querySelectorAll('[data-gallery-link]').forEach((link) => {
        link.href = withPreview(link.getAttribute('href'));
    });

    // ------------------------------------------------------------
    // 季节标：跟着日期走；她在画廊里手动选过季节，就听她的
    // ------------------------------------------------------------
    const season = (() => {
        try {
            const stored = localStorage.getItem(THEME_STORAGE_KEY);
            if (SEASONS[stored]) return stored;
        } catch (err) {
            // 隐私模式读不到也没关系
        }
        const m = today.getMonth();
        if (m >= 2 && m <= 4) return 'spring';
        if (m >= 5 && m <= 7) return 'summer';
        if (m >= 8 && m <= 10) return 'autumn';
        return 'winter';
    })();
    body.dataset.season = season;

    const seasonEl = document.getElementById('home-season');
    seasonEl.innerHTML =
        `<svg viewBox="0 0 12 12" aria-hidden="true">${SEASONS[season].icon}</svg>` +
        `${SEASONS[season].name} · ${SEASONS[season].flower}`;
    seasonEl.setAttribute('aria-label', `季节：${SEASONS[season].name}，${SEASONS[season].flower}`);
    seasonEl.hidden = false;

    const HAN_DIGITS = '〇一二三四五六七八九';
    const hanYear = String(today.getFullYear()).replace(/\d/g, (n) => HAN_DIGITS[n]);
    document.getElementById('home-foot-season').textContent = `星夜园林 · ${hanYear} · ${SEASONS[season].name}`;

    // 星盘外环的刻字
    const dotted = (d) => `${d.getFullYear()} · ${pad(d.getMonth() + 1)} · ${pad(d.getDate())}`;
    const years = today.getFullYear() - START.getFullYear();
    document.getElementById('home-orbit-text').textContent = showStars
        ? `${dotted(START)} — ${years} YEARS — ${dayNumber} DAYS — EVERY DAY IS A STAR — ${dotted(today)} — LOVE MINNIE —`
        : `${dotted(START)} — ${dayNumber} DAYS — EVERY DAY IS A STAR — ${dotted(today)} — LOVE MINNIE — EVERY DAY IS A STAR —`;

    // ------------------------------------------------------------
    // 数据：哪些天有画信，以目录为准
    // ------------------------------------------------------------
    let byDate = null;
    let letterDates = [];
    let catalogReadAt = 0;

    const loadData = () => fetch('data.json', { cache: 'no-cache' })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`data.json ${res.status}`))))
        .then((list) => {
            if (!Array.isArray(list)) throw new Error('Invalid catalog');
            byDate = {};
            list.forEach((item) => {
                if (item?.filename && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && item.date <= todayISO) {
                    byDate[item.date] = item;
                }
            });
            letterDates = Object.keys(byDate).sort();
            catalogReadAt = Date.now();
            catalogState = 'ready';
            markLetterStars();
        })
        .catch(() => {
            byDate = null;
            catalogState = 'error';
        });

    const entryFor = (d) => byDate?.[isoOf(d)] || null;

    // ------------------------------------------------------------
    // 月相：按月龄估算，够画一个小月亮和取名字
    // ------------------------------------------------------------
    const moonAge = (d) => {
        const days = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12) - NEW_MOON_REF) / 86400000;
        return ((days % SYNODIC) + SYNODIC) % SYNODIC;
    };
    const moonName = (age) => {
        if (age < 1 || age >= 28.5) return '新月';
        if (age < 6.4) return '蛾眉月';
        if (age < 8.4) return '上弦月';
        if (age < 13.8) return '盈凸月';
        if (age < 15.8) return '满月';
        if (age < 21.1) return '亏凸月';
        if (age < 23.1) return '下弦月';
        return '残月';
    };
    // 亮面宽度 = 被照亮的比例 × 直径；上半月亮在右，下半月亮在左
    const paintMoonPhase = (el, age, size) => {
        const lit = (1 - Math.cos((2 * Math.PI * age) / SYNODIC)) / 2;
        const waxing = age < SYNODIC / 2;
        if (lit <= 0.5) {
            el.style.background = 'var(--ink-3)';
            el.style.boxShadow = `inset ${waxing ? '-' : ''}${(lit * size).toFixed(1)}px 0 0 0 var(--gold)`;
        } else {
            el.style.background = 'var(--gold)';
            el.style.boxShadow = `inset ${waxing ? '' : '-'}${((1 - lit) * size).toFixed(1)}px 0 0 0 var(--ink-3)`;
        }
    };

    // ------------------------------------------------------------
    // 月轮
    // ------------------------------------------------------------
    const ringDots = [];
    for (let k = 0; k < RING_DAYS; k++) {
        const angle = (-k * RING_STEP * Math.PI) / 180;
        const dot = document.createElement('span');
        dot.className = 'home-ring-dot';
        dot.style.left = `${(50 + RING_RADIUS * Math.sin(angle)).toFixed(2)}%`;
        dot.style.top = `${(50 - RING_RADIUS * Math.cos(angle)).toFixed(2)}%`;
        dot.style.setProperty('--i', String(k));
        ringEl.appendChild(dot);
        ringDots.push(dot);
    }

    let catalogState = 'loading';
    const retry = document.getElementById('home-retry');
    const failedCaption = document.getElementById('home-image-caption');
    let dialAngle = 0;
    let offset = 0;              // 0 = 今天，往回数第几天

    const refreshRing = () => {
        ringDots.forEach((dot, k) => {
            const d = addDays(today, -k);
            const hasLetter = !!entryFor(d);
            const m = d.getMonth();
            const date = d.getDate();
            dot.classList.toggle('is-today', k === 0);
            dot.classList.toggle('is-empty', !hasLetter);
            dot.classList.toggle('is-special', k > 0 && ((m === 11 && date === 10) || (m === 8 && date === 22)));
            dot.classList.toggle('is-selected', k === offset);
        });
    };

    // ------------------------------------------------------------
    // 月洞窗里的画
    // ------------------------------------------------------------
    let artToken = 0;
    let artSrc = null;
    const artLayers = [...moon.querySelectorAll('.home-moon-art')];
    let front = 0;

    // 出错的两行字插进来或撤走时，上下的内容滑到新位置，不是被顶开。
    const words = document.querySelector('.home-words');
    const shifting = [words.querySelector('.home-greet'), meta.parentElement, cta, words.querySelector('.home-assist'), document.querySelector('.home-stage')];
    function showTrouble(text, action) {
        if (!text && !action && failedCaption.hidden && retry.hidden) return;
        const before = shifting.map(el => el.getBoundingClientRect());
        const fresh = [!!text && failedCaption.hidden && failedCaption, !!action && retry.hidden && retry];
        failedCaption.textContent = text;
        failedCaption.hidden = !text;
        if (action) retry.textContent = action;
        retry.hidden = !action;
        shifting.forEach((el, k) => settle(el, before[k]));
        fresh.forEach(el => el && enter(el));
    }

    function showArt(src) {
        if (src === artSrc) return;
        artSrc = src;
        if (catalogState !== 'error') showTrouble('', '');
        const token = ++artToken;
        delete moon.dataset.date;
        moon.setAttribute('aria-busy', String(!!src));
        if (!src) {
            moon.classList.remove('has-art', 'is-swapping');
            return;
        }
        moon.classList.toggle('is-swapping', moon.classList.contains('has-art'));
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
            if (token !== artToken) return;
            const art = `url("${img.src}")`;
            const next = 1 - front;
            artLayers[next].style.backgroundImage = art;
            artLayers[next].classList.add('is-current');
            artLayers[front].classList.remove('is-current');
            front = next;
            moon.style.setProperty('--art', art);
            moon.dataset.date = isoOf(addDays(today, -offset));
            moon.classList.add('has-art');
            moon.classList.remove('is-swapping');
            moon.setAttribute('aria-busy', 'false');
        };
        img.onerror = () => {
            if (token !== artToken) return;
            moon.classList.remove('has-art', 'is-swapping');
            moon.setAttribute('aria-busy', 'false');
            swap(status, () => { status.textContent = '这封信的画没加载好。'; });
            showTrouble(entryFor(addDays(today, -offset))?.loveLetter || '这幅画暂时没能打开。', '重新加载图片');
        };
        img.src = src;
    }

    // 从画廊回来：今天那幅画正往月洞窗里收。画已经在手里，先摆进窗，不用等目录。
    try {
        const travel = JSON.parse(sessionStorage.getItem('lm-art-travel'));
        if (travel?.src && travel.to === location.href && travel.date === todayISO && Date.now() - travel.at < 10000) {
            const art = `url("${new URL(travel.src, location.href).href}")`;
            artSrc = travel.src;
            artLayers[front].style.backgroundImage = art;
            artLayers[front].classList.add('is-current');
            moon.style.setProperty('--art', art);
            moon.dataset.date = todayISO;
            moon.classList.add('has-art');
        }
    } catch { /* 读不到就等目录 */ }

    // ------------------------------------------------------------
    // 文字与链接：跟着选中的那一天走
    // ------------------------------------------------------------
    const unit = (html) => `<span class="ts-u">${html}</span>`;
    const sep = '<span class="ts-sep"> · </span><wbr>';

    let anniversaryGreeting = '';

    // 周年问候只出现在当天，不能盖住目录加载失败的提示。
    function renderStatus(entry, isToday) {
        if (catalogState === 'error') {
            status.textContent = '画信目录暂时没打开。';
        } else if (catalogState === 'loading') {
            status.textContent = '正在翻开画信册。';
        } else if (isToday) {
            status.textContent = anniversaryGreeting || (entry ? '今天的画信到了。' : '今天这封还在路上。');
        } else {
            status.textContent = entry ? '这是那天的画信。' : '那天没有画信。';
        }
    }

    // 天数一位一格，只有变了的那几位滚过去：往回翻从上面落下，往前翻从下面升起。
    // 读屏读的是整数，不是一个个数字
    let shownDays = 0;
    function setDayNum(n, moving) {
        const str = String(n);
        const cells = dayNumEl.querySelectorAll('.hd-in');
        if (cells.length !== str.length) {
            dayNumEl.innerHTML = `<span class="home-sr">${str}</span>` + [...str].map(ch =>
                `<span class="hd" aria-hidden="true"><span class="hd-in">${ch}</span></span>`).join('');
        } else if (n !== shownDays) {
            const direction = n < shownDays ? -1 : 1;
            dayNumEl.querySelector('.home-sr').textContent = str;
            cells.forEach((cell, k) => {
                if (cell.textContent === str[k]) return;
                cell.parentElement.querySelector('.hd-out')?.remove();
                if (moving) {
                    const old = document.createElement('span');
                    old.className = 'hd-out';
                    old.textContent = cell.textContent;
                    cell.after(old);
                    const away = play(old, [{ translate: '0 0' }, { translate: `0 ${-direction * 110}%` }], 'travel', { fill: 'forwards' });
                    away ? away.finished.then(() => old.remove(), () => old.remove()) : old.remove();
                    play(cell, [{ translate: `0 ${direction * 110}%` }, { translate: '0 0' }], 'travel');
                }
                cell.textContent = str[k];
            });
        }
        shownDays = n;
    }

    // moving：这次变化要不要交代来去。手指还按着月轮、按住方向键连翻时直接换，跟得上手。
    // x：新内容从哪边来，往回翻从左边，往前翻从右边。
    function render({ moving = body.classList.contains('is-ready'), x = 0, ring = true } = {}) {
        const change = moving ? swap : (el, update) => update();
        const d = addDays(today, -offset);
        const md = `${d.getMonth() + 1}月${d.getDate()}日`;
        const n = Math.max(1, daysBetween(START, d) + 1);
        const isToday = offset === 0;
        const entry = entryFor(d);
        const loading = catalogState === 'loading';
        if (ring) refreshRing();
        if (!loading || !isToday) showArt(entry ? `images/${entry.filename}` : null);
        if (catalogState === 'error') showTrouble('', '重新加载目录');
        change(status, () => renderStatus(entry, isToday));
        change(meta, () => {
            meta.innerHTML = [
                unit(md),
                unit(`星期${WEEKDAYS[d.getDay()]}`)
            ].join(sep) + `<span class="home-meta-days">${sep}${unit(`在一起的第 <span class="num">${n}</span> 天`)}</span>`;
        }, x);

        // 时间（桌面左栏）
        setDayNum(n, moving);
        const wasHidden = letterLine.hidden;
        letterLine.hidden = !entry;
        if (entry) (wasHidden ? (el, update) => update() : change)(letterText, () => { letterNumEl.textContent = letterDates.indexOf(entry.date) + 1; }, x);
        const age = moonAge(d);
        change(moonLine, () => {
            paintMoonPhase(moonPhaseEl, age, 12);
            moonNameEl.textContent = `${isToday ? '今晚' : '那晚'} · ${moonName(age)}`;
        }, x);

        // 只有月轮上选中的旧信才需要直达详情。其余情况交给画廊显示最新一封。
        const past = !isToday && entry;
        let label = '去画廊看看';
        if (past) label = '拆开这一封';
        else if (entry || loading && isToday) label = '拆开今天的画信';
        else if (isToday && letterDates.length) {
            label = letterDates.at(-1) === isoOf(addDays(d, -1)) ? '先看看昨天的' : '先读最近一封';
        }
        const arrow = ctaLabel.nextElementSibling;
        const arrowWas = moving && ctaLabel.textContent !== label && arrow.getBoundingClientRect();
        change(ctaLabel, () => { ctaLabel.textContent = label; });
        if (arrowWas) settle(arrow, arrowWas);
        moon.setAttribute('aria-label', past ? `拆开${md}的画信` : label);
        moon.href = cta.href = withPreview(past ? `gallery.html?day=${entry.date}` : 'gallery.html');

        // 转盘按钮
        body.classList.toggle('is-away', !isToday);
        prevBtn.disabled = offset >= RING_DAYS - 1;
        nextBtn.disabled = isToday;
    }

    const rhythmLeave = window.LoveMotion?.rhythm.leave || 0;
    let selectedAt = 0;
    function select(k, { haptic = false } = {}) {
        const next = Math.max(0, Math.min(RING_DAYS - 1, k));
        if (next === offset) return;
        ringDots[offset].classList.remove('is-selected');
        ringDots[next].classList.add('is-selected');
        const direction = Math.sign(next - offset);
        // 跨过零点时走较短的弧，不让光圈绕盘一周。
        const delta = ((next - offset + RING_DAYS * 1.5) % RING_DAYS) - RING_DAYS / 2;
        dialAngle -= delta * RING_STEP;
        ringEl.style.setProperty('--dial-angle', dialAngle + 'deg');
        if (hold) resetGesture();
        offset = next;
        const now = performance.now();
        const hurried = now - selectedAt < rhythmLeave;
        selectedAt = now;
        render({ ring: false, x: -direction * 10, moving: !hurried && !body.classList.contains('is-turning') });
        if (haptic && navigator.vibrate) navigator.vibrate(4);
    }

    prevBtn.addEventListener('click', () => select(offset + 1));
    nextBtn.addEventListener('click', () => select(offset - 1));
    backBtns.forEach((btn) => btn.addEventListener('click', () => select(0)));

    document.addEventListener('keydown', (event) => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        if (body.classList.contains('d6k-active')) return;
        if (event.key === 'ArrowLeft') {
            event.preventDefault();
            select(offset + 1);
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            select(offset - 1);
        }
    });

    retry.addEventListener('click', () => {
        if (catalogState === 'error') {
            catalogState = 'loading';
            showTrouble('', '');
            render();
            loadData().then(() => render());
        } else {
            const src = artSrc;
            artSrc = null;
            swap(status, () => renderStatus(entryFor(addDays(today, -offset)), offset === 0));
            showArt(src);
        }
    });
    // 目录通常一眨眼就到。先不说“正在翻开”，等过了一会儿还没到再说，免得一句话刚出现就改口。
    status.classList.add('is-quiet');
    render();
    const speakUp = setTimeout(() => status.classList.remove('is-quiet'), 400);
    loadData().then(() => {
        clearTimeout(speakUp);
        const quiet = status.classList.contains('is-quiet');
        render({ moving: !quiet && body.classList.contains('is-ready') });
        status.classList.remove('is-quiet');
    });

    // ------------------------------------------------------------
    // 转月轮：手指在星盘上转，按角度选中那一天（正上方是今天，逆时针往回）
    // ------------------------------------------------------------
    let drag = null;
    let star = null; // 鼠标正指着的那颗星

    // 手指在盘面上的角度，从正上方逆时针数
    const angleAt = (event) => {
        const r = disc.getBoundingClientRect();
        const dx = event.clientX - (r.left + r.width / 2);
        const dy = event.clientY - (r.top + r.height / 2);
        if (Math.hypot(dx, dy) < r.width * 0.2) return null; // 太靠近中心，角度不稳
        return (360 - (Math.atan2(dx, -dy) * 180) / Math.PI) % 360;
    };
    const pick = (angle) => select(Math.round(angle / RING_STEP) % RING_DAYS, { haptic: true });

    disc.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary || event.button !== 0 || moon.contains(event.target)) return;
        const r = disc.getBoundingClientRect();
        const dist = Math.hypot(event.clientX - (r.left + r.width / 2), event.clientY - (r.top + r.height / 2));
        if (dist > r.width * 0.54) return; // 星盘外的角落不算
        const angle = angleAt(event);
        if (angle === null) return;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, letter: body.className.includes('l17-') ? '' : star?.href };
        try { disc.setPointerCapture(event.pointerId); } catch (err) { /* 老浏览器没有也能用 */ }
        // 点一下，光圈走过去；拖起来以后才贴着手指
        if (!drag.letter) pick(angle);
    });
    disc.addEventListener('pointermove', (event) => {
        if (drag?.id !== event.pointerId) return;
        if (!body.classList.contains('is-turning')) {
            if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
            body.classList.add('is-turning');
            pointAt(null);
        }
        const angle = angleAt(event);
        if (angle === null) return;
        pick(angle);
        // 日子一格一格换，光圈跟着手指连续走，松手再落到最近的一格
        const exact = -angle + 360 * Math.round((dialAngle + angle) / 360);
        ringEl.style.setProperty('--dial-angle', exact + 'deg');
    });
    const endDrag = (event) => {
        if (drag?.id !== event.pointerId) return;
        const { letter } = drag;
        drag = null;
        // 点的是一封画信的星，没有拖动，就去拆那一封
        if (letter && event.type === 'pointerup' && !body.classList.contains('is-turning')) { visit(letter); return; }
        body.classList.remove('is-turning');
        ringEl.style.setProperty('--dial-angle', dialAngle + 'deg');
    };
    disc.addEventListener('pointerup', endDrag);
    disc.addEventListener('pointercancel', endDrag);
    disc.addEventListener('lostpointercapture', endDrag);

    // ------------------------------------------------------------
    // 星盘
    // ------------------------------------------------------------
    const mulberry32 = (seed) => {
        let t = seed;
        return () => {
            t |= 0;
            t = (t + 0x6D2B79F5) | 0;
            let r = Math.imul(t ^ (t >>> 15), 1 | t);
            r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
            return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
        };
    };

    // 只标出每年的生日和纪念日。星座连线直接使用星盘上的这些点。
    const birthdays = new Set();
    const anniversaries = new Map();
    for (let year = START.getFullYear(); year <= today.getFullYear(); year++) {
        birthdays.add(daysBetween(new Date(year, 8, 22), today));
        const k = daysBetween(new Date(year, 11, 10), today);
        if (k > 0) anniversaries.set(k, year);
    }

    // 有画信的星以目录为准，断更那天保持普通星色。目录迟到时补画已亮起的部分。
    function markLetterStars() {
        const midnight = utcDay(today);
        const span = letterDates.length ? (midnight - Date.parse(letterDates[0])) / 86400000 + 1 : 1;
        for (const date of letterDates) {
            const k = (midnight - Date.parse(date)) / 86400000;
            if (!dots[k] || anniversaries.has(k) || birthdays.has(k)) continue;
            dots[k].color = `rgba(243, 176, 192, ${(0.5 + 0.35 * (1 - k / span)).toFixed(3)})`;
            dots[k].size = base * (1.05 + dots[k].jitter * 0.3);
        }
        if (nextDot < span) drawDisc();
    }

    const dpr = () => Math.min(window.devicePixelRatio || 1, 2.5);
    let dots = [];
    let base = 0;
    let nextDot = 0;
    let onDiscResize;

    // 星盘坐标以星盘自身为参照，版面怎么挪都不会和月洞窗错位。
    // 今天（k = 0）不在花盘里，它是月轮正上方那颗。
    function layoutDisc() {
        const size = disc.clientWidth;
        const ratio = dpr();
        discCanvas.width = Math.round(size * ratio);
        discCanvas.height = Math.round(size * ratio);
        discCtx.setTransform(ratio, 0, 0, ratio, 0, 0);

        const c = size / 2;
        const outer = size / 2;
        const inner = size * SPIRAL_INNER;
        // 窗纸的朦胧度：认得出是哪幅画，又留一点"拆开"的余地
        moon.style.setProperty('--moon-blur', `${Math.max(2, Math.round(size / 120))}px`);

        const spacing = Math.sqrt((Math.PI * (outer * outer - inner * inner)) / dayNumber);
        base = Math.max(0.42, spacing * 0.27);
        const rand = mulberry32(20091210);

        dots = new Array(dayNumber);
        for (let k = 1; k < dayNumber; k++) {
            const t = (k + 0.5) / dayNumber;
            const radius = Math.sqrt(inner * inner + (outer * outer - inner * inner) * t);
            const angle = k * GOLDEN_ANGLE - Math.PI / 2;
            const jitter = rand();
            let dotSize = base * (0.8 + jitter * 0.45);
            let color;
            if (anniversaries.has(k)) {
                dotSize = base * 1.55;
                color = 'rgba(240, 207, 138, 0.82)';
            } else if (birthdays.has(k)) {
                dotSize = base * 1.45;
                color = 'rgba(245, 179, 195, 0.78)';
            } else {
                const alpha = 0.14 + 0.36 * Math.pow(1 - t, 0.85) + (jitter - 0.5) * 0.08;
                color = `rgba(244, 230, 200, ${Math.max(0.06, alpha).toFixed(3)})`;
            }
            dots[k] = { x: c + Math.cos(angle) * radius, y: c + Math.sin(angle) * radius, size: dotSize, color, jitter };
        }
    }

    // 背景零星的星：避开星盘、外环，也避开文字。星点落在字旁边像多了个标点。
    function drawSky() {
        const ratio = dpr();
        const w = window.innerWidth;
        const h = window.innerHeight;
        skyCanvas.width = Math.round(w * ratio);
        skyCanvas.height = Math.round(h * ratio);
        skyCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
        const d = disc.getBoundingClientRect();
        const cx = d.left + d.width / 2;
        const cy = d.top + d.height / 2;
        const words = [...document.querySelectorAll('.home-mark, .home-top-end, .home-time > *, .home-words > *, .home-foot > *, .home-dial, .home-foot-nav')]
            .map((el) => el.getBoundingClientRect()).filter((r) => r.width);
        const rand = mulberry32(5141);
        const count = Math.round((w * h) / 9000);
        for (let i = 0; i < count; i++) {
            const x = rand() * w;
            const y = rand() * h;
            const size = 0.35 + rand() * 0.7;
            const alpha = 0.12 + rand() * 0.38;
            if (Math.hypot(x - cx, y - cy) < d.width * 0.58 + 14) continue;
            if (words.some((r) => x > r.left - 10 && x < r.right + 10 && y > r.top - 6 && y < r.bottom + 6)) continue;
            skyCtx.fillStyle = `rgba(236, 226, 255, ${alpha.toFixed(3)})`;
            skyCtx.beginPath();
            skyCtx.arc(x, y, size, 0, Math.PI * 2);
            skyCtx.fill();
        }
    }

    // 下标越大越早：从 hi 画到 lo（含两端，lo ≥ 1）
    function drawRange(hi, lo) {
        for (let k = hi; k >= lo; k--) {
            const p = dots[k];
            if (!p) continue;
            discCtx.fillStyle = p.color;
            discCtx.beginPath();
            discCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            discCtx.fill();
        }
    }

    function drawDisc() {
        discCtx.clearRect(0, 0, discCanvas.width, discCanvas.height);
        drawRange(dots.length - 1, nextDot + 1);
    }

    // 星点从最早那一天汇向今天。月轮从第一帧就能转动。
    function animateDisc() {
        nextDot = dots.length - 1;
        discCtx.clearRect(0, 0, discCanvas.width, discCanvas.height);
        const duration = 360;
        const start = performance.now();
        const step = (now) => {
            if (!nextDot) return;
            const p = Math.min(1, Math.max(0, now - start) / duration);
            const target = Math.max(1, Math.round((dots.length - 1) * Math.pow(1 - p, 2.2)));
            drawRange(nextDot, target);
            nextDot = target - 1;
            if (nextDot) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    // 尺寸变化（旋转屏幕、字体加载后版面微调）时整盘重画
    let lastSize = 0;
    const relayout = () => {
        drawSky();
        if (disc.clientWidth !== lastSize) {
            lastSize = disc.clientWidth;
            pointAt(null);
            nextDot = 0;
            layoutDisc();
            markLetterStars();
            onDiscResize?.();
        }
    };
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(relayout, 120);
    });

    // ------------------------------------------------------------
    // 画信和月轮立即可用，字体就绪后只校正星空的位置。
    lastSize = disc.clientWidth;
    layoutDisc();
    drawSky();
    if (preference.matches) drawDisc();
    else animateDisc();
    requestAnimationFrame(() => body.classList.add('is-ready'));
    document.fonts?.ready.then(drawSky);

    function openLetter(event) {
        if (event && (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button === 1)) return;
        if (event) event.preventDefault();
        visit(moon.href);
    }

    function visit(to) {
        if (byDate && Date.now() - catalogReadAt < 30000) {
            try {
                sessionStorage.setItem('lm-catalog-transfer', JSON.stringify({
                    at: Date.now(), to, rows: Object.values(byDate)
                }));
            } catch { /* 无法暂存时画廊自行读取目录。 */ }
        }
        location.assign(to);
    }

    // ------------------------------------------------------------
    // 认星：鼠标停在哪颗星上，就说出那是哪一天；粉色的星有画信，点一下拆开
    // ------------------------------------------------------------
    const starMark = document.getElementById('home-star');
    const starDay = starMark.querySelector('.home-star-day');
    const starName = starMark.querySelector('.home-star-name');

    function pointAt(k) {
        if (k === (star ? star.k : null)) return;
        star = null;
        disc.classList.toggle('on-letter', false);
        starMark.classList.toggle('is-on', k !== null);
        if (k === null) return;
        const p = dots[k];
        const d = addDays(today, -k);
        const entry = entryFor(d);
        const kind = birthdays.has(k) ? '生日' : anniversaries.has(k) ? '恋爱纪念日' : '';
        const line = (entry?.loveLetter || '').replace(/^[^\u4e00-\u9fff]*今日份爱你\s*/, '');
        star = { k, href: entry ? withPreview(`gallery.html?day=${entry.date}`) : '' };
        starMark.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        starDay.innerHTML = `<span class="num">${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}</span> · 第 <span class="num">${dayNumber - k}</span> 天`;
        starName.textContent = kind || (line.length > 14 ? '' : line) || (entry ? '这天有一封画信' : '');
        disc.classList.toggle('on-letter', !!entry);
    }

    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
        let at = null;
        const look = () => {
            const { x, y } = at;
            at = null;
            if (drag || hold || nextDot || body.className.includes('l17-')) return pointAt(null);
            const reach = Math.hypot(x - lastSize / 2, y - lastSize / 2);
            // 月轮外沿到最里圈星之间留一段空，点在那里仍是转月轮
            if (reach < lastSize * (SPIRAL_INNER - 0.002) || reach > lastSize * 0.505) return pointAt(null);
            let best = null;
            let near = Infinity;
            for (let k = 1; k < dots.length; k++) {
                const gap = (dots[k].x - x) ** 2 + (dots[k].y - y) ** 2;
                if (gap < near) { near = gap; best = k; }
            }
            pointAt(near < (lastSize * 0.014) ** 2 ? best : null);
        };
        disc.addEventListener('pointermove', (event) => {
            const r = disc.getBoundingClientRect();
            if (!at) requestAnimationFrame(look);
            at = { x: event.clientX - r.left, y: event.clientY - r.top };
        });
        disc.addEventListener('pointerleave', () => { if (at) at = { x: -1e4, y: 0 }; pointAt(null); });
    }

    // ------------------------------------------------------------
    // 散雾：按住月洞窗，雾均匀散去、金线沿窗边走一圈，走完就拆开；
    // 中途松手雾回来；轻点一下直接拆开
    // ------------------------------------------------------------
    let hold = null;
    let suppressClick = false;
    disc.style.setProperty('--hold-time', HOLD_MS + 'ms');

    moon.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        if (preference.matches || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.stopPropagation();
        hold = { pointer: event.pointerId, x: event.clientX, y: event.clientY, start: performance.now() };
        try { moon.setPointerCapture(event.pointerId); } catch { /* 仍可轻点拆信 */ }
        body.classList.add('is-holding');
        hold.timer = setTimeout(() => {
            if (!hold || document.hidden) return resetGesture();
            hold = null;
            suppressClick = true;
            openLetter();
        }, HOLD_MS);
    });

    function endHold(event) {
        if (!hold || (event && hold.pointer !== event.pointerId)) return;
        clearTimeout(hold.timer);
        suppressClick = event?.type !== 'pointerup' || performance.now() - hold.start >= TAP_MS;
        hold = null;
        body.classList.remove('is-holding');
    }
    moon.addEventListener('pointermove', event => {
        if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 18) endHold(event);
    });
    moon.addEventListener('pointerup', endHold);
    moon.addEventListener('pointercancel', endHold);
    moon.addEventListener('lostpointercapture', endHold);
    // 长按不弹出系统的链接菜单
    moon.addEventListener('contextmenu', (event) => event.preventDefault());

    moon.addEventListener('click', (event) => {
        if (suppressClick && event.detail !== 0) {
            suppressClick = false;
            event.preventDefault();
            return;
        }
        openLetter(event);
    });
    cta.addEventListener('click', openLetter);

    function resetGesture() {
        endHold();
        drag = null;
        ringEl.style.setProperty('--dial-angle', dialAngle + 'deg');
        body.classList.remove('is-holding', 'is-turning');
    }
    window.addEventListener('pagehide', resetGesture);
    window.addEventListener('blur', resetGesture);
    document.addEventListener('visibilitychange', () => { if (document.hidden) resetGesture(); });
    preference.addEventListener('change', () => {
        body.classList.toggle('is-reduced', preference.matches);
        resetGesture();
        if (preference.matches && nextDot) {
            nextDot = 0;
            drawDisc();
        }
    });

    // 只在周年当天或明确预览时加载连线。画廊不需要星盘脚本。
    if (showStars) {
        const stars = [...anniversaries].filter(([, year]) => year < today.getFullYear());
        const geometry = () => ({
            size: lastSize, base, ratio: dpr(),
            points: [...stars.map(([k, year]) => ({ ...dots[k], year })), { x: lastSize / 2, y: lastSize * (0.5 - RING_RADIUS / 100) }]
        });
        import('./love-17.js?v=8').then(({ startConstellation }) => {
            onDiscResize = startConstellation({
                disc, years, iso: todayISO, geometry, preview: previewStars || params.has('date'),
                greet(line) {
                    anniversaryGreeting = line;
                    if (offset !== 0 || catalogState !== 'ready') return;
                    swap(status, () => renderStatus(entryFor(today), true));
                }
            });
        }).catch(error => console.warn('星座连线暂时无法加载', error));
    }
})();
