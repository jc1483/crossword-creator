# Two colour sets + typing letters: the colour bar switches between background and texture colours with the texture choice; edited
# colours in each set are fitted (lightened / darkened), saved and restored after a reload; letters typed into the grid change the
# answers (clue list, info line, answer key), survive a reload, and Undo takes them back; textured squares get the white halo; axe clean.
import asyncio, pathlib, tempfile
from playwright.async_api import async_playwright
READY = "document.getElementById('run') && !document.getElementById('run').disabled"
GRID = open(__import__('pathlib').Path(__file__).resolve().parents[2].as_posix() + '/examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt').read()
AXE = "async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']})).violations.map(v => v.id + ':' + v.nodes.length + ' ' + v.nodes[0].target)"
SW = "(i) => document.querySelector(`.swin[data-i=\"${i}\"]`).value"
SET = "([i, v]) => { const x = document.querySelector(`.swin[data-i=\"${i}\"]`); x.value = v; x.dispatchEvent(new Event('change', {bubbles: true})); }"
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', args=['--no-sandbox'], viewport={'width': 1300, 'height': 1100})
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri()); await pg.wait_for_function(READY, timeout=90000)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        await pg.fill('#pz-pastebox', GRID); await pg.click('#pz-usepaste'); await pg.wait_for_timeout(800)
        leg = lambda: pg.inner_text('#shade-col-legend')
        print('start:', await leg(), await pg.evaluate(SW, 0))
        await pg.check('input[name=shtex][value=solid]'); print('solid:', await leg(), await pg.evaluate(SW, 0))
        await pg.check('input[name=shtex][value=hexes]'); print('hexes:', await leg(), await pg.evaluate(SW, 0))
        await pg.check('input[name=shtex][value=clear]'); print('eraser keeps:', await leg())
        # edit a texture preset (too light -> darkened) and a background preset (too dark -> lightened)
        await pg.check('input[name=shtex][value=stripes]'); await pg.evaluate(SET, [1, '#80ff80']); print('texture Green set #80ff80 ->', await pg.evaluate(SW, 1), '|', await pg.inner_text('#shadeinfo'))
        await pg.check('input[name=shtex][value=solid]'); await pg.evaluate(SET, [3, '#402000']); print('background Orange set #402000 ->', await pg.evaluate(SW, 3), '|', (await pg.inner_text('#shadeinfo'))[:90])
        await pg.check('input[name=shtex][value=stripes]'); print('texture set again:', await pg.evaluate(SW, 1), await pg.evaluate(SW, 3))
        # paint: solid orange then green stripes on square 0 -> halo class
        await pg.check('input[name=shtex][value=solid]'); await pg.check('input[name=shcol][value=p3]'); await pg.locator('#shadegrid [data-k="0"]').click()
        await pg.check('input[name=shtex][value=stripes]'); await pg.check('input[name=shcol][value=p1]'); await pg.locator('#shadegrid [data-k="0"]').click()
        print('square 0 class:', await pg.locator('#shadegrid [data-k="0"]').get_attribute('class'), '|', await pg.inner_text('#shadeinfo'))
        # typing: select mode, click row 1 col 1 (BASED... first across), type X -> XASED
        await pg.check('input[name=shmode][value=type]'); await pg.locator('#shadegrid [data-k="1"]').click()
        shaded_before = await pg.evaluate("document.querySelectorAll('#shadegrid [data-k][style]').length")
        await pg.keyboard.type('XY'); await pg.wait_for_timeout(300)
        print('select mode painted nothing:', shaded_before == await pg.evaluate("document.querySelectorAll('#shadegrid [data-k][style]').length"))
        print('typed:', await pg.inner_text('#shadeinfo')); print('info:', (await pg.inner_text('#puzzleinfo'))[-140:])
        first = await pg.evaluate("document.querySelector('#clues-a .clue code').textContent"); print('1 across now', first, '| edited marks', await pg.evaluate("document.querySelectorAll('#shadegrid .ed').length"))
        await pg.wait_for_timeout(2500); await pg.reload(); await pg.wait_for_function(READY, timeout=90000); await pg.wait_for_timeout(1500)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        print('after reload: 1 across', await pg.evaluate("document.querySelector('#clues-a .clue code').textContent"), '| texture Green', await pg.evaluate(SW, 1),
              '| square 0 class', await pg.locator('#shadegrid [data-k="0"]').get_attribute('class'))
        await pg.check('input[name=shtex][value=solid]'); print('background Orange after reload:', await pg.evaluate(SW, 3))
        html = await pg.evaluate("(() => { const orig = window.Blob; let got = null; window.Blob = function(parts, o) { got = parts; return new orig(parts, o); }; document.getElementById('ex-key').click(); window.Blob = orig; return got ? new TextDecoder().decode(got[0]) : null; })()")
        print('answer key has XY:', bool(html) and '<i>BXYED</i>' in html, '| halo class in printable:', bool(html) and 'class="tx"' in html)
        # keyboard: focus grid, type a letter in shade mode too, then undo with Ctrl+Z
        await pg.locator('#shadegrid').focus(); await pg.keyboard.press('ArrowRight'); await pg.keyboard.type('Q'); await pg.wait_for_timeout(200)
        print('typed in shade mode:', await pg.inner_text('#shadeinfo'))
        await pg.keyboard.press('Control+z'); await pg.wait_for_timeout(300); print('after undo:', await pg.inner_text('#shadeinfo'))
        await pg.screenshot(path='/tmp/b15.png')
        await pg.add_script_tag(path='/tmp/node_modules/axe-core/axe.min.js')
        for theme in ('light', 'dark'):
            await pg.evaluate(f"document.documentElement.dataset.theme = '{theme}'"); print('axe', theme, await pg.evaluate(AXE))
        print('errors:', errs); await ctx.close()
asyncio.run(main())
