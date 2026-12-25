# Phase 4 UI fixes: M7 (Run starts once), M8 (a failed save is reported, not stuck), M9 (unchanged sessions are not re-saved;
# the session list reads only small records), M12 (focus stays on a row; the ticking status is not a live region),
# M13 (blocked clipboard and family replace are visible and undoable), M14 (non-square pasted grids), m3 (settings checked)
import asyncio, json
from pw import browser, open_app, check, finish, ROOT
EXPORT = ROOT / 'archive/exports/user_run_20261223-0843.json'
LOGTXT = "document.getElementById('log').textContent"
async def main():
    async with browser() as ctx:
        errs = []; pg = await open_app(ctx, errs)
        # m3: an impossible fill % stops the run with a message next to the field
        await pg.evaluate("() => { const f = document.getElementById('fill'); f.value = 150; f.dispatchEvent(new Event('change')); document.getElementById('run').click(); }")
        await pg.wait_for_timeout(1500)
        check('Run started' not in await pg.evaluate(LOGTXT), 'fill 150 % does not start a run')
        check(await pg.evaluate("(() => { const m = document.getElementById('fill-msg'); return !!m && m.textContent.length > 5 && m.offsetParent !== null; })()"), 'a message shows next to the fill field')
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        await pg.evaluate("() => { const f = document.getElementById('fill'); f.value = 76; f.dispatchEvent(new Event('change')); }")
        # M7: a double click on Run starts one run
        await pg.evaluate("""() => { for (const s of ['st-elite','st-full','st-fill']) document.getElementById(s).checked = false;
            document.getElementById('min-layout').value = 0.5; document.getElementById('workers').value = 1;
            const b = document.getElementById('run'); b.click(); b.click(); }""")
        await pg.wait_for_timeout(4000)
        n = (await pg.evaluate(LOGTXT)).count('Run started')
        await pg.click('#stop'); await pg.wait_for_timeout(3000)
        check(n == 1, f'a double click starts one run ({n} runs started)')
        # M13: blocked clipboard is reported on screen; Replace families can be undone
        await pg.evaluate("() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); document.getElementById('copyfams').click(); }")
        await pg.wait_for_timeout(800)
        check(await pg.evaluate("[...document.querySelectorAll('#notices .notice, p.msg')].some(e => e.offsetParent !== null && /clipboard/i.test(e.textContent))"), 'a blocked clipboard shows a visible message')
        n0 = await pg.evaluate("document.querySelectorAll('#fams .fam').length")
        await pg.evaluate("location.hash = '#theme'"); await pg.wait_for_timeout(300)
        await pg.evaluate("() => { document.getElementById('bulkbox').open = true; document.getElementById('bulk').value = '+foo bar'; document.getElementById('bulkload').click(); }")
        await pg.wait_for_timeout(300)
        n1 = await pg.evaluate("document.querySelectorAll('#fams .fam').length")
        undo = await pg.query_selector('#fam-undo')
        if undo: await undo.click(); await pg.wait_for_timeout(300)
        n2 = await pg.evaluate("document.querySelectorAll('#fams .fam').length")
        check(n1 == 1 and undo is not None and n2 == n0, f'Replace families can be undone ({n0} -> {n1} -> {n2})')
        # M14: a 3x5 pasted grid shows 15 squares and a click lands on the square clicked
        await pg.evaluate("location.hash = '#puzzle'"); await pg.wait_for_timeout(300); await pg.click('#pz-paste-d > summary')
        await pg.fill('#pz-pastebox', 'ABCDE\nF#GHI\nJKLMN'); await pg.click('#pz-usepaste'); await pg.wait_for_timeout(600)
        sq = await pg.evaluate("document.querySelectorAll('#shadegrid [data-k]').length")
        await pg.locator('#shadegrid [data-k="3"]').click(); await pg.wait_for_timeout(300)
        keys = await pg.evaluate("(() => { const s = window.__xw.shading && window.__xw.shading(); return s ? Object.keys(s.P || {}) : null; })()")
        check(sq == 15 and keys == ['0,3'], f'3x5 grid: 15 squares, the 4th square is row 1 column 4 ({sq} squares, shaded {keys})')
        # M8: a save that the browser aborts (storage full) ends with a visible message instead of hanging
        r = await pg.evaluate("""async () => { window.__xw.engine.update(); const orig = IDBObjectStore.prototype.put;
            IDBObjectStore.prototype.put = function (v) { const q = orig.call(this, v); this.transaction.abort(); return q; };
            const t = await Promise.race([window.__xw.saveSession('test').then(() => 'done', () => 'rejected'), new Promise(r => setTimeout(() => r('hung'), 8000))]);
            IDBObjectStore.prototype.put = orig; return t; }""")
        check(r != 'hung', f'an aborted save does not hang ({r})')
        check(await pg.evaluate("[...document.querySelectorAll('#notices .notice')].some(e => /could not save/i.test(e.textContent))"), 'the failed save is reported on screen')
        # M9 + M12 on the overnight export (13,002 layouts)
        j = json.loads(EXPORT.read_text())
        await pg.evaluate("rec => window.__xw.loadSession(rec)", {'id': 'big', 'name': 'Overnight', 'settings': j['settings'], 'engine': j['results'], 'savedAt': 0})
        await pg.wait_for_function("window.__xw.engine.layouts.length > 10000 && window.__xw.engine.layouts.every(L => L.featKey !== 'stale')", timeout=300000)
        await pg.wait_for_timeout(1000)
        await pg.evaluate("window.__xw.saveSession('first')")
        t = await pg.evaluate("async () => { const t0 = performance.now(); await window.__xw.saveSession(); return performance.now() - t0; }")
        check(t < 60, f'an unchanged session is not written again ({t:.0f} ms)')
        t = await pg.evaluate("async () => { const t0 = performance.now(); await window.__xw.renderSessions(); return performance.now() - t0; }")
        check(t < 60, f'the session list reads only small records ({t:.0f} ms)')
        check(await pg.evaluate("(() => { const s = document.getElementById('status'); return !s.hasAttribute('aria-live') && s.getAttribute('role') !== 'status'; })()"), 'the ticking status line is not a live region')
        await pg.evaluate("location.hash = '#results'"); await pg.wait_for_timeout(300)
        rid = await pg.evaluate("(() => { const r = document.querySelector('#rows tr[data-id]'); r.focus(); return r.dataset.id; })()")
        await pg.evaluate("window.__xw.engine.update()"); await pg.wait_for_timeout(900)
        now = await pg.evaluate("(() => { const a = document.activeElement; return a && a.dataset ? a.dataset.id || a.tagName : null; })()")
        check(now == rid, f'focus stays on the same layout row after an update ({rid} -> {now})')
        check(not errs, f'no page errors ({errs[:2]})')
    finish()
asyncio.run(main())
