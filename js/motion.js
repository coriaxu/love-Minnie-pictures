// 全站的动效只从这里出发：同一种变化用同一种曲线，任何一段都能在中途接过去。
// 没有这个文件，页面照常可用，只是直接换。
(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const root = document.documentElement;
    const css = getComputedStyle(root);
    const read = name => css.getPropertyValue('--lm-' + name).trim();
    const rhythm = { leave: 120, feedback: 160, enter: 220, travel: 460 };
    for (const name in rhythm) rhythm[name] = parseFloat(read(name)) || rhythm[name];
    rhythm.easing = read('ease') || 'ease-out';
    rhythm.spring = read('spring') || rhythm.easing;
    const still = () => preference.matches || document.hidden;

    // ------------------------------------------------------------
    // 短动作：出现、换内容、归位
    // ------------------------------------------------------------
    // 同一个元素只保留最后一次变化。动画只负责呈现，取消也不会丢掉选择。
    const active = new Map();
    function stop(el) {
        active.get(el)?.cancel();
        active.delete(el);
    }

    function play(el, frames, pace = 'feedback', options) {
        stop(el);
        if (!el?.animate || still()) return;
        const animation = el.animate(frames, {
            duration: rhythm[pace], easing: pace === 'travel' ? rhythm.spring : rhythm.easing, ...options
        });
        active.set(el, animation);
        const clear = () => { if (active.get(el) === animation) active.delete(el); };
        animation.onfinish = animation.oncancel = clear;
        return animation;
    }

    // 新出现的东西。正在动的时候再来一次，从眼前的样子接着走。
    function enter(el, x = 0, y = 0, pace = 'enter') {
        if (!el || still()) return;
        const now = active.has(el) && getComputedStyle(el);
        const from = now ? { opacity: now.opacity, translate: now.translate }
            : { opacity: 0, translate: x + 'px ' + y + 'px' };
        return play(el, [from, { opacity: 1, translate: '0px 0px' }], pace);
    }

    // 版面只排一次。沿屏幕上的原位置接着走，图片和文字都不拉伸。
    function settle(el, before) {
        if (!el || !before?.width || still()) return;
        stop(el);
        const after = el.getBoundingClientRect();
        if (!after.width) return;
        const dx = before.x - after.x, dy = before.y - after.y;
        if (Math.abs(dx) + Math.abs(dy) < 1) return;
        return play(el, [{ translate: dx + 'px ' + dy + 'px' }, { translate: '0px 0px' }], 'travel');
    }

    // 送走旧内容：先留一份影子，等新内容排好再放回原来的位置淡出。读屏和点击都碰不到它。
    // refill 用于整块重写的内容，直接把旧节点移过去，图片不用重新加载。几处一起换时先量好 box 再动手。
    const leaving = new Map();
    function part(el, refill = false, box = el.getBoundingClientRect()) {
        if (still() || !box.width || box.bottom < 0 || box.top > innerHeight) return () => {};
        // box 已经是眼前的位置，影子从这里出发，不再叠加一次位移
        const from = { opacity: getComputedStyle(el).opacity, translate: '0px 0px' };
        const ghost = el.cloneNode(!refill);
        if (refill) ghost.append(...el.childNodes);
        ghost.removeAttribute('id');
        ghost.querySelectorAll('[id]').forEach(node => node.closest('svg') || node.removeAttribute('id'));
        ghost.setAttribute('aria-hidden', 'true');
        ghost.inert = true;
        ghost.classList.add('lm-leaving');
        return (x = 0, y = 0, pace = 'leave') => {
            leaving.get(el)?.remove();
            el.after(ghost);
            const base = ghost.getBoundingClientRect();
            Object.assign(ghost.style, {
                left: box.left - base.left + 'px', top: box.top - base.top + 'px',
                width: Math.ceil(box.width) + 'px', height: box.height + 'px'
            });
            leaving.set(el, ghost);
            const fade = play(ghost, [from, { opacity: 0, translate: x + 'px ' + y + 'px' }], pace, { fill: 'forwards' });
            const clear = () => {
                ghost.remove();
                active.delete(ghost);
                if (leaving.get(el) === ghost) leaving.delete(el);
            };
            fade ? fade.finished.then(clear, clear) : clear();
            return ghost;
        };
    }

    // 换内容：旧的退下去，新的从同一个方向接上来。内容没变就不动。
    function swap(el, update, x = 0, y = 0, refill = false) {
        if (!el || still()) return update();
        const before = el.outerHTML;
        const leave = part(el, refill);
        update();
        if (!refill && before === el.outerHTML) return;
        leave(-x, -y);
        play(el, [{ opacity: 0, translate: x + 'px ' + y + 'px' }, { opacity: 1, translate: '0px 0px' }], 'enter');
    }

    // ------------------------------------------------------------
    // 长动作：画在两处之间飞、松手后归位
    // 临界阻尼弹簧，不回弹。出发时可以带着手指的速度，半路改主意就从当下的位置和速度接着走。
    // ------------------------------------------------------------
    const linear = !!window.CSS?.supports?.('transition-timing-function', 'linear(0, 1)');
    function spring(velocity = 0, response = .34) {
        const w = 2 * Math.PI / response;
        const v = Math.max(-2 * w, Math.min(w, velocity));
        const c = w - v;
        const at = t => 1 - Math.exp(-w * t) * (1 + c * t);
        const speed = t => Math.exp(-w * t) * (v + w * c * t);
        let seconds = .2;
        while (Math.abs(1 - at(seconds)) > .0015 && seconds < 1) seconds += .02;
        const steps = Math.round(seconds * 60);
        const points = Array.from({ length: steps }, (_, i) => +at(seconds * i / steps).toFixed(4));
        return { at, speed, duration: seconds * 1000, easing: linear ? `linear(${points.join()}, 1)` : rhythm.spring };
    }

    // 姿态：相对自己原位的平移和缩放；有 top 时再加一扇窗（上下、左右裁掉多少，圆角多大）。
    const rest = { x: 0, y: 0, s: 1 };
    const styleOf = p => ({
        transform: `translate(${p.x}px, ${p.y}px) scale(${p.s})`,
        ...(p.top !== undefined && { clipPath: `inset(${p.top}px ${p.side}px round ${p.round}px)` })
    });
    const trips = new Map();
    // 眼下的姿态。没有在动就返回空。
    function pose(el) {
        const trip = trips.get(el);
        if (!trip) return null;
        const p = trip.curve.at((trip.animation.currentTime || 0) / 1000);
        const now = {};
        for (const key in trip.to) now[key] = trip.from[key] + (trip.to[key] - trip.from[key]) * p;
        return now;
    }
    function halt(el) {
        const trip = trips.get(el);
        trips.delete(el);
        trip?.animation.cancel();
    }
    // 走到 to。返回的 promise：走到了是 true，中途被接走是 false。
    function glide(el, to, { from = pose(el) || rest, velocity, response } = {}) {
        const trip = trips.get(el);
        const size = el.offsetWidth || 1;
        if (!velocity && trip) {
            const pace = trip.curve.speed((trip.animation.currentTime || 0) / 1000);
            velocity = {};
            for (const key in rest) velocity[key] = (trip.to[key] - trip.from[key]) * pace;
        }
        halt(el);
        if (still()) return Promise.resolve(true);
        // 只取沿着新路线的那部分速度
        let along = 0, length = 0;
        for (const key in rest) {
            const unit = key === 's' ? size : 1;
            const d = (to[key] - from[key]) * unit;
            along += d * (velocity?.[key] || 0) * unit;
            length += d * d;
        }
        const curve = spring(length > 1 ? along / length : 0, response);
        const animation = el.animate([styleOf(from), styleOf(to)], { duration: curve.duration, easing: curve.easing, fill: 'both' });
        const next = { from, to, curve, animation };
        trips.set(el, next);
        return animation.finished.then(() => trips.get(el) === next, () => false);
    }

    preference.addEventListener('change', () => {
        if (!preference.matches) return;
        active.forEach((_, el) => stop(el));
        trips.forEach(trip => trip.animation.finish());
    });
    window.LoveMotion = { enter, glide, halt, part, play, pose, preference, rhythm, settle, stop, styleOf, swap };

    // ------------------------------------------------------------
    // 换页面：首页的月洞窗和画廊里的同一幅画接成一个动作，其余整页淡入
    // ------------------------------------------------------------
    const travelKey = 'lm-art-travel';
    function visibleArt() {
        const moon = document.querySelector('#home-moon.has-art:not(.is-swapping)');
        if (moon) return moon;
        return document.querySelector('.detail-modal.open #detail-image, body:not(.modal-open) #view-today:not([hidden]) .today-hero:not([hidden]) #today-hero-img');
    }
    function share(transition, el, name = 'lm-art') {
        el.style.viewTransitionName = name;
        transition.finished.finally(() => { el.style.viewTransitionName = ''; });
    }
    addEventListener('pageswap', event => {
        if (!event.viewTransition || !event.activation) return;
        if (preference.matches) return event.viewTransition.skipTransition();
        const art = visibleArt();
        if (!art?.dataset.date) return;
        const to = new URL(event.activation.entry.url);
        const home = art.id === 'home-moon';
        if (home ? to.href !== art.href : !/\/(index\.html)?$/.test(to.pathname)) return;
        try {
            sessionStorage.setItem(travelKey, JSON.stringify({ to: to.href, date: art.dataset.date, src: art.getAttribute('src'), at: Date.now() }));
            share(event.viewTransition, art);
        } catch { /* 隐私模式使用整页淡入。 */ }
    });
    addEventListener('pagereveal', event => {
        let travel;
        try {
            travel = JSON.parse(sessionStorage.getItem(travelKey));
            sessionStorage.removeItem(travelKey);
        } catch { return; }
        if (preference.matches) return event.viewTransition?.skipTransition();
        if (!event.viewTransition || !travel || travel.to !== location.href || Date.now() - travel.at > 10000) return;
        const art = visibleArt();
        if (art?.dataset.date !== travel.date) return;
        root.classList.add('vt-arrive');
        share(event.viewTransition, art);
        if (art.id === 'today-hero-img') share(event.viewTransition, document.querySelector('.hero-letter-col'), 'lm-letter');
        event.viewTransition.finished.finally(() => root.classList.remove('vt-arrive'));
    });
})();
