import asyncio, sys, time
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
MINS = sys.argv[2] if len(sys.argv) > 2 else '0.5'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 1000})
        errs = []
        pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
        t0 = time.time()
        await pg.goto(URL)
        await pg.wait_for_function("document.getElementById('log').textContent.includes('Engine ready')", timeout=60000)
        print('engine ready after', round(time.time() - t0, 1), 's;', (await pg.text_content('#log')).strip().split('\n')[0])
        for i, v in (('min-layout', MINS), ('min-elite', MINS), ('min-fill', MINS), ('fill-run', '30'), ('workers', '2')):
            await pg.fill('#' + i, v)
        await pg.click('#run')
        await pg.wait_for_timeout(20000)
        await pg.screenshot(path='/tmp/shot_running.png')
        print('status while running:', await pg.text_content('#status'))
        await pg.wait_for_function("!document.getElementById('run').disabled", timeout=900000)
        await pg.screenshot(path='/tmp/shot_done.png', full_page=False)
        print('status:', await pg.text_content('#status'))
        print('caption:', await pg.text_content('#gridcap'))
        print('rows:', await pg.eval_on_selector_all('#rows tr', 'r=>r.length'))
        print('log:\n' + '\n'.join((await pg.text_content('#log')).strip().split('\n')[:12]))
        print('errors:', errs[:10])
        await b.close()
asyncio.run(main())
