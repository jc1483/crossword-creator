# Feature checks on the five-screen UI (replaces the older print-only browser*.py scripts): pasted grid + clues + typing +
# shading layers + preset colours + undo survive a reload; clue suggestion comboboxes; Download menu files; grid editing in
# Results; extra word lists switch; a session saved with other settings restores its grid size; no page errors.
import asyncio, json, tempfile
from pw import browser, open_app, check, finish, ROOT
GRID = (ROOT / 'examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt').read_text()
EXPORT = ROOT / 'archive/exports/user_run_20261223-1455.json'
SW = "(i) => document.querySelector(`.swin[data-i=\"${i}\"]`).value"
SET = "([i, v]) => { const x = document.querySelector(`.swin[data-i=\"${i}\"]`); x.value = v; x.dispatchEvent(new Event('change', {bubbles: true})); }"
async def go(pg, s): await pg.evaluate(f"location.hash = '#{s}'"); await pg.wait_for_timeout(300)
async def main():
    prof = tempfile.mkdtemp()
    async with browser(profile=prof) as ctx:
        errs = []; pg = await open_app(ctx, errs)
        # --- puzzle screen: paste, clues, suggestions
        await go(pg, 'puzzle')
        check(await pg.evaluate("document.getElementById('pz-unpaste').offsetParent === null"), 'with no pasted grid the "Stop using" button is hidden')
        await pg.click('#pz-paste-d > summary'); await pg.fill('#pz-pastebox', GRID); await pg.click('#pz-usepaste')
        await pg.wait_for_function("!document.getElementById('pz-autoclue').disabled", timeout=60000)
        n = await pg.locator('#puzzle [role=combobox]').count()
        check(n > 100, f'pasted grid gives clue boxes with suggestions ({n})')
        cb = pg.locator('#puzzle [role=combobox]').first
        await cb.focus(); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter')
        v1 = await cb.input_value()
        check(bool(v1) and await cb.get_attribute('aria-expanded') == 'false', f'a suggestion is picked with the keyboard ("{v1[:40]}")')
        cb3 = pg.locator('#puzzle [role=combobox]').nth(2); k3 = await cb3.get_attribute('data-key'); await cb3.fill('My own clue')
        await pg.click('#pz-autoclue'); await pg.wait_for_timeout(300)
        empty = await pg.evaluate("[...document.querySelectorAll('#puzzle [role=combobox]')].filter(i => !i.value).length")
        check(await cb3.input_value() == 'My own clue' and empty < 20, f'"Fill empty clues" keeps own clues ({empty} left empty)')
        await pg.click('#pz-autoundo'); await pg.wait_for_timeout(300)
        check(await cb3.input_value() == 'My own clue' and await cb.input_value() == v1, 'undoing suggested clues keeps own and picked clues')
        # --- shading: two layers, preset colour change + undo, typing letters
        await pg.check('input[name=shtex][value=solid]'); await pg.check('input[name=shcol][value=p3]'); await pg.locator('#shadegrid [data-k="0"]').click()
        await pg.check('input[name=shtex][value=stripes]'); await pg.check('input[name=shcol][value=p1]'); await pg.locator('#shadegrid [data-k="0"]').click()
        cls = await pg.locator('#shadegrid [data-k="0"]').get_attribute('class') or ''
        st = await pg.evaluate("window.__xw.shading().P['0,0']")
        check('tx' in cls and st.get('b') and st.get('t') == 'stripes', f'a square keeps a solid background and a texture ({st})')
        old = await pg.evaluate(SW, 1); await pg.evaluate(SET, [1, '#ff66cc']); await pg.wait_for_timeout(200)
        check(await pg.evaluate(SW, 1) == '#ff66cc', 'a texture preset takes the colour picked')
        await pg.click('#shade-undo'); await pg.wait_for_timeout(200)
        check(await pg.evaluate(SW, 1) == old, 'Undo restores the preset colour')
        await pg.evaluate(SET, [1, '#ff66cc'])
        await pg.check('input[name=shmode][value=type]'); await pg.locator('#shadegrid [data-k="1"]').click(); await pg.keyboard.type('XY'); await pg.wait_for_timeout(300)
        first = await pg.evaluate("document.querySelector('#clues-a .clue code').textContent")
        check(first.startswith('BXY'), f'typed letters change the entries ({first})')
        await pg.wait_for_timeout(2500)
        # --- downloads from the Download menu
        names = []
        for b in ['ex-puz', 'ex-ipuz', 'ex-print', 'ex-key']:
            await pg.click('#dlmenu > summary')
            async with pg.expect_download() as dl: await pg.click('#' + b)
            names.append((await dl.value).suggested_filename)
        check(len(names) == 4 and names[0].endswith('.puz') and names[1].endswith('.ipuz') and names[2].endswith('.html'), f'all four downloads ({names})')
        # --- reload keeps everything
        await pg.reload(); await pg.wait_for_function("document.getElementById('run') && !document.getElementById('run').disabled", timeout=180000); await pg.wait_for_timeout(1500)
        await go(pg, 'puzzle'); await pg.wait_for_function("!document.getElementById('pz-autoclue').disabled", timeout=60000)
        first = await pg.evaluate("document.querySelector('#clues-a .clue code').textContent")
        own = await pg.locator(f'#puzzle input[data-key="{k3}"]').input_value()
        col = await pg.evaluate(SW, 1)
        check(first.startswith('BXY') and own == 'My own clue' and col == '#ff66cc', f'letters, clues and colours survive a reload ({first}, {own!r}, {col})')
        # --- extra word lists switch (Words drawer) and its info line
        await go(pg, 'generate'); await pg.click('[data-dialog="dlg-words"]')
        on = await pg.inner_text('#wlinfo'); await pg.uncheck('#xwextra'); await pg.wait_for_timeout(400); off = await pg.inner_text('#wlinfo')
        await pg.click('#dlg-words [data-done]')
        check(on != off and 'extra lists off' in await pg.inner_text('#sum-words'), 'turning the extra lists off changes the word-list line and the Words row')
        # --- results: a session saved with other settings restores its size; grid editing
        j = json.loads(EXPORT.read_text()); s = dict(j['settings']); s['size'] = '19'
        await pg.evaluate("rec => window.__xw.loadSession(rec)", {'id': 'mis', 'name': 'Mis-saved', 'settings': s, 'engine': j['results'], 'savedAt': 0, 'key': json.dumps([19, 0.78, 50, []])})
        await pg.wait_for_timeout(2500)
        check(await pg.input_value('#size') == str(j['results']['N']), f'the grid size comes from the session layouts ({await pg.input_value("#size")})')
        await go(pg, 'results'); await pg.locator('#rows tr[data-id]').first.click(); await pg.wait_for_timeout(300)
        await pg.click('#editbtn'); await pg.wait_for_timeout(300)
        cap1 = await pg.inner_text('#gridcap'); await pg.focus('#grid'); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Space'); await pg.wait_for_timeout(300)
        cap2 = await pg.inner_text('#gridcap')
        check('Editing' in cap1 and cap1 != cap2, 'editing a grid toggles a black square')
        await pg.click('#editcancel')
        check(not errs, f'no page errors ({errs[:2]})')
    finish()
asyncio.run(main())
