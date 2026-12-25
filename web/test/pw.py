"""Shared helpers for the Playwright browser tests (python3 web/test/<test>.py).
Chrome: env CHROME (default /usr/bin/google-chrome). axe-core: env AXE (default node_modules/axe-core/axe.min.js
next to the repo, else /tmp/node_modules/axe-core/axe.min.js)."""
import os, sys, pathlib, tempfile, contextlib
from playwright.async_api import async_playwright
WEB = pathlib.Path(__file__).resolve().parent.parent
ROOT = WEB.parent
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
READY = "document.getElementById('run') && !document.getElementById('run').disabled"
_fails = []
def check(cond, msg):
    print(('ok: ' if cond else 'FAIL: ') + msg)
    if not cond: _fails.append(msg)
def finish():
    if _fails: print(f'{len(_fails)} check(s) failed'); sys.exit(1)
    print('PASS')
def axe_path():
    for p in [os.environ.get('AXE'), ROOT / 'node_modules/axe-core/axe.min.js', '/tmp/node_modules/axe-core/axe.min.js']:
        if p and pathlib.Path(p).exists(): return str(p)
    return None
@contextlib.asynccontextmanager
async def browser(width=1440, height=1000, profile=None):
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(profile or tempfile.mkdtemp(), executable_path=CHROME, args=['--no-sandbox'], viewport={'width': width, 'height': height})
        try: yield ctx
        finally: await ctx.close()
async def open_app(ctx, errs=None):
    pg = await ctx.new_page()
    if errs is not None: pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    await pg.goto((WEB / 'index.html').as_uri())
    await pg.wait_for_function(READY, timeout=180000)
    return pg
async def records(pg):
    return await pg.evaluate("async () => (await window.__xw.DB.all()).map(r => ({id: r.id, name: r.name, clues: Object.keys(r.clues||{}).length, pasted: !!r.pasted, shading: Object.keys(r.shading||{}).length, layouts: (r.engine && r.engine.layouts || []).length}))")
