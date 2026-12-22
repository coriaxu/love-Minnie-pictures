"""对正在预览的画廊重放手机拖动、连续翻画和慢图返回。使用 Python Playwright 和 Chrome。"""

import argparse
import re
from math import cos, radians, sin
from urllib.parse import quote, urlencode, urljoin

from playwright.sync_api import Error, expect, sync_playwright


def touch(session, event, x=None, y=None):
    points = [] if x is None else [{"x": x, "y": y, "id": 1}]
    session.send("Input.dispatchTouchEvent", {"type": event, "touchPoints": points})


def check(base):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        context = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        catalog = context.request.get(urljoin(base, "data.json"))
        assert catalog.ok, f"作品目录读取失败（{catalog.status}）"
        letters = sorted(catalog.json(), key=lambda row: row["date"], reverse=True)
        newest, previous, earlier = letters[:3]
        query = urlencode({"date": newest["date"], "day": newest["date"]})
        url = urljoin(base, "gallery.html") + "?" + query
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url, wait_until="domcontentloaded")
        art = page.locator("#detail-image")
        media = page.locator(".detail-media")
        expect(art).to_have_attribute("data-date", newest["date"])
        page.wait_for_function("document.getElementById('detail-image').naturalWidth > 0")

        # 手指保持按住时画就应移动。浏览器取消手势后，原来的画应回到原位。
        session = context.new_cdp_session(page)
        rect = media.bounding_box()
        x, y = rect["x"] + rect["width"] * .25, rect["y"] + rect["height"] * .5
        touch(session, "touchStart", x, y)
        touch(session, "touchMove", x + 16, y)
        touch(session, "touchMove", x + 80, y)
        page.wait_for_function("""() => {
            const transform = getComputedStyle(document.querySelector('.detail-media')).transform;
            return transform !== 'none' && new DOMMatrix(transform).m41 > 55;
        }""")
        touch(session, "touchCancel")
        expect(media).to_have_css("transform", "none")
        expect(art).to_have_attribute("data-date", newest["date"])

        # 末尾这次滑动也要有回应，画和日期都保留。
        touch(session, "touchStart", x + 90, y)
        touch(session, "touchMove", x + 70, y)
        touch(session, "touchMove", x, y)
        touch(session, "touchEnd")
        expect(page.locator("#detail-hint")).to_have_text("已经是最新一封")
        expect(art).to_have_attribute("data-date", newest["date"])

        # 往下拉一点再放开，画回到原处；拉得够远就收起，不留影子和空位。
        rect = media.bounding_box()
        cx, cy = rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2
        for reach, stays in [(50, True), (260, False)]:
            touch(session, "touchStart", cx, cy)
            for step in range(1, 9):
                touch(session, "touchMove", cx, cy + reach * step / 8)
            page.wait_for_timeout(120)
            touch(session, "touchEnd")
            if stays:
                expect(media).to_have_css("transform", "none")
                expect(page.locator("#detail-modal")).to_be_visible()
            else:
                expect(page.locator("#detail-modal")).to_be_hidden()
        page.locator("#today-hero-art").click()
        expect(art).to_have_attribute("data-date", newest["date"])

        # 截住第一张原图，等第二次翻页完成后才放行。先到的操作不能覆盖最后的选择。
        pending = []
        path = urljoin(base, "images/" + quote(previous["filename"]))
        page.route(path, lambda route: pending.append(route))
        with page.expect_request(path):
            page.keyboard.press("ArrowLeft")
        notice = page.locator("#detail-loading")
        expect(notice).to_be_visible()
        _, month, day = map(int, previous["date"].split("-"))
        expect(notice).to_contain_text(f"{month}月{day}日")
        # 原图没到，小图先把这一封换上来，不让她对着旧画等。
        expect(art).to_have_attribute("data-date", previous["date"])
        page.keyboard.press("ArrowLeft")
        expect(art).to_have_attribute("data-date", earlier["date"])
        try:
            pending[0].continue_()
        except Error:
            pass  # 翻走以后页面已经放弃这次下载
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        expect(art).to_have_attribute("data-date", earlier["date"])
        expect(notice).to_be_hidden()
        page.unroute(path)
        page.keyboard.press("Escape")
        expect(page.locator("#detail-modal")).to_be_hidden()

        # 手机横屏也没有底部胶卷，旋转到宽屏才需要创建。
        page.set_viewport_size({"width": 844, "height": 390})
        page.goto(url, wait_until="domcontentloaded")
        expect(art).to_have_attribute("data-date", newest["date"])
        expect(page.locator(".timeline-thumb")).to_have_count(0)
        page.set_viewport_size({"width": 1200, "height": 800})
        expect(page.locator(".timeline-thumb.selected")).to_have_attribute("data-date", newest["date"])

        page.keyboard.press("Escape")
        expect(page.locator("#detail-modal")).to_be_hidden()
        # 点击和两次翻页发生在同一帧，不能被尚未开始的页面转场吞掉。
        page.evaluate("""() => {
            document.querySelector('#today-hero-open').click();
            for (let i = 0; i < 2; i++) document.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowLeft'}));
        }""")
        expect(art).to_have_attribute("data-date", earlier["date"])
        page.keyboard.press("Escape")
        expect(page.locator("#detail-modal")).to_be_hidden()

        # 翻月时，月份的字数和周数不能改变按钮的位置。
        page.locator('a[data-view="calendar"]:visible').click()
        prev = page.locator("#cal-prev")
        expect(prev).to_be_visible()
        page.evaluate("document.fonts.ready")
        for width, height in [(1200, 800), (390, 844)]:
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
            start = prev.bounding_box()
            for _ in range(12):
                if prev.is_disabled():
                    break
                prev.click()
                rect = prev.bounding_box()
                assert all(abs(rect[k] - start[k]) < 1 for k in start), (start, rect)
            for _ in range(12):
                if page.locator("#cal-next").is_disabled():
                    break
                page.locator("#cal-next").click()

        # 旧月、旧页和远处的画都退干净，不在页面里留影子。
        page.locator('a[data-view="corridor"]:visible').click()
        for month in (5, 1, 8, 0):
            page.locator(".month-chip").nth(month).click()
        expect(page.locator(".lm-leaving, .is-leaving")).to_have_count(0)

        # 减少动态效果时，滑块仍可直接定位到长廊两端。
        page.emulate_media(reduced_motion="reduce", color_scheme="dark")
        page.locator('a[data-view="corridor"]:visible').click()
        slider = page.locator("#corridor-range")
        expect(slider).to_have_attribute("aria-valuetext", newest["date"])
        slider.press("End")
        expect(slider).to_have_attribute("aria-valuetext", letters[-1]["date"])
        slider.press("Home")
        expect(slider).to_have_attribute("aria-valuetext", newest["date"])
        page.emulate_media(reduced_motion="no-preference")

        # 首页按住月轮拖，光圈连着手指走；松手落在整格上。
        page.goto(base + "?" + urlencode({"date": newest["date"]}), wait_until="domcontentloaded")
        expect(page.locator("#home-moon")).to_have_attribute("data-date", newest["date"])
        disc = page.locator("#home-disc").bounding_box()
        ox, oy, reach = disc["x"] + disc["width"] / 2, disc["y"] + disc["height"] / 2, disc["width"] * .38
        touch(session, "touchStart", ox, oy - reach)
        for degrees in range(4, 66, 4):
            touch(session, "touchMove", ox - reach * sin(radians(degrees)), oy - reach * cos(radians(degrees)))
        angle = "() => parseFloat(document.getElementById('home-ring').style.getPropertyValue('--dial-angle'))"
        page.wait_for_function(f"Math.abs(({angle})() + 64) < 1", timeout=1000)  # 触摸在下一帧才生效
        touch(session, "touchEnd")
        assert page.evaluate(angle) == -60, page.evaluate(angle)

        # 手机上的月相尺一打开就停在当天。
        page.goto(base + "gallery.html?" + urlencode({"date": newest["date"]}), wait_until="domcontentloaded")
        today = page.locator(f'.ruler-day[data-date="{newest["date"]}"]')
        expect(today).to_be_visible()
        page.wait_for_function('''(date) => {
            const box = document.querySelector(`.ruler-day[data-date="${date}"]`).getBoundingClientRect();
            return box.left > 24 && box.right < innerWidth - 24;
        }''', arg=newest["date"])

        # 动效脚本偶尔断网时，首页和画廊仍应能阅读。
        page.route("**/js/motion.js*", lambda route: route.abort())
        page.goto(base + "?" + urlencode({"date": newest["date"]}), wait_until="domcontentloaded")
        moon = page.locator("#home-moon")
        expect(moon).to_have_attribute("data-date", newest["date"])
        moon.click()
        page.locator("#today-hero-art").click()
        expect(art).to_have_attribute("data-date", newest["date"])
        page.unroute("**/js/motion.js*")

        # 目录还没到就切走再切回来，长廊到齐后仍点得动。
        held = []
        page.route("**/data.json*", lambda route: held.append(route))
        page.goto(base + "gallery.html?slow#corridor", wait_until="domcontentloaded")
        for view in ("calendar", "corridor"):
            page.locator(f'a[data-view="{view}"]:visible').click()
        for route in held:
            route.continue_()
        page.unroute("**/data.json*")
        page.locator(".cor-item").first.click()
        expect(page.locator("#detail-modal")).to_have_class(re.compile(r"\bopen\b"))

        # 桌面普通屏：滚轮停得下来，接着横滚不被拽回；连点翻页时按钮留在鼠标下面。
        desk = browser.new_page(viewport={"width": 1440, "height": 900})
        desk.on("pageerror", lambda error: errors.append(str(error)))
        desk.goto(base + "gallery.html#corridor", wait_until="domcontentloaded")
        expect(desk.locator(".cor-img.is-loaded").first).to_be_visible()
        desk.mouse.move(700, 400)
        desk.mouse.wheel(0, 120)
        desk.wait_for_function("document.getElementById('corridor-scroll').scrollLeft >= 119")
        desk.mouse.wheel(300, 0)
        desk.wait_for_function("document.getElementById('corridor-scroll').scrollLeft >= 415", timeout=3000)
        desk.locator('a[data-view="today"]:visible').click()
        desk.locator("#today-hero-art").click()
        back = desk.locator("#detail-prev")
        expect(desk.locator("#detail-modal")).to_have_class(re.compile(r"\bopen\b"))
        spots = set()
        back.hover()
        for item in letters[1:7]:
            desk.mouse.down()
            desk.mouse.up()
            expect(desk.locator("#detail-image")).to_have_attribute("data-date", item["date"])
            desk.wait_for_function("!document.querySelector('.detail-side').getAnimations().length")
            spots.add(round(back.bounding_box()["x"]))
        assert len(spots) <= 2, spots  # 竖画换到第一幅横画时最多挪一次

        # 长廊一路猛滑到底再甩回来，眼前的画框里始终有画的位置。
        desk.goto(base + "gallery.html?fling#corridor", wait_until="domcontentloaded")
        expect(desk.locator(".cor-img.is-loaded").first).to_be_visible()
        bare = desk.evaluate('''async () => {
            const row = document.getElementById("corridor-scroll"), end = row.scrollWidth - innerWidth;
            const cards = [...row.querySelectorAll(".cor-item")];
            let bare = 0;
            for (let step = 0; step <= 60; step++) {
                row.scrollLeft = end * (step < 30 ? step / 30 : 2 - step / 30);
                await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
                bare += cards.some((card) => {
                    const box = card.getBoundingClientRect();
                    return box.right > 0 && box.left < innerWidth && !card.querySelector("img");
                });
            }
            return bare;
        }''')
        assert bare == 0, bare

        # 首页季节标的花跟着季节换；鼠标停在粉色的星上说出那一天，点一下拆开那封信。
        flowers = set()
        for season in ("spring", "summer", "autumn", "winter"):
            desk.evaluate("(season) => localStorage.setItem('love-minnie-theme-v3', season)", season)
            desk.goto(base, wait_until="domcontentloaded")
            expect(desk.locator("#home-moon")).to_have_attribute("data-date", re.compile("."))
            flowers.add(desk.locator(".home-season svg").inner_html())
        assert len(flowers) == 4, len(flowers)
        disc = desk.locator("#home-disc").bounding_box()
        ox, oy, reach = disc["x"] + disc["width"] / 2, disc["y"] + disc["height"] / 2, disc["width"] * .3
        # 月轮外沿仍是转月轮，不会误点开最里圈的信。
        desk.mouse.click(ox - disc["width"] * .28, oy)
        expect(desk.locator("#home-moon")).not_to_have_attribute("data-date", newest["date"])
        star = desk.locator(".on-letter .home-star.is-on")
        for degrees in range(0, 360, 5):
            desk.mouse.move(ox + reach * cos(radians(degrees)), oy + reach * sin(radians(degrees)))
            desk.wait_for_timeout(40)
            if star.count():
                break
        day = star.locator(".home-star-day .num").first.inner_text().replace(".", "-")
        assert day in {item["date"] for item in letters}, day
        desk.mouse.down()
        desk.mouse.up()
        desk.wait_for_url("**/gallery.html?*day=" + day + "*")
        expect(desk.locator("#detail-image")).to_have_attribute("data-date", day)

        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:5177/")
    check(parser.parse_args().url.rstrip("/") + "/")
    print("通过：手机跟手、取消回位、下拉收起、边界提示、慢图连续翻页、横竖屏胶卷、翻月定位、旧内容退场、月轮跟手、减少动态效果、动效断网后拆信、目录迟到、长廊猛滑、认星、季节图标、月相尺、滚轮停稳、连点翻页。")
