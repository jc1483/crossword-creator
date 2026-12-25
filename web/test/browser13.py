# Editable preset colours + undo: paste the #5305 grid, paint, change the Blue preset (painted squares follow, label becomes
# "Colour 1"), undo restores preset + squares, undo a drag stroke as one step, Ctrl+Z, clear all + undo, reset colours,
# presets persist across a reload, axe clean.
import asyncio, pathlib, tempfile
from playwright.async_api import async_playwright
READY = "document.getElementById('run') && !document.getElementById('run').disabled"
GRID = open(__import__('pathlib').Path(__file__).resolve().parents[2].as_posix() + '/examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt').read()
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', args=['--no-sandbox'], viewport={'width': 1300, 'height': 1000})
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri()); await pg.wait_for_function(READY, timeout=90000)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        await pg.fill('#pz-pastebox', GRID); await pg.click('#pz-usepaste'); await pg.wait_for_timeout(500)
        cell = lambda k: pg.locator(f'#shadegrid [data-k="{k}"]')
        styled = lambda: pg.evaluate("document.querySelectorAll('#shadegrid [data-k][style]').length")
        undo = lambda: pg.inner_text('#shade-undo')
        print('undo at start:', await undo(), await pg.is_disabled('#shade-undo'))
        await pg.check('input[name=shtex][value=solid]'); await pg.check('input[name=shcol][value=p0]'); await cell(0).click()
        await pg.check('input[name=shtex][value=stripes]'); await cell(1).click()
        print('after 2 clicks:', await styled(), 'squares,', await undo())
        # change the Blue texture colour to a custom pink (darkened automatically to keep 3:1 against the backgrounds)
        await pg.evaluate("(() => { const i = document.querySelector('.swin[data-i=\"0\"]'); i.value = '#ff66cc'; i.dispatchEvent(new Event('change', {bubbles: true})); })()")
        lab = await pg.evaluate("document.querySelector('input[name=shcol][value=p0]').parentElement.textContent")
        print('preset label now:', lab, '|', await pg.inner_text('#shadeinfo'))
        st0 = await cell(1).get_attribute('style'); print('square 2 (stripes) follows (pink as picked):', 'ff66cc' in (st0 or '') and '2c4efe' not in (st0 or ''), '|', await undo(), '| reset enabled', not await pg.is_disabled('#shade-resetcol'))
        await pg.click('#shade-undo')
        lab = await pg.evaluate("document.querySelector('input[name=shcol][value=p0]').parentElement.textContent")
        print('after undo:', lab, '| square 2 blue again:', '2c4efe' in (await cell(1).get_attribute('style') or ''), '|', await pg.inner_text('#shadeinfo'))
        # drag across 4 squares = one undo step
        await pg.check('input[name=shtex][value=hexes]')
        b1 = await cell(22).bounding_box(); b4 = await cell(25).bounding_box()
        await pg.mouse.move(b1['x'] + 5, b1['y'] + 5); await pg.mouse.down(); await pg.mouse.move(b4['x'] + 5, b4['y'] + 5, steps=8); await pg.mouse.up()
        n = await styled(); await pg.click('#shade-undo'); print('drag painted', n - 2, 'squares; one undo leaves', await styled())
        # Ctrl+Z in the grid
        await pg.focus('#shadegrid'); await pg.keyboard.press('Space'); n = await styled(); await pg.keyboard.press('Control+z'); print('Ctrl+Z:', n, '->', await styled())
        # clear all + undo
        await pg.click('#shade-clear'); n = await styled(); await pg.click('#shade-undo'); print('clear all:', n, '-> undo ->', await styled())
        # change Green, reload: preset kept
        await pg.evaluate("(() => { const i = document.querySelector('.swin[data-i=\"1\"]'); i.value = '#33aa99'; i.dispatchEvent(new Event('change', {bubbles: true})); })()")
        await pg.wait_for_timeout(2000); await pg.reload(); await pg.wait_for_function(READY, timeout=90000)
        print('after reload: preset 2 =', await pg.evaluate("document.querySelector('.swin[data-i=\"1\"]').value"), '| label', await pg.evaluate("document.querySelector('input[name=shcol][value=p1]').parentElement.textContent"), '| undo', await undo())
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        await pg.click('#shade-resetcol'); print('after reset:', await pg.evaluate("document.querySelector('.swin[data-i=\"1\"]').value"), '| reset disabled', await pg.is_disabled('#shade-resetcol'))
        await pg.add_script_tag(path='/tmp/node_modules/axe-core/axe.min.js')
        for theme in ('light', 'dark'):
            await pg.evaluate(f"document.documentElement.dataset.theme = '{theme}'")
            v = await pg.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']})).violations.map(v => v.id + ':' + v.nodes.length)")
            print('axe', theme, v)
        print('errors:', errs)
        await ctx.close()
asyncio.run(main())
