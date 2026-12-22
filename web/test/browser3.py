import asyncio, time, json
from playwright.async_api import async_playwright
AXE = open('/tmp/node_modules/axe-core/axe.min.js').read()
async def audit(pg, label):
    await pg.add_script_tag(content=AXE)
    r = await pg.evaluate("axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}}).then(r=>r.violations.map(v=>({id:v.id,n:v.nodes.length,ex:v.nodes.slice(0,2).map(n=>n.target.join(' '))})))")
    print(f'axe [{label}]:', 'no violations' if not r else json.dumps(r))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 1000}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html')
        await pg.wait_for_function("document.getElementById('log').textContent.includes('Engine ready')", timeout=60000)
        print('auto labels:', await pg.eval_on_selector('#layout-run', 'e=>e.options[0].text'), '|', await pg.eval_on_selector('#fill-run', 'e=>e.options[0].text'))
        before = await pg.text_content('#groupinfo')
        await pg.click('#formsall')
        after = await pg.text_content('#groupinfo')
        print('groups before forms:', before, '| after toggle all:', after)
        notes = await pg.eval_on_selector_all('#fams .fam', "r=>r.map(x=>x.querySelector('.pref').value+': '+x.querySelector('.fx').textContent)")
        for n in notes[:27]: print('  ', n[:110])
        await pg.click('#formsall'); print('after toggling off again:', await pg.text_content('#groupinfo'))
        await pg.click('#fams .fam:nth-child(19) .frm')   # hedgehog family only
        print('one family on:', await pg.text_content('#groupinfo'))
        await audit(pg, 'light, idle')
        await pg.emulate_media(color_scheme='dark'); await audit(pg, 'dark, idle'); await pg.emulate_media(color_scheme='light')
        for i, v in (('min-layout', '3'), ('min-elite', '1'), ('min-fill', '2'), ('workers', '2'), ('stopw-layout', '6'), ('stopw-elite', '6')):
            await pg.fill('#' + i, v); await pg.dispatch_event('#' + i, 'change')
        await pg.select_option('#fill-run', '30')
        t0 = time.time(); await pg.click('#run')
        await pg.wait_for_function("!document.getElementById('run').disabled", timeout=900000)
        print('run took', round(time.time() - t0), 's; status:', await pg.text_content('#status'))
        for s in ('layout', 'elite', 'full', 'fill'): print(' ', s, '->', await pg.text_content('#s-' + s))
        log = await pg.text_content('#log')
        print('log lines with early/skip/flip:'); [print('   ', l) for l in log.split('\n') if 'early' in l or 'skipped' in l or 'Run started' in l]
        await audit(pg, 'light, after run')
        await pg.emulate_media(color_scheme='dark'); await audit(pg, 'dark, after run')
        await pg.screenshot(path='/tmp/shot3_dark.png'); await pg.emulate_media(color_scheme='light'); await pg.screenshot(path='/tmp/shot3_light.png')
        print('errors:', errs[:5]); await b.close()
asyncio.run(main())
