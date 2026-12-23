# Layout score per word list: a 30 s layout run, then the extra-lists switch rescores every layout (log + table change),
# the switch is locked during a run, and a reload of the session reuses the saved scores. axe clean.
import asyncio, pathlib, re
from playwright.async_api import async_playwright
READY = "document.getElementById('run') && !document.getElementById('run').disabled"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri())
        await pg.wait_for_function(READY, timeout=90000)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog,.tog')) if (b.getAttribute('aria-expanded') !== 'true') b.click()")
        await pg.set_checked('#xwextra', True)
        for st in ('st-elite', 'st-full', 'st-fill'): await pg.set_checked('#' + st, False)
        await pg.set_checked('#st-layout', True); await pg.fill('#min-layout', '0.5'); await pg.fill('#workers', '2')
        await pg.click('#run'); await pg.wait_for_timeout(1500)
        print('switch locked during run:', await pg.is_disabled('#xwextra'))
        await pg.wait_for_function(READY, timeout=200000)
        print('switch unlocked after run:', not await pg.is_disabled('#xwextra'))
        sc = lambda: pg.evaluate("__xw.engine.layouts.map(L => L.score)")
        keys = lambda: pg.evaluate("[...new Set(__xw.engine.layouts.map(L => L.featKey))]")
        s_on = await sc(); print('layouts', len(s_on), 'keys', await keys())
        await pg.click('#xwextra'); await pg.wait_for_timeout(3000)
        s_off = await sc(); print('after switching off: keys', await keys(), '| changed scores', sum(1 for a, c in zip(s_on, s_off) if a != c), 'of', len(s_on))
        print('log:', [l for l in (await pg.inner_text('#log')).split('\n') if 'Rescored' in l][-1:])
        # every layout's score equals a fresh computation with the current word list and scale
        ok = await pg.evaluate("__xw.engine.layouts.every(L => Math.abs(__xw.engine.layscore.features(L.g, __xw.engine.N, L.ents).score - L.score) < 1e-9)")
        print('scores match a fresh computation:', ok)
        await pg.evaluate("__xw.saveSession('test')"); await pg.wait_for_timeout(1000)
        await pg.reload(); await pg.wait_for_function(READY, timeout=90000)
        n = await pg.evaluate("__xw.engine ? __xw.engine.layouts.length : 0")
        if not n:   # load the session explicitly if it was not restored
            await pg.evaluate("(async () => { const all = await __xw.DB.all(); await __xw.loadSession(all.sort((a,b)=>b.savedAt-a.savedAt)[0]); })()"); await pg.wait_for_timeout(2000)
        s_re = await sc(); print('after reload: same scores', s_re == s_off, '| keys', await keys(), '| stale', await pg.evaluate("__xw.engine.layouts.filter(L => L.featKey === 'stale').length"))
        await pg.add_script_tag(path='/tmp/node_modules/axe-core/axe.min.js')
        v = await pg.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']})).violations.map(v => v.id)")
        print('axe', v, '| errors:', errs)
        await pg.set_checked('#xwextra', True); await pg.wait_for_timeout(2000); await b.close()
asyncio.run(main())
