import asyncio, sys, time, json
from playwright.async_api import async_playwright
URL = 'http://localhost:8765/index.html'
AXE = open('/tmp/node_modules/axe-core/axe.min.js').read()
async def audit(pg, label):
    await pg.add_script_tag(content=AXE)
    r = await pg.evaluate("axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,ex:v.nodes.slice(0,3).map(n=>n.target.join(' ')+' :: '+(n.failureSummary||'').slice(0,160))})))")
    print(f'axe [{label}]:', 'no violations' if not r else json.dumps(r, indent=1))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 1000})
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        await pg.goto(URL)
        await pg.wait_for_function("document.getElementById('log').textContent.includes('Engine ready')", timeout=60000)
        print('families rendered:', await pg.eval_on_selector_all('#fams .fam', 'r=>r.length'))
        await pg.click('#addfam'); await pg.keyboard.type('testword'); await pg.keyboard.press('Tab'); await pg.keyboard.type('alt one, alttwo')
        print('after add:', await pg.text_content('#groupinfo'))
        await pg.click('#fams .fam:last-child .del')
        print('after remove:', await pg.text_content('#groupinfo'))
        await audit(pg, 'light, idle')
        await pg.emulate_media(color_scheme='dark'); await audit(pg, 'dark, idle'); await pg.emulate_media(color_scheme='light')
        await pg.select_option('#size', '21')
        for i, v in (('min-layout', '1'), ('min-elite', '0.5'), ('min-fill', '0.5'), ('fill-run', '20'), ('workers', '2'), ('minscore', '30')):
            await pg.fill('#' + i, v); await pg.dispatch_event('#' + i, 'change')
        t0 = time.time(); await pg.click('#run')
        await pg.wait_for_timeout(3000)
        print('sessions after run start:', (await pg.text_content('#sessions')).strip()[:120])
        await pg.wait_for_function("!document.getElementById('run').disabled", timeout=900000)
        print('run took', round(time.time() - t0), 's; status:', await pg.text_content('#status'))
        for s in ('layout', 'elite', 'full', 'fill'): print(' ', s, '->', await pg.text_content('#s-' + s))
        log = await pg.text_content('#log'); print('early stop logged:', 'ending this stage early' in log, '| elite skipped:', 'skipped, a pattern' in log)
        await pg.screenshot(path='/tmp/shot2_light.png')
        await audit(pg, 'light, after run')
        await pg.emulate_media(color_scheme='dark'); await pg.screenshot(path='/tmp/shot2_dark.png'); await audit(pg, 'dark, after run')
        n_before = await pg.eval_on_selector_all('#rows tr', 'r=>r.length')
        await pg.reload(); await pg.wait_for_function("document.getElementById('log').textContent.includes('Loaded session')", timeout=60000)
        print('after reload: layouts rows', await pg.eval_on_selector_all('#rows tr', 'r=>r.length'), 'vs', n_before, '| sessions:', (await pg.text_content('#sessions')).strip()[:140])
        print('errors:', errs[:8])
        await b.close()
asyncio.run(main())
