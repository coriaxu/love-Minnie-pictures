// 首页和画廊共用的纪念日效果。12 月 10 日的连线由首页星盘负责。
(() => {
    'use strict';

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const STORAGE_KEY = 'love-minnie-anniversary-shown';
    let stopBackground;

    // ============================================================
    // 特效容器管理
    // ============================================================
    const timers = new Set();
    const later = (callback, delay) => {
        const timer = setTimeout(() => { timers.delete(timer); callback(); }, delay);
        timers.add(timer);
        return timer;
    };
    let effectsContainer = null;
    let textOverlay = null;

    const createEffectsContainer = () => {
        if (effectsContainer) return effectsContainer;

        effectsContainer = document.createElement('div');
        effectsContainer.id = 'anniversary-effects';
        effectsContainer.style.cssText = `
            position: fixed;
            inset: 0;
            z-index: 9998;
            pointer-events: none;
            overflow: hidden;
        `;
        document.body.appendChild(effectsContainer);
        return effectsContainer;
    };

    const createTextOverlay = (title, colors) => {
        textOverlay?.remove();
        textOverlay = document.createElement('div');
        textOverlay.id = 'anniversary-text';
        textOverlay.style.cssText = `
            position: fixed;
            inset: 0;
            z-index: 9999;
            display: flex;
            align-items: center;
            justify-content: center;
            background: rgba(0, 0, 0, 0.28);
            opacity: 0;
            transition: opacity var(--lm-enter) var(--lm-ease);
            pointer-events: none;
        `;

        const text = document.createElement('h1');
        text.textContent = title;
        text.style.cssText = `
            font-family: 'LXGW WenKai Screen', 'PingFang SC', serif;
            font-size: clamp(2rem, 8vw, 5rem);
            font-weight: 400;
            letter-spacing: 0.04em;
            text-wrap: balance;
            color: ${colors[0]};
            text-shadow: 
                0 0 20px ${colors[0]}80,
                0 0 40px ${colors[1] || colors[0]}60,
                0 0 60px ${colors[2] || colors[0]}40;
            text-align: center;
            padding: 0 20px;
            transform: translateY(5px);
            opacity: 0;
            transition: opacity var(--lm-enter) var(--lm-ease), transform var(--lm-enter) var(--lm-ease);
        `;

        textOverlay.appendChild(text);
        document.body.appendChild(textOverlay);

        // 触发动画
        const overlay = textOverlay;
        requestAnimationFrame(() => {
            if (!overlay.isConnected) return;
            overlay.style.opacity = '1';
            text.style.opacity = '1';
            text.style.transform = 'translateY(0)';
        });

        return textOverlay;
    };

    const removeTextOverlay = (delay = 3000) => {
        if (!textOverlay) return;
        later(() => {
            if (textOverlay) {
                textOverlay.style.opacity = '0';
                later(() => {
                    textOverlay?.remove();
                    textOverlay = null;
                }, 220);
            }
        }, delay);
    };

    const removeEffectsContainer = (delay = 5000) => {
        later(() => {
            if (effectsContainer) {
                effectsContainer.style.transition = 'opacity var(--lm-enter) var(--lm-ease)';
                effectsContainer.style.opacity = '0';
                later(() => {
                    effectsContainer?.remove();
                    effectsContainer = null;
                }, 1000);
            }
        }, delay);
    };

    // ============================================================
    // 方案 A: 盛大庆典特效
    // ============================================================

    // 蝴蝶飞舞 (生日)
    const playButterflyEffect = (colors) => {
        const container = createEffectsContainer();
        const count = 10;

        for (let i = 0; i < count; i++) {
            later(() => {
                const butterfly = document.createElement('div');
                butterfly.className = 'effect-butterfly';
                const size = 30 + Math.random() * 40;
                const startX = 20 + Math.random() * 60; // 从中间区域起飞
                const startY = 100 + Math.random() * 20; // 屏幕底部
                const endX = startX + (Math.random() - 0.5) * 60;
                const endY = -20 - Math.random() * 30;
                const duration = 4000 + Math.random() * 3000;
                const delay = Math.random() * 500;
                const rotation = Math.random() * 360;
                const colorIndex = Math.floor(Math.random() * (colors.length - 1));

                butterfly.style.cssText = `
                    position: absolute;
                    width: ${size}px;
                    height: ${size}px;
                    left: ${startX}%;
                    top: ${startY}%;
                    background-image: url('images/effects/butterfly.svg');
                    background-size: contain;
                    background-repeat: no-repeat;
                    filter: hue-rotate(${colorIndex * 40}deg) drop-shadow(0 0 8px ${colors[colorIndex]});
                    opacity: 0;
                    transform: rotate(${rotation}deg) scale(0);
                    animation: butterflyFly ${duration}ms ${delay}ms ease-out forwards;
                    --fly-x: ${endX - startX}vw;
                    --fly-y: ${endY - startY}vh;
                `;

                container.appendChild(butterfly);
            }, i * 80);
        }

        // 添加金色星尘
        for (let i = 0; i < 16; i++) {
            later(() => {
                const sparkle = document.createElement('div');
                sparkle.className = 'effect-sparkle';
                const size = 4 + Math.random() * 6;
                const x = 10 + Math.random() * 80;
                const duration = 2000 + Math.random() * 2000;

                sparkle.style.cssText = `
                    position: absolute;
                    width: ${size}px;
                    height: ${size}px;
                    left: ${x}%;
                    top: 100%;
                    background: radial-gradient(circle, #FFD700 0%, transparent 70%);
                    border-radius: 50%;
                    opacity: 0;
                    animation: sparkleRise ${duration}ms ease-out forwards;
                `;

                container.appendChild(sparkle);
            }, 500 + i * 50);
        }
    };

    // 霓虹爱心 (情人节)
    const playNeonHeartsEffect = (colors) => {
        const container = createEffectsContainer();

        // 先显示跳动的心形
        const centralHeart = document.createElement('div');
        centralHeart.innerHTML = `
            <svg width="120" height="120" viewBox="0 0 48 48" fill="none">
                <path d="M24 40 C12 32 4 24 4 16 C4 10 8 6 14 6 C18 6 22 9 24 12 C26 9 30 6 34 6 C40 6 44 10 44 16 C44 24 36 32 24 40 Z" 
                      fill="none" stroke="${colors[0]}" stroke-width="2"
                      style="filter: drop-shadow(0 0 10px ${colors[0]}) drop-shadow(0 0 20px ${colors[1]});"/>
            </svg>
        `;
        centralHeart.style.cssText = `
            position: absolute;
            left: 50%;
            top: 50%;
            transform: translate(-50%, -50%) scale(0);
            animation: heartBeat 2s ease forwards;
        `;
        container.appendChild(centralHeart);

        // 2秒后爆发成多个霓虹心
        later(() => {
            centralHeart.style.animation = 'heartExplode 0.5s ease forwards';

            for (let i = 0; i < 16; i++) {
                later(() => {
                    const heart = document.createElement('div');
                    const size = 24 + Math.random() * 40;
                    const angle = Math.random() * Math.PI * 2;
                    const distance = 30 + Math.random() * 50;
                    const endX = 50 + Math.cos(angle) * distance;
                    const endY = 50 + Math.sin(angle) * distance;
                    const rotation = Math.random() * 60 - 30;
                    const colorIndex = Math.floor(Math.random() * colors.length);
                    const duration = 2000 + Math.random() * 2000;

                    heart.style.cssText = `
                        position: absolute;
                        width: ${size}px;
                        height: ${size}px;
                        left: 50%;
                        top: 50%;
                        background-image: url('images/effects/neon-heart.svg');
                        background-size: contain;
                        background-repeat: no-repeat;
                        filter: hue-rotate(${colorIndex * 30}deg);
                        transform: translate(-50%, -50%) rotate(${rotation}deg) scale(0);
                        opacity: 0;
                        animation: neonBurst ${duration}ms ease-out forwards;
                        --fly-x: ${endX - 50}vw;
                        --fly-y: ${endY - 50}vh;
                    `;

                    container.appendChild(heart);
                }, i * 30);
            }
        }, 2000);
    };

    // ============================================================
    // 方案 B: 沉浸氛围特效
    // ============================================================

    // 玫瑰花瓣雨 (结婚纪念日)
    const playRosePetalsEffect = () => {
        const container = createEffectsContainer();

        // 调整网站氛围光为暖红色
        const ambientLight = document.querySelector('.ambient-light');
        if (ambientLight) {
            ambientLight.style.transition = 'background 2s ease';
            ambientLight.style.background = `radial-gradient(circle at center, 
                rgba(139, 0, 0, 0.15) 0%, 
                rgba(128, 0, 32, 0.1) 30%, 
                transparent 70%)`;
        }

        let petalsOnScreen = 0;
        const maxPetals = 7;

        const createPetal = () => {
            if (petalsOnScreen >= maxPetals || document.hidden || document.body.classList.contains('d6k-active')) return;

            const petal = document.createElement('div');
            petal.className = 'effect-petal';
            const size = 30 + Math.random() * 30;
            const x = Math.random() * 100;
            const rotation = Math.random() * 360;
            const duration = 8000 + Math.random() * 4000;
            const swayAmount = 20 + Math.random() * 30;
            const colorIndex = Math.floor(Math.random() * 3);

            petal.style.cssText = `
                position: absolute;
                width: ${size}px;
                height: ${size}px;
                left: ${x}%;
                top: -10%;
                background-image: url('images/effects/rose-petal.svg');
                background-size: contain;
                background-repeat: no-repeat;
                filter: hue-rotate(${colorIndex * 10}deg);
                transform: rotate(${rotation}deg);
                opacity: 0.85;
                cursor: pointer;
                pointer-events: auto;
                animation: petalFall ${duration}ms linear forwards;
                --sway: ${swayAmount}px;
                --rotation: ${rotation + 180}deg;
            `;

            // 鼠标交互：吹走花瓣
            petal.addEventListener('mouseenter', () => {
                petal.style.setProperty('--petal-pose', getComputedStyle(petal).transform);
                petal.style.animation = 'petalBlowAway var(--lm-travel) var(--lm-ease) forwards';
            }, { once: true });

            // 点击彩蛋：显示情话
            petal.addEventListener('click', () => {
                if (Math.random() < 0.3) { // 30% 概率
                    showLoveQuote(petal);
                }
            });

            container.appendChild(petal);
            petalsOnScreen++;

            // 花瓣落地后移除
            later(() => {
                if (petal.parentNode) {
                    petal.remove();
                    petalsOnScreen--;
                }
            }, duration);
        };

        // 持续生成花瓣
        const petalInterval = setInterval(createPetal, 800);

        // 存储清理函数
        return () => {
            clearInterval(petalInterval);
            if (ambientLight) {
                ambientLight.style.background = '';
            }
        };
    };

    // 微型烟花 (新年)
    const playFireworksEffect = (colors) => {
        const container = createEffectsContainer();

        const createFirework = () => {
            if (document.hidden || document.body.classList.contains('d6k-active')) return;
            const x = 10 + Math.random() * 80;
            const y = 5 + Math.random() * 25; // 屏幕上方 1/3
            const colorIndex = Math.floor(Math.random() * colors.length);
            const particleCount = 10 + Math.floor(Math.random() * 6);

            // 发射轨迹
            const trail = document.createElement('div');
            trail.style.cssText = `
                position: absolute;
                width: 3px;
                height: 3px;
                left: ${x}%;
                bottom: 0;
                background: ${colors[colorIndex]};
                border-radius: 50%;
                box-shadow: 0 0 6px ${colors[colorIndex]};
                animation: fireworkRise 1s ease-out forwards;
                --fly-y: ${y - 100}vh;
            `;
            container.appendChild(trail);

            // 1秒后爆炸
            later(() => {
                trail.remove();

                for (let i = 0; i < particleCount; i++) {
                    const particle = document.createElement('div');
                    const angle = (i / particleCount) * Math.PI * 2;
                    const distance = 30 + Math.random() * 50;
                    const size = 2 + Math.random() * 3;

                    particle.style.cssText = `
                        position: absolute;
                        width: ${size}px;
                        height: ${size}px;
                        left: ${x}%;
                        top: ${y}%;
                        background: ${colors[colorIndex]};
                        border-radius: 50%;
                        box-shadow: 0 0 ${size * 2}px ${colors[colorIndex]};
                        animation: fireworkExplode 2s ease-out forwards;
                        --angle: ${angle}rad;
                        --distance: ${distance}px;
                    `;
                    container.appendChild(particle);

                    later(() => particle.remove(), 2000);
                }
            }, 1000);
        };

        // 每 3-5 秒一朵烟花
        const fireworkInterval = setInterval(createFirework, 3000 + Math.random() * 2000);
        createFirework();
        return () => clearInterval(fireworkInterval);
    };

    // 情话弹出
    const LOVE_QUOTES = [
        '执子之手，与子偕老',
        '愿得一人心，白首不相离',
        '你是我的唯一',
        '余生请多指教',
        '有你，便是晴天',
        '爱你，每一天'
    ];

    const showLoveQuote = (element) => {
        const quote = document.createElement('div');
        quote.textContent = LOVE_QUOTES[Math.floor(Math.random() * LOVE_QUOTES.length)];
        quote.style.cssText = `
            position: fixed;
            left: ${element.getBoundingClientRect().left}px;
            top: ${element.getBoundingClientRect().top - 40}px;
            font-family: 'LXGW WenKai Screen', serif;
            font-size: 14px;
            color: #FFD1DC;
            text-shadow: 0 0 10px rgba(139, 0, 0, 0.5);
            white-space: nowrap;
            pointer-events: none;
            animation: quoteFloat 2s ease-out forwards;
            z-index: 10000;
        `;
        element.parentNode?.appendChild(quote);
        later(() => quote.remove(), 2000);
    };

    // 配置直接指向播放函数。生日和情人节每天播一次，花瓣和烟花持续到离开页面。
    const events = [
        { id: 'day-6000', once: '2026-05-14', name: '6000 天纪念日', play: () => window.Day6000?.start() },
        {
            id: 'birthday', date: '09-22', name: 'Minnie 生日', play: playButterflyEffect,
            title: 'Happy Birthday, My Minnie', colors: ['#E8B4E8', '#FFC7D4', '#B8E8D2', '#FFD700']
        },
        {
            id: 'valentine', date: '02-14', name: '情人节', play: playNeonHeartsEffect,
            title: 'Be My Valentine, Forever', colors: ['#FF1493', '#FF6B6B', '#FF69B4', '#E040FB', '#00FFFF']
        },
        { id: 'wedding', date: '12-16', name: '领证纪念日', play: playRosePetalsEffect, continuous: true },
        {
            id: 'new-year', date: '01-01', name: '新年', play: playFireworksEffect, continuous: true,
            title: 'Happy New Year, My Love', colors: ['#FFD700', '#E8B4D8', '#87CEEB']
        }
    ];

    function stopEffects() {
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
        stopBackground?.();
        stopBackground = null;
        effectsContainer?.remove();
        textOverlay?.remove();
        effectsContainer = null;
        textOverlay = null;
    }

    // 同一台设备只需记住上次实际播放的完整日期。预览不读写正式记录。
    function play(event, date) {
        if (event.once) return event.play();
        if (reduced.matches) return;
        const remember = date && !event.continuous;
        if (remember) {
            try {
                if (localStorage.getItem(STORAGE_KEY) === date) return;
            } catch { /* 隐私模式也能看。 */ }
        }
        if (event.title) {
            createTextOverlay(event.title, event.colors);
            removeTextOverlay(event.continuous ? 3000 : 4000);
        }
        stopBackground = event.play(event.colors);
        if (!event.continuous) removeEffectsContainer(6000);
        if (remember) {
            try { localStorage.setItem(STORAGE_KEY, date); } catch { /* 下次打开时重播。 */ }
        }
    }

    function test(id) {
        stopEffects();
        const event = events.find(item => item.id === id);
        if (event) play(event);
    }

    window.AnniversaryEffects = {
        test,
        list: () => events.map(a => `${a.once || a.date}: ${a.name} (${a.id})`),
        cleanup() {
            stopEffects();
            window.Day6000?.cleanup();
        }
    };
    window.addEventListener('pagehide', stopEffects);
    reduced.addEventListener('change', () => {
        if (reduced.matches) stopEffects();
    });

    const params = new URLSearchParams(location.search);
    const stage = params.get('d6k');
    if (stage) {
        if (/^stage[123]$/.test(stage)) window.Day6000?.testStage(Number(stage.slice(-1)));
        else if (['1', 'auto', 'true'].includes(stage)) test('day-6000');
        return;
    }
    if (params.has('anniversary')) return test(params.get('anniversary'));
    // 按日期回看画信时，不让节日装饰或 6000 天整场叙事盖住那天的画。
    if (params.has('love17') || params.has('date')) return;

    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const event = events.find(a => a.once === today) || events.find(a => a.date === today.slice(5));
    if (event) later(() => play(event, today), event.continuous ? 500 : 1000);
})();
