# C1 (script in an imported session), M6 (bad imports are not stored), C2 (Run must not wipe a pasted grid's work)
import asyncio, json, tempfile
from pw import browser, open_app, records, check, finish, ROOT
N = 21
ENT = lambda s: ''.join('&#%d;' % ord(ch) for ch in s)
def evil_record():
    rows = [['.'] * N for _ in range(N)]
    rows[0][0] = '<img src=x onerror=' + ENT('window.__cell=1') + '>'
    lay = {'id': '<img src=x onerror="window.__id=1">', 'family': 'fam', 'rows': [''.join(r) for r in rows], 'patterns': []}
    return {'name': 'evil', 'settings': {'size': '21'}, 'key': json.dumps([21, 0.78, 50, []]),
            'engine': {'N': 21, 'layouts': [lay]},
            'summary': {'N': '<img src=x onerror="window.__sum=1">', 'layouts': 1, 'best': 'x'},
            'pasted': [['A', 'B', 'C'], ['D', '#', 'F'], ['G', 'H', '<img src=x onerror="window.__pasted=1">']],
            'letters': {'P': {'0,0': '<img src=x onerror="window.__letter=1">'}},
            'shading': {'P': {'0,0': {'t': 'topthird', 'c': "red'><img src=x onerror=\"window.__shade=1\"><i x='"}}}}
FLAGS = "({id: window.__id, cell: window.__cell, sum: window.__sum, pasted: window.__pasted, shade: window.__shade, letter: window.__letter})"
async def main():
    prof = tempfile.mkdtemp()
    # C1 + M6: import a hostile session, then reload
    async with browser(profile=prof) as ctx:
        errs = []; pg = await open_app(ctx, errs)
        await pg.evaluate("t => { document.getElementById('sessbox').value = t; document.getElementById('importsess').click(); }", json.dumps(evil_record()))
        await pg.wait_for_timeout(2500)
        flags = await pg.evaluate(FLAGS)
        check(not any(flags.values()), f'no script ran after the import ({flags})')
        # a damaged session (layouts is not a list) is refused and not stored
        before = len(await records(pg))
        await pg.evaluate("t => { document.getElementById('sessbox').value = t; document.getElementById('importsess').click(); }", json.dumps({'name': 'broken', 'settings': {}, 'engine': {'layouts': 'nope'}}))
        await pg.wait_for_timeout(1500)
        recs = await records(pg)
        check(not any(r['name'].startswith('broken') for r in recs) and len(recs) == before, 'a damaged session is not stored')
        await pg.close()
        errs2 = []; pg = await open_app(ctx, errs2)
        await pg.wait_for_timeout(2000)
        flags = await pg.evaluate(FLAGS)
        check(not any(flags.values()), f'no script ran after a reload ({flags})')
        check(not await pg.evaluate("document.getElementById('status').textContent.includes('Could not start')"), 'the app starts normally after the imports')
    # C2: paste a grid, add a clue and a shaded square, change fill %, press Run: the work must survive
    grid = (ROOT / 'examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt').read_text()
    async with browser() as ctx:
        errs = []; pg = await open_app(ctx, errs)
        await pg.evaluate("location.hash = '#puzzle'"); await pg.wait_for_timeout(300); await pg.click('#pz-paste-d > summary')
        await pg.fill('#pz-pastebox', grid); await pg.click('#pz-usepaste'); await pg.wait_for_timeout(800)
        await pg.fill('#clues-a .clue input', 'My clue')
        await pg.locator('#shadegrid [data-k="0"]').click()
        await pg.wait_for_timeout(2500)
        await pg.evaluate("""() => { for (const s of ['st-elite','st-full','st-fill']) document.getElementById(s).checked = false;
            const f = document.getElementById('fill'); f.value = 76; f.dispatchEvent(new Event('change'));
            document.getElementById('min-layout').value = 0.5; document.getElementById('workers').value = 1; location.hash = '#generate'; document.getElementById('run').click(); }""")
        await pg.wait_for_timeout(3000); await pg.click('#stop'); await pg.wait_for_timeout(4000)
        recs = await records(pg)
        keep = [r for r in recs if r['pasted'] and r['clues'] >= 1 and r['shading'] >= 1]
        check(len(keep) >= 1, f'the pasted grid, its clue and its shading are still saved after Run ({recs})')
        check(not errs, f'no page errors ({errs[:2]})')
    finish()
asyncio.run(main())
