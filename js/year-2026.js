// 2026 年跨年画信。日期决定翻到哪一页，目录决定能不能拆开当天的信。
(() => {
    'use strict';
    const eve = '2026-12-31';
    const first = '2027-01-01';
    const archive = '2027-01-04';
    const params = new URLSearchParams(location.search);
    const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) &&
        new Date(s).toISOString().slice(0, 10) === s;
    const preview = validDate(params.get('date')) ? params.get('date') : '';
    const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' });
    const today = () => preview || clock.format(new Date());
    const url = (page, day) => {
        const query = new URLSearchParams();
        if (day) query.set('day', day);
        if (preview) query.set('date', preview);
        return query.toString() ? page + '?' + query : page;
    };

    // 页面开着过零点，或锁屏后回来，都重新对时。预演始终停在指定日期。
    function observeDate(update) {
        let timer;
        function check() {
            clearTimeout(timer);
            if (document.hidden) return;
            const now = today();
            update(now);
            if (!preview && now >= '2026-12-30' && now < archive) {
                const midnight = Date.parse(now + 'T00:00:00+08:00') + 86400000;
                timer = setTimeout(check, Math.max(100, midnight - Date.now() + 50));
            }
        }
        document.addEventListener('visibilitychange', check);
        window.addEventListener('pageshow', event => { if (event.persisted) check(); });
        check();
    }

    const $ = id => document.getElementById(id);
    if (!$('year-letter')) {
        const links = document.querySelectorAll('[data-year]');
        observeDate(now => {
            const mode = now < eve ? '' : now < archive ? 'live' : 'archive';
            for (const link of links) {
                link.href = url('year-2026.html');
                link.hidden = link.dataset.year !== mode;
            }
        });
        return;
    }

    const memories = [
        ['2026-02-05', '两只小熊架起粉色的望远镜，身边有一只熟睡的小猫'],
        ['2026-05-21', '两个人并肩坐在草坡上，望着星空下的远山'],
        ['2026-08-20', '两个人戴着星星发饰，在星光下接吻'],
        ['2026-12-30', '雪地里两把并排的红椅子，中间亮着一盏灯，远处是雪山和星轨']
    ];
    const dates = new Map([
        ['2025-12-31', '礼物中间，两个人坐在一起读信'],
        ['2026-01-01', '两个人牵着手，望着城堡上空的 2026 年烟花'],
        ...memories,
        [eve, '两只小熊披着同一条格子毯，坐在红椅子上看星轨和烟花'],
        [first, '两只小熊捧着热饮看雪山日出，晨曦上方写着 Happy New Year 2027']
    ]);
    const caption = row => {
        const text = row.loveLetter || '';
        if (row.date === '2026-01-01' && text.includes('平平安安，幸福健康')) return '平平安安，幸福健康';
        return text.replace(/^[♥❤\uFE0F\s]*(?:今日份爱你[，,！!\s]*)?/, '').trim();
    };
    const displayDate = date => date.replaceAll('-', '.');
    const thumb = row => 'images/thumbs/' + encodeURIComponent(row.filename);
    const original = row => 'images/' + encodeURIComponent(row.filename);
    const picture = $('enlarge');
    const strip = $('moons');
    const other = $('other');
    const notice = $('notice');
    const arrival = $('arrival');
    $('home').href = url('index.html');

    let now, scene, picked, catalog, poll, request, count = 0;
    function message(text) {
        notice.hidden = !text;
        notice.querySelector('span').textContent = text;
    }

    function select(date) {
        const row = catalog.get(date);
        if (!row) return;
        for (const btn of strip.children) btn.setAttribute('aria-pressed', String(btn.dataset.date === date));
        // 换画时先用已加载的小图。每次选择有独立的图像节点，慢图不能改掉下一封。
        const small = new Image();
        const full = new Image();
        small.alt = full.alt = dates.get(date);
        full.onload = () => {
            if (picture.firstElementChild === small) picture.replaceChildren(full);
        };
        let failures = 0;
        small.onerror = full.onerror = () => {
            if (++failures === 2 && picture.firstElementChild === small) {
                picture.removeAttribute('href');
                message('这幅画暂时没能打开。');
            }
        };
        picture.href = url('gallery.html', date);
        picture.setAttribute('aria-label', '打开 ' + displayDate(date) + ' 的画信大图');
        picture.style.setProperty('--ratio', row.width + ' / ' + row.height);
        small.src = thumb(row);
        picture.replaceChildren(small);
        $('when').dateTime = date;
        $('when').textContent = displayDate(date);
        // 跨年两封的正文已经写进标题，画下只留原信的开头。
        const words = caption(row);
        const heading = $('title').textContent.replace(/[，。]/g, '');
        $('words').textContent = date === scene && words && heading.includes(words) ? '今日份爱你' : words;
        $('when').parentElement.hidden = false;
        message('');
        full.src = original(row);
    }

    // 每一面都有自己的“去年今天”。以后再来回看，仍然只读这两天的旧信。
    function paint() {
        const newYear = scene === first;
        const yearAgo = newYear ? '2026-01-01' : '2025-12-31';
        document.body.classList.toggle('dawn', newYear);
        $('scene').dateTime = scene;
        $('scene').textContent = displayDate(scene);
        $('title').textContent = newYear ? '昨天说的明年，到了。' : '熊老婆，明年还坐这儿。';
        // 跨年夜是第 365 天。年末这封真正到齐后，再把天数换成封数。
        $('line').textContent = newYear ? '熊老婆，新年好。灯还亮着呢。' :
            count === 365 ? '365 封画信，刚好一整年。' : '365 天，刚好一整年。';
        other.hidden = now < first;
        other.textContent = newYear ? '翻回跨年夜' : '翻到元旦';
        arrival.hidden = !catalog?.has(scene);
        if (!arrival.hidden) {
            arrival.href = url('gallery.html', scene);
            arrival.textContent = newYear ? '拆开新年第一封' : '拆开这一年最后一封';
        } else arrival.removeAttribute('href');
        drawStars();
        if (!catalog) return;
        // 新画到了就摆在最前面。元旦等信时留着跨年夜的画，手动点开的旧信不被刷新打断。
        const newest = catalog.has(scene) ? scene : eve;
        const choices = [yearAgo, ...memories.map(([day]) => day), newest].filter(day => catalog.has(day));
        if (!choices.length) return message('还没有找到这些画信。');
        const buttons = choices.map(date => {
            const row = catalog.get(date);
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.date = date;
            const label = date === yearAgo ? '去年今天' : displayDate(date.slice(5));
            button.setAttribute('aria-label', (date === yearAgo ? '去年今天，' : '') + displayDate(date) + '，' + caption(row));
            const img = new Image();
            img.alt = '';
            img.onerror = () => { img.onerror = null; img.src = original(row); };
            img.src = thumb(row);
            button.append(img, label);
            button.addEventListener('click', () => {
                picked = date;
                select(date);
            });
            return button;
        });
        strip.replaceChildren(...buttons);
        select(choices.includes(picked) ? picked : choices.at(-1));
    }

    other.addEventListener('click', () => {
        scene = scene === eve ? first : eve;
        picked = null;
        paint();
    });
    strip.addEventListener('keydown', event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const buttons = [...strip.children];
        const index = buttons.indexOf(event.target) + (event.key === 'ArrowLeft' ? -1 : 1);
        const next = buttons[(index + buttons.length) % buttons.length];
        next.focus();
        next.click();
    });

    async function readCatalog() {
        clearTimeout(poll);
        request?.abort();
        const current = request = new AbortController();
        const timeout = setTimeout(() => current.abort(), 15000);
        try {
            const res = await fetch('data.json', { cache: 'no-cache', signal: current.signal });
            if (!res.ok) throw new Error('catalog');
            const rows = await res.json();
            if (request !== current) return;
            const next = new Map();
            for (const row of rows) {
                if (row?.filename && validDate(row.date) && row.date <= now && row.date <= first) next.set(row.date, row);
            }
            if (!next.size) throw new Error('empty');
            const changed = [...dates.keys()].some(day =>
                JSON.stringify(catalog?.get(day)) !== JSON.stringify(next.get(day)));
            const total = [...next.keys()].filter(day => day.startsWith('2026-')).length;
            if (!catalog || count !== total || changed || !notice.hidden) {
                catalog = next;
                count = total;
                paint();
            }
        } catch {
            if (request === current && !document.hidden) message('画信册暂时没能打开。');
        } finally {
            clearTimeout(timeout);
            // 只有这两天等信时才查新，锁屏、离开或信到即停。
            if (request === current && !preview && !document.hidden &&
                (now === eve || now === first) && !catalog?.has(now)) {
                poll = setTimeout(readCatalog, 60000);
            }
        }
    }
    $('retry').addEventListener('click', readCatalog);

    // 一封一星。固定星位，跨年翻面时仍是同一片夜空。
    const sky = $('sky');
    function drawStars() {
        const w = sky.clientWidth, h = sky.clientHeight;
        const ratio = Math.min(devicePixelRatio || 1, 2);
        sky.width = w * ratio;
        sky.height = h * ratio;
        const ctx = sky.getContext('2d');
        if (!ctx) return;
        ctx.scale(ratio, ratio);
        let seed = 12312026;
        const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        for (let n = 0; n < count; n++) {
            const x = rand() * w, y = rand() * h, r = .33 + rand() * .92;
            const side = x < w * .2 || x > w * .8;
            ctx.fillStyle = n % 4 ? '#f7ebfa' : '#ffe3a7';
            ctx.globalAlpha = (.16 + rand() * .68) * (side ? 1 : .55);
            ctx.beginPath();
            ctx.arc(x, y, r, 0, 2 * Math.PI);
            ctx.fill();
            if (side && n % 9 === 0 && r > .7) {
                ctx.beginPath();
                ctx.moveTo(x, y - 4*r);
                ctx.quadraticCurveTo(x, y, x + 3*r, y);
                ctx.quadraticCurveTo(x, y, x, y + 4*r);
                ctx.quadraticCurveTo(x, y, x - 3*r, y);
                ctx.quadraticCurveTo(x, y, x, y - 4*r);
                ctx.fill();
            }
        }
    }
    new ResizeObserver(drawStars).observe(sky);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            clearTimeout(poll);
            request?.abort();
        }
    });
    observeDate(day => {
        if (!now || (now < first && day >= first)) {
            scene = day >= first && day < archive ? first : eve;
            picked = null;
        }
        if (day !== now) {
            now = day;
            paint();
        }
        readCatalog();
    });
})();
