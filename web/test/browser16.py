# Edited shading colours are kept with the session too: change a texture and a background colour, let the session save, wipe this
# browser's localStorage presets, reload: the colours come back from the session (IndexedDB). No page errors.
import asyncio, pathlib, tempfile
from playwright.async_api import async_playwright
READY = "document.getElementById('run') && !document.getElementById('run').disabled"
GRID = open(__import__('pathlib').Path(__file__).resolve().parents[2].as_posix() + '/examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt').read()
OPEN = "for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()"
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri()); await pg.wait_for_function(READY, timeout=90000); await pg.evaluate(OPEN)
        await pg.fill('#pz-pastebox', GRID); await pg.click('#pz-usepaste'); await pg.wait_for_timeout(500)
        await pg.check('input[name=shtex][value=stripes]'); await pg.locator('.swin[data-i="0"]').fill('#ff0000'); await pg.wait_for_timeout(200)
        tx = await pg.locator('.swin[data-i="0"]').input_value()
        await pg.check('input[name=shtex][value=solid]'); await pg.locator('.swin[data-i="2"]').fill('#ffaa99'); await pg.wait_for_timeout(200)
        bg = await pg.locator('.swin[data-i="2"]').input_value(); print('set: texture Blue', tx, '| background Red', bg)
        await pg.wait_for_timeout(2500)
        await pg.evaluate("localStorage.removeItem('xwgen-shade-presets'); localStorage.removeItem('xwgen-texture-presets')")
        await pg.reload(); await pg.wait_for_function(READY, timeout=90000); await pg.wait_for_timeout(1500); await pg.evaluate(OPEN)
        await pg.check('input[name=shtex][value=stripes]'); t2 = await pg.locator('.swin[data-i="0"]').input_value()
        await pg.check('input[name=shtex][value=solid]'); b2 = await pg.locator('.swin[data-i="2"]').input_value()
        print('after reload without localStorage: texture Blue', t2, t2 == tx, '| background Red', b2, b2 == bg, '| errors', errs)
        await ctx.close()
asyncio.run(main())
