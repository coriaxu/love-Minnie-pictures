/**
 * Love Minnie · 画廊（2026-10 星夜园林）
 *
 * 三个视图：
 * - 今日：今日画信（细金框的画 + 一封有邮戳、落款和印章的信）+ 这个月的月相尺；
 * - 长廊：所有画信从今天往回排成一条横向长廊，每个月开头竖排月份，桌面滚轮横着走；
 * - 画历：一个月的圆窗，每天一扇，"今天"那一格是当季的窗形。
 * 共用：看画弹窗（展签、邮戳、印章）、看画时底部的胶卷条、四季面板。
 *
 * URL：#today / #corridor / #calendar 切换视图；
 *      ?day=YYYY-MM-DD 直接打开某一封（首页月轮点开就是这个）；
 *      ?date=YYYY-MM-DD 把"今天"换成指定日期预览（与首页一致）；
 *      ?lmdev=1 暴露排版自检钩子 window.__LM。
 */
// gallery.html 里 defer + blocking="render"：执行时 DOM 已经齐了，直接跑，今日画信在第一帧之前就排好（页面转场要拍到它）
(() => {
    const $ = (id) => document.getElementById(id);
    const params = new URLSearchParams(window.location.search);
    const {
        preference = matchMedia('(prefers-reduced-motion: reduce)'),
        rhythm = { press: 90, leave: 120, feedback: 160, enter: 220, travel: 460 }, styleOf,
        play = () => {}, enter = () => {}, settle = () => {}, stop = () => {},
        part = () => () => {}, swap = (el, update) => update(), glide, halt = () => {}, pose = () => null
    } = window.LoveMotion || {};
    const reduceMotion = () => preference.matches;

    // ============================================================
    // DOM
    // ============================================================
    const bgBlur = $('bg-blur');
    const detailWash = $('detail-wash');
    const heroEl = $('today-hero');
    const emptyState = $('empty-state');

    const corridorScroll = $('corridor-scroll');
    const corridorMonths = $('corridor-months');
    const corridorRange = $('corridor-range');
    const corridorMarks = $('corridor-marks');

    const calGrid = $('cal-grid');
    const calPrev = $('cal-prev');
    const calNext = $('cal-next');

    const timelineContainer = $('timeline-container');

    const detailModal = $('detail-modal');
    const detailImage = $('detail-image');
    const detailTitle = $('detail-title');
    const detailDate = $('detail-date');
    const detailLetter = $('detail-letter');
    const detailClose = $('detail-close');

    const seasonBtn = $('season-btn');
    const seasonSheet = $('season-sheet');
    const seasonOverlay = $('season-overlay');
    const seasonOptions = $('season-options');

    // ============================================================
    // 日期与数据
    // ============================================================
    const RELATIONSHIP_START = new Date('2009-12-10T00:00:00');
    const WEEKDAYS_ZH = '日一二三四五六';
    const MONTH_CN = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
    const MONTH_EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
    const TS = window.Typeset;

    // "今天"：默认取本机日期；URL 加 ?date=YYYY-MM-DD 可预览指定日期的画廊（与首页一致）
    const PREVIEW_DATE = (() => {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.get('date') || '');
        return match ? new Date(+match[1], +match[2] - 1, +match[3]) : null;
    })();
    const getToday = () => {
        const d = PREVIEW_DATE ? new Date(PREVIEW_DATE) : new Date();
        d.setHours(0, 0, 0, 0);
        return d;
    };
    const mobileLayout = window.matchMedia('(max-width: 600px)');
    const isMobileLayout = () => mobileLayout.matches;
    const hiddenTimeline = window.matchMedia('(max-width: 600px), (orientation: landscape) and (max-height: 520px)');

    const pad2 = (n) => String(n).padStart(2, '0');
    const formatDateISO = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
    const toUtcDay = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const diffDays = (start, end) => Math.floor((toUtcDay(end) - toUtcDay(start)) / 86400000);
    const getDayNumber = (date) => diffDays(RELATIONSHIP_START, date) + 1;
    const parseISO = (iso) => {
        const [y, m, d] = iso.split('-').map(Number);
        return new Date(y, m - 1, d);
    };

    // 断行脚本没加载时也能读原文。标题和属性中的特殊字符仍需转义。
    const escapeHtml = TS?.escapeHtml || (text => String(text).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`));
    const typeset = TS?.html || escapeHtml;

    // 首页链接带上预览日期
    const homeHref = PREVIEW_DATE ? `index.html?date=${formatDateISO(PREVIEW_DATE)}` : 'index.html';
    ['lm-home-link', 'nav-home'].forEach((id) => {
        const el = $(id);
        if (el) el.href = homeHref;
    });

    // 只展示"今天"及以前的画信（预览旧日期时也一样）
    // 从第一封排到最近一封。编号、翻页和胶卷都用这个顺序，长廊倒着读。
    let galleryData = [];
    let dataByDate = {};
    let selectedDate = getToday();

    // 小图（画历圆窗、胶卷条、特别日子）用 images/thumbs/ 里的缩略图（tools/make_thumbs.py 生成）；
    // 新画还没补缩略图时，加载失败就退回原图
    const fullSrc = (item) => `images/${item.filename}`;
    const thumbSrc = (item) => `images/thumbs/${item.filename}`;
    document.addEventListener('error', (e) => {
        const img = e.target;
        if (!(img instanceof HTMLImageElement)) return;
        if (!img.dataset.full) {
            if (img.classList.contains('cor-img')) img.classList.add('has-failed');
            return;
        }
        const full = img.dataset.full;
        img.removeAttribute('data-full');
        img.src = full;
    }, true);

    // 画历会整月替换，捕获加载事件只点亮已经就绪的那一格。
    $('view-calendar').addEventListener('load', event => {
        if (event.target instanceof HTMLImageElement) event.target.classList.add('is-loaded');
    }, true);

    const lightLoaded = root => root.querySelectorAll('img').forEach(img => {
        if (img.complete && img.naturalWidth) img.classList.add('is-loaded');
    });

    // 目录里记着每幅画的宽高，画还没下载就能按真比例排版
    const ratioOf = (item) => item.width / item.height || 16 / 9;

    function getArtworkLabel(item) {
        const d = item.dateObj;
        const dateLabel = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
        const theme = letterParts(item).title;
        return theme ? `${dateLabel}，${theme}` : dateLabel;
    }

    // 特别的日子：画历的描边、长廊的小标签
    const SPECIAL_DAYS = [
        { md: '09-22', name: '老婆生日', short: '生日', love: true },
        { md: '10-03', name: '婚礼纪念日', short: '婚礼纪念日' },
        { md: '12-10', name: '恋爱纪念日', short: '恋爱纪念日', love: true },
        { md: '12-16', name: '领证纪念日', short: '领证纪念日' },
        { date: '2026-05-14', name: '在一起 6000 天', short: '6000 天' },
        { date: '2025-12-24', name: '第一封画信', short: '第一封' }
    ];
    const specialFor = (iso) => SPECIAL_DAYS.find((s) => (s.date ? s.date === iso : iso.slice(5) === s.md)) || null;

    // ============================================================
    // 背景：今天那幅画的色调
    // ============================================================
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    // 只从已加载的画取一小块色彩缩样。用两层交接，不重复下载、不模糊整张原图。
    const TINT = 6;    // 取色：6×6
    const WASH = 48;   // 铺色：插值到 48×48 再交给浏览器放大，看不出格子和竖纹
    const tintCanvas = document.createElement('canvas');
    tintCanvas.width = tintCanvas.height = TINT;
    // 三次 B 样条：每个点由相邻四格按这组权重合成
    const splines = Array.from({ length: WASH }, (_, i) => {
        const at = (i + 0.5) / WASH * TINT - 0.5;
        const cell = Math.floor(at);
        const t = at - cell;
        return [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t ** 2 + 4) / 6, (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6, t ** 3 / 6]
            .map((weight, j) => [clamp(cell + j - 1, 0, TINT - 1), weight]);
    });
    function spread(target, tint) {
        const pen = tintCanvas.getContext('2d', { willReadFrequently: true });
        const brush = target.getContext('2d');
        if (!pen || !brush) return;
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(tint, 0, 0, TINT, TINT);
        const from = pen.getImageData(0, 0, TINT, TINT).data;
        const out = brush.createImageData(WASH, WASH);
        for (let y = 0, o = 0; y < WASH; y++) {
            for (let x = 0; x < WASH; x++, o += 4) {
                let r = 0, g = 0, b = 0;
                for (const [row, wy] of splines[y]) {
                    for (const [col, wx] of splines[x]) {
                        const p = (row * TINT + col) * 4;
                        const w = wy * wx;
                        r += from[p] * w; g += from[p + 1] * w; b += from[p + 2] * w;
                    }
                }
                out.data[o] = r; out.data[o + 1] = g; out.data[o + 2] = b; out.data[o + 3] = 255;
            }
        }
        brush.putImageData(out, 0, 0);
    }
    function paintWash(layer, image) {
        if (!image.naturalWidth || layer.dataset.src === image.src) return;
        if (!layer.childElementCount) {
            for (let i = 0; i < 2; i++) {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = WASH;
                layer.appendChild(canvas);
            }
        }
        const src = layer.dataset.src = image.src;
        const paint = tint => {
            if (layer.dataset.src !== src) return;
            const front = layer.classList.contains('show-top');
            spread(layer.children[front ? 0 : 1], tint);
            layer.classList.toggle('show-top', !front);
        };
        // 直接把整张画交给画布，浏览器会在主线程把原图再解一遍码，翻页会卡一下。从缓存里取出来，在后台解好再画。
        // 只有 Safari 无痕模式会因此多下一次，它没有磁盘缓存，也不理会 only-if-cached。
        fetch(src, { cache: 'only-if-cached', mode: 'same-origin' }).then(res => res.ok ? res.blob() : Promise.reject()).then(blob => createImageBitmap(blob))
            .then(tint => { paint(tint); tint.close(); }, () => { if (image.src === src) paint(image); });
    }

    // ============================================================
    // 四季：季节只换花，不换夜（与首页共用同一个存储键）
    // ============================================================
    const THEME_STORAGE_KEY = 'love-minnie-theme-v3';
    const SEASONS = {
        spring: { name: '春', flower: '海棠', window: '海棠窗', months: '3—5 月' },
        summer: { name: '夏', flower: '荷', window: '扇面窗', months: '6—8 月' },
        autumn: { name: '秋', flower: '桂', window: '八角窗', months: '9—11 月' },
        winter: { name: '冬', flower: '梅', window: '梅花窗', months: '12—2 月' }
    };
    const SEASON_CHOICES = ['auto', 'spring', 'summer', 'autumn', 'winter'];

    const getSeasonalTheme = () => {
        const month = getToday().getMonth();
        if (month >= 2 && month <= 4) return 'spring';
        if (month >= 5 && month <= 7) return 'summer';
        if (month >= 8 && month <= 10) return 'autumn';
        return 'winter';
    };
    const readSeasonChoice = () => {
        try {
            const stored = localStorage.getItem(THEME_STORAGE_KEY);
            return SEASONS[stored] ? stored : 'auto';
        } catch (err) {
            return 'auto';
        }
    };
    let seasonChoice = readSeasonChoice();

    function renderSeasonOptions() {
        const now = SEASONS[getSeasonalTheme()];
        seasonOptions.innerHTML = SEASON_CHOICES.map((key) => {
            const checked = key === seasonChoice;
            if (key === 'auto') {
                return `<button type="button" class="season-opt" role="radio" data-season="auto" aria-checked="${checked}">` +
                    '<span class="season-win" aria-hidden="true"></span>' +
                    '<span class="season-auto"><span class="season-name">跟着日期</span>' +
                    `<span class="season-when">现在是${now.name}天 · ${now.flower}</span></span></button>`;
            }
            const s = SEASONS[key];
            return `<button type="button" class="season-opt" role="radio" data-season="${key}" aria-checked="${checked}">` +
                '<span class="season-win" aria-hidden="true"></span>' +
                `<span class="season-name">${s.name} · ${s.flower}</span>` +
                `<span class="season-when">${s.window} · <span class="num">${s.months}</span></span></button>`;
        }).join('');
    }

    function applySeason(choice, { persist = true } = {}) {
        seasonChoice = SEASON_CHOICES.includes(choice) ? choice : 'auto';
        const theme = seasonChoice === 'auto' ? getSeasonalTheme() : seasonChoice;
        const changed = document.documentElement.dataset.theme !== theme;
        document.documentElement.dataset.theme = theme;
        if (persist) {
            try {
                if (seasonChoice === 'auto') localStorage.removeItem(THEME_STORAGE_KEY);
                else localStorage.setItem(THEME_STORAGE_KEY, seasonChoice);
            } catch (err) {
                // 隐私模式存不下也没关系
            }
        }
        const s = SEASONS[theme];
        const flower = seasonBtn.querySelector('svg');
        const turn = persist && changed ? swap : (el, update) => update();
        turn(flower, () => flower.firstElementChild.setAttribute('href', `#i-${theme}`), 0, 6);
        turn($('season-label'), () => { $('season-label').textContent = `${s.name} · ${s.flower}`; }, 0, 6);
        seasonBtn.setAttribute('aria-label', `季节：${s.name}，${s.flower}。点开换季节`);
        seasonOptions.querySelectorAll('.season-opt').forEach((btn) => {
            btn.setAttribute('aria-checked', String(btn.dataset.season === seasonChoice));
        });
    }

    let seasonReturnFocus = null;
    let seasonDismiss = 0;
    function openSeasonSheet() {
        seasonReturnFocus = seasonBtn;
        clearTimeout(seasonDismiss);
        seasonSheet.inert = false;
        document.body.classList.add('choosing-season');
        seasonSheet.classList.add('open');
        seasonSheet.setAttribute('aria-hidden', 'false');
        seasonOverlay.classList.add('show');
        seasonBtn.setAttribute('aria-expanded', 'true');
        const current = seasonOptions.querySelector('[aria-checked="true"]') || seasonOptions.querySelector('.season-opt');
        current?.focus({ preventScroll: true });
    }
    function closeSeasonSheet() {
        if (!seasonSheet.classList.contains('open')) return;
        clearTimeout(seasonDismiss);
        (seasonReturnFocus?.isConnected ? seasonReturnFocus : seasonBtn).focus({ preventScroll: true });
        seasonSheet.inert = true;
        document.body.classList.remove('choosing-season');
        seasonSheet.classList.remove('open');
        seasonSheet.setAttribute('aria-hidden', 'true');
        seasonOverlay.classList.remove('show');
        seasonBtn.setAttribute('aria-expanded', 'false');
    }

    seasonBtn.addEventListener('click', openSeasonSheet);
    $('season-close').addEventListener('click', closeSeasonSheet);
    seasonOverlay.addEventListener('click', closeSeasonSheet);
    seasonOptions.addEventListener('click', (e) => {
        const btn = e.target.closest('.season-opt');
        if (!btn) return;
        applySeason(btn.dataset.season);
        clearTimeout(seasonDismiss);
        if (reduceMotion()) closeSeasonSheet();
        // 勾选亮起来，看清了再收
        else seasonDismiss = setTimeout(closeSeasonSheet, rhythm.enter + rhythm.press);
    });
    seasonSheet.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeSeasonSheet();
            return;
        }
        if (e.target.matches('.season-opt') && ['ArrowUp','ArrowLeft','ArrowDown','ArrowRight','Home','End'].includes(e.key)) {
            e.preventDefault();
            clearTimeout(seasonDismiss);
            const options = [...seasonOptions.children];
            const step = ['ArrowUp','ArrowLeft'].includes(e.key) ? -1 : 1;
            const next = e.key === 'Home' ? 0 : e.key === 'End' ? options.length - 1 :
                (options.indexOf(e.target) + step + options.length) % options.length;
            options[next].focus();
            applySeason(options[next].dataset.season);
            return;
        }
        if (e.key === 'Tab') {
            const focusable = [...seasonSheet.querySelectorAll('button')];
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }
    });

    // 手机上面板从底部升起，也能从标题那一条往下拉走
    const seasonHead = seasonSheet.querySelector('.season-head');
    let sheetPull = null;
    seasonHead.addEventListener('pointerdown', e => {
        if (!isMobileLayout() || !e.isPrimary || e.button !== 0 || e.target.closest('button') || reduceMotion()) return;
        sheetPull = { id: e.pointerId, y: e.clientY, last: e.clientY, at: e.timeStamp, speed: 0 };
        try { seasonHead.setPointerCapture(e.pointerId); } catch { /* 手指已经离开 */ }
    });
    seasonHead.addEventListener('pointermove', e => {
        if (sheetPull?.id !== e.pointerId) return;
        const span = e.timeStamp - sheetPull.at;
        if (span > 0) sheetPull.speed = sheetPull.speed * .4 + (e.clientY - sheetPull.last) / span * .6;
        Object.assign(sheetPull, { last: e.clientY, at: e.timeStamp });
        const down = Math.max(0, e.clientY - sheetPull.y);
        seasonSheet.classList.add('is-pulled');
        seasonSheet.style.transform = `translateY(${down}px)`;
        seasonOverlay.style.opacity = 1 - down / seasonSheet.offsetHeight;
    });
    const releaseSheet = e => {
        if (sheetPull?.id !== e.pointerId) return;
        const down = sheetPull.last - sheetPull.y;
        const speed = e.timeStamp - sheetPull.at > 60 ? 0 : sheetPull.speed;
        sheetPull = null;
        seasonSheet.classList.remove('is-pulled');
        seasonSheet.style.removeProperty('transform');
        seasonOverlay.style.removeProperty('opacity');
        if (e.type === 'pointerup' && speed > -.1 && (down > seasonSheet.offsetHeight * .25 || speed > .5)) closeSeasonSheet();
    };
    seasonHead.addEventListener('pointerup', releaseSheet);
    seasonHead.addEventListener('pointercancel', releaseSheet);

    renderSeasonOptions();
    applySeason(seasonChoice, { persist: false });

    // ============================================================
    // 文字排版小工具：日期、数字、短语整体换行（见 js/typeset.js）
    // ============================================================
    const SEP = '<span class="ts-sep"> · </span><wbr>';
    const HEART_SVG = '<svg class="icon" aria-hidden="true"><use href="#i-heart"></use></svg>';
    const unit = (html) => `<span class="ts-u">${html}</span>`;

    // 画信文字 → 主题（标题）、是否长句、有没有"今日份爱你"、以及后面多出来的段落
    function letterParts(item) {
        const raw = item.loveLetter || item.description || item.title || '';
        const text = String(raw ?? '').replace(/\uFE0F/g, '').trim();
        const lines = text.split(/\r?\n/);
        const first = lines[0].replace(/^[♥❤]\s*/, '').trim();
        const rest = lines.slice(1).join('\n').trim();
        const ritual = /今日份爱你/.test(first);
        let theme = first
            .replace(/[，,、\s]*今日份爱你[，,、!！~～:：\-－—–\s]*/, ' ')
            .replace(/[♥❤]/g, '')
            .trim();
        // "今日份爱你-日式漫画风格"：开头结尾的分隔符不进标题
        theme = theme.replace(/^[，,、:：\-－—–\s]+|[，,、:：\-－—–\s]+$/g, '');
        const title = theme || (ritual ? '今日份爱你' : '');
        const isLong = Array.from(title.replace(/\s/g, '')).length > 16;
        return { title, isLong, ritual: ritual && !!theme, rest };
    }

    const signHtml = (parts) => HEART_SVG + (parts.ritual ? unit('今日份爱你') : '');

    // ------------------------------------------------------------
    // 邮戳、月相、印章：今日画信、长廊、画历和看画共用
    // ------------------------------------------------------------
    let postmarkSeq = 0;
    function postmarkSvg(d, no, dayNo) {
        const id = `lm-pm-${++postmarkSeq}`;
        const ring = `LOVE MINNIE · ${d.getFullYear()} · ${pad2(d.getMonth() + 1)} · ${pad2(d.getDate())} · NO. ${no} ·`;
        return '<svg viewBox="0 0 112 112" aria-hidden="true" focusable="false">' +
            `<defs><path id="${id}" d="M56,56 m-44.5,0 a44.5,44.5 0 1,1 89,0 a44.5,44.5 0 1,1 -89,0"/></defs>` +
            '<circle cx="56" cy="56" r="52" fill="#f4eadf" stroke="#b4455d" stroke-width="1.6"/>' +
            '<circle cx="56" cy="56" r="37" fill="none" stroke="#b4455d" stroke-width="1"/>' +
            `<text font-family="Bodoni Moda, serif" font-size="8.5" letter-spacing="2" fill="#b4455d"><textPath href="#${id}" textLength="272" lengthAdjust="spacing">${ring}</textPath></text>` +
            `<text x="56" y="61" text-anchor="middle" font-family="Bodoni Moda, serif" font-size="22" fill="#b4455d">${dayNo}</text>` +
            '<text x="56" y="73" text-anchor="middle" font-family="Bodoni Moda, serif" font-size="6.5" letter-spacing="2" fill="#b4455d">DAYS</text>' +
            '</svg>';
    }

    // 月相：按月龄估算被照亮的比例；上半月亮在右，下半月亮在左
    const SYNODIC = 29.530588853;
    const NEW_MOON_REF = Date.UTC(2000, 0, 6, 18, 14);
    function moonLit(date) {
        const days = (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12) - NEW_MOON_REF) / 86400000;
        const age = ((days % SYNODIC) + SYNODIC) % SYNODIC;
        return { lit: (1 - Math.cos((2 * Math.PI * age) / SYNODIC)) / 2, waxing: age < SYNODIC / 2 };
    }
    function moonStyle(phase, size) {
        const { lit, waxing } = phase;
        if (lit <= 0.5) {
            return { bg: 'var(--night-3)', shadow: `inset ${waxing ? '-' : ''}${(lit * size).toFixed(1)}px 0 0 0 var(--ink-gold)` };
        }
        return { bg: 'var(--ink-gold)', shadow: `inset ${waxing ? '' : '-'}${((1 - lit) * size).toFixed(1)}px 0 0 0 var(--night-3)` };
    }
    // 一个月里最圆的那天
    function fullMoonDay(y, m) {
        const daysIn = new Date(y, m + 1, 0).getDate();
        let best = 1;
        let bestLit = -1;
        for (let day = 1; day <= daysIn; day++) {
            const { lit } = moonLit(new Date(y, m, day));
            if (lit > bestLit) {
                bestLit = lit;
                best = day;
            }
        }
        return best;
    }

    // 印章：同一封信只盖一次（记在这台设备上），第二次打开时它已经在那儿了
    const preview = PREVIEW_DATE || params.has('lmdev') || params.has('anniversary') || params.has('d6k');
    const STAMP_KEY = 'love-minnie-stamped-v1';
    function maybeStamp(seal, date) {
        if (!seal || preview) return;
        seal.classList.remove('is-stamping');
        let stamped = [];
        try {
            stamped = JSON.parse(localStorage.getItem(STAMP_KEY) || '[]');
        } catch (err) {
            stamped = [];
        }
        if (!Array.isArray(stamped) || stamped.includes(date)) return;
        seal.classList.add('is-stamping');
        stamped.push(date);
        try {
            localStorage.setItem(STAMP_KEY, JSON.stringify(stamped.slice(-120)));
        } catch (err) {
            // 隐私模式存不下也没关系，最多下次再盖一次
        }
    }

    // ------------------------------------------------------------
    // 画从哪来、回哪去：点开时，那张小图自己长成大图；关上时，它落回原来的格子。
    // 在动的始终是看画里的这一张图，半路再按，就从眼前的样子掉头。
    // ------------------------------------------------------------
    const canMove = () => !!glide && !reduceMotion() && !document.hidden;
    // 完全展开的姿态。窗比画框大出 160px，画框的投影才不会被裁掉
    const OPEN = { x: 0, y: 0, s: 1, top: -160, side: -160, round: 0 };
    const isOpen = () => detailModal.classList.contains('open');
    const isLanding = () => detailModal.classList.contains('is-landing');
    let pulled = null; // 手指正把画往下拉时的姿态
    const artPose = () => pose(detailImage) || pulled || OPEN;

    // 画飞出去以后，原来的格子先空着，免得同一幅画出现两次
    let vacant = null;
    function vacate(el) {
        const img = el && (el.matches('img') ? el : el.querySelector('img'));
        if (vacant === img) return;
        vacant?.style.removeProperty('visibility');
        vacant = img || null;
        if (img) img.style.visibility = 'hidden';
    }

    // 看画里的大图要缩到多小、裁成什么形状，才正好盖住 el 这一格
    function poseOver(el) {
        const box = el.getBoundingClientRect();
        const now = detailImage.getBoundingClientRect();
        const w = detailImage.offsetWidth, h = detailImage.offsetHeight;
        if (!box.width || !w) return null;
        const at = artPose();
        const edge = frameEdge();
        const s = Math.max(box.width / (w - edge), box.height / (h - edge));
        const seen = { w: box.width / s, h: box.height / s };
        const round = el.closest('.cal-win, .cal-special-item, .ruler-day');
        return {
            x: box.x + box.width / 2 - (now.x + now.width / 2 - at.x),
            y: box.y + box.height / 2 - (now.y + now.height / 2 - at.y),
            s,
            top: (h - seen.h) / 2,
            side: (w - seen.w) / 2,
            round: round ? Math.min(seen.w, seen.h) / 2 : 2 / s
        };
    }

    let flight = Promise.resolve();
    // 展开到位（也用于拉到一半又松手、收到一半又点开）
    function unfold(from, velocity) {
        detailImage.style.removeProperty('transform');
        pulled = null;
        flight = glide(detailImage, OPEN, { from, velocity }).then(arrived => {
            if (!arrived) return;
            halt(detailImage);
            vacate(null);
        });
    }
    // 收起完成：弹窗撤走，格子里的画回来
    function putDown() {
        vacate(null);
        halt(detailImage);
        stop(detailImage);
        detailImage.style.removeProperty('transform');
        detailModal.classList.remove('is-landing');
    }

    // 打开某一封；fromEl 是点的那张小图。没有小图就在原地淡入
    function openItem(item, fromEl) {
        if (!item) return;
        if (isOpen()) return swapLetter(item);
        const back = isLanding() && detailImage.dataset.date === item.date && pose(detailImage);
        if (isLanding() && !back) {
            shed();
            putDown();
        }
        stop(detailImage);
        const source = fromEl?.matches('img') ? fromEl : fromEl?.querySelector('img');
        const src = back ? detailImage.getAttribute('src') : source?.naturalWidth ? source.getAttribute('src') : undefined;
        showLetter(item, src);
        if (source?.naturalWidth) detailImage.classList.remove('is-waiting');
        if (!canMove()) return;
        const from = back || fromEl && poseOver(fromEl);
        if (from) {
            vacate(fromEl || vacant);
            unfold(from);
        } else if (detailImage.naturalWidth) {
            play(detailImage, [{ opacity: 0, scale: .97 }, { opacity: 1, scale: 1 }], 'enter');
        }
    }

    // ============================================================
    // 今日画信
    // 横图竖图同一套版式，只按画的比例分配空间：
    //   宽卡片：画在左、信在右；窄卡片（手机、平板竖屏）：画在上、信在下。
    // 今天的画还没上时，展示最近一封，并注明"今天这封还在路上"。
    // ============================================================
    function layoutHero() {
        if (!heroEl || heroEl.hidden || heroEl.offsetParent === null) return;
        const ratio = ratioOf(dataByDate[heroEl.dataset.date]);
        const portrait = ratio < 0.95;
        heroEl.classList.toggle('is-portrait', portrait);
        heroEl.classList.toggle('is-landscape', !portrait);

        // 宽卡片：画在左，信纸一栏 367px（再压住画框衬边 13px，不压画）；窄卡片：画在上、信在下。
        // 手机横屏这种矮屏：仍然左右排，信纸收窄、字号收一档，画和信同时在一屏里
        const heroWidth = heroEl.clientWidth;
        const vh = window.innerHeight;
        const compact = vh < 520 && heroWidth >= 560;
        const stacked = heroWidth < 820 && !compact;
        const letterW = compact ? 292 : 367;
        heroEl.classList.toggle('is-stacked', stacked);
        heroEl.classList.toggle('is-compact', compact);
        heroEl.style.setProperty('--letter-w', `${letterW}px`);
        let artW;
        if (stacked) {
            const maxW = heroWidth - 14;
            const maxH = portrait ? Math.min(vh * 0.56, 560) : vh * 0.5;
            artW = Math.min(maxW, maxH * ratio);
        } else {
            const availW = heroWidth - letterW - 26;
            const maxH = compact
                ? Math.max(vh - 120, 180)
                : portrait
                    ? Math.min(Math.max(vh - 264, 440), 760)
                    : Math.min(Math.max(vh - 330, 320), 640);
            artW = Math.min(availW, maxH * ratio);
        }
        artW = Math.max(120, Math.floor(artW));
        heroEl.style.setProperty('--art-w', `${artW}px`);
        heroEl.style.setProperty('--art-h', `${Math.round(artW / ratio)}px`);

        centerRuler();

        const titleEl = $('today-hero-title');
        if (titleEl && !titleEl.classList.contains('is-long')) {
            const chars = Array.from(titleEl.textContent.replace(/\s/g, '')).length;
            TS?.fit(titleEl, {
                max: compact ? 34 : stacked ? (isMobileLayout() ? 40 : 46) : 56,
                min: stacked || compact ? 24 : 28,
                maxLines: chars <= 8 ? 1 : 2
            });
        }
    }

    // 月相尺：这个月每天的真实月相；有画信的日子是按钮，点开就是那一封
    function renderHeroRuler(current) {
        const ruler = $('today-hero-ruler');
        if (!ruler) return;
        const y = current.dateObj.getFullYear();
        const m = current.dateObj.getMonth();
        const daysIn = new Date(y, m + 1, 0).getDate();
        const todayStr = formatDateISO(getToday());
        const fullDay = fullMoonDay(y, m);
        let count = 0;
        const cells = [];
        for (let day = 1; day <= daysIn; day++) {
            const iso = `${y}-${pad2(m + 1)}-${pad2(day)}`;
            const item = dataByDate[iso] || null;
            if (item) count++;
            const isToday = iso === todayStr;
            const moon = moonStyle(moonLit(new Date(y, m, day)), 13);
            const shadow = isToday ? `${moon.shadow}, 0 0 0 3px var(--bg-color), 0 0 0 4px var(--ink-gold)` : moon.shadow;
            const cls = ['ruler-day'];
            // 尺子窄（竖图）时只标 1、5、10…和今天 / 这一封，其余日子留给月相自己说话；紧挨着的刻度让位，数字不相撞
            const curDay = current.dateObj.getDate();
            const todayDay = todayStr.slice(0, 7) === iso.slice(0, 7) ? Number(todayStr.slice(8)) : 0;
            const anchor = day === curDay || day === todayDay;
            const crowded = Math.abs(day - curDay) === 1 || (todayDay && Math.abs(day - todayDay) === 1);
            if (anchor || ((day === 1 || day % 5 === 0) && !crowded)) cls.push('is-tick');
            if (item) cls.push('has-letter');
            if (iso > todayStr) cls.push('is-future');
            if (iso === current.date) cls.push('is-current');
            const mark = day === fullDay ? '望' : (isToday ? '今' : '');
            const inner =
                `<span class="ruler-mark" aria-hidden="true">${mark}</span>` +
                `<span class="ruler-moon" aria-hidden="true" style="background:${moon.bg};box-shadow:${shadow}"></span>` +
                `<span class="ruler-num">${day}</span>` +
                '<span class="ruler-dot" aria-hidden="true"></span>';
            if (!item) {
                cells.push(`<span class="${cls.join(' ')}" style="--i:${day}">${inner}</span>`);
                continue;
            }
            const label = escapeHtml(`${m + 1}月${day}日，${letterParts(item).title || '画信'}`);
            cells.push(`<button type="button" class="${cls.join(' ')}" data-date="${iso}" aria-label="${label}" style="--i:${day}">${inner}</button>`);
        }
        ruler.innerHTML =
            '<div class="hero-ruler-head">' +
            `<span>${MONTH_CN[m]} · <span class="num">${y}</span></span>` +
            `<span class="ruler-sum">已收到 <span class="num">${count}</span> 封<span class="ruler-sum-moon"> · 满月在 <span class="num">${m + 1}.${fullDay}</span></span></span>` +
            '</div>' +
            `<div class="hero-ruler-days">${cells.join('')}</div>`;
        // 手机上月相尺横向滚动：把这一封挪到看得见的位置
    }
    // 手机上月相尺比屏幕宽：排好版以后，把这一封滚到正中。只在换了一封时滚，不抢她自己滚到的位置
    function centerRuler() {
        const strip = $('today-hero-ruler').querySelector('.hero-ruler-days');
        const cur = strip?.querySelector('.is-current');
        if (!cur || strip.dataset.placed || strip.scrollWidth <= strip.clientWidth) return;
        strip.dataset.placed = '1';
        const a = strip.getBoundingClientRect();
        const b = cur.getBoundingClientRect();
        strip.scrollLeft += b.left + b.width / 2 - a.left - a.width / 2;
    }

    let heroTimer;
    function setHeroLoading(busy) {
        clearTimeout(heroTimer);
        const notice = $('hero-loading');
        if (!busy) notice.hidden = true;
        else heroTimer = setTimeout(() => { notice.hidden = false; }, rhythm.feedback);
    }
    let heroEntered = false;
    function renderTodayHero(item = galleryData.at(-1), asToday = false) {
        if (!item) {
            heroEl.hidden = true;
            return null;
        }

        const d = item.dateObj;
        const daysAgo = diffDays(d, getToday());
        const isToday = asToday || daysAgo === 0;
        const label = isToday ? '今天' : (daysAgo === 1 ? '昨天' : '最近一封');
        const no = item.index + 1;
        const dayNo = getDayNumber(d);

        $('today-hero-postmark').innerHTML = postmarkSvg(d, no, dayNo);
        $('today-hero-no').innerHTML = unit(`第 <span class="num">${no}</span> 封画信`);
        const note = $('today-hero-note');
        note.hidden = isToday;
        note.textContent = isToday ? '' : `今天这封还在路上，这是${daysAgo === 1 ? '昨天' : '最近'}的`;

        const parts = letterParts(item);
        const titleEl = $('today-hero-title');
        titleEl.innerHTML = typeset(parts.title);
        titleEl.classList.toggle('is-long', parts.isLong);
        if (parts.isLong) TS?.unfit(titleEl);
        $('today-hero-sign').innerHTML = signHtml(parts);
        $('today-hero-date').innerHTML =
            unit(`<span class="num">${d.getFullYear()}</span> 年 <span class="num">${d.getMonth() + 1}</span> 月 <span class="num">${d.getDate()}</span> 日`) + SEP +
            unit(`星期${WEEKDAYS_ZH[d.getDay()]}`);
        $('today-hero-days').innerHTML = unit(`在一起的第 <span class="num">${dayNo}</span> 天`);

        const img = $('today-hero-img');
        // 第一次打开：画先藏在暗处，下载好了再揭开（入场编排见 style.css"今日画信入场"）
        const entering = !heroEntered && !reduceMotion() && currentView === 'today';
        img.dataset.date = item.date;
        const unveil = () => {
            if (!img.classList.contains('is-veiled')) return;
            requestAnimationFrame(() => {
                img.classList.add('is-unveiling');
                img.classList.remove('is-veiled');
            });
        };
        if (entering) img.classList.add('is-veiled');
        img.onload = () => {
            setHeroLoading(false);
            paintWash(bgBlur, img);
            img.setAttribute('aria-busy', 'false');
            unveil();
        };
        imageRetry(img, $('hero-retry'), fullSrc(item));
        img.src = fullSrc(item);
        if (img.complete && img.naturalWidth) {
            paintWash(bgBlur, img);
            unveil();
        } else setHeroLoading(true);
        img.alt = getArtworkLabel(item);
        $('today-hero-art').setAttribute('aria-label', `看大图：${label}的画，${img.alt}`);
        heroEl.setAttribute('aria-label', `${label}的画信`);

        maybeStamp($('today-hero-seal'), item.date);
        renderHeroRuler(item);

        heroEl.dataset.date = item.date;
        heroEl.hidden = false;
        layoutHero();
        if (entering) {
            heroEntered = true;
            enter(heroEl.querySelector('.hero-letter-col'), 0, 6);
            enter($('today-hero-ruler'), 0, 6);
        }
        return item;
    }

    const openHero = () => openItem(dataByDate[heroEl.dataset.date], $('today-hero-img'));
    $('today-hero-art').addEventListener('click', openHero);
    $('today-hero-open').addEventListener('click', openHero);
    $('today-hero-ruler').addEventListener('click', (event) => {
        const btn = event.target.closest('button[data-date]');
        if (btn) openItem(dataByDate[btn.dataset.date], btn.querySelector('.ruler-moon'));
    });

    function imageRetry(img, button, src) {
        button.hidden = true;
        img.setAttribute('aria-busy', 'true');
        img.onerror = () => {
            setHeroLoading(false);
            img.classList.remove('is-veiled');
            img.classList.add('has-failed');
            img.setAttribute('aria-busy', 'false');
            button.hidden = false;
        };
        img.classList.remove('has-failed');
        button.onclick = () => {
            button.hidden = true;
            img.classList.remove('has-failed');
            img.setAttribute('aria-busy', 'true');
            setHeroLoading(true);
            img.src = src;
        };
    }

    function showEmptyState() {
        heroEl.hidden = true;
        emptyState.hidden = false;
        const today = getToday();
        $('empty-title').textContent = '花期未至';
        $('empty-date-text').innerHTML =
            unit(escapeHtml(`${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`)) + SEP + unit('第一封画信还在路上');
        $('empty-subtext').textContent = 'The first letter is still on its way.';
    }

    // ============================================================
    // 长廊：从今天往回走，一步一天
    // ============================================================
    let corridorBuilt = false;
    let corridorItems = [];
    let corridorLandmarks = [];
    let activeMonth = null;

    function corridorTag(item, isToday) {
        if (isToday) return '今天';
        const special = specialFor(item.date);
        return special ? special.short : '';
    }

    // 先给每一幅留好等宽的空位，长廊的长度和位置从一开始就准。画框和展签走近了才填：
    // 几百幅不必一起排版，没走到的标题也不用先下载字体。
    function fillCard(card) {
        if (!card || card.firstChild) return;
        const item = dataByDate[card.dataset.date];
        const d = item.dateObj;
        const moon = moonStyle(moonLit(d), 13);
        const tag = corridorTag(item, card.classList.contains('is-today'));
        card.innerHTML =
            '<span class="cor-frame">' +
            `<img class="cor-img" src="${thumbSrc(item)}" data-full="${fullSrc(item)}" alt="" loading="${item.index >= galleryData.length - 3 ? 'eager' : 'lazy'}" decoding="async">` +
            '</span>' +
            '<span class="cor-cap"><span class="cor-cap-row"><span class="cor-when">' +
            `<span class="cor-date">${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}</span>` +
            `<span class="cor-wd">星期${WEEKDAYS_ZH[d.getDay()]}</span>` +
            (tag ? `<span class="cor-tag">${escapeHtml(tag)}</span>` : '') +
            '</span>' +
            `<span class="cor-moon" aria-hidden="true" style="background:${moon.bg};box-shadow:${moon.shadow}"></span>` +
            '</span>' +
            `<span class="cor-title">${escapeHtml(letterParts(item).title)}</span></span>`;
        const img = card.querySelector('img');
        const ready = () => {
            if (!img.naturalWidth) return;
            img.classList.add('is-loaded');
            scheduleSharpArt();
        };
        img.addEventListener('load', ready);
        if (img.complete) ready();
    }
    function fillNear(index) {
        for (let i = Math.max(0, index - 6); i <= index + 8; i++) fillCard(corridorItems[i]);
    }
    function renderCorridor() {
        corridorBuilt = true;
        if (!galleryData.length) {
            corridorScroll.innerHTML = '<p class="view-sub">第一封画信还在路上。</p>';
            return;
        }
        const todayStr = formatDateISO(getToday());
        const monthCounts = {};
        galleryData.forEach((item) => {
            const key = item.date.slice(0, 7);
            monthCounts[key] = (monthCounts[key] || 0) + 1;
        });
        const html = [];
        const months = [];
        let month = '';
        for (let i = galleryData.length - 1; i >= 0; i--) {
            const item = galleryData[i];
            const d = item.dateObj;
            const key = item.date.slice(0, 7);
            if (key !== month) {
                month = key;
                months.push({ key, y: d.getFullYear(), m: d.getMonth() });
                html.push(
                    `<div class="cor-month" id="cor-${key}" data-month="${key}">` +
                    `<span class="cor-month-cn">${MONTH_CN[d.getMonth()]}</span>` +
                    `<span class="cor-month-year">${d.getFullYear()}</span>` +
                    `<span class="cor-month-count">${monthCounts[key]} 封</span></div>`
                );
            }
            const label = `${d.getMonth() + 1}月${d.getDate()}日，${letterParts(item).title}，在一起的第 ${getDayNumber(d)} 天`;
            html.push(`<button type="button" class="cor-item${item.date === todayStr ? ' is-today' : ''}" data-date="${item.date}" aria-label="${escapeHtml(label)}" style="--r:${ratioOf(item).toFixed(4)}"></button>`);
        }
        corridorScroll.innerHTML = html.join('');
        corridorItems = [...corridorScroll.querySelectorAll('.cor-item')];
        corridorLandmarks = corridorItems.filter(card => {
            const special = specialFor(card.dataset.date);
            return special && special.short !== '第一封';
        });

        const intersection = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
            for (const entry of entries) {
                entry.target.classList.toggle('in-view', entry.intersectionRatio >= .5);
                if (entry.isIntersecting) {
                    fillCard(entry.target); // 特别宽的屏一眼能看到十几幅，超出预填的也补上
                    visibleCards.add(entry.target);
                }
                else visibleCards.delete(entry.target);
            }
            scheduleSharpArt();
        }, { root: corridorScroll, threshold: [0, .5] }) : null;
        corridorScroll.classList.toggle('observed', !!intersection);
        fillNear(0);
        corridorItems.forEach(card => intersection?.observe(card));

        activeMonth = null;
        corridorMonths.innerHTML = months.map((mo) =>
            `<button type="button" class="month-chip" data-month="${mo.key}">${MONTH_CN[mo.m]}${mo.y !== getToday().getFullYear() ? ` <span class="num">${mo.y}</span>` : ''}</button>`
        ).join('');

        const fmt = (d) => `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
        $('corridor-start').textContent = fmt(galleryData.at(-1).dateObj);
        $('corridor-end').textContent = fmt(galleryData[0].dateObj);
        // 手机一屏一幅：一进来就把今天这幅放在正中
        if (isMobileLayout()) scrollCorridorTo(corridorScroll.querySelector('.cor-item'), false);
        scheduleCorridorMarks();
        syncCorridor();
    }

    // 拖过的画只需缩略图。停下后给实际可见且分辨率不足的画换上原图。
    const visibleCards = new Set();
    let sharpTimer = 0;
    let rangeHeld = false;
    function scheduleSharpArt() {
        clearTimeout(sharpTimer);
        if (rangeHeld || currentView !== 'corridor') return;
        sharpTimer = setTimeout(() => {
            if (currentView !== 'corridor' || rangeHeld || document.hidden) return;
            for (const card of visibleCards) {
                const img = card.querySelector('img');
                if (!img?.dataset.full || !img.naturalWidth || img.clientWidth * devicePixelRatio <= img.naturalWidth * 1.15) continue;
                const src = img.dataset.full;
                img.removeAttribute('data-full');
                const full = new Image();
                full.src = src;
                // 先在后台解好码再换，滚动时不会卡在这一下
                full.decode().then(() => { if (visibleCards.has(card)) img.src = src; else img.dataset.full = src; })
                    .catch(() => { img.dataset.full = src; });
            }
        }, 140);
    }

    const corridorMax = () => Math.max(0, corridorScroll.scrollWidth - corridorScroll.clientWidth);
    function corridorIndexAt(point) {
        let lo = 0;
        let hi = corridorItems.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            const el = corridorItems[mid];
            if (el.offsetLeft + el.offsetWidth <= point) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    }

    // 走到某一幅时长廊该滚到哪：桌面靠左对齐，手机居中
    function corridorTarget(el) {
        if (isMobileLayout()) return el.offsetLeft - (corridorScroll.clientWidth - el.offsetWidth) / 2;
        return el.offsetLeft - (parseFloat(getComputedStyle(corridorScroll).paddingLeft) || 0);
    }
    // 近处平滑滚过去。远处不经过中间几十幅，也不加载它们：眼前这几幅先退场，目的地从同一个方向接上来。
    function scrollCorridorTo(el, smooth = true) {
        if (!el) return;
        stopWheel();
        const left = clamp(corridorTarget(el), 0, corridorMax());
        const previousLeft = corridorScroll.scrollLeft;
        const far = Math.abs(left - previousLeft) > corridorScroll.clientWidth * 1.5;
        fillNear(corridorItems.indexOf(el.matches('.cor-item') ? el : el.nextElementSibling));
        if (!smooth || reduceMotion()) {
            corridorScroll.scrollLeft = left;
            return;
        }
        if (!far) {
            corridorScroll.scrollTo({ left, behavior: 'smooth' });
            return;
        }
        const x = Math.sign(left - previousLeft) * Math.min(160, corridorScroll.clientWidth * .3);
        const leave = partCorridor();
        corridorScroll.scrollTo({ left, behavior: 'instant' });
        leave(-x);
        play(corridorScroll, [{ opacity: 0, translate: x + 'px' }, { opacity: 1, offset: .55 }, { opacity: 1, translate: '0px' }], 'travel');
    }
    // 只复制看得见的几幅，不复制整条长廊
    function partCorridor() {
        const strip = document.createElement('div');
        const frame = corridorScroll.getBoundingClientRect();
        for (const card of corridorScroll.children) {
            const box = card.getBoundingClientRect();
            if (box.right < frame.left || box.left > frame.right || !box.width || !card.firstChild) continue;
            const copy = card.cloneNode(true);
            copy.removeAttribute('id');
            copy.tabIndex = -1;
            copy.querySelector('img')?.setAttribute('loading', 'eager');
            if (isMobileLayout() && !card.classList.contains('in-view')) copy.querySelector('.cor-cap')?.remove();
            Object.assign(copy.style, { position: 'absolute', margin: 0, left: box.left - frame.left + 'px', top: box.top - frame.top + 'px', width: box.width + 'px' });
            strip.append(copy);
        }
        strip.className = 'corridor-leaving lm-leaving';
        strip.setAttribute('aria-hidden', 'true');
        strip.inert = true;
        return x => {
            corridorScroll.parentElement.querySelector('.corridor-leaving')?.remove();
            corridorScroll.after(strip);
            const base = strip.getBoundingClientRect();
            Object.assign(strip.style, { left: frame.left - base.left + 'px', top: frame.top - base.top + 'px', width: frame.width + 'px', height: frame.height + 'px' });
            const fade = play(strip, [{ opacity: 1, translate: '0px' }, { opacity: 0, translate: x + 'px' }], 'feedback', { fill: 'forwards' });
            fade ? fade.finished.then(() => strip.remove(), () => strip.remove()) : strip.remove();
        };
    }

    // 进度条上方的小标记：生日、纪念日；点一下走到那一天
    function placeCorridorMarks() {
        if (!corridorBuilt || !corridorMarks) return;
        const max = corridorMax();
        if (!max) {
            corridorMarks.innerHTML = '';
            return;
        }
        const marks = [];
        corridorLandmarks.forEach((el) => {
            const special = specialFor(el.dataset.date);
            const pct = clamp(corridorTarget(el) / max, 0, 1) * 100;
            marks.push(`<button type="button" tabindex="-1" class="corridor-mark${special.love ? ' is-love' : ''}" data-date="${el.dataset.date}" style="left:${pct.toFixed(2)}%">${escapeHtml(special.short)}</button>`);
        });
        corridorMarks.innerHTML = marks.join('');
        // 靠两头的标签别伸出进度条：本来居中对齐那一点，挨边时往里收
        const trackW = corridorMarks.clientWidth;
        [...corridorMarks.children].forEach((el) => {
            const point = (parseFloat(el.style.left) / 100) * trackW;
            const w = el.offsetWidth;
            const shift = clamp(w / 2, point + w - trackW - 7, point + 7);
            el.style.transform = `translateX(${(-shift).toFixed(1)}px)`;
            // 刻度和引线始终落在那一天的真实位置上，标签挪开了也指得准
            el.style.setProperty('--tick', `${shift.toFixed(1)}px`);
        });
        // 挨得太近的标签错开两行，再挤就只留前一个
        const rowEnds = [-Infinity, -Infinity];
        [...corridorMarks.children]
            .map((el) => ({ el, rect: el.getBoundingClientRect() }))
            .sort((a, b) => a.rect.left - b.rect.left)
            .forEach(({ el, rect }) => {
                const row = rowEnds.findIndex((end) => rect.left >= end + 8);
                if (row === -1) {
                    el.hidden = true;
                    return;
                }
                el.classList.toggle('is-up', row === 1);
                rowEnds[row] = rect.right;
            });
    }
    corridorMarks?.addEventListener('click', (e) => {
        const mark = e.target.closest('.corridor-mark');
        if (mark) scrollCorridorTo(corridorScroll.querySelector(`.cor-item[data-date="${mark.dataset.date}"]`));
    });
    let marksTimer = null;
    function scheduleCorridorMarks() {
        clearTimeout(marksTimer);
        marksTimer = setTimeout(placeCorridorMarks, 200);
    }

    function syncCorridor() {
        const max = corridorMax();
        const left = corridorScroll.scrollLeft;
        if (!rangeHeld) corridorRange.valueAsNumber = max ? Math.round(left / max * 1000) : 0;
        // 当前走到了哪个月：看视野左边三分之一处是哪一幅（手机上竖排月份是隐藏的，所以按画算）
        const probe = left + corridorScroll.clientWidth * (isMobileLayout() ? 0.5 : 0.35);
        const at = left <= 1 ? 0 : left >= max - 1 ? corridorItems.length - 1 : corridorIndexAt(probe);
        const here = corridorItems[at];
        fillNear(at);
        const active = here ? here.dataset.date.slice(0, 7) : null;
        if (here && corridorRange.getAttribute('aria-valuetext') !== here.dataset.date) {
            corridorRange.setAttribute('aria-valuetext', here.dataset.date);
            $('corridor-readout').textContent = here.dataset.date.replaceAll('-', '.');
        }
        if (rangeHeld || document.activeElement === corridorRange) $('corridor-readout').style.setProperty('--position', corridorRange.value / 10 + '%');
        if (active === activeMonth) return;
        activeMonth = active;
        corridorMonths.querySelectorAll('.month-chip').forEach((chip) => {
            const on = chip.dataset.month === active;
            chip.classList.toggle('is-active', on);
            if (on) chip.setAttribute('aria-current', 'true');
            else chip.removeAttribute('aria-current');
            // 月份条在手机上也会横向滚：把当前月挪进视野（只动这一条，不动页面）
            if (on && corridorMonths.scrollWidth > corridorMonths.clientWidth) {
                const from = chip.offsetLeft - corridorMonths.offsetLeft;
                const view = corridorMonths.scrollLeft;
                // 两边各有一段淡出，挪到淡出以内才算看得见
                if (from < view + 20 || from + chip.offsetWidth > view + corridorMonths.clientWidth - 32) {
                    corridorMonths.scrollTo({ left: from - 28, behavior: rangeHeld || reduceMotion() ? 'instant' : 'smooth' });
                }
            }
        });
    }

    let corridorRaf = 0;
    corridorScroll.addEventListener('scroll', () => {
        if (corridorRaf) return;
        corridorRaf = requestAnimationFrame(() => {
            corridorRaf = 0;
            syncCorridor();
            scheduleSharpArt();
        });
    }, { passive: true });

    corridorRange.addEventListener('pointerdown', () => {
        rangeHeld = true;
        $('corridor-readout').style.setProperty('--position', corridorRange.value / 10 + '%');
        corridorRange.classList.add('is-held');
        corridorScroll.classList.add('is-scrubbing');
    });
    const releaseRange = () => {
        if (!rangeHeld) return;
        rangeHeld = false;
        corridorRange.classList.remove('is-held');
        corridorScroll.classList.remove('is-scrubbing');
        scheduleSharpArt();
    };
    window.addEventListener('pointerup', releaseRange);
    window.addEventListener('pointercancel', releaseRange);
    window.addEventListener('blur', releaseRange);
    corridorRange.addEventListener('input', () => {
        stopWheel();
        corridorScroll.scrollLeft = corridorRange.valueAsNumber / 1000 * corridorMax();
    });

    // 桌面：竖着滚的滚轮沿长廊横着走；走到头再交还给页面
    corridorScroll.addEventListener('wheel', (e) => {
        if (e.ctrlKey) return;
        if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return stopWheel();
        const max = corridorMax();
        if (!max) return;
        const delta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
        const left = wheelTo ?? corridorScroll.scrollLeft;
        if ((delta < 0 && left <= 0) || (delta > 0 && left >= max - 1)) return;
        e.preventDefault();
        // 触控板本来就连续，直接跟手；鼠标滚轮一格跳一大步，补成连着走过去
        const notched = e.deltaMode === 1 || Math.abs(e.deltaY) >= 60 && Math.abs(e.wheelDeltaY || 0) % 120 === 0;
        if (!notched || reduceMotion() || isMobileLayout()) {
            stopWheel();
            corridorScroll.scrollLeft += delta;
            return;
        }
        wheelTo = clamp(left + delta, 0, max);
        if (!wheelRaf) {
            wheelAt = performance.now();
            wheelRaf = requestAnimationFrame(rollWheel);
        }
    }, { passive: false });
    let wheelTo = null, wheelRaf = 0, wheelAt = 0;
    function stopWheel() {
        cancelAnimationFrame(wheelRaf);
        wheelRaf = 0;
        wheelTo = null;
    }
    function rollWheel(now) {
        const left = corridorScroll.scrollLeft;
        const next = left + (wheelTo - left) * (1 - Math.exp(-Math.max(now - wheelAt, 4) / 70));
        wheelAt = now;
        corridorScroll.scrollLeft = next;
        // 普通屏的滚动位置只认整数，最后不到半像素的步子走不动，直接落到终点
        if (Math.abs(wheelTo - next) < 1 || corridorScroll.scrollLeft === left) {
            corridorScroll.scrollLeft = wheelTo;
            return stopWheel();
        }
        wheelRaf = requestAnimationFrame(rollWheel);
    }
    corridorScroll.addEventListener('pointerdown', stopWheel);
    corridorScroll.addEventListener('keydown', stopWheel);

    corridorScroll.addEventListener('click', (e) => {
        const btn = e.target.closest('.cor-item');
        if (btn) openItem(dataByDate[btn.dataset.date], btn.querySelector('.cor-img.is-loaded'));
    });
    corridorMonths.addEventListener('click', (e) => {
        const chip = e.target.closest('.month-chip');
        if (!chip) return;
        const marker = $(`cor-${chip.dataset.month}`);
        if (!marker) return;
        // 手机上把这个月的第一幅放正中，桌面上让竖排月份靠左
        scrollCorridorTo(isMobileLayout() ? marker.nextElementSibling : marker);
    });

    // ============================================================
    // 画历：一个月的圆窗
    // ============================================================
    let calMonth = new Date(getToday().getFullYear(), getToday().getMonth(), 1);
    let calBuilt = false;

    const monthKey = (d) => d.getFullYear() * 12 + d.getMonth();
    const firstMonthKey = () => monthKey(galleryData[0]?.dateObj || getToday());

    function renderCalendar() {
        calBuilt = true;
        const y = calMonth.getFullYear();
        const m = calMonth.getMonth();
        const daysIn = new Date(y, m + 1, 0).getDate();
        const firstDow = new Date(y, m, 1).getDay();
        const today = getToday();
        const todayStr = formatDateISO(today);
        const fullDay = fullMoonDay(y, m);

        $('cal-month').textContent = MONTH_CN[m];
        $('cal-month').classList.toggle('is-long', MONTH_CN[m].length > 2);
        $('cal-en').textContent = `${MONTH_EN[m]} · ${y}`;
        document.title = `Love Minnie · 画历 · ${y}年${m + 1}月`;

        // 前后月
        const prev = new Date(y, m - 1, 1);
        const next = new Date(y, m + 1, 1);
        $('cal-prev-label').textContent = MONTH_CN[prev.getMonth()];
        $('cal-next-label').textContent = MONTH_CN[next.getMonth()];
        calPrev.disabled = monthKey(prev) < firstMonthKey();
        calNext.disabled = monthKey(next) > monthKey(today);
        calPrev.setAttribute('aria-label', `上个月：${prev.getFullYear()}年${prev.getMonth() + 1}月`);
        calNext.setAttribute('aria-label', `下个月：${next.getFullYear()}年${next.getMonth() + 1}月`);

        const monthPrefix = `${y}-${pad2(m + 1)}`;
        const firstIso = galleryData[0]?.date || todayStr;
        let count = 0;
        let possible = 0;
        const specials = [];
        const cells = [];
        for (let i = 0; i < firstDow; i++) cells.push('<span class="cal-day is-blank" aria-hidden="true"></span>');
        for (let day = 1; day <= daysIn; day++) {
            const iso = `${monthPrefix}-${pad2(day)}`;
            const item = dataByDate[iso] || null;
            const future = iso > todayStr;
            const isToday = iso === todayStr;
            const special = specialFor(iso);
            if (item) count++;
            if (!future && iso >= firstIso) possible++;
            if (special) specials.push({ iso, day, name: special.name, love: special.love });
            if (day === fullDay) specials.push({ iso, day, name: '满月', moon: true });
            const cls = ['cal-day'];
            if (!item && !future) cls.push('is-empty');
            if (future) cls.push('is-future');
            if (isToday) cls.push('is-today');
            if (day === fullDay) cls.push('is-full');
            if (special && !isToday) cls.push(special.love ? 'is-love' : 'is-gold');
            const art = item ? `<img src="${thumbSrc(item)}" data-full="${fullSrc(item)}" alt="" decoding="async">` : '';
            const title = item ? letterParts(item).title : '';
            const bits = [`${m + 1}月${day}日`];
            if (title) bits.push(title);
            if (special) bits.push(special.name);
            if (day === fullDay) bits.push('满月');
            if (isToday) bits.push('今天');
            if (future) bits.push('还没到');
            else if (!item) bits.push('这天没有画信');
            cells.push(
                `<button type="button" class="${cls.join(' ')}" data-date="${iso}" aria-label="${escapeHtml(bits.join('，'))}">` +
                '<span class="cal-win" aria-hidden="true"><span class="cal-win-edge"></span>' +
                `<span class="cal-win-art">${art}</span></span>` +
                `<span class="cal-num">${day}</span>` +
                (special && special.love && !isToday ? `<span class="cal-heart" aria-hidden="true">${HEART_SVG}</span>` : '') +
                '</button>'
            );
        }
        calGrid.innerHTML = cells.join('');
        // 看过的月份图已经在手里，直接亮着，不再从空窗淡入一遍
        lightLoaded(calGrid);
        const countEl = $('cal-count');
        if (!count) {
            countEl.textContent = '这个月还没有画信。';
        } else if (count === possible) {
            countEl.innerHTML = `<span class="num">${count}</span> 封画信，一天不落。`;
        } else {
            countEl.innerHTML = `已收到 <span class="num">${count}</span> 封画信。`;
        }

        const listHtml = specials.map((s) => {
            const item = dataByDate[s.iso];
            const future = s.iso > todayStr;
            const dateText = `<span class="cal-special-date">${m + 1}.${s.day}</span>`;
            let name = escapeHtml(s.name);
            if (future) {
                const left = diffDays(today, parseISO(s.iso));
                name += SEP + unit(`还有 <span class="num">${left}</span> 天`);
            }
            const cls = `cal-special-item${s.love ? ' is-love' : ''}`;
            let lead = item ? `<img class="cal-special-thumb" src="${thumbSrc(item)}" data-full="${fullSrc(item)}" alt="">` : '';
            if (s.moon) lead = '<span class="cal-special-moon" aria-hidden="true"></span>';
            else if (!item) lead = '<span class="cal-special-moon is-ring" aria-hidden="true"></span>';
            if (item && !s.moon) {
                return `<li><button type="button" class="${cls}" data-date="${s.iso}">${lead}${dateText}<span class="cal-special-name">${name}</span></button></li>`;
            }
            return `<li><div class="${cls}">${lead}${dateText}<span class="cal-special-name">${name}</span></div></li>`;
        }).join('');
        $('cal-special').innerHTML = listHtml;
        lightLoaded($('cal-special'));
        $('cal-special-wrap').hidden = !specials.length;
        $('memory-lane-btn').hidden = !galleryData.length;
    }

    function shiftCalendar(offset) {
        const next = new Date(calMonth.getFullYear(), calMonth.getMonth() + offset, 1);
        if (monthKey(next) < firstMonthKey() || monthKey(next) > monthKey(getToday())) return;
        calMonth = next;
        // 旧月朝时间的反方向退场，新月从另一边接上；字数、周数变了，下面的内容滑到新位置
        const below = ['cal-special-wrap', 'memory-lane-btn'].map($).map(el => [el, el.getBoundingClientRect()]);
        const parts = [[calGrid, 24, true], [$('cal-month'), 14], [$('cal-en'), 8], [$('cal-count'), 0], [$('cal-special'), 8, true],
            [$('cal-prev-label'), 6], [$('cal-next-label'), 6]]
            .map(([el, x, refill]) => [el, x * offset, refill, el.getBoundingClientRect()])
            .map(([el, x, refill, box]) => [el, x, part(el, refill, box)]);
        renderCalendar();
        parts.forEach(([el, x, leave]) => {
            leave(-x);
            play(el, [{ opacity: 0, translate: x + 'px' }, { opacity: 1, translate: '0px' }], 'enter');
        });
        below.forEach(([el, before]) => settle(el, before));
    }

    calPrev.addEventListener('click', () => shiftCalendar(-1));
    calNext.addEventListener('click', () => shiftCalendar(1));

    calGrid.addEventListener('click', (e) => {
        const cell = e.target.closest('.cal-day');
        if (!cell || cell.classList.contains('is-blank')) return;
        const item = dataByDate[cell.dataset.date];
        if (item) {
            openItem(item, cell.querySelector('.cal-win-art'));
            return;
        }
        const d = parseISO(cell.dataset.date);
        const phrase = cell.classList.contains('is-future')
            ? '这一天还没到'
            : '这一天没有画信';
        showToast(unit(`${d.getMonth() + 1}月${d.getDate()}日`) + SEP + unit(phrase));
    });
    $('cal-special').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-date]');
        if (btn) openItem(dataByDate[btn.dataset.date], btn.querySelector('.cal-special-thumb'));
    });

    // 随机重温：从历史画信里随机抽一封打开
    $('memory-lane-btn').addEventListener('click', () => {
        if (!galleryData.length) return;
        // 有旧信时跳过今天。只有今天这一封时仍然可以打开。
        const hasToday = galleryData.at(-1).date === formatDateISO(getToday());
        const count = hasToday && galleryData.length > 1 ? galleryData.length - 1 : galleryData.length;
        openItem(galleryData[Math.floor(Math.random() * count)]);
    });

    // ============================================================
    // 视图切换：#today / #corridor / #calendar
    // ============================================================
    const VIEWS = ['today', 'corridor', 'calendar'];
    const VIEW_TITLES = { today: 'Love Minnie · 画信', corridor: 'Love Minnie · 长廊' };
    let currentView = null;
    let dataReady = false;

    const viewFromHash = () => {
        const name = window.location.hash.replace('#', '');
        return VIEWS.includes(name) ? name : 'today';
    };

    // 同一枚金色标记跟随当前页。键盘、触屏和浏览器前进后退走同一路径。
    function alignNav(immediate = false) {
        const current = document.querySelector(isMobileLayout() ? '.nav-item.active' : '.lm-tab.is-active');
        if (!current) return;
        const cursor = current.parentElement.querySelector('.nav-cursor');
        cursor.style.transform = 'translateX(' + (current.offsetLeft + current.offsetWidth / 2) + 'px)';
        const first = !cursor.classList.contains('is-placed');
        cursor.classList.add('is-placed');
        if (first || immediate) cursor.getAnimations().forEach(a => a.finish());
    }
    document.fonts?.ready.then(() => alignNav(true));
    function setView(view, { scroll = true } = {}) {
        const old = currentView !== view && currentView && $(`view-${currentView}`);
        const leave = old && !old.hidden && canMove() ? partView(old) : null;
        currentView = view;
        document.body.dataset.view = view;
        VIEWS.forEach((v) => {
            const el = $(`view-${v}`);
            if (v === view) el.classList.remove('is-leaving');
            // 目录还没到时不露出空骨架
            if (el !== old || !leave) el.hidden = v !== view || !dataReady && v !== 'today';
        });
        document.querySelectorAll('.lm-tab, .nav-item[data-view]').forEach((el) => {
            const on = el.dataset.view === view;
            el.classList.toggle('is-active', on);
            el.classList.toggle('active', on);
            if (on) el.setAttribute('aria-current', 'page');
            else el.removeAttribute('aria-current');
        });
        alignNav();
        if (scroll) {
            window.scrollTo({ top: 0, behavior: 'instant' });
            $('lm-toast').classList.remove('show');
        }
        if (leave) {
            // 旧的先让出版面再排新的，几百幅画只排一遍。旧的先退一步，新的再进，两页文字不叠在一起。
            leave();
            play($(`view-${view}`), [{ opacity: 0 }, { opacity: 1 }], 'enter', { delay: 50, fill: 'backwards' });
        }
        if (VIEW_TITLES[view]) document.title = VIEW_TITLES[view];
        if (dataReady) {
            if (view === 'today') layoutHero();
            if (view === 'corridor') {
                if (!corridorBuilt) renderCorridor();
                else {
                    placeCorridorMarks();
                    syncCorridor();
                }
            }
            if (view === 'calendar') {
                if (!calBuilt) renderCalendar();
                else document.title = `Love Minnie · 画历 · ${calMonth.getFullYear()}年${calMonth.getMonth() + 1}月`;
            }
        }
    }
    // 旧的一页留在原来的位置淡出，滚动归零也不会跟着跳
    function partView(el) {
        const box = el.getBoundingClientRect();
        return () => {
            el.inert = true;
            el.classList.add('is-leaving');
            const base = el.offsetParent.getBoundingClientRect();
            Object.assign(el.style, { left: box.left - base.left + 'px', top: box.top - base.top + 'px', width: box.width + 'px' });
            const clear = () => {
                el.inert = false;
                el.classList.remove('is-leaving');
                for (const key of ['left', 'top', 'width']) el.style.removeProperty(key);
                el.hidden = el.id !== `view-${currentView}`;
            };
            const fade = play(el, [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], 'leave');
            fade ? fade.finished.then(clear, clear) : clear();
        };
    }

    window.addEventListener('hashchange', () => {
        if (isOpen()) closeDetail({ restoreFocus: false, animate: false });
        else if (isLanding()) putDown();
        closeSeasonSheet();
        const next = viewFromHash();
        if (next === currentView) return;
        // 方向由导航标记交代，整页平移会让快速连点的按钮也跟着走。
        setView(next);
    });

    // ============================================================
    // 胶卷条：看画时出现在底部，点哪张换哪张
    // ============================================================

    function renderTimeline() {
        if (hiddenTimeline.matches || timelineContainer.childElementCount) return;
        // 只放已经收到的画信；还没到的日子不占位（原来末尾有 5 个虚线空框，像没加载出来的图）
        const selectedKey = formatDateISO(selectedDate);
        const selectedIndex = dataByDate[selectedKey]?.index ?? 0;

        let month = '';
        const strip = document.createDocumentFragment();
        galleryData.forEach((item, index) => {
            const thumb = document.createElement('button');
            thumb.type = 'button';
            thumb.tabIndex = -1; // 键盘用 ← → 翻；胶卷条给鼠标点
            thumb.className = 'timeline-thumb';
            thumb.dataset.date = item.date;
            const key = item.date.slice(0, 7);
            if (key !== month) {
                if (month) thumb.classList.add('is-month-start');
                month = key;
            }
            const d = item.dateObj;
            const label = `<span class="tl-date num">${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}</span>`;
            const img = document.createElement('img');
            img.dataset.full = fullSrc(item);
            img.alt = '';
            img.decoding = 'async';
            img.loading = Math.abs(index - selectedIndex) <= 3 ? 'eager' : 'lazy';
            img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
            img.src = thumbSrc(item);
            const frame = document.createElement('span');
            frame.className = 'tl-frame';
            frame.appendChild(img);
            thumb.appendChild(frame);
            thumb.insertAdjacentHTML('beforeend', label);
            thumb.setAttribute('aria-label', getArtworkLabel(item));
            if (item.date === selectedKey) thumb.classList.add('selected');
            strip.appendChild(thumb);
        });
        timelineContainer.appendChild(strip);
    }

    // 把当前这一封挪到胶卷条正中（第一次打开看画时直接到位，之后平滑地走过去）
    function centerTimeline(smooth) {
        const thumb = timelineContainer.querySelector('.timeline-thumb.selected');
        if (!thumb) return;
        const left = thumb.offsetLeft - (timelineContainer.clientWidth - thumb.offsetWidth) / 2;
        const near = Math.abs(timelineContainer.scrollLeft - left) <= timelineContainer.clientWidth;
        timelineContainer.scrollTo({ left: Math.max(0, left), behavior: smooth && near && !reduceMotion() ? 'smooth' : 'instant' });
    }

    timelineContainer.addEventListener('click', event => {
        const thumb = event.target.closest('.timeline-thumb');
        if (thumb && detailModal.classList.contains('open')) swapLetter(dataByDate[thumb.dataset.date]);
    });
    $('timeline-prev').addEventListener('click', () => timelineContainer.scrollBy({ left: -200, behavior: reduceMotion() ? 'auto' : 'smooth' }));
    $('timeline-next').addEventListener('click', () => timelineContainer.scrollBy({ left: 200, behavior: reduceMotion() ? 'auto' : 'smooth' }));

    function selectDate(date) {
        selectedDate = new Date(date);
        const dateStr = formatDateISO(selectedDate);
        timelineContainer.querySelectorAll('.timeline-thumb.selected').forEach((el) => el.classList.remove('selected'));
        const thumb = timelineContainer.querySelector(`.timeline-thumb[data-date="${dateStr}"]`);
        if (thumb) {
            thumb.classList.add('selected');
        }
    }

    // ============================================================
    // 看画
    // ============================================================
    let lastDetailFocus = null;

    function fitDetailTitle() {
        if (!detailTitle) return;
        if (detailTitle.classList.contains('is-long')) {
            TS?.unfit(detailTitle);
            return;
        }
        const chars = Array.from(detailTitle.textContent.replace(/\s/g, '')).length;
        const mobile = isMobileLayout();
        TS?.fit(detailTitle, { max: mobile ? 28 : 34, min: mobile ? 20 : 22, maxLines: chars <= 10 ? 1 : 2 });
    }

    // 手机上第一次看画时提示一次可以左右滑
    const SWIPE_HINT_KEY = 'love-minnie-swipe-hint-v1';
    let swipeHintShown = false;
    let hintTimer;
    const hint = $('detail-hint');
    function showHint(message, duration = 1600) {
        clearTimeout(hintTimer);
        if (message) hint.textContent = message;
        hint.setAttribute('aria-hidden', String(!message));
        hint.classList.toggle('is-visible', !!message);
        if (message) hintTimer = setTimeout(() => showHint(), duration);
    }
    function maybeShowSwipeHint(item) {
        if (preview || swipeHintShown || !hiddenTimeline.matches || galleryData.length < 2) return;
        swipeHintShown = true;
        try {
            if (localStorage.getItem(SWIPE_HINT_KEY) === '1') return;
            localStorage.setItem(SWIPE_HINT_KEY, '1');
        } catch { /* 隐私模式只在本页提示一次。 */ }
        // 等画落稳再说话
        const say = item.index === 0 ? '向左滑，看后一封' :
            item.index === galleryData.length - 1 ? '向右滑，看前一封' : '左右滑动，翻看画信';
        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => { if (isOpen()) showHint(say, 2600); }, rhythm.travel);
    }

    function getDetailFocusable() {
        return [...detailModal.querySelectorAll(
            'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )].filter(el => el.getClientRects().length && el.getAttribute('aria-hidden') !== 'true');
    }

    function setBackgroundInert(isInert) {
        for (const el of document.body.children) {
            if (el === detailModal || el.classList.contains('timeline-strip')) continue;
            if (isInert && !el.inert) {
                el.inert = true;
                el.dataset.detailInert = '';
            } else if (!isInert && el.hasAttribute('data-detail-inert')) {
                el.inert = false;
                delete el.dataset.detailInert;
            }
        }
    }

    function trapDetailFocus(e) {
        const focusable = getDetailFocusable();
        if (!focusable.length) {
            e.preventDefault();
            detailClose?.focus();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        const inside = detailModal.contains(active);
        if (focusable.length === 1 || !inside) {
            e.preventDefault();
            first.focus();
            return;
        }
        if (e.shiftKey && active === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
        }
    }

    const detailMediaEl = detailModal.querySelector('.detail-media');
    const detailDialog = detailModal.querySelector('.detail-dialog');
    const side = detailModal.querySelector('.detail-side');
    const neighbour = $('detail-neighbour');

    // 画框的尺寸按目录里的宽高算好：图还没下载，框就在最后的位置上
    const frameEdge = () => {
        const style = getComputedStyle(detailImage);
        return 2 * (parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth));
    };
    function sizeArt(img, item) {
        const edge = frameEdge();
        const grid = getComputedStyle(detailDialog);
        const limit = getComputedStyle(detailImage).maxHeight;
        const wide = detailDialog.clientWidth - (grid.display === 'grid' ? side.offsetWidth + parseFloat(grid.columnGap) : 0);
        const tall = limit.endsWith('px') ? parseFloat(limit) : detailMediaEl.clientHeight;
        const ratio = ratioOf(item);
        const w = Math.round(Math.min(item.width || 1600, wide - edge, (tall - edge) * ratio));
        img.style.width = w + edge + 'px';
        img.style.height = Math.round(w / ratio) + edge + 'px';
    }

    // 最近几张图。翻过去的画如果还没下载完就停掉，不替没人看的图花流量
    const pictures = new Map();
    function fetchPicture(src) {
        const known = pictures.get(src);
        if (known) return known.job;
        const img = new Image();
        img.src = src;
        const entry = { img, ready: false };
        entry.job = img.decode().catch(error => { if (!img.naturalWidth) throw error; }).then(() => {
            entry.ready = true;
            return src;
        });
        entry.job.catch(() => { if (pictures.get(src) === entry) pictures.delete(src); });
        pictures.set(src, entry);
        if (pictures.size > 12) pictures.delete(pictures.keys().next().value);
        return entry.job;
    }
    function abandon(date) {
        const src = dataByDate[date] && fullSrc(dataByDate[date]);
        const entry = pictures.get(src);
        if (!entry || entry.ready) return;
        pictures.delete(src);
        entry.img.removeAttribute('src');
    }
    // 原图到手就用原图；等不及时先用小图顶上，再慢的网也不会卡住翻页
    function firstPicture(item) {
        const thumb = new Promise(resolve => setTimeout(resolve, rhythm.feedback)).then(() => fetchPicture(thumbSrc(item)));
        return Promise.any([fetchPicture(fullSrc(item)), thumb]);
    }

    let pendingDate = null;
    let swapRevision = 0;
    let artRevision = 0;
    let loadingTimer = 0;
    function setLoading(busy) {
        clearTimeout(loadingTimer);
        detailMediaEl.setAttribute('aria-busy', String(busy));
        const notice = $('detail-loading');
        if (!busy) {
            notice.hidden = true;
            return;
        }
        const waiting = dataByDate[pendingDate || detailImage.dataset.date]?.dateObj;
        const say = () => {
            notice.classList.toggle('is-low', !!detailImage.naturalWidth);
            notice.textContent = `正在打开${waiting.getMonth() + 1}月${waiting.getDate()}日的画…`;
            notice.hidden = false;
        };
        if (!notice.hidden) say();
        else loadingTimer = setTimeout(say, detailImage.naturalWidth && !pendingDate ? rhythm.travel : rhythm.feedback);
    }

    function setPicture(item, src) {
        abandon(detailImage.dataset.date !== item.date && detailImage.dataset.date);
        const full = fullSrc(item);
        const mark = ++artRevision;
        const retry = $('detail-retry');
        const failed = () => {
            if (mark !== artRevision) return;
            setLoading(false);
            retry.classList.toggle('is-low', detailImage.naturalWidth > 0);
            retry.hidden = false;
        };
        retry.hidden = true;
        retry.onclick = () => setPicture(item, full);
        detailImage.dataset.date = item.date;
        detailImage.alt = getArtworkLabel(item);
        detailImage.classList.remove('has-failed');
        detailImage.onload = () => {
            paintWash(detailWash, detailImage);
            // 打开时手里还没有图：到了再淡进来
            if (detailImage.classList.contains('is-waiting')) {
                detailImage.classList.remove('is-waiting');
                if (!pose(detailImage)) enter(detailImage);
            }
        };
        detailImage.onerror = () => {
            detailImage.classList.add('has-failed');
            detailImage.classList.remove('is-waiting');
            if (detailImage.getAttribute('src') === full) failed();
        };
        detailImage.src = src;
        // 已经解好的图换上去不用等。有的浏览器这时还没更新 complete，别让它闪一下空白
        const ready = pictures.get(src)?.ready || neighbour.classList.contains('is-loaded') && neighbour.getAttribute('src') === src;
        detailImage.classList.toggle('is-waiting', !ready && !(detailImage.complete && detailImage.naturalWidth));
        detailMediaEl.classList.toggle('has-preview', src !== full);
        if (detailImage.complete && detailImage.naturalWidth) paintWash(detailWash, detailImage);
        if (src === full) {
            setLoading(false);
            return;
        }
        // 小图先垫着。原图到了，等画停稳再换：小图淡去，底下已经是清楚的那张
        setLoading(true);
        fetchPicture(full).then(async () => {
            while (pose(detailImage) || pose(detailMediaEl) || swipe?.axis) await Promise.all([flight, new Promise(requestAnimationFrame)]);
            if (mark !== artRevision || !isOpen()) return;
            shed();
            detailImage.src = full;
            detailImage.classList.remove('has-failed', 'is-waiting');
            detailMediaEl.classList.remove('has-preview');
            setLoading(false);
        }).catch(failed);
    }

    function showLetter(item, src = pictures.get(fullSrc(item))?.ready ? fullSrc(item) : thumbSrc(item)) {
        selectDate(item.dateObj);
        const isPortrait = ratioOf(item) < 1 / 1.05;
        detailDialog.classList.toggle('is-portrait', isPortrait);
        detailDialog.classList.toggle('is-landscape', !isPortrait);
        // 展签：日期 → 第几天、第几封 → 今日份爱你 → 主题 → 落款
        const d = item.dateObj;
        detailDate.innerHTML =
            unit(`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`) + SEP +
            unit(`星期${WEEKDAYS_ZH[d.getDay()]}`);
        $('detail-sub').innerHTML =
            unit(`在一起的第 <span class="num">${getDayNumber(d)}</span> 天`) + SEP +
            unit(`第 <span class="num">${item.index + 1}</span> 封画信`);

        const parts = letterParts(item);
        detailTitle.innerHTML = typeset(parts.title || '这是一个特别的日子');
        detailTitle.classList.toggle('is-long', parts.isLong);
        detailLetter.innerHTML = parts.rest ? typeset(parts.rest) : '';
        detailDialog.classList.toggle('is-long-letter', parts.isLong || !!parts.rest);
        $('detail-sign').innerHTML = signHtml(parts);
        $('detail-postmark').innerHTML = postmarkSvg(d, item.index + 1, getDayNumber(d));
        maybeStamp($('detail-seal'), item.date);
        detailModal.querySelector('.detail-body').scrollTop = 0;
        updatePager(item);

        const wasOpen = isOpen();
        detailModal.inert = false;
        detailModal.classList.remove('is-landing');
        detailModal.classList.add('open');
        detailModal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('modal-open');
        if (!lastDetailFocus) lastDetailFocus = document.activeElement;
        if (!wasOpen) {
            holdWidth(false);
            $('lm-toast').classList.remove('show');
            detailClose.focus({ preventScroll: true });
            setBackgroundInert(true);
        }
        fitDetailTitle();
        sizeArt(detailImage, item);
        setPicture(item, src);
        // 窄屏和手机横屏都不显示胶卷条，避免加载屏幕上看不到的图片。
        if (!hiddenTimeline.matches) {
            renderTimeline();
            centerTimeline(wasOpen);
        }
        if (!wasOpen) maybeShowSwipeHint(item);
    }

    // 前一封 / 后一封的日期标在看画的展签上方（桌面）
    const pagerPrev = $('detail-prev');
    const pagerNext = $('detail-next');
    function updatePager(item) {
        const { index } = item;
        // 和长廊、画历一样写成两位数的 MM.DD，各处的日期对得齐
        const label = (iso) => (iso ? `${iso.slice(5, 7)}.${iso.slice(8, 10)}` : '');
        [[pagerPrev, galleryData[index - 1]?.date, '前一封'], [pagerNext, galleryData[index + 1]?.date, '后一封']].forEach(([btn, iso, word]) => {
            btn.disabled = !iso;
            btn.querySelector('.num').textContent = label(iso);
            btn.setAttribute('aria-label', iso ? `${word}：${+iso.slice(5, 7)}月${+iso.slice(8, 10)}日` : `没有${word}了`);
        });
    }
    pagerPrev.addEventListener('click', () => navigateLetter(-1));
    pagerNext.addEventListener('click', () => navigateLetter(1));

    // 关上看画时，画落回它在当前视图里的位置：今日画信或月相尺上那一天 / 长廊里那一幅（先把长廊挪过去）/
    // 画历里那一扇窗（先翻到那个月）。找不到就原地淡出
    function landingFor(item) {
        if (!item) return null;
        let el = null;
        if (currentView === 'today' && !heroEl.hidden) {
            el = heroEl.dataset.date === item.date ? $('today-hero-img')
                : $('today-hero-ruler').querySelector(`.ruler-day[data-date="${item.date}"] .ruler-moon`);
        } else if (currentView === 'corridor') {
            const card = corridorScroll.querySelector(`.cor-item[data-date="${item.date}"]`);
            if (!card) return null;
            const r = card.getBoundingClientRect();
            const box = corridorScroll.getBoundingClientRect();
            if (r.right < box.left + 40 || r.left > box.right - 40) scrollCorridorTo(card, false);
            const img = card.querySelector('.cor-img');
            el = img.classList.contains('is-loaded') ? img : card.querySelector('.cor-frame');
        } else if (currentView === 'calendar') {
            const month = new Date(item.dateObj.getFullYear(), item.dateObj.getMonth(), 1);
            if (monthKey(month) !== monthKey(calMonth)) {
                calMonth = month;
                renderCalendar();
            }
            el = calGrid.querySelector(`.cal-day[data-date="${item.date}"] .cal-win-art`);
        }
        const r = el?.getBoundingClientRect();
        if (!r?.width) return null;
        // 那一格被滚到屏幕外了，趁夜色还盖着先挪回来
        if (r.bottom < 90 || r.top > innerHeight - 90) {
            el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        }
        return el;
    }

    function closeDetail({ restoreFocus = true, animate = true, velocity } = {}) {
        if (!isOpen()) return;
        const item = dataByDate[detailImage.dataset.date];
        const drift = pose(detailMediaEl)?.x || 0;
        const from = { ...artPose() };
        from.x += drift;
        discardSwap();
        clearDeparture();
        settleMedia(true);
        showHint();
        artRevision++;
        setLoading(false);
        abandon(detailImage.dataset.date);
        detailModal.inert = true;
        detailModal.classList.remove('open', 'is-pulled');
        detailModal.style.removeProperty('--pull');
        document.body.classList.remove('modal-open');
        setBackgroundInert(false);
        const landing = restoreFocus || animate ? landingFor(item) : null;
        const restore = lastDetailFocus;
        lastDetailFocus = null;
        if (restoreFocus) {
            const fallback = document.querySelector(isMobileLayout() ? '.nav-item.active' : '.lm-tab.is-active');
            const original = restore?.isConnected && restore !== document.body ? restore : null;
            (landing?.closest('button') || original || fallback)?.focus({ preventScroll: true });
        }
        detailModal.setAttribute('aria-hidden', 'true');
        if (!animate || !canMove()) {
            pulled = null;
            return putDown();
        }

        detailModal.classList.add('is-landing');
        const home = landing && poseOver(landing);
        detailImage.style.removeProperty('transform');
        pulled = null;
        vacate(landing);
        // 切到后台时没有动画可等，直接收好
        const finish = move => move ? move.finished.then(putDown, () => {}) : putDown();
        if (!home) {
            return finish(play(detailImage, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: .97 }], 'enter', { fill: 'forwards' }));
        }
        flight = glide(detailImage, home, { from, velocity }).then(arrived => {
            if (!arrived) return;
            // 落到格子上：格子里的画回来，飞过来的这张随即淡去，窗形和清晰度的差别看不出接缝
            vacate(null);
            finish(play(detailImage, [{ opacity: 1 }, { opacity: 0 }], 'leave', { fill: 'forwards' }));
        });
    }

    detailClose.addEventListener('click', () => closeDetail());
    let pressedBackdrop = false;
    detailModal.addEventListener('click', e => {
        if (pressedBackdrop && e.target === detailModal) closeDetail();
        pressedBackdrop = false;
    });

    function discardSwap() {
        swapRevision++;
        abandon(pendingDate);
        pendingDate = null;
        setLoading(false);
    }

    // 只留正在离场的那一张，从眼前的样子淡出。不会复制整页或整条胶卷。
    let departure;
    function clearDeparture() {
        if (!departure) return;
        stop(departure);
        departure.remove();
        departure = null;
    }
    function shed(x = 0) {
        clearDeparture();
        if (!canMove() || !detailImage.naturalWidth || detailImage.classList.contains('has-failed')) return;
        const at = artPose();
        const r = detailImage.getBoundingClientRect();
        const w = detailImage.offsetWidth, h = detailImage.offsetHeight;
        const copy = new Image();
        copy.className = 'detail-departure';
        copy.alt = '';
        copy.src = detailImage.getAttribute('src');
        Object.assign(copy.style, {
            left: r.x + r.width / 2 - at.x - w / 2 + 'px', top: r.y + r.height / 2 - at.y - h / 2 + 'px',
            width: w + 'px', height: h + 'px', ...(at !== OPEN && styleOf(at))
        });
        detailModal.appendChild(copy);
        departure = copy;
        const fade = play(copy, [{ opacity: getComputedStyle(detailImage).opacity, translate: '0px' }, { opacity: 0, translate: x + 'px' }], 'leave', { fill: 'forwards' });
        const clear = () => { if (departure === copy) clearDeparture(); };
        fade ? fade.finished.then(clear, clear) : clear();
    }

    // 日期马上响应，画和展签在下一张准备好时一起换。先到的旧请求盖不掉后来的选择。
    // carried 是手指松开时画停在哪、多快：两幅画隔着一屏，一起走完剩下的路
    function swapLetter(item, direction, carried) {
        if (!item || !isOpen()) return;
        showHint();
        const displayed = detailImage.dataset.date;
        discardSwap();
        if (item.date === displayed) {
            updatePager(item);
            settleMedia();
            if (detailMediaEl.classList.contains('has-preview')) setLoading(true);
            return;
        }
        pendingDate = item.date;
        const revision = swapRevision;
        updatePager(item);
        const commit = src => {
            if (revision !== swapRevision || !isOpen()) return;
            const step = direction ?? Math.sign(item.date.localeCompare(displayed));
            const middle = () => { const r = detailMediaEl.getBoundingClientRect(); return r.y + r.height / 2; };
            const wasAt = middle();
            const wasSide = side.getBoundingClientRect();
            const leave = part(side);
            const carry = carried && canMove();
            if (carry) {
                clearDeparture();
                neighbour.src = detailImage.getAttribute('src');
                neighbour.dataset.date = displayed;
                neighbour.style.width = detailImage.style.width;
                neighbour.style.height = detailImage.style.height;
                neighbour.style.setProperty('--neighbour-x', -step * innerWidth + 'px');
                neighbour.classList.add('is-loaded');
                neighbour.hidden = false;
            } else {
                shed(-step * 16);
                settleMedia(true);
            }
            halt(detailImage);
            vacate(null);
            swapRevision++;
            pendingDate = null;
            holdWidth(pager.matches(':hover'));
            showLetter(item, src);
            // 看起来是同一张信纸挪过去、换了字：旧的叠在新的上面，走同一条路，边走边淡
            const nowSide = side.getBoundingClientRect();
            leave()?.animate([{ translate: '0px 0px' }, { translate: `${nowSide.x - wasSide.x}px ${nowSide.y - wasSide.y}px` }],
                { duration: rhythm.travel, easing: rhythm.spring, fill: 'forwards' });
            settle(side, wasSide);
            if (carry) {
                detailMediaEl.style.removeProperty('transform');
                slideMedia({ x: step * innerWidth + carried.x, y: wasAt - middle(), s: 1 }, { x: carried.speed });
            } else {
                play(detailImage, [{ opacity: 0, translate: step * 24 + 'px' }, { opacity: 1, offset: .55 }, { opacity: 1, translate: '0px' }], 'travel');
            }
        };
        const ready = carried && neighbour.dataset.date === item.date && neighbour.classList.contains('is-loaded');
        if (ready) return commit(neighbour.getAttribute('src'));
        setLoading(true);
        // 手已经松开而邻幅还没到：先让原来的画回到原位等
        if (carried) {
            settleMedia();
            carried = null;
        }
        firstPicture(item).then(commit, () => commit(fullSrc(item)));
    }

    // 鼠标停在翻页按钮上连着点：画那一栏只变宽不变窄，横画竖画交替时按钮也不会从鼠标底下跑开
    const pager = document.querySelector('.detail-pager');
    function holdWidth(on) {
        for (const el of [detailDialog, detailMediaEl]) el.style.minWidth = on ? el.offsetWidth + 'px' : '';
    }

    function navigateLetter(offset) {
        const current = pendingDate || detailImage.dataset.date;
        swapLetter(galleryData[dataByDate[current].index + offset], offset);
    }

    // ------------------------------------------------------------
    // 手势：左右滑翻信，往下拉收起。手指在时画跟着手指，松开后带着手指的速度走完。
    // 竖向滚动展签、双指缩放由浏览器处理；放大看细节时不抢手势。
    // ------------------------------------------------------------
    let swipe = null;
    function slideMedia(from, velocity) {
        flight = glide(detailMediaEl, { x: 0, y: 0, s: 1 }, { from, velocity }).then(arrived => {
            if (!arrived) return;
            halt(detailMediaEl);
            if (!swipe?.axis) neighbour.hidden = true;
        });
    }
    // 画回到原位。now 为真时直接到位
    function settleMedia(now, velocity) {
        const x = swipe?.axis === 'x' ? swipe.at : 0;
        swipe = null;
        detailMediaEl.style.removeProperty('transform');
        if (now || !canMove()) {
            halt(detailMediaEl);
            neighbour.hidden = true;
        } else if (x) slideMedia({ x, y: 0, s: 1 }, velocity);
    }
    function cancelSwipe() {
        if (swipe?.axis === 'y') {
            swipe = null;
            endPull();
        } else settleMedia();
    }
    function endPull(velocity) {
        const from = pulled;
        detailModal.classList.remove('is-pulled');
        detailModal.style.removeProperty('--pull');
        if (canMove() && from) unfold(from, velocity);
        else {
            pulled = null;
            detailImage.style.removeProperty('transform');
            vacate(null);
        }
    }
    // 到头了还能拉动一点，越拉越沉
    const rubber = (x, room) => Math.sign(x) * room * (1 - 1 / (Math.abs(x) * .4 / room + 1));

    detailModal.addEventListener('pointerdown', e => {
        pressedBackdrop = e.target === detailModal;
        if (!e.isPrimary) return cancelSwipe();
        if (e.button !== 0 || e.pointerType === 'mouse' || e.target.closest('button,a') || window.visualViewport?.scale > 1.01) return;
        swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, onArt: detailMediaEl.contains(e.target) || e.target === detailModal, trail: [] };
    });
    detailModal.addEventListener('pointermove', e => {
        if (swipe?.id !== e.pointerId) return;
        const dx = e.clientX - swipe.x;
        const dy = e.clientY - swipe.y;
        if (!swipe.axis) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
            const sideways = Math.abs(dx) >= Math.abs(dy) * 1.2;
            if (!sideways && !(swipe.onArt && dy > 0 && canMove())) { swipe = null; return; }
            swipe.axis = sideways ? 'x' : 'y';
            showHint();
            pressedBackdrop = false;
            try { detailModal.setPointerCapture(e.pointerId); } catch { /* 手指已经离开 */ }
            if (pendingDate) {
                discardSwap();
                updatePager(dataByDate[detailImage.dataset.date]);
            }
            // 画还在路上就被按住：从按住的地方接着拖
            swipe.index = dataByDate[detailImage.dataset.date].index;
            swipe.x = e.clientX;
            swipe.y = e.clientY;
            if (sideways) {
                swipe.from = pose(detailMediaEl)?.x || 0;
                swipe.at = swipe.from;
                clearDeparture();
                halt(detailMediaEl);
                detailMediaEl.style.transform = `translateX(${swipe.from}px)`;
            } else {
                settleMediaKeepingSwipe();
                swipe.pose = artPose();
                vacate(landingFor(dataByDate[detailImage.dataset.date]));
                halt(detailImage);
                detailModal.classList.add('is-pulled');
            }
        }
        swipe.trail.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
        while (swipe.trail.length > 2 && e.timeStamp - swipe.trail[0].t > 90) swipe.trail.shift();
        if (reduceMotion()) return;
        if (swipe.axis === 'y') return pull(e.clientX - swipe.x, e.clientY - swipe.y);
        const x = swipe.from + e.clientX - swipe.x;
        const direction = x > 0 ? -1 : 1;
        const adjacent = galleryData[swipe.index + direction];
        swipe.at = adjacent ? clamp(x, -innerWidth, innerWidth) : rubber(x, innerWidth);
        detailMediaEl.style.transform = `translateX(${swipe.at}px)`;
        neighbour.hidden = !adjacent;
        if (!adjacent) return;
        if (neighbour.dataset.date !== adjacent.date) {
            const full = fullSrc(adjacent);
            neighbour.dataset.date = adjacent.date;
            neighbour.classList.remove('is-loaded');
            neighbour.onload = () => neighbour.classList.add('is-loaded');
            neighbour.onerror = () => { if (neighbour.getAttribute('src') !== full) neighbour.src = full; };
            neighbour.src = pictures.get(full)?.ready ? full : thumbSrc(adjacent);
            if (neighbour.complete && neighbour.naturalWidth) neighbour.classList.add('is-loaded');
        }
        sizeArt(neighbour, adjacent);
        neighbour.style.setProperty('--neighbour-x', direction * innerWidth + 'px');
    });
    // 抓住还在滑的画往下拉：左右的位移先归位，只留竖着这一段
    function settleMediaKeepingSwipe() {
        const held = swipe;
        settleMedia(true);
        swipe = held;
    }
    function pull(dx, dy) {
        const down = dy > 0 ? dy : rubber(dy, 120);
        const far = clamp(down / (innerHeight * .7), 0, 1);
        const s = swipe.pose.s * (1 - far * .4);
        // 手指按着画的哪一点，缩小时那一点还在手指下面
        pulled = { ...OPEN, x: swipe.pose.x + dx, y: swipe.pose.y + down, s };
        detailImage.style.transform = styleOf(pulled).transform;
        detailModal.style.setProperty('--pull', far.toFixed(3));
    }
    // 手指最后 90 毫秒的速度，每秒多少像素。停住再松开就没有速度
    function speedOf(e) {
        const first = swipe.trail[0], last = swipe.trail.at(-1);
        const span = last ? last.t - first.t : 0;
        if (span < 8 || e.timeStamp - last.t > 60) return { x: 0, y: 0 };
        return { x: (last.x - first.x) / span * 1000, y: (last.y - first.y) / span * 1000 };
    }
    detailModal.addEventListener('pointerup', e => {
        if (swipe?.id !== e.pointerId) return;
        if (!swipe.axis) { swipe = null; return; }
        const speed = speedOf(e);
        if (swipe.axis === 'y') {
            const down = pulled ? pulled.y - swipe.pose.y : 0;
            swipe = null;
            if (speed.y > -100 && (down > innerHeight * .14 || speed.y > 500)) closeDetail({ velocity: speed });
            else endPull(speed);
            return;
        }
        // 看手指想去哪：拖得够远，或者轻轻一甩；往回甩就是改主意了
        const moved = reduceMotion() ? e.clientX - swipe.x : swipe.at;
        const flick = Math.abs(speed.x) > 300;
        const toward = flick ? Math.sign(speed.x) : Math.sign(moved);
        const direction = -toward;
        const target = galleryData[swipe.index + direction];
        const deliberate = Math.sign(moved) === toward && (flick || Math.abs(moved) >= Math.min(56, innerWidth * .12));
        if (!target || !deliberate) {
            if (!target && Math.sign(moved) === toward && (flick || Math.abs(e.clientX - swipe.x) >= 40)) {
                showHint(direction > 0 ? '已经是最新一封' : '这是第一封画信');
            }
            settleMedia(false, { x: speed.x });
            return;
        }
        const carried = { x: moved, speed: speed.x };
        if (reduceMotion()) settleMedia(true);
        else swipe.axis = 'x';
        swapLetter(target, direction, reduceMotion() ? undefined : carried);
        swipe = null;
    });
    detailModal.addEventListener('pointercancel', cancelSwipe);
    window.addEventListener('blur', cancelSwipe);
    detailModal.addEventListener('lostpointercapture', e => {
        if (e.target === detailModal && swipe?.id === e.pointerId) cancelSwipe();
    });
    window.visualViewport?.addEventListener('resize', () => {
        detailModal.classList.toggle('is-zoomed', window.visualViewport.scale > 1.01);
    });
    // 离开页面、窗口改变大小：停在该停的地方，不留半路的画
    function finishMoves() {
        clearDeparture();
        if (swipe?.axis === 'y') endPull();
        swipe = null;
        settleMedia(true);
        if (isLanding()) putDown();
        else if (pose(detailImage)) {
            halt(detailImage);
            vacate(null);
        }
    }
    window.addEventListener('pagehide', finishMoves);
    preference.addEventListener('change', finishMoves);

    document.addEventListener('keydown', (e) => {
        if (document.body.classList.contains('d6k-active')) return;
        if (detailModal.classList.contains('open')) {
            if (e.key === 'Tab') {
                trapDetailFocus(e);
                return;
            }
            if (e.key === 'Escape') {
                closeDetail();
                return;
            }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                navigateLetter(e.key === 'ArrowLeft' ? -1 : 1);
            }
            return;
        }
        if (seasonSheet.classList.contains('open') || e.altKey || e.ctrlKey || e.metaKey) return;
        // 画历里 ← → 翻月
        if (currentView === 'calendar' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            e.preventDefault();
            shiftCalendar(e.key === 'ArrowLeft' ? -1 : 1);
        }
    });

    // ============================================================
    // 轻提示
    // ============================================================
    let toastTimer = null;
    function showToast(html) {
        const toast = $('lm-toast');
        if (!toast) return;
        // 已经亮着就只换字，还没亮就带着新字出现
        if (toast.classList.contains('show')) swap(toast.firstElementChild, () => { toast.firstElementChild.innerHTML = html; }, 0, 6);
        else toast.innerHTML = `<span>${html}</span>`;
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
    }

    // ============================================================
    // 尺寸变化
    // ============================================================
    let resizeFrame = 0;
    window.addEventListener('resize', () => {
        if (resizeFrame) return;
        resizeFrame = requestAnimationFrame(() => {
            resizeFrame = 0;
            finishMoves();
            alignNav(true);
            if (currentView === 'today') layoutHero();
            if (currentView === 'corridor') {
                scheduleCorridorMarks();
                syncCorridor();
            }
            if (detailModal.classList.contains('open')) {
                fitDetailTitle();
                holdWidth(false);
                sizeArt(detailImage, dataByDate[detailImage.dataset.date]);
                if (!hiddenTimeline.matches) {
                    renderTimeline();
                    centerTimeline(false);
                }
            }
        });
    });

    // ============================================================
    // 数据
    // ============================================================
    const loadGalleryData = () => {
        try {
            const raw = sessionStorage.getItem('lm-catalog-transfer');
            sessionStorage.removeItem('lm-catalog-transfer');
            const transfer = JSON.parse(raw);
            if (transfer?.to === location.href && Date.now() - transfer.at < 10000 && Array.isArray(transfer.rows)) {
                return Promise.resolve(transfer.rows);
            }
        } catch { /* 隐私模式或无效记录，直接读取目录。 */ }
        return fetch($('gallery-catalog').href, { cache: 'no-cache' }).then((res) => {
            if (!res.ok) throw new Error(`Failed to load data.json (${res.status})`);
            return res.json();
        });
    };

    setView(viewFromHash(), { scroll: false });

    function loadLetters() {
        const notice = $('catalog-error');
        const retry = $('catalog-retry');
        const loading = setTimeout(() => {
            $('catalog-message').textContent = '正在翻开画信…';
            retry.hidden = true;
            notice.hidden = false;
        }, rhythm.feedback);
        notice.hidden = true;
        return loadGalleryData()
            .then((data) => {
                clearTimeout(loading);
                notice.hidden = true;
                const todayStr = formatDateISO(getToday());
                if (!Array.isArray(data)) throw new Error('Invalid catalog');
                dataByDate = Object.create(null);
                for (const item of data) {
                    if (item?.filename && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && item.date <= todayStr) {
                        dataByDate[item.date] = item;
                    }
                }
                galleryData = Object.keys(dataByDate).sort().map((date, index) => {
                    const item = dataByDate[date];
                    item.index = index;
                    item.dateObj = parseISO(date);
                    return item;
                });
                dataReady = true;

                const hero = renderTodayHero();
                if (!hero) showEmptyState();
                selectDate(hero ? hero.dateObj : getToday());
                setView(viewFromHash(), { scroll: false });
                if (currentView !== 'today') enter($(`view-${currentView}`));

                // 从首页月轮选中某天进来（?day=YYYY-MM-DD）：直接打开那一封，不越过"今天"
                const requestedDay = params.get('day') || '';
                if (/^\d{4}-\d{2}-\d{2}$/.test(requestedDay) && dataByDate[requestedDay]) {
                    showLetter(dataByDate[requestedDay]);
                }
            })
            .catch((err) => {
                console.error('Error loading data:', err);
                clearTimeout(loading);
                dataReady = false;
                $('catalog-message').textContent = '画信目录暂时没打开。';
                retry.hidden = false;
                notice.hidden = false;
            });
    }
    $('catalog-retry').addEventListener('click', loadLetters);
    loadLetters();

    // ============================================================
    // 排版自检：URL 带 ?lmdev=1 时暴露钩子，可逐封渲染今日卡和看画页，
    // 批量检查断行（正常访问不受影响）
    // ============================================================
    if (params.has('lmdev')) {
        const imageReady = (img) => (img.complete && img.naturalWidth)
            ? Promise.resolve()
            : new Promise((resolve) => {
                img.addEventListener('load', resolve, { once: true });
                img.addEventListener('error', resolve, { once: true });
            });
        window.__LM = {
            dates: () => galleryData.map((d) => d.date).reverse(),
            async hero(dateStr) {
                const item = dataByDate[dateStr];
                if (!item) return false;
                closeDetail();
                if (currentView !== 'today') setView('today', { scroll: false });
                renderTodayHero(item, true);
                await imageReady($('today-hero-img'));
                layoutHero();
                return true;
            },
            async detail(dateStr) {
                const item = dataByDate[dateStr];
                if (!item) return false;
                showLetter(item);
                await imageReady(detailImage);
                fitDetailTitle();
                return true;
            },
            close: closeDetail
        };
    }
})();
