# "Use extra word lists": info line both ways, run log word count, setting kept after reload, axe clean
import asyncio, pathlib
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri())
        await pg.wait_for_function("document.getElementById('run') && !document.getElementById('run').disabled", timeout=90000)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog,.tog')) if (b.getAttribute('aria-expanded') !== 'true') b.click()")
        print('checked by default:', await pg.is_checked('#xwextra'))
        print('on :', await pg.inner_text('#wlinfo'))
        await pg.click('#xwextra'); await pg.wait_for_timeout(500)
        print('off:', await pg.inner_text('#wlinfo'))
        await pg.click('#xwextra'); await pg.wait_for_timeout(300)
        for st in ('st-elite', 'st-full', 'st-fill'): await pg.set_checked('#' + st, False)
        await pg.set_checked('#st-layout', True); await pg.fill('#min-layout', '0.5'); await pg.fill('#workers', '2')
        await pg.click('#run'); await pg.wait_for_function("!document.getElementById('run').disabled", timeout=200000)
        log = await pg.inner_text('#log'); print([l for l in log.split('\n') if 'Run started' in l][:1])
        await pg.click('#xwextra'); await pg.wait_for_timeout(1500)
        await pg.reload(); await pg.wait_for_function("document.getElementById('run') && !document.getElementById('run').disabled", timeout=90000)
        print('after reload (was set off):', await pg.is_checked('#xwextra'), '|', (await pg.inner_text('#wlinfo'))[40:110])
        await pg.add_script_tag(path='/tmp/node_modules/axe-core/axe.min.js')
        v = await pg.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']})).violations.map(v => v.id)")
        print('axe', v, '| errors:', errs); await b.close()
asyncio.run(main())
