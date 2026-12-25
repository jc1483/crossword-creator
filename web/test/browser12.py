# Two shading layers: solid background + texture on top. Paste the #5305 grid, paint solid orange, then blue stripes on the same
# square (both kept), stripes then solid on another (both kept), eraser clears both; printable has texture over the tint; ipuz uses
# the background colour; an old one-layer session ([texture, colour]) still renders; axe clean.
import asyncio, pathlib, json, tempfile
from playwright.async_api import async_playwright
READY = "document.getElementById('run') && !document.getElementById('run').disabled"
GRID = open(__import__('pathlib').Path(__file__).resolve().parents[2].as_posix() + '/examples/user_21x21_78pct_L5305_FILLED_95black_snort.txt').read()
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', args=['--no-sandbox'], viewport={'width': 1300, 'height': 1000}, device_scale_factor=2)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(pathlib.Path('index.html').resolve().as_uri())
        await pg.wait_for_function(READY, timeout=90000)
        await pg.evaluate("for (const b of document.querySelectorAll('.ptog')) if (b.dataset.panel === 'puzzle' && b.getAttribute('aria-expanded') !== 'true') b.click()")
        await pg.fill('#pz-pastebox', GRID); await pg.click('#pz-usepaste'); await pg.wait_for_timeout(500)
        cell = lambda k: pg.locator(f'#shadegrid [data-k="{k}"]')
        async def paint(tex, col, k):
            await pg.check(f'input[name=shtex][value={tex}]'); await pg.check(f'input[name=shcol][value=p{["#689ef6","#a4fecf","#c3504c","#fdc470","#a3679f","#959897"].index(col)}]'); await cell(k).click()
        await paint('solid', '#fdc470', 0); await paint('stripes', '#689ef6', 0)
        print('square 1:', await pg.inner_text('#shadeinfo'))
        await paint('hexes', '#a4fecf', 1); await paint('solid', '#a3679f', 1)
        print('square 2:', await pg.inner_text('#shadeinfo'))
        await paint('squiggles', '#c3504c', 2); await paint('solid', '#959897', 2); await paint('clear', '#959897', 2)
        print('square 3 after eraser:', await pg.inner_text('#shadeinfo'))
        st = await pg.evaluate("[0,1,2].map(k => document.querySelector(`#shadegrid [data-k=\"${k}\"]`).getAttribute('style'))")
        print('square 1 style has texture + tint:', 'svg' in (st[0] or '') and '#fdc470' in (st[0] or ''), '| square 3 cleared:', st[2] is None)
        await pg.locator('#shadegrid').screenshot(path='/tmp/shade_layers.png')
        html = await pg.evaluate("(() => { const orig = window.Blob; let got = null; window.Blob = function(parts, o) { got = parts; return new orig(parts, o); }; document.getElementById('ex-print').click(); window.Blob = orig; return got ? new TextDecoder().decode(got[0]) : null; })()")
        print('printable: textures', html.count('data:image/svg+xml'), '| orange tint', '#fdc470' in html, '| purple tint', '#a3679f' in html)
        ip = await pg.evaluate("(() => { const orig = window.Blob; let got = null; window.Blob = function(parts, o) { got = parts; return new orig(parts, o); }; document.getElementById('ex-ipuz').click(); window.Blob = orig; return got ? new TextDecoder().decode(got[0]) : null; })()")
        print('ipuz colours:', [x['style']['color'] for row in json.loads(ip)['puzzle'] for x in row if isinstance(x, dict)])
        # old one-layer format still renders
        await pg.evaluate("(() => { const s = __xw.engine; })()")
        old = await pg.evaluate("""(async () => { const all = await __xw.DB.all(); const r = all.sort((a,b)=>b.savedAt-a.savedAt)[0];
            r.shading = { P: { '0,0': ['stripes', '#689ef6'], '0,1': ['solid', '#fdc470'] } }; r.id = 'oldfmt'; await __xw.DB.put(r); await __xw.loadSession(r);
            return [0,1].map(k => document.querySelector(`#shadegrid [data-k="${k}"]`).getAttribute('style')); })()""")
        print('old format renders:', all(old), '| solid tint', '#fdc470' in (old[1] or ''))
        await pg.add_script_tag(path='/tmp/node_modules/axe-core/axe.min.js')
        for theme in ('light', 'dark'):
            await pg.evaluate(f"document.documentElement.dataset.theme = '{theme}'")
            v = await pg.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21aa','wcag22aa']})).violations.map(v => v.id + ':' + v.nodes.length)")
            print('axe', theme, v)
        print('errors:', errs)
        await ctx.close()
asyncio.run(main())
