// M1 (aborted fill checks), M2 (early stop counts only this run), M5 (one failing job doesn't end the stage),
// M10 (tool errors are reported, never read as "no fill")
const test = require('node:test'), assert = require('node:assert');
const { mkEngine, blankRows } = require('./helpers.js');
const PAT = '_ _ _ _ _\n'.repeat(5);
const withLayout = e => { e.loadJSON({ layouts: [{ id: 1, family: 'f', rows: blankRows(5), patterns: [] }] }); return e.layouts[0]; };

test('a fill check that is cancelled or crashes is not stored and runs again later', async () => {
  for (const code of [-3, -9, -1]) {
    let calls = 0;
    const e = mkEngine({ answer: j => { if (j.tool === 'acsolve') calls++; return { code, stdout: '', stderr: '', timedOut: code === -9 }; } });
    const L = withLayout(e), rec = { pattern: PAT, dead: 0, wipe: 0 };
    await e.checkFill(L, rec);
    assert.ok(rec.fill !== 'unknown' && rec.fill !== 'unsat', `code ${code}: fill=${rec.fill}`);
    assert.ok(!e.toJSON().fillChecked.some(([k]) => k.startsWith('1|')), `code ${code}: not saved with the session`);
    await e.checkFill(L, rec);
    assert.strictEqual(calls, 2, `code ${code}: checked again`);
  }
});

test('a real solver timeout is still remembered (no endless re-checks)', async () => {
  let calls = 0;
  const e = mkEngine({ answer: j => { if (j.tool === 'acsolve') calls++; return { code: 0, stdout: 'RESULT timeout time 60s nodes 9\n', stderr: '' }; } });
  const L = withLayout(e), rec = { pattern: PAT, dead: 0, wipe: 0 };
  await e.checkFill(L, rec); await e.checkFill(L, rec);
  assert.strictEqual(calls, 1);
});

test('a tool error is reported and never treated as "no fill (proven)"', async () => {
  const logs = [];
  const e = mkEngine({ engine: { log: m => logs.push(m) }, answer: () => ({ code: 0, stdout: 'RESULT error too many 6-letter words (270001; at most 262144)\n', stderr: '' }) });
  const L = withLayout(e), rec = { pattern: PAT, dead: 0, wipe: 0 };
  await e.checkFill(L, rec);
  assert.notStrictEqual(rec.fill, 'unsat');
  assert.ok(logs.some(m => /too many 6-letter words/.test(m)), 'the error is in the log');
});

test('"stop early at N failing slots" ignores patterns from earlier runs', () => {
  const e = mkEngine();
  e.loadJSON({ layouts: [{ id: 1, family: 'f', rows: blankRows(5), patterns: [{ pattern: PAT, dead: 0, wipe: 1, struct: 0, conn: 1 }] }] });
  e.beginRun();
  assert.strictEqual(e.hasClean(0, 1), false);
  e.layouts[0].patterns.push({ pattern: PAT.replace('_', '#'), dead: 0, wipe: 1, run: e.runId });
  assert.strictEqual(e.hasClean(0, 1), true);
});

test('a job that throws is logged and counted; the others carry on', async () => {
  const logs = []; let unhandled = 0; const h = () => unhandled++;
  process.on('unhandledRejection', h);
  const e = mkEngine({ engine: { log: m => logs.push(m) } });
  const pending = new Map();
  e.trackJob(pending, Promise.reject(new Error('boom')), 1);
  e.trackJob(pending, Promise.resolve(7), 1);
  await new Promise(r => setTimeout(r, 20));
  process.off('unhandledRejection', h);
  assert.strictEqual(pending.size, 0);
  assert.strictEqual(e.stats.jobErrors, 1);
  assert.ok(logs.some(m => /boom/.test(m)));
  assert.strictEqual(unhandled, 0);
});
