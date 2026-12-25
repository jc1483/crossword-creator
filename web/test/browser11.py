# Paste a filled grid in the Finished puzzle panel: fresh page (no run), bad paste message, paste the #5305 example file
# (comment lines included), clues + shading work, the session reload keeps the pasted grid, clue and shading,
# printable page has the pasted answers, "Stop using" goes back, axe clean in light and dark.
import asyncio, pathlib, json, tempfile
from playwright.async_api import async_playwright
READY = "document.getElementById('run') && !document.getElementById('run').disabled"
GRID = open(__import__('pathlib').Path(__file__).resolve().parents[2].as_posix() + '/examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt').read()
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', args=['--no-sandbox'], viewport={'width': 1300, 'height': 1000})
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri())
        await pg.wait_for_function(READY, timeout=90000)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        print('fresh:', await pg.inner_text('#puzzleinfo'), '| work hidden', await pg.evaluate("document.getElementById('pz-work').hidden"), '| paste open', await pg.evaluate("document.getElementById('pz-paste-d').open"))
        await pg.fill('#pz-pastebox', 'ABC\nD_F\nGHI'); await pg.click('#pz-usepaste'); print('bad paste:', await pg.inner_text('#pz-pasteinfo'))
        await pg.fill('#pz-pastebox', GRID); await pg.click('#pz-usepaste'); await pg.wait_for_timeout(800)
        print('pasted:', await pg.inner_text('#pz-pasteinfo'), '|', await pg.inner_text('#puzzleinfo'))
        n = await pg.evaluate("document.querySelectorAll('#clues-a .clue').length + document.querySelectorAll('#clues-d .clue').length"); print('clue rows', n)
        first = await pg.evaluate("document.querySelector('#clues-a .clue code').textContent"); print('1 across', first)
        await pg.fill('#clues-a .clue input', 'Founded (on)')
        await pg.check('input[name=shtex][value=hexes]'); await pg.locator('#shadegrid [data-k="0"]').click()
        await pg.wait_for_timeout(2500)   # clue + shading saves are debounced
        await pg.reload(); await pg.wait_for_function(READY, timeout=90000); await pg.wait_for_timeout(1500)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        print('after reload:', (await pg.inner_text('#puzzleinfo'))[:60], '| clue', await pg.evaluate("document.querySelector('#clues-a .clue input').value"),
              '| shaded', await pg.evaluate("document.querySelectorAll('#shadegrid [data-k][style]').length"))
        html = await pg.evaluate("(() => { const orig = window.Blob; let got = null; window.Blob = function(parts, o) { got = parts; return new orig(parts, o); }; document.getElementById('ex-key').click(); window.Blob = orig; return got ? new TextDecoder().decode(got[0]) : null; })()")
        print('answer key has SNORT clue row:', bool(html) and 'SNORT' in html, '| clue text', bool(html) and 'Founded (on)' in html, '| textures', html.count('data:image/svg+xml') if html else 0)
        await pg.add_script_tag(path='/tmp/node_modules/axe-core/axe.min.js')
        for theme in ('light', 'dark'):
            await pg.evaluate(f"document.documentElement.dataset.theme = '{theme}'")
            v = await pg.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']})).violations.map(v => v.id + ':' + v.nodes.length)")
            print('axe', theme, v)
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.click('#pz-unpaste'); await pg.wait_for_timeout(800)
        print('after stop:', await pg.inner_text('#puzzleinfo'), '| work hidden', await pg.evaluate("document.getElementById('pz-work').hidden"))
        print('errors:', errs)
        await ctx.close()
asyncio.run(main())
