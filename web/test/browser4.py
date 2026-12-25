import asyncio, time, json
from playwright.async_api import async_playwright
AXE = open('/tmp/node_modules/axe-core/axe.min.js').read()
GRID = open(__import__('pathlib').Path(__file__).resolve().parent.as_posix() + '/fixtures/u1_grid.txt').read()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 1000}, accept_downloads=True, permissions=['clipboard-read', 'clipboard-write'])
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html')
        await pg.wait_for_function("document.getElementById('log').textContent.includes('Engine ready')", timeout=60000)
        # families copy -> clipboard -> paste
        await pg.click('#copyfams'); clip = await pg.evaluate('navigator.clipboard.readText()')
        print('copied families:', len(clip.splitlines()), 'lines; first:', clip.splitlines()[0])
        await pg.evaluate("navigator.clipboard.writeText('hedgehog hedge\\n?+carve carving')")
        await pg.click('#pastefams'); print('bulk box after paste:', repr(await pg.input_value('#bulk')))
        await pg.evaluate("navigator.clipboard.writeText(%s)" % json.dumps(clip)); await pg.click('#pastefams'); await pg.click('#bulkload')
        print('families after re-paste:', await pg.text_content('#groupinfo'))
        # paste layout
        await pg.fill('#layoutin', GRID); await pg.click('#uselayout')
        print('layout info:', await pg.text_content('#layoutinfo'))
        print('size now', await pg.input_value('#size'), '| layout search on?', await pg.is_checked('#st-layout'))
        for i, v in (('min-elite', '1'), ('min-fill', '1'), ('workers', '2')):
            await pg.fill('#' + i, v); await pg.dispatch_event('#' + i, 'change')
        await pg.select_option('#fill-run', '30')
        t0 = time.time(); await pg.click('#run')
        await pg.wait_for_function("!document.getElementById('run').disabled", timeout=900000)
        print('run took', round(time.time() - t0), 's; status:', await pg.text_content('#status'))
        for s in ('layout', 'elite', 'full', 'fill'): print(' ', s, '->', await pg.text_content('#s-' + s))
        print('top rows:', [await r.text_content() for r in (await pg.query_selector_all('#rows tr'))[:3]])
        log = await pg.text_content('#log'); [print('   ', l) for l in log.split('\n') if 'Pasted' in l or 'pasted' in l]
        async with pg.expect_download() as dl:
            await pg.click('#export')
        d = await dl.value; path = '/tmp/' + d.suggested_filename; await d.save_as(path)
        j = json.load(open(path)); r = j['results']
        print('export:', d.suggested_filename, 'layouts', len(r['layouts']), 'rejected', len(r['rejected']), 'events', len(r['events']), 'keys', list(r['layouts'][0].keys()))
        print('  sources in events:', sorted({e['source'] for e in r['events']}))
        await pg.add_script_tag(content=AXE)
        v = await pg.evaluate("axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}}).then(r=>r.violations.map(v=>v.id+':'+v.nodes.length))")
        print('axe:', v or 'no violations'); print('errors:', errs[:5]); await b.close()
asyncio.run(main())
