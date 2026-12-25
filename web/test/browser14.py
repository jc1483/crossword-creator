# Clue suggestions + top-third texture + kept preset names: paste the #5305 grid; suggestions load; comboboxes have ARIA state;
# keyboard (Down, Down, Enter) and mouse (▾ + click) pick a suggestion; Escape closes; typing your own clue works; "Fill empty clues"
# fills only empty ones and Undo clears only untouched ones; a changed preset keeps its name; top-third texture in the grid and the
# printable page; axe clean (light, dark, list open); no page errors.
import asyncio, pathlib, tempfile
from playwright.async_api import async_playwright
READY = "document.getElementById('run') && !document.getElementById('run').disabled"
GRID = open(__import__('pathlib').Path(__file__).resolve().parents[2].as_posix() + '/examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt').read()
AXE = "async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']})).violations.map(v => v.id + ':' + v.nodes.length + ' ' + v.nodes[0].target)"
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', args=['--no-sandbox'], viewport={'width': 1300, 'height': 1000})
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri())
        await pg.wait_for_function(READY, timeout=90000)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        await pg.fill('#pz-pastebox', GRID); await pg.click('#pz-usepaste')
        await pg.wait_for_function("!document.getElementById('pz-autoclue').disabled", timeout=30000)
        print('info:', await pg.inner_text('#pz-autoinfo'))
        print('comboboxes', await pg.locator('#puzzle [role=combobox]').count(), '| plain', await pg.locator('#clues-a input:not([role]), #clues-d input:not([role])').count())
        cb = pg.locator('#puzzle [role=combobox]').first; cid = await cb.get_attribute('id'); w = await cb.get_attribute('data-w')
        await cb.focus(); await pg.keyboard.press('ArrowDown')
        print(cid, w, '| expanded', await cb.get_attribute('aria-expanded'), '| active', await cb.get_attribute('aria-activedescendant'), '| options', await pg.locator('#clue-pop [role=option]').all_inner_texts())
        await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter')
        print('picked 2nd by keyboard:', await cb.input_value(), '| closed', await cb.get_attribute('aria-expanded'))
        cb2 = pg.locator('#puzzle [role=combobox]').nth(1); id2 = await cb2.get_attribute('id')
        await pg.click(f'.cbtn[data-for="{id2}"]'); print('button opened:', await pg.is_visible('#clue-pop'))
        v = await pg.evaluate(AXE.replace("axe.run(document", "axe.run(document").replace('async () =>', 'async () =>')) if False else None
        await pg.add_script_tag(path='/tmp/node_modules/axe-core/axe.min.js')
        print('axe list open', await pg.evaluate(AXE))
        await pg.locator('#clue-pop li').first.click(); print('picked by mouse:', await cb2.input_value(), '| focus stays', await pg.evaluate(f"document.activeElement.id === '{id2}'"))
        cb3 = pg.locator('#puzzle [role=combobox]').nth(2); await cb3.focus(); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Escape')
        print('escape closes:', not await pg.is_visible('#clue-pop'))
        await cb3.fill('My own clue'); print('own clue kept:', await cb3.input_value())
        before = await pg.evaluate("[...document.querySelectorAll('#puzzle [role=combobox]')].filter(i => !i.value).length")
        await pg.click('#pz-autoclue'); await pg.wait_for_timeout(300)
        after = await pg.evaluate("[...document.querySelectorAll('#puzzle [role=combobox]')].filter(i => !i.value).length")
        print('fill empty: empty before', before, 'after', after, '| own clue unchanged', await pg.locator('#puzzle [role=combobox]').nth(2).input_value(), '| live', await pg.inner_text('#pz-live'))
        c4 = pg.locator('#puzzle [role=combobox]').nth(5); await c4.fill('Edited after autofill')
        await pg.click('#pz-autoundo'); await pg.wait_for_timeout(300)
        print('undo: empty', await pg.evaluate("[...document.querySelectorAll('#puzzle [role=combobox]')].filter(i => !i.value).length"),
              '| first two kept', await pg.locator('#puzzle [role=combobox]').nth(0).input_value() != '', await pg.locator('#puzzle [role=combobox]').nth(1).input_value() != '',
              '| edited kept', await pg.locator('#puzzle [role=combobox]').nth(5).input_value())
        # preset name kept after a colour change
        await pg.evaluate("(() => { const i = document.querySelector('.swin[data-i=\"2\"]'); i.value = '#d04040'; i.dispatchEvent(new Event('input', {bubbles: true})); i.dispatchEvent(new Event('change', {bubbles: true})); })()")
        print('preset label after change:', await pg.evaluate("document.querySelector('.swin[data-i=\"2\"]').closest('.pre').textContent.trim()"))
        # top-third texture
        await pg.check('input[name=shtex][value=topthird]'); await pg.check('input[name=shcol][value=p0]'); await pg.locator('#shadegrid [data-k="0"]').click()
        st = await pg.evaluate("document.querySelector('#shadegrid [data-k=\"0\"]').getAttribute('style')"); print('top third style:', 'linear-gradient' in (st or ''), (st or '')[:110])
        print('shade info:', await pg.inner_text('#shadeinfo'))
        html = await pg.evaluate("(() => { const orig = window.Blob; let got = null; window.Blob = function(parts, o) { got = parts; return new orig(parts, o); }; document.getElementById('ex-print').click(); window.Blob = orig; return got ? new TextDecoder().decode(got[0]) : null; })()")
        print('printable has top third:', bool(html) and '33.333%' in html)
        await pg.screenshot(path='/tmp/b14.png', clip={'x': 0, 'y': 0, 'width': 1300, 'height': 1000})
        for theme in ('light', 'dark'):
            await pg.evaluate(f"document.documentElement.dataset.theme = '{theme}'")
            print('axe', theme, await pg.evaluate(AXE))
        print('errors:', errs)
        await ctx.close()
asyncio.run(main())
