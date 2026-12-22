# New features: puzzle section + exports, grid details, edit mode, presets, chart, alerts, axe-core in both themes.
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright
AXE = open('/tmp/node_modules/axe-core/axe.min.js').read()
async def axe(pg, label):
    await pg.add_script_tag(content=AXE)
    r = await pg.evaluate("axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}}).then(r=>r.violations.map(v=>({id:v.id,n:v.nodes.length,ex:v.nodes.slice(0,3).map(n=>n.target.join(' ')+' :: '+(n.failureSummary||'').slice(0,200))})))")
    print(f'axe [{label}]:', 'no violations' if not r else json.dumps(r, indent=1))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for scheme in ('light', 'dark'):
            ctx = await b.new_context(viewport={'width': 1300, 'height': 1000}, color_scheme=scheme, accept_downloads=True)
            pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
            await pg.goto(pathlib.Path('index.html').resolve().as_uri())
            await pg.wait_for_function("document.getElementById('run') && !document.getElementById('run').disabled", timeout=60000)
            rec = open('/tmp/sess1434.json').read()
            await pg.evaluate("document.getElementById('sessbox').closest('details').open=true"); await pg.evaluate("t => { const e = document.getElementById('sessbox'); e.value = t; }", rec)
            await pg.click('#importsess'); await pg.wait_for_timeout(2500)
            print(scheme, 'status:', await pg.inner_text('#status'))
            print('puzzle hidden:', await pg.eval_on_selector('#puzzle', 'e=>e.hidden'), '| info:', (await pg.inner_text('#puzzleinfo'))[:90])
            n = await pg.eval_on_selector_all('#clues-a input', 'e=>e.length'); print('across clue inputs', n)
            first = pg.locator('#clues-a input').first; await first.fill('Spouse'); await pg.wait_for_timeout(2000)
            await pg.fill('#pz-title', 'Gift puzzle')
            if scheme == 'light':
                for bid in ('ex-puz', 'ex-ipuz', 'ex-print', 'ex-key'):
                    async with pg.expect_download() as dl: await pg.click('#' + bid)
                    d = await dl.value; path = '/tmp/dl_' + d.suggested_filename.replace(' ', '_'); await d.save_as(path); print('download', d.suggested_filename, pathlib.Path(path).stat().st_size, 'bytes')
                # grid details by keyboard
                await pg.focus('#grid'); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowDown')
                print('cellinfo:', await pg.inner_text('#cellinfo'))
                # edit mode
                await pg.click('#editbtn'); await pg.wait_for_timeout(300)
                print('edit cap:', (await pg.inner_text('#gridcap')).replace('\n', ' | '))
                await pg.click('#grid [data-k="2"]'); await pg.keyboard.press('Space'); await pg.wait_for_timeout(100)
                print('after toggling a black square:', (await pg.inner_text('#gridcap')).replace('\n', ' | '))
                await pg.click('#grid [data-k="0"]'); print('selected:', await pg.inner_text('#selword'))
                await pg.click('[data-mv="0,1"]'); print('move msg:', await pg.inner_text('#editmsg'))
                await pg.screenshot(path='/tmp/shot_edit.png')
                await pg.click('#editcancel')
                await pg.click('[data-preset="balanced"]'); print('preset:', await pg.inner_text('#presetinfo'))
                print('chart info:', await pg.inner_text('#chartinfo'))
                await pg.screenshot(path='/tmp/shot_full.png', full_page=True)
            await axe(pg, scheme)
            # sessions keep clues: reload and look
            await pg.reload(); await pg.wait_for_function("document.getElementById('run') && !document.getElementById('run').disabled", timeout=60000); await pg.wait_for_timeout(1500)
            print('clue after reload:', await pg.locator('#clues-a input').first.input_value(), '| title:', await pg.input_value('#pz-title'))
            print('errors:', errs[:5]); await ctx.close()
        await b.close()
asyncio.run(main())
