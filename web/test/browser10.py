# Shading squares in the Finished puzzle panel: load export 14:55 (has fills), paint with the mouse (click + drag) and the keyboard,
# erase, check the printable page and ipuz carry the shading, save + reload keeps it, axe clean in light and dark.
import asyncio, pathlib, json
from playwright.async_api import async_playwright
READY = "document.getElementById('run') && !document.getElementById('run').disabled"
EXPORT = __import__('pathlib').Path(__file__).resolve().parents[2].as_posix() + '/archive/exports/user_run_20261223-1455.json'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1300, 'height': 1000}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri())
        await pg.wait_for_function(READY, timeout=90000)
        j = json.load(open(EXPORT))
        await pg.evaluate("rec => __xw.loadSession(rec)", {'id': 'shadetest', 'name': 'Shade test', 'settings': j['settings'], 'engine': j['results'], 'savedAt': 0})
        await pg.wait_for_timeout(2500)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        await pg.wait_for_selector('#shadegrid [data-k]')
        n = await pg.evaluate("document.querySelectorAll('#shadegrid [data-k]').length"); print('shade grid squares', n)
        key = await pg.evaluate("(() => { const k = [...document.querySelectorAll('#shadegrid [data-k]:not(.b)')].map(d => +d.dataset.k); return k; })()")
        # mouse: click one square, drag across a row of three
        cell = lambda k: pg.locator(f'#shadegrid [data-k="{k}"]')
        await cell(key[0]).click()
        await pg.check('input[name=shtex][value=hexes]'); await pg.check('input[name=shcol][value=p1]')
        b1 = await cell(key[1]).bounding_box(); b3 = await cell(key[3]).bounding_box()
        await pg.mouse.move(b1['x'] + 5, b1['y'] + 5); await pg.mouse.down(); await pg.mouse.move(b3['x'] + 5, b3['y'] + 5, steps=8); await pg.mouse.up()
        # keyboard: squiggles, move down twice, Space; then Delete one square
        await pg.check('input[name=shtex][value=squiggles]'); await pg.check('input[name=shcol][value=p2]')
        await pg.focus('#shadegrid'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Space')
        print('announce:', await pg.inner_text('#shadeinfo'))
        await pg.check('input[name=shtex][value=solid]'); await pg.focus('#shadegrid'); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Space')
        await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Space'); await pg.keyboard.press('Delete')
        print('announce after delete:', await pg.inner_text('#shadeinfo'))
        sh = await pg.evaluate("(() => { const F = window.__xw && null; return null; })()")
        st = await pg.evaluate("(() => { const s = document.querySelectorAll('#shadegrid [data-k][style]'); return [...s].map(d => d.dataset.k + ':' + (d.getAttribute('style').includes('hex') || d.getAttribute('style').includes('%3Cpath%20d%3D%22M0%205.196') ? 'hex' : d.getAttribute('style').slice(0, 30))); })()")
        print('shaded squares:', len(st))
        await pg.locator('#puzzle').screenshot(path='/tmp/shade_panel.png')
        # exports: printable + ipuz built from the same functions the buttons use
        pr = await pg.evaluate("(() => { const ta = document.querySelectorAll('#shadegrid [data-k][style]').length; return ta; })()")
        # save, reload, load the session again
        await pg.evaluate("__xw.saveSession('test')"); await pg.wait_for_timeout(1500)
        await pg.reload(); await pg.wait_for_function(READY, timeout=90000)
        await pg.evaluate("(async () => { const all = await __xw.DB.all(); const r = all.find(x => x.id === 'shadetest'); await __xw.loadSession(r); })()"); await pg.wait_for_timeout(2500)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        await pg.wait_for_selector('#shadegrid [data-k]')
        st2 = await pg.evaluate("document.querySelectorAll('#shadegrid [data-k][style]').length"); print('after reload shaded squares:', st2)
        # printable page via the export button's code path
        html = await pg.evaluate("(() => { const ev = []; const orig = window.Blob; let got = null; window.Blob = function(parts, o) { got = parts; return new orig(parts, o); }; document.getElementById('ex-print').click(); window.Blob = orig; return got ? new TextDecoder().decode(got[0]) : null; })()")
        print('printable has textures:', bool(html) and html.count("data:image/svg+xml") , 'tinted', bool(html) and html.count('59;'))
        if html: open('/tmp/shade_print.html', 'w').write(html)
        ip = await pg.evaluate("(() => { const orig = window.Blob; let got = null; window.Blob = function(parts, o) { got = parts; return new orig(parts, o); }; document.getElementById('ex-ipuz').click(); window.Blob = orig; return got ? new TextDecoder().decode(got[0]) : null; })()")
        if ip: print('ipuz styled cells:', sum(1 for row in json.loads(ip)['puzzle'] for x in row if isinstance(x, dict)))
        await pg.add_script_tag(path='/tmp/node_modules/axe-core/axe.min.js')
        for theme in ('light', 'dark'):
            await pg.evaluate(f"document.documentElement.dataset.theme = '{theme}'")
            v = await pg.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']})).violations.map(v => v.id + ':' + v.nodes.length)")
            print('axe', theme, v)
        print('errors:', errs)
        await b.close()
asyncio.run(main())
