"""Optional end-to-end checks. Requires Playwright with Chromium."""
import sys
import json
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import review
from ui_text import MATCH, SITE, RULES


def exercise(page, address):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(4000)
    page.goto(address)
    page.wait_for_selector(".seat")
    def click(action):
        page.locator(f'[data-do="{action}"]').first.click()
    def snapshot(tag):
        page.screenshot(path=ROOT / "build" / (tag+".png"), full_page=True)
    snapshot("desktop")
    click("notes")
    page.fill("#memo","Save these cards for the last trick?")
    click("saveNote")
    legacy_players=[MATCH["policies"][p] for p in ("ai","base","ai","base")]
    key=json.dumps(["double-up-notes",42,review.model_id(),legacy_players],ensure_ascii=False,separators=(",",":"))
    assert page.evaluate("key=>localStorage.getItem(key)",key)
    click("prev")
    click("notes")
    click("visitNote")
    assert "marked" in page.locator('[data-do="notes"]').get_attribute("class")
    page.goto(address+"#seed=42&game=5&trick=16&play=1")
    page.locator("#gameLabel", has_text=MATCH['table']['game'].format(game=5)).wait_for()
    page.locator("#progress", has_text="16 / 16").wait_for()
    page.reload()
    page.locator("#gameLabel", has_text=MATCH['table']['game'].format(game=5)).wait_for()
    page.locator('[data-do="branch"][data-i="3"]').click()
    page.locator("#fork", has_text="275").wait_for()
    snapshot("highlight")
    click("discard")
    page.goto(address)
    page.wait_for_selector(".seat")
    for width, height, tag in ((1280,720,"laptop"),(390,844,"phone")):
        page.set_viewport_size({"width": width, "height": height})
        snapshot(tag)
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.set_viewport_size({"width": 1440, "height": 900})
    click("start")
    click("next")
    click("end")
    snapshot("score")
    click("gameNext")
    click("gamePrev")
    click("trickNext")
    page.select_option("#perspective", "1")
    assert page.locator(".seat.closed").count() == 3
    snapshot("seat")
    page.select_option("#perspective", "-1")
    click("custom")
    snapshot("custom")
    click("pick")
    click("submit")
    page.wait_for_selector("#fork:not([hidden])")
    snapshot("comparison")
    click("discard")
    click("branch")
    page.wait_for_selector("#fork:not([hidden])")
    click("original")
    click("alternate")
    click("discard")
    click("games")
    snapshot("matches")
    click("close")
    click("new")
    page.select_option("select[name=b]", "random")
    page.fill("input[name=seed]", "123456")
    page.locator("#newMatch button[type=submit]").click()
    page.locator("#source", has_text="123456").wait_for()
    click("notes")
    page.fill("#memo","Keep this play")
    click("saveNote")
    with page.expect_download() as download:
        click("export")
    file = ROOT / "build" / "test-export.json"
    download.value.save_as(file)
    page.goto((ROOT / "web" / "index.html").as_uri())
    page.wait_for_selector(".seat")
    assert "42" in page.locator("#source").inner_text()
    click("play")
    page.locator("#openRules").click()
    assert page.locator('[data-do="play"] .i-play').is_visible()
    page.locator('#rulebook nav button',has_text=RULES['chapters'][-1]['label']).click()
    assert page.locator('#rulebook article').evaluate("node=>node.scrollTop>0")
    page.get_by_role("button", name=SITE['rules']['close']).click()
    legacy=json.loads(file.read_text(encoding='utf8'))
    assert legacy["players"]==["ai","random","ai","random"]
    legacy["players"]=[MATCH["policies"][p] for p in legacy["players"]]
    file.write_text(json.dumps(legacy),encoding="utf8")
    page.set_input_files("#file", file)
    page.locator("#source", has_text="123456").wait_for()
    assert page.locator(".try").count() == 0
    click("notes")
    assert page.locator("#memo").input_value() == "Keep this play"
    assert not errors, errors


if __name__ == "__main__":
    with review.ThreadingHTTPServer(("127.0.0.1",0),review.Handler) as server:
        worker=threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch()
                exercise(browser.new_page(viewport={"width":1440,"height":900}),
                         f"http://127.0.0.1:{server.server_port}/")
                browser.close()
        finally:
            server.shutdown()
    print("Browser checks passed")
