"""Run the actual record page with a local engine and a clean browser profile."""
import json
from pathlib import Path
import sys
import threading
from unittest.mock import patch
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import review
from ui_text import RECORD, SITE


def check_navigation(page,current):
    nav=page.locator('header nav.modeNav')
    current=SITE['shell'][current]
    assert nav.locator('[aria-current="page"]').inner_text()==current
    assert nav.locator('a').inner_text()==(SITE['shell']['Record Game'] if current==SITE['shell']['AI Matches'] else SITE['shell']['AI Matches'])
    ai=nav.get_by_text(SITE['shell']['AI Matches'],exact=True)
    manual=nav.get_by_text(SITE['shell']['Record Game'],exact=True)
    rules=nav.locator('button#openRules')
    assert rules.inner_text().strip() ==SITE['shell']['Rules']
    boxes=[item.bounding_box() for item in (ai,manual,rules)]
    assert all(boxes),boxes
    assert boxes[0]['x']<page.viewport_size['width']/2 and boxes[0]['y']<100,boxes
    assert all(a['x']+a['width']<=b['x'] for a,b in zip(boxes,boxes[1:])),boxes
    assert boxes[-1]['x']+boxes[-1]['width']<=page.viewport_size['width'],boxes


def check_rulebook(page):
    page.locator('nav.modeNav #openRules').click()
    book=page.locator('dialog#rulebook')
    assert book.locator('article section').count()==7
    book.screenshot(path=ROOT/'build'/f"rules-{page.viewport_size['width']}.png")
    if book.locator('select').is_visible():
        book.locator('select').select_option('6')
        assert book.locator('article').evaluate('node=>node.scrollTop>0')
        book.locator('select').select_option('0')
    book.locator('[data-topic]').nth(2).click()
    assert book.locator('article').evaluate('node=>node.scrollTop>0')
    search=book.locator('input[type=search]')
    term=SITE['rules']['shortcut'][4]['topic']
    search.fill(term)
    book.locator('mark:visible',has_text=term).first.wait_for()
    search.press('Enter')
    assert book.locator('[role="status"]').inner_text().startswith('2 /')
    book.screenshot(path=ROOT/'build'/f"search-{page.viewport_size['width']}.png")
    assert book.evaluate("el=>el.scrollWidth<=el.clientWidth")
    page.keyboard.press('Escape')
    book.wait_for(state='hidden')


def run(browser,address):
    page=browser.new_page(viewport={"width":1440,"height":900})
    page.set_default_timeout(6000)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    def button(name,idx=None):
        return page.locator('[data-do="'+name+'"]'+('' if idx is None else f'[data-i="{idx}"]')).first
    def click(name,idx=None):
        button(name,idx).click()
    def shot(name):
        page.screenshot(path=ROOT/'build'/(name+'.png'),full_page=True)
    def width(w,h):
        page.set_viewport_size({"width":w,"height":h})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    def fits(name):
        rect=button(name).bounding_box()
        assert rect['height']+rect['y']<=page.viewport_size['height'],(name,rect,page.viewport_size)
    page.goto(address)
    page.locator('.seat').first.wait_for()
    check_navigation(page,'AI Matches')
    click('next')
    position=page.locator('#cursor').input_value()
    width(390,844)
    check_navigation(page,'AI Matches')
    check_rulebook(page)
    assert page.locator('#cursor').input_value()==position
    page.locator('nav.modeNav a').click()
    button('level',7).wait_for()
    check_navigation(page,'Record Game')
    width(1440,900)
    check_navigation(page,'Record Game')
    page.locator('nav.modeNav a').click()
    page.locator('.seat').first.wait_for()
    check_navigation(page,'AI Matches')
    page.locator('nav.modeNav a').click()
    click('level',7)
    click('trump',-1)
    click('dealer',3)
    click('add',53)
    click('add',53)
    assert page.locator('.hand .tile').count()==2
    click('clearHand')
    shot('manual-empty')
    click('level',3)
    click('trump',3)
    click('sample')
    assert page.locator('.hand .tile').count()==25
    shot('manual-setup')
    width(1280,720)
    fits('start')
    width(390,844)
    shot('manual-phone')
    width(1440,900)
    click('start')
    button('public',25).wait_for()
    click('public',25)
    click('play')
    button('hand',23).wait_for()
    assert page.locator('.hand .tile').count()==25
    # We hold hearts. Trying to discard a spade must show the local-language error.
    click('hand',12)
    click('play')
    invalid = 'Illegal play. Follow suit and match tractors and pairs when possible.'
    page.locator('#error',has_text=SITE['errors'][invalid]).wait_for()
    click('clear')
    click('hand',23)
    check_rulebook(page)
    assert page.locator('.hand .tile.selected[data-i="23"]').count()==1
    assert button('play').is_enabled()
    click('play')
    page.locator('.grade').wait_for()
    assert page.locator('.hand .tile').count()==24
    assert page.locator('.tag').count()==4
    assert page.locator('#report').inner_text().find('192')>=0
    shot('manual-live')
    fits('play')
    width(1280,720)
    fits('play')
    shot('manual-laptop')
    width(390,844)
    shot('manual-live-phone')
    width(1440,900)
    click('undo')
    button('hand',23).wait_for()
    click('redo')
    page.locator('.grade').wait_for()
    click('public',18)
    click('public',24)
    assert 'K' in page.locator('.selection').inner_text()
    click('play')
    button('jump',3).wait_for()
    click('public',18)
    click('play')
    button('jump',4).wait_for()
    shot('manual-trick')
    page.reload()
    button('jump',4).wait_for()
    click('jump',2)
    click('edit')
    click('clear')
    click('hand',25)
    click('play')
    button('latest').wait_for()
    click('latest')
    click('new')
    click('sample')
    page.locator('.prelude summary').click()
    page.locator('.prelude .pickup').click()
    for c in [53,53,52,13,13,22,22,18]:
        click('pChoose',c)
    click('pAccept')
    page.locator('#modalTitle',has_text=RECORD['auction']['buryKitty']).wait_for()
    for c in [53,53,52,13,13,22,22,18]:
        click('pChoose',c)
    click('pAccept')
    button('hideKitty').wait_for()
    shot('manual-kitty')
    click('start')
    page.locator('.grade').wait_for()
    assert RECORD['report']['burialScore'] in page.locator('#report').inner_text()
    click('library')
    assert page.locator('.libraryRow').count()>=2
    click('close')
    with page.expect_download() as dl:
        click('export')
    dest=ROOT/'build'/'manual-export.json'
    dl.value.save_as(dest)
    record=json.loads(dest.read_text(encoding='utf8'))
    assert 'hands' not in record and len(record['hand'])==25 and len(record['kitty'])==8
    original=json.loads((ROOT/'web'/'sample.js').read_text(encoding='utf8')[14:-2])['games'][0]
    moves=[dict(seat=p['seat'],cards=p['cards'],penalty=p['penalty'],
                attempt=p['attempt'] if p['penalty'] else [])
           for t in original['tricks'] for p in t['plays']]
    record.update(levels=original['levels'],trump=original['trump'],hand=original['hands'][0],
                  owner=original['owner'],dealer=original['dealer'],kitty=[],prelude=[],moves=moves)
    dest.write_text(json.dumps(record),encoding='utf8')
    page.set_input_files('#sourceFile',dest)
    page.locator('.finalScore').wait_for()
    assert str(original['score']) in page.locator('.finalScore').inner_text()
    page.locator('.note button[data-do="jump"]').wait_for()
    assert page.locator('.trend button').count()==len(original['tricks'])
    shot('manual-end')
    page.locator('.note button[data-do="jump"]').click()
    button('latest').wait_for()
    assert page.locator('.moveRow.focus .who').inner_text()==RECORD['seats']['self']
    assert page.locator('.finalScore').count()==0
    assert page.locator('.moveRow',has_text=RECORD['history']['hidden']).count()>0
    click('latest')
    page.locator('.finalScore').wait_for()
    assert not errors,errors
    print("Manual record UI passed")


if __name__=='__main__':
    with review.ReviewServer(('127.0.0.1',0),review.Handler) as server:
        worker=threading.Thread(target=server.serve_forever,daemon=True)
        worker.start()
        try:
            with patch.object(review.webbrowser,'open') as opened:
                review.serve(server.server_port,True)
                opened.assert_called_once_with(f'http://127.0.0.1:{server.server_port}/')
            with sync_playwright() as pw:
                browser=pw.chromium.launch()
                run(browser,f'http://127.0.0.1:{server.server_port}/')
                browser.close()
        finally:
            server.shutdown()
