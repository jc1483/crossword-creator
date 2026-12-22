# Session settings travel with the session: switching grid size and running must not re-save the old session with the new size;
# loading a session saved with mismatched settings restores the size from its layouts.
import asyncio, json, pathlib
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri())
        await pg.wait_for_function("document.getElementById('run') && !document.getElementById('run').disabled", timeout=60000)
        rec = json.load(open('/tmp/sess1434.json'))
        async def imp(r):
            await pg.evaluate("document.getElementById('sessbox').closest('details').open=true")
            await pg.evaluate("t => { document.getElementById('sessbox').value = t; }", json.dumps(r)); await pg.click('#importsess'); await pg.wait_for_timeout(2500)
        await imp(rec)
        print('loaded:', await pg.inner_text('#status'), '| size', await pg.input_value('#size'))
        # switch to 19x19 with only the fill stage on, and run: the 21x21 session must be saved as 21x21
        for st in ('st-layout', 'st-elite', 'st-full'): await pg.set_checked('#' + st, False)
        await pg.select_option('#size', '19'); await pg.click('#run'); await pg.wait_for_timeout(4000)
        recs = await pg.evaluate("""() => new Promise(res => { const r = indexedDB.open('xwgen', 1); r.onsuccess = () => { const t = r.result.transaction('sessions').objectStore('sessions').getAll(); t.onsuccess = () => res(t.result.map(x => ({ name: x.name, size: x.settings.size, key: x.key, rows: x.engine.layouts[0] ? x.engine.layouts[0].rows.length : null }))); }; })""")
        print('saved sessions:', recs)
        # a session saved by the old version with 19x19 settings but 21x21 layouts
        bad = dict(rec); bad['name'] = 'Mis-saved'; bad['settings'] = dict(rec['settings'], size='19'); bad['key'] = json.dumps([19, 0.74, 50, []])
        await imp(bad)
        print('after loading mis-saved:', await pg.inner_text('#status'), '| size', await pg.input_value('#size'))
        log = await pg.inner_text('#log'); print([l for l in log.split('\n') if 'restored' in l][:1])
        print('errors:', errs); await b.close()
asyncio.run(main())
