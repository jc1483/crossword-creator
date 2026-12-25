# Redesign checks (Phase 5): every screen at 390 px and 1440 px in light and dark mode has no sideways page scroll,
# shows its main action, and has no axe-core violations; keyboard: skip link, drawers (Escape restores values and
# focus), phone menu, Download menu, Results rows; reduced motion turns transitions off.
import asyncio, json
from pw import browser, open_app, check, finish, axe_path, ROOT
EXPORT = ROOT / 'archive/exports/user_run_20261223-1455.json'
SCREENS = ['theme', 'generate', 'results', 'puzzle', 'sessions']
MAIN = {'theme': '#addfam', 'generate': '#run', 'results': '#openpuzzle', 'puzzle': '#dlmenu > summary', 'sessions': '#newsess'}
AXE = open(axe_path()).read()
async def load_export(pg):
    j = json.loads(EXPORT.read_text())
    await pg.evaluate("rec => window.__xw.loadSession(rec)", {'id': 'rd', 'name': 'Redesign check', 'settings': j['settings'], 'engine': j['results'], 'savedAt': 0})
    await pg.wait_for_timeout(2000)
async def axe(pg):
    await pg.add_script_tag(content=AXE)
    r = await pg.evaluate("axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'] }).then(r => r.violations.map(v => v.id + ': ' + v.nodes.length))")
    return r
async def main():
    for W in (1440, 390):
        for theme in ('dark', 'light'):
            async with browser(width=W, height=900) as ctx:
                errs = []; pg = await open_app(ctx, errs)
                await pg.evaluate(f"document.documentElement.dataset.theme = '{theme}'")
                await load_export(pg)
                for s in SCREENS:
                    if W < 900:
                        await pg.click('#menubtn'); await pg.click(f'#navdlg a[data-screen="{s}"]')
                    else:
                        await pg.click(f'.side a[data-screen="{s}"]')
                    await pg.wait_for_timeout(400)
                    vis = await pg.evaluate(f"!document.getElementById('screen-{s}').hidden")
                    sw = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
                    box = await pg.locator(MAIN[s]).bounding_box()
                    inview = box is not None and box['y'] >= 0 and box['y'] + box['height'] <= 900 and box['x'] >= 0 and box['x'] + box['width'] <= W
                    v = await axe(pg)
                    check(vis and sw <= 0 and inview and not v, f'{W}px {theme} {s}: shown, no sideways scroll ({sw}), main action visible ({inview}), axe {v}')
                check(not errs, f'{W}px {theme}: no page errors {errs[:2]}')
    # keyboard and drawers (desktop and phone)
    async with browser(width=1440, height=900) as ctx:
        pg = await open_app(ctx)
        await pg.keyboard.press('Tab')
        check(await pg.evaluate("document.activeElement.classList.contains('skip')"), 'the first Tab reaches the skip link')
        await pg.keyboard.press('Enter')
        check(await pg.evaluate("document.activeElement.id === 'main' || document.getElementById('main').contains(document.activeElement)"), 'the skip link moves focus to the content')
        await pg.click('.side a[data-screen="generate"]')
        before = await pg.input_value('#fill')
        await pg.focus('[data-dialog="dlg-grid"]'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(300)
        check(await pg.evaluate("document.getElementById('dlg-grid').open && document.getElementById('dlg-grid').contains(document.activeElement)"), 'Change opens the Grid drawer with focus inside')
        await pg.fill('#fill', '70'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        check(await pg.evaluate("!document.getElementById('dlg-grid').open && document.activeElement.dataset.dialog === 'dlg-grid'"), 'Escape closes the drawer and returns focus to Change')
        check(await pg.input_value('#fill') == before, f'Escape puts the value back ({before} -> {await pg.input_value("#fill")})')
        await pg.focus('[data-dialog="dlg-grid"]'); await pg.keyboard.press('Enter'); await pg.fill('#fill', '72'); await pg.click('#dlg-grid [data-done]'); await pg.wait_for_timeout(300)
        check(await pg.input_value('#fill') == '72' and '72 % white' in await pg.inner_text('#sum-grid'), 'Done keeps the value and the row shows it')
        await pg.add_script_tag(content=AXE)
        await pg.focus('[data-dialog="dlg-fill"]'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(300)
        v = await pg.evaluate("axe.run(document.getElementById('dlg-fill'), { runOnly: ['wcag2a','wcag2aa','wcag22aa'] }).then(r => r.violations.map(v => v.id))")
        check(not v, f'the stage drawer has no axe violations {v}'); await pg.keyboard.press('Escape')
        await load_export(pg)
        await pg.click('.side a[data-screen="results"]'); await pg.focus('#rows tr[data-id]'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(500)
        check(await pg.evaluate("document.querySelector('#rows tr[aria-selected=true]') !== null"), 'Enter on a result row selects it')
        await pg.click('.side a[data-screen="puzzle"]'); await pg.focus('#dlmenu > summary'); await pg.keyboard.press('Enter')
        check(await pg.evaluate("document.getElementById('dlmenu').open"), 'the Download menu opens from the keyboard')
        await pg.keyboard.press('Escape')
        check(await pg.evaluate("!document.getElementById('dlmenu').open && document.activeElement.matches('#dlmenu > summary')"), 'Escape closes the Download menu and keeps focus on it')
        await pg.emulate_media(reduced_motion='reduce')
        check(await pg.evaluate("getComputedStyle(document.querySelector('.btn')).transitionDuration === '0s'"), 'reduced motion turns transitions off')
    async with browser(width=390, height=844) as ctx:
        pg = await open_app(ctx)
        await pg.focus('#menubtn'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(300)
        check(await pg.evaluate("document.getElementById('navdlg').open && document.getElementById('navdlg').contains(document.activeElement)"), 'the phone menu opens with focus on a screen link')
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        check(await pg.evaluate("!document.getElementById('navdlg').open && document.activeElement.id === 'menubtn'"), 'Escape closes the menu and focus returns to Menu')
        b = await pg.locator('#run').bounding_box()
        check(b and b['y'] > 700, f'on a phone the main action sits in the bottom bar (y={b and b["y"]:.0f})')
    finish()
asyncio.run(main())
