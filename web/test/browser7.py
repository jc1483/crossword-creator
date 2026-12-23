# Longest-fill-word input + theme-word moves: a 1-minute fill stage on the #1434 session (solution removed) with only
# "moving theme words" as repair, then the stage line, log lines, and axe in both themes.
import asyncio, json, pathlib
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri())
        await pg.wait_for_function("document.getElementById('run') && !document.getElementById('run').disabled", timeout=60000)
        print('longmax default:', await pg.input_value('#longmax'))
        rec = json.load(open('/tmp/sess1434.json')); rec['engine']['solution'] = None; rec['name'] = 'moves test'
        for L in rec['engine']['layouts']:
            L['patterns'] = [x for x in L['patterns'] if not x.get('fill')]
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.getAttribute('aria-expanded') !== 'true') b.click()")
        await pg.evaluate("t => { document.getElementById('sessbox').value = t; }", json.dumps(rec)); await pg.evaluate("document.getElementById('importsess').click()"); await pg.wait_for_timeout(2500)
        await pg.evaluate("for (const b of document.querySelectorAll('.tog')) if (b.getAttribute('aria-expanded') !== 'true') b.click()")
        for st in ('st-layout', 'st-elite', 'st-full'): await pg.set_checked('#' + st, False)
        await pg.set_checked('#st-fill', True)
        for st in ('st-repair', 'st-flip', 'st-swap'): await pg.evaluate(f"document.getElementById('{st}').checked=false")
        await pg.evaluate("document.getElementById('st-relocate').checked=true")
        await pg.fill('#min-fill', '1'); await pg.fill('#workers', '2')
        await pg.wait_for_timeout(1500); await pg.click('#run'); await pg.wait_for_timeout(1500); print('status after click:', await pg.inner_text('#status'))
        await pg.wait_for_function("!document.getElementById('run').disabled", timeout=200000)
        await pg.evaluate("for (const b of document.querySelectorAll('.tog')) if (b.getAttribute('aria-expanded') !== 'true') b.click()")
        print('fill stage line:', await pg.inner_text('#s-fill'))
        log = await pg.inner_text('#log')
        print('\n'.join(log.split('\n')[-14:]))
        await pg.add_script_tag(path='/tmp/node_modules/axe-core/axe.min.js')
        for th in ('light', 'dark'):
            await pg.evaluate(f"document.documentElement.dataset.theme='{th}'")
            v = await pg.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']})).violations.map(v => v.id)")
            print('axe', th, v)
        print('errors:', errs); await b.close()
asyncio.run(main())
