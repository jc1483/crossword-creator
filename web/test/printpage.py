# The printable page and the answer key fit on one A4 page: build both for the #5305 example grid (long and empty clues), print to PDF
# in Chrome (CSS page size) and check page count, page size and which layout the page's fit script chose.
import asyncio, subprocess, json, tempfile, os
from playwright.async_api import async_playwright
import pypdf
HERE = os.path.dirname(os.path.abspath(__file__))
JS = r'''
const P = require(process.argv[1] + '/../js/puzzle.js'), fs = require('fs');
const g = fs.readFileSync(process.argv[1] + '/../../examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt', 'utf8').split('\n').map(l => l.trim().split(/\s+/))
  .filter(r => r.length === 21 && r.every(t => t.length === 1)).map(r => r.map(t => /[A-Z]/i.test(t) ? t.toUpperCase() : null));
const long = e => 'A fairly long clue of the kind people write for ' + e.w.toLowerCase() + ', with extra words';
const out = {};
for (const [k, clue, key] of [['short', e => 'Short clue', false], ['long', long, false], ['longkey', long, true], ['empty', e => '', false]])
  out[k] = P.buildPrintable(g, { title: 'Test puzzle', author: 'Tester' }, clue, key, { '0,0': { b: '#689ef6', t: 'stripes', c: '#2c4efe' } });
process.stdout.write(JSON.stringify(out));
'''
async def main():
    pages = json.loads(subprocess.run(['node', '-e', JS, HERE], capture_output=True, text=True, check=True).stdout)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ok = True
        for k, html in pages.items():
            f = tempfile.mktemp(suffix='.html'); open(f, 'w').write(html)
            pg = await b.new_page(); await pg.goto('file://' + f); await pg.wait_for_timeout(200)
            fit = await pg.evaluate("document.getElementById('page').dataset.fit")
            pdf = tempfile.mktemp(suffix='.pdf'); await pg.pdf(path=pdf, prefer_css_page_size=True, print_background=True)
            r = pypdf.PdfReader(pdf); size = [round(float(x) / 72 * 25.4) for x in r.pages[0].mediabox[2:]]
            good = len(r.pages) == 1 and size == [210, 297] and fit != 'overflow'
            ok = ok and good
            print(k, 'pages', len(r.pages), 'size', size, 'layout (grid mm, clue pt)', fit, 'OK' if good else 'FAIL')
            await pg.close()
        await b.close()
    print('PASS' if ok else 'FAIL')
    if not ok: raise SystemExit(1)
asyncio.run(main())
