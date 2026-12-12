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
        play, rhythm = { feedback: 160 }, enter = () => {}, settle = () => {}, stop = () => {}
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

    // 画的宽高比：加载过一次就记在这台设备上（首页月洞窗也会记），
    // 下次画还没下载完就能按真比例排版，不再先按占位比例撑开、再跳一下
    const RATIO_KEY = 'love-minnie-ratios-v1';
    const ratioCache = (() => {
        try {
            const stored = JSON.parse(localStorage.getItem(RATIO_KEY) || '{}');
            return stored && typeof stored === 'object' ? stored : {};
        } catch (err) {
            return {};
        }
    })();
    const knownRatio = (filename) => Number(ratioCache[filename]) || 0;
    let ratioSaveTimer;
    function rememberRatio(filename, img) {
        if (!filename || !img.naturalWidth) return;
        const ratio = Number((img.naturalWidth / img.naturalHeight).toFixed(4));
        if (ratioCache[filename] === ratio) return;
        ratioCache[filename] = ratio;
        clearTimeout(ratioSaveTimer);
        ratioSaveTimer = setTimeout(saveRatios, 250);
    }

    function saveRatios() {
        if (!ratioSaveTimer) return;
        clearTimeout(ratioSaveTimer);
        ratioSaveTimer = 0;
        const keys = Object.keys(ratioCache);
        keys.slice(0, Math.max(0, keys.length - 600)).forEach(key => delete ratioCache[key]);
        try { localStorage.setItem(RATIO_KEY, JSON.stringify(ratioCache)); } catch { /* 可在内存中继续使用。 */ }
    }
    addEventListener('pagehide', saveRatios);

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
    function paintWash(layer, image) {
        if (!image.naturalWidth || layer.dataset.src === image.src) return;
        if (!layer.childElementCount) {
            for (let i = 0; i < 2; i++) {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 6;
                layer.appendChild(canvas);
            }
        }
        const front = layer.classList.contains('show-top');
        const ctx = layer.children[front ? 0 : 1].getContext('2d');
        if (!ctx) return;
        ctx.drawImage(image, 0, 0, 6, 6);
        layer.dataset.src = image.src;
        layer.classList.toggle('show-top', !front);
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
                    '<span><span class="season-name">跟着日期</span><br>' +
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
        const icon = seasonBtn.querySelector('use');
        if (persist && changed) {
            enter(icon.parentElement, 0, 2);
            enter($('season-label'), 0, 2);
            if (currentView === 'calendar') enter(calGrid.querySelector('.is-today .cal-win'));
        }
        icon.setAttribute('href', `#i-${theme}`);
        $('season-label').textContent = `${s.name} · ${s.flower}`;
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
        else seasonDismiss = setTimeout(closeSeasonSheet, rhythm.feedback);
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
    // 画的位移转场（View Transition）：同一幅画从一处挪到另一处、大小跟着变，其余整页交叉淡化。
    //   vt-detail：点开看画 / 关上看画（从点的那张图放大进画框，关上落回去）
    // 不支持、减少动态效果、或页面在后台时直接换。
    // ------------------------------------------------------------
    const canMorph = () => !!document.startViewTransition && !reduceMotion() && !document.hidden;
    let morph = null;
    function cancelMorph(finishUpdate = false) {
        if (!morph) return;
        const old = morph;
        morph = null;
        old.transition.skipTransition();
        old.clear();
        if (finishUpdate) old.apply();
    }
    function morphArt(fromEl, update, toEl) {
        cancelMorph();
        if (!canMorph() || !fromEl) {
            update();
            return;
        }
        const root = document.documentElement;
        let target, applied = false;
        const apply = () => {
            if (applied) return;
            applied = true;
            update();
        };
        const clear = () => {
            fromEl.style.viewTransitionName = '';
            if (target) target.style.viewTransitionName = '';
            root.classList.remove('vt-detail');
        };
        root.classList.add('vt-detail');
        fromEl.style.viewTransitionName = 'lm-art';
        const transition = document.startViewTransition(() => {
            if (morph?.transition !== transition) return;
            fromEl.style.viewTransitionName = '';
            apply();
            target = toEl();
            if (target) target.style.viewTransitionName = 'lm-art';
        });
        morph = { transition, clear, apply };
        // 原生转场被后一次操作打断时，ready 按规范会拒绝。
        transition.ready.catch(error => {
            if (error.name !== 'AbortError') console.warn('画框转场已降级', error);
        });
        transition.finished.finally(() => {
            if (morph?.transition !== transition) return;
            morph = null;
            clear();
        });
    }

    // 打开某一封：选中它，再打开看画；fromEl 是点的那张图，画会从它那儿放大进画框
    function openItem(item, fromEl) {
        if (!item) return;
        const run = () => {
            selectDate(item.dateObj);
            openDetail(item);
        };
        if (fromEl && !detailModal.classList.contains('open')) morphArt(fromEl, run, () => detailImage);
        else run();
    }

    // ============================================================
    // 今日画信
    // 横图竖图同一套版式，只按画的比例分配空间：
    //   宽卡片：画在左、信在右；窄卡片（手机、平板竖屏）：画在上、信在下。
    // 今天的画还没上时，展示最近一封，并注明"今天这封还在路上"。
    // ============================================================
    function layoutHero() {
        const img = $('today-hero-img');
        if (!heroEl || heroEl.hidden || !img || heroEl.offsetParent === null) return;
        // 画还没加载完（手机网慢）时先按记下的比例（没记过就按 4:3）占位，把上下 / 左右版式先定下来；
        // 加载完再按真实比例重算
        const hinted = knownRatio(heroEl.dataset.file);
        const known = img.naturalWidth > 0 || hinted > 0;
        const ratio = img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : (hinted || 4 / 3);
        const portrait = ratio < 0.95;
        heroEl.classList.toggle('is-portrait', known && portrait);
        heroEl.classList.toggle('is-landscape', known && !portrait);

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
        const cur = ruler.querySelector('.is-current');
        const strip = ruler.querySelector('.hero-ruler-days');
        if (cur && strip && strip.scrollWidth > strip.clientWidth) {
            strip.scrollLeft = Math.max(0, cur.offsetLeft - strip.clientWidth / 2);
        }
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
        heroEl.dataset.file = item.filename;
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
            rememberRatio(item.filename, img);
            layoutHero();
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
            enter(heroEl.querySelector('.hero-letter-col'), 0, 6, 'enter');
        }
        return item;
    }

    const openHero = () => openItem(dataByDate[heroEl.dataset.date], $('today-hero-img'));
    $('today-hero-art').addEventListener('click', openHero);
    $('today-hero-open').addEventListener('click', openHero);
    $('today-hero-ruler').addEventListener('click', (event) => {
        const btn = event.target.closest('button[data-date]');
        if (btn) openItem(dataByDate[btn.dataset.date]);
    });

    function imageRetry(img, button, src) {
        button.hidden = true;
        img.setAttribute('aria-busy', 'true');
        img.onerror = () => {
            if (img === detailImage && !pendingDate) setLoading(false);
            if (img !== detailImage) setHeroLoading(false);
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
            if (img === detailImage) setLoading(true);
            else setHeroLoading(true);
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
            const isToday = item.date === todayStr;
            const moon = moonStyle(moonLit(d), 13);
            const tag = corridorTag(item, isToday);
            const title = letterParts(item).title;
            const src = thumbSrc(item);
            const label = `${d.getMonth() + 1}月${d.getDate()}日，${title}，在一起的第 ${getDayNumber(d)} 天`;
            const ratio = knownRatio(item.filename);
            html.push(
                `<button type="button" class="cor-item${isToday ? ' is-today' : ''}" data-date="${item.date}" aria-label="${escapeHtml(label)}"${ratio ? ` style="--r:${ratio}"` : ''}>` +
                '<span class="cor-frame">' +
                `<img class="cor-img" src="${src}" data-full="${fullSrc(item)}" alt="" loading="${i >= galleryData.length - 3 ? 'eager' : 'lazy'}" decoding="async">` +
                '</span>' +
                '<span class="cor-cap"><span class="cor-cap-row"><span class="cor-when">' +
                `<span class="cor-date">${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}</span>` +
                `<span class="cor-wd">星期${WEEKDAYS_ZH[d.getDay()]}</span>` +
                (tag ? `<span class="cor-tag">${escapeHtml(tag)}</span>` : '') +
                '</span>' +
                `<span class="cor-moon" aria-hidden="true" style="background:${moon.bg};box-shadow:${moon.shadow}"></span>` +
                '</span>' +
                `<span class="cor-title">${escapeHtml(title)}</span></span></button>`
            );
        }
        corridorScroll.innerHTML = html.join('');
        corridorItems = [...corridorScroll.querySelectorAll('.cor-item')];
        corridorLandmarks = corridorItems.filter(card => {
            const special = specialFor(card.dataset.date);
            return special && special.short !== '第一封';
        });

        // 同一帧就绪的缩略图一起定尺寸，只校正一次视野中的锚点。
        const pending = new Set();
        let frame = 0;
        const flush = () => {
            frame = 0;
            const fixedWidth = isMobileLayout();
            const left = corridorScroll.scrollLeft;
            const atEnd = !fixedWidth && left > 0 && left >= corridorMax() - 1;
            const anchor = fixedWidth || rangeHeld || atEnd ? null : corridorItems[corridorIndexAt(left)];
            const before = anchor?.offsetLeft;
            for (const img of pending) {
                const card = img.closest('.cor-item');
                const file = dataByDate[card.dataset.date].filename;
                rememberRatio(file, img);
                card.style.setProperty('--r', knownRatio(file));
                img.classList.add('is-loaded');
            }
            pending.clear();
            // 竖画加载会改变整条长廊的宽度。拖动时跟手，已经走到底就留在第一封。
            if (!fixedWidth && currentView === 'corridor') {
                if (rangeHeld) corridorScroll.scrollLeft = corridorRange.valueAsNumber / 1000 * corridorMax();
                else if (atEnd) corridorScroll.scrollLeft = corridorMax();
                else if (anchor && anchor.offsetLeft !== before) corridorScroll.scrollLeft = left + anchor.offsetLeft - before;
                syncCorridor();
                scheduleCorridorMarks();
            }
            scheduleSharpArt();
        };
        const ready = img => {
            if (!img.naturalWidth) return;
            pending.add(img);
            if (!frame) frame = requestAnimationFrame(flush);
        };
        const intersection = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
            for (const entry of entries) {
                entry.target.classList.toggle('in-view', entry.intersectionRatio >= .5);
                if (entry.isIntersecting) visibleCards.add(entry.target);
                else visibleCards.delete(entry.target);
            }
            scheduleSharpArt();
        }, { root: corridorScroll, threshold: [0, .5] }) : null;
        corridorScroll.classList.toggle('observed', !!intersection);
        corridorItems.forEach(card => {
            const img = card.querySelector('img');
            img.addEventListener('load', () => ready(img));
            if (img.complete) ready(img);
            intersection?.observe(card);
        });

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
                if (!img.dataset.full || !img.naturalWidth || img.clientWidth * devicePixelRatio <= img.naturalWidth * 1.15) continue;
                const src = img.dataset.full;
                img.removeAttribute('data-full');
                const full = new Image();
                full.onload = () => { if (visibleCards.has(card)) img.src = src; else img.dataset.full = src; };
                full.onerror = () => { img.dataset.full = src; };
                full.src = src;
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
    // 近处平滑滚动，远处立即定位，避免中途加载经过的每一幅。
    function scrollCorridorTo(el, smooth = true) {
        if (!el) return;
        const left = clamp(corridorTarget(el), 0, corridorMax());
        const previousLeft = corridorScroll.scrollLeft;
        const far = Math.abs(left - previousLeft) > corridorScroll.clientWidth * 1.5;
        if (!smooth || reduceMotion()) {
            corridorScroll.scrollLeft = left;
            return;
        }
        if (!far) {
            corridorScroll.scrollTo({ left, behavior: 'smooth' });
            return;
        }
        corridorScroll.scrollTo({ left, behavior: 'instant' });
        enter(corridorScroll, Math.sign(left - previousLeft) * 10);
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
        const here = left <= 1 ? corridorItems[0] : left >= max - 1 ? corridorItems.at(-1) : corridorItems[corridorIndexAt(probe)];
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
                if (from < view || from + chip.offsetWidth > view + corridorMonths.clientWidth) {
                    corridorMonths.scrollTo({ left: from - 12, behavior: rangeHeld || reduceMotion() ? 'instant' : 'smooth' });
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
        corridorScroll.scrollLeft = corridorRange.valueAsNumber / 1000 * corridorMax();
    });

    // 桌面：竖着滚的滚轮沿长廊横着走；走到头再交还给页面
    corridorScroll.addEventListener('wheel', (e) => {
        if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
        const max = corridorMax();
        if (!max) return;
        const delta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
        const left = corridorScroll.scrollLeft;
        if ((delta < 0 && left <= 0) || (delta > 0 && left >= max - 1)) return;
        e.preventDefault();
        corridorScroll.scrollLeft = left + delta;
    }, { passive: false });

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
            const art = item ? `<img src="${thumbSrc(item)}" data-full="${fullSrc(item)}" alt="" loading="lazy" decoding="async">` : '';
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
            let lead = item ? `<img class="cal-special-thumb" src="${thumbSrc(item)}" data-full="${fullSrc(item)}" alt="" loading="lazy">` : '';
            if (s.moon) lead = '<span class="cal-special-moon" aria-hidden="true"></span>';
            else if (!item) lead = '<span class="cal-special-moon is-ring" aria-hidden="true"></span>';
            if (item && !s.moon) {
                return `<li><button type="button" class="${cls}" data-date="${s.iso}">${lead}${dateText}<span class="cal-special-name">${name}</span></button></li>`;
            }
            return `<li><div class="${cls}">${lead}${dateText}<span class="cal-special-name">${name}</span></div></li>`;
        }).join('');
        $('cal-special').innerHTML = listHtml;
        $('cal-special-wrap').hidden = !specials.length;
        $('memory-lane-btn').hidden = !galleryData.length;
    }

    function shiftCalendar(offset) {
        const next = new Date(calMonth.getFullYear(), calMonth.getMonth() + offset, 1);
        if (monthKey(next) < firstMonthKey() || monthKey(next) > monthKey(getToday())) return;
        calMonth = next;
        renderCalendar();
        enter(calGrid, offset * 12);
        enter($('cal-month'), offset * 5);
        enter($('cal-en'), offset * 4);
        enter($('cal-count'));
        enter($('cal-special'), offset * 5);
        enter($('cal-prev-label'));
        enter($('cal-next-label'));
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
        currentView = view;
        document.body.dataset.view = view;
        VIEWS.forEach((v) => {
            $(`view-${v}`).hidden = v !== view;
        });
        document.querySelectorAll('.lm-tab, .nav-item[data-view]').forEach((el) => {
            const on = el.dataset.view === view;
            el.classList.toggle('is-active', on);
            el.classList.toggle('active', on);
            if (on) el.setAttribute('aria-current', 'page');
            else el.removeAttribute('aria-current');
        });
        alignNav();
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
        if (scroll) {
            window.scrollTo({ top: 0, behavior: 'instant' });
            $('lm-toast').classList.remove('show');
        }
    }

    window.addEventListener('hashchange', () => {
        cancelMorph();
        if (detailModal.classList.contains('open')) closeDetail({ restoreFocus: false, animate: false });
        closeSeasonSheet();
        const next = viewFromHash();
        if (next === currentView) return;
        // 方向由导航标记交代，整页平移会让快速连点的按钮也跟着走。
        setView(next);
        enter($(`view-${next}`));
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
        showHint(item.index === 0 ? '向左滑，看后一封' :
            item.index === galleryData.length - 1 ? '向右滑，看前一封' : '左右滑动，翻看画信', 2600);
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

    function openDetail(item) {
        if (!item || !detailModal) return;

        detailImage.dataset.date = item.date;
        const detailDialog = detailModal.querySelector('.detail-dialog');
        const updateDetailOrientation = () => {
            if (!detailDialog || !detailImage.naturalWidth) return;
            const isPortrait = detailImage.naturalHeight > detailImage.naturalWidth * 1.05;
            detailDialog.classList.toggle('is-portrait', isPortrait);
            detailDialog.classList.toggle('is-landscape', !isPortrait);
            fitDetailTitle();
        };

        // 记得这幅画的比例就先定好横竖；先绑定 onload，再切换 src，避免缓存图片时错过方向识别
        const hinted = knownRatio(item.filename);
        detailDialog?.classList.toggle('is-portrait', hinted > 0 && hinted < 1 / 1.05);
        detailDialog?.classList.toggle('is-landscape', hinted >= 1 / 1.05);
        detailImage.onload = () => {
            if (!pendingDate) setLoading(false);
            paintWash(detailWash, detailImage);
            detailImage.setAttribute('aria-busy', 'false');
            rememberRatio(item.filename, detailImage);
            updateDetailOrientation();
        };
        imageRetry(detailImage, $('detail-retry'), fullSrc(item));
        detailImage.src = fullSrc(item);
        setLoading(!detailImage.complete);
        detailImage.alt = getArtworkLabel(item);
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
        detailDialog?.classList.toggle('is-long-letter', parts.isLong || !!parts.rest);
        $('detail-sign').innerHTML = signHtml(parts);
        $('detail-postmark').innerHTML = postmarkSvg(d, item.index + 1, getDayNumber(d));
        maybeStamp($('detail-seal'), item.date);

        detailModal.querySelector('.detail-body').scrollTop = 0;
        updatePager(item);
        const wasOpen = detailModal.classList.contains('open');
        detailModal.inert = false;
        detailModal.classList.add('open');
        detailModal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('modal-open');
        if (!lastDetailFocus) lastDetailFocus = document.activeElement;
        if (!wasOpen) {
            $('lm-toast').classList.remove('show');
            detailClose?.focus({ preventScroll: true });
            setBackgroundInert(true);
        }
        if (detailImage.complete && detailImage.naturalWidth) {
            paintWash(detailWash, detailImage);
            updateDetailOrientation();
        }
        else fitDetailTitle();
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
            if (!btn) return;
            btn.disabled = !iso;
            const num = btn.querySelector('.num');
            if (num.textContent !== label(iso)) {
                num.textContent = label(iso);
                if (iso && detailModal.classList.contains('open')) enter(num);
            }
            btn.setAttribute('aria-label', iso ? `${word}：${+iso.slice(5, 7)}月${+iso.slice(8, 10)}日` : `没有${word}了`);
        });
    }
    pagerPrev?.addEventListener('click', () => navigateLetter(-1));
    pagerNext?.addEventListener('click', () => navigateLetter(1));

    // 关上看画时，画落回它在当前视图里的位置：今日画信 / 长廊里那一幅（先把长廊挪过去）/
    // 画历里那一扇窗（先翻到那个月）。找不到就原地淡出
    function landingFor(item) {
        if (!item) return null;
        if (currentView === 'today') {
            return !heroEl.hidden && heroEl.dataset.date === item.date ? $('today-hero-img') : null;
        }
        if (currentView === 'corridor') {
            const el = corridorScroll.querySelector(`.cor-item[data-date="${item.date}"]`);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            const box = corridorScroll.getBoundingClientRect();
            if (r.right < box.left + 40 || r.left > box.right - 40) scrollCorridorTo(el, false);
            const img = el.querySelector('.cor-img');
            return img?.classList.contains('is-loaded') ? img : el.querySelector('.cor-frame');
        }
        if (currentView === 'calendar') {
            const month = new Date(item.dateObj.getFullYear(), item.dateObj.getMonth(), 1);
            if (monthKey(month) !== monthKey(calMonth)) {
                calMonth = month;
                renderCalendar();
            }
            return calGrid.querySelector(`.cal-day[data-date="${item.date}"] .cal-win-art`);
        }
        return null;
    }

    function closeDetail({ restoreFocus = true, animate = true } = {}) {
        if (!detailModal.classList.contains('open')) return;
        const item = dataByDate[formatDateISO(selectedDate)];
        let landing;
        const finish = () => {
            detailModal.inert = true;
            detailModal.classList.remove('open');
            document.body.classList.remove('modal-open');
            setBackgroundInert(false);
            const restore = lastDetailFocus;
            lastDetailFocus = null;
            if (restoreFocus || animate) landing = landingFor(item);
            if (restoreFocus) {
                const fallback = document.querySelector(isMobileLayout() ? '.nav-item.active' : '.lm-tab.is-active');
                const original = restore?.isConnected && restore !== document.body ? restore : null;
                (landing?.closest('button') || original || fallback)?.focus({ preventScroll: true });
            }
            detailModal.setAttribute('aria-hidden', 'true');
        };
        discardSwap();
        clearDeparture();
        resetDrag();
        showHint();
        if (animate) morphArt(detailImage, finish, () => landing);
        else finish();
    }

    detailClose?.addEventListener('click', () => closeDetail());
    let pressedBackdrop = false;
    detailModal.addEventListener('click', e => {
        if (pressedBackdrop && e.target === detailModal) closeDetail();
        pressedBackdrop = false;
    });

    // 日期意图立即更新，画和展签在下一张准备好时一起替换。旧请求无法覆盖新选择。
    const detailMediaEl = detailModal.querySelector('.detail-media');
    const neighbour = $('detail-neighbour');
    let pendingDate = null;
    let swapRevision = 0;
    let loadingTimer = 0;
    function setLoading(busy) {
        clearTimeout(loadingTimer);
        detailMediaEl.setAttribute('aria-busy', String(busy));
        if (busy) loadingTimer = setTimeout(() => {
            // 慢图不让上一张悬在半空。保留可读的旧信，说明正在等哪一封。
            if (!swipe) resetDrag();
            const next = dataByDate[pendingDate]?.dateObj;
            const notice = $('detail-loading');
            notice.textContent = next ? '正在打开' + (next.getMonth() + 1) + '月' + next.getDate() + '日的画…' : '正在打开画作…';
            notice.hidden = false;
        }, rhythm.feedback);
        else $('detail-loading').hidden = true;
    }
    function discardSwap() {
        swapRevision++;
        pendingDate = null;
        setLoading(false);
    }
    const side = detailModal.querySelector('.detail-side');
    let departure;
    function clearDeparture() {
        if (!departure) return;
        stop(departure);
        departure.remove();
        departure = null;
    }

    // 只保留正在离场的那一张，按松手瞬间的屏幕坐标接力。不会复制整页或整条胶卷。
    function leaveArt(direction, dragged) {
        clearDeparture();
        if (!play || reduceMotion() || !detailImage.naturalWidth) return;
        const r = detailImage.getBoundingClientRect();
        const copy = document.createElement('img');
        copy.className = 'detail-departure';
        copy.alt = '';
        copy.src = detailImage.currentSrc || detailImage.src;
        Object.assign(copy.style, { top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', height: r.height + 'px' });
        detailModal.appendChild(copy);
        departure = copy;
        const distance = dragged ? (direction > 0 ? r.right : innerWidth - r.left) : 14;
        const fade = play(copy, [
            { opacity: 1, translate: '0px' },
            { opacity: 0, translate: -direction * distance + 'px' }
        ], dragged ? 'enter' : 'feedback');
        if (!fade) return clearDeparture();
        fade.finished.catch(() => {}).then(() => { if (departure === copy) clearDeparture(); });
    }

    function swapLetter(item, direction, remainingX) {
        if (!item || !detailModal.classList.contains('open')) return;
        cancelMorph();
        showHint();
        if (remainingX === undefined) resetDrag();
        const displayed = detailImage.dataset.date;
        discardSwap();
        if (item.date === displayed) { resetDrag(); updatePager(item); return; }
        pendingDate = item.date;
        const revision = swapRevision;
        updatePager(item);
        setLoading(true);
        const img = new Image();
        img.decoding = 'async';
        img.src = fullSrc(item);
        const commit = () => {
            if (revision !== swapRevision || !detailModal.classList.contains('open')) return;
            const dragged = remainingX !== undefined && detailMediaEl.classList.contains('is-dragging') && !reduceMotion();
            const step = direction ?? Math.sign(item.date.localeCompare(displayed));
            const before = side.getBoundingClientRect();
            const adjacent = dragged && neighbour.classList.contains('is-loaded') ? neighbour.getBoundingClientRect() : null;
            leaveArt(step, dragged);
            discardSwap();
            openItem(item);
            if (dragged) {
                // 邻幅随手移动后已经露出一截，直接沿剩余距离到位。
                detailMediaEl.style.transform = 'translateX(' + remainingX + 'px)';
                const current = detailImage.getBoundingClientRect();
                if (adjacent) {
                    const dy = adjacent.top + adjacent.height / 2 - current.top - current.height / 2;
                    detailMediaEl.style.transform = 'translate(' + remainingX + 'px,' + dy + 'px)';
                    getComputedStyle(detailMediaEl).transform;
                }
            } else {
                play?.(detailImage, [{ opacity: .15, translate: step * 14 + 'px' }, { opacity: 1, translate: '0px' }]);
            }
            resetDrag();
            settle(side, before);
            enter($('detail-date').parentElement, step * 5);
            enter(detailModal.querySelector('.detail-letter-wrap'), step * 6);
            enter($('detail-postmark'));
        };
        if (img.decode) img.decode().then(commit, commit);
        else if (img.complete) commit();
        else img.onload = img.onerror = commit;
    }

    function navigateLetter(offset) {
        const current = pendingDate || detailImage.dataset.date;
        swapLetter(galleryData[dataByDate[current].index + offset], offset);
    }

    // 手指移动时只动当前画面。竖向滚动和双指缩放由浏览器处理。
    let swipe = null;
    function resetDrag() {
        const returning = swipe?.horizontal && !reduceMotion();
        swipe = null;
        detailMediaEl.classList.remove('is-dragging');
        detailMediaEl.style.removeProperty('transform');
        if (!returning) neighbour.hidden = true;
        else {
            Promise.allSettled(detailMediaEl.getAnimations().map(a => a.finished)).then(() => {
                if (!swipe && !pendingDate) neighbour.hidden = true;
            });
        }
    }
    detailModal.addEventListener('pointerdown', e => {
        pressedBackdrop = e.target === detailModal;
        if (!e.isPrimary) { resetDrag(); return; }
        if (e.button !== 0 || e.pointerType === 'mouse' || e.target.closest('button,a')) return;
        const transform = getComputedStyle(detailMediaEl).transform;
        const startOffset = transform === 'none' ? 0 : new DOMMatrix(transform).m41;
        const { index } = dataByDate[detailImage.dataset.date];
        swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, index, step: innerWidth, startOffset, horizontal: false };
    });
    detailModal.addEventListener('pointermove', e => {
        if (swipe?.id !== e.pointerId) return;
        const dx = e.clientX - swipe.x;
        const dy = e.clientY - swipe.y;
        if (!swipe.horizontal) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
            if (Math.abs(dx) < Math.abs(dy) * 1.2) { resetDrag(); return; }
            swipe.horizontal = true;
            showHint();
            if (pendingDate) {
                discardSwap();
                updatePager(galleryData[swipe.index]);
            }
            clearDeparture();
            cancelMorph();
            pressedBackdrop = false;
            detailModal.setPointerCapture(e.pointerId);
            detailMediaEl.classList.add('is-dragging');
        }
        if (reduceMotion()) return;
        const direction = swipe.startOffset + dx > 0 ? -1 : 1;
        const adjacent = galleryData[swipe.index + direction];
        const moved = clamp(swipe.startOffset + dx * (adjacent ? 1 : .18), -swipe.step, swipe.step);
        detailMediaEl.style.transform = `translateX(${moved}px)`;
        neighbour.hidden = !adjacent;
        if (adjacent) {
            if (neighbour.dataset.date !== adjacent.date) {
                neighbour.dataset.date = adjacent.date;
                neighbour.classList.remove('is-loaded');
                neighbour.onload = () => neighbour.classList.add('is-loaded');
                neighbour.src = fullSrc(adjacent);
            }
            neighbour.style.setProperty('--neighbour-x', `${direction * swipe.step}px`);
        }
    });
    detailModal.addEventListener('pointerup', e => {
        if (swipe?.id !== e.pointerId) return;
        const dx = e.clientX - swipe.x;
        const direction = dx > 0 ? -1 : 1;
        const target = galleryData[swipe.index + direction];
        const deliberate = swipe.horizontal && Math.abs(dx) >= Math.min(56, innerWidth * .12);
        if (!target || !deliberate) {
            if (!target && deliberate) showHint(direction > 0 ? '已经是最新一封' : '这是第一封画信');
            resetDrag();
            return;
        }
        const remaining = direction * swipe.step + clamp(swipe.startOffset + dx, -swipe.step, swipe.step);
        swipe = null;
        if (reduceMotion()) resetDrag();
        swapLetter(target, direction, remaining);
    });
    detailModal.addEventListener('pointercancel', resetDrag);
    window.addEventListener('blur', resetDrag);
    window.addEventListener('pagehide', () => {
        clearDeparture();
        resetDrag();
        cancelMorph(true);
    });
    detailModal.addEventListener('lostpointercapture', e => {
        if (e.target === detailModal && swipe?.id === e.pointerId) resetDrag();
    });
    preference.addEventListener('change', () => {
        clearDeparture();
        resetDrag();
        if (preference.matches) cancelMorph(true);
    });

    document.addEventListener('keydown', (e) => {
        if (document.body.classList.contains('d6k-active')) return;
        if (morph && !detailModal.classList.contains('open')) {
            if (e.key === 'Escape') {
                cancelMorph();
                return;
            }
            // 首帧快照尚未拍完时，先完成打开动作，第一下翻页也算数。
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') cancelMorph(true);
        }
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
        if (toast.classList.contains('show') && toast.innerHTML !== html) enter(toast);
        toast.innerHTML = html;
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
            clearDeparture();
            cancelMorph(true);
            if (swipe) resetDrag();
            alignNav(true);
            if (currentView === 'today') layoutHero();
            if (currentView === 'corridor') {
                scheduleCorridorMarks();
                syncCorridor();
            }
            if (detailModal.classList.contains('open')) {
                fitDetailTitle();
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

                // 从首页月轮选中某天进来（?day=YYYY-MM-DD）：直接打开那一封，不越过"今天"
                const requestedDay = params.get('day') || '';
                if (/^\d{4}-\d{2}-\d{2}$/.test(requestedDay) && dataByDate[requestedDay]) {
                    openItem(dataByDate[requestedDay]);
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
                openDetail(item);
                await imageReady(detailImage);
                fitDetailTitle();
                return true;
            },
            close: closeDetail
        };
    }
})();
