// 频繁的局部切换在原页面完成。只有跨页遇到同一封画信才连接两个画框。
(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const active = new Map();
    const root = document.documentElement;
    const css = getComputedStyle(root);
    const read = name => css.getPropertyValue('--lm-' + name).trim();
    const rhythm = {
        feedback: parseFloat(read('feedback')) || 160,
        enter: parseFloat(read('enter')) || 220,
        easing: read('ease') || 'ease-out'
    };

    // 同一个元素只保留最后一次变化。动画只负责呈现，取消也不会丢掉选择。
    function stop(el) {
        active.get(el)?.cancel();
        active.delete(el);
    }

    function play(el, frames, pace = 'feedback') {
        stop(el);
        if (!el?.animate || preference.matches || document.hidden) return;
        const animation = el.animate(frames, { duration: rhythm[pace], easing: rhythm.easing });
        active.set(el, animation);
        const clear = () => { if (active.get(el) === animation) active.delete(el); };
        animation.onfinish = animation.oncancel = clear;
        return animation;
    }

    function enter(el, x = 0, y = 0, pace = 'feedback') {
        if (!el || preference.matches || document.hidden) return;
        const current = active.has(el) && getComputedStyle(el);
        const from = current ? { opacity: current.opacity, translate: current.translate }
            : { opacity: .62, translate: x + 'px ' + y + 'px' };
        return play(el, [from, { opacity: 1, translate: '0px 0px' }], pace);
    }

    // 版面只排一次。沿屏幕上的原位置接着走，图片和文字都不拉伸。
    function settle(el, before) {
        if (!before?.width || preference.matches) return;
        stop(el);
        const after = el.getBoundingClientRect();
        if (!after.width) return;
        const dx = before.x - after.x, dy = before.y - after.y;
        if (Math.abs(dx) + Math.abs(dy) < 1) return;
        play(el, [{ translate: dx + 'px ' + dy + 'px' }, { translate: '0px 0px' }], 'enter');
    }

    preference.addEventListener('change', () => {
        if (preference.matches) active.forEach((_, el) => stop(el));
    });
    window.LoveMotion = { enter, preference, play, rhythm, settle, stop };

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
            sessionStorage.setItem(travelKey, JSON.stringify({ to: to.href, date: art.dataset.date, at: Date.now() }));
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
