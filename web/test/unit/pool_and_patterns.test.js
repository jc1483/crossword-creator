// m1: duplicate patterns are stored once and fills compare in one text form; m2: a crashed worker ends its job and is replaced
const test = require('node:test'), assert = require('node:assert');
const { E, mkEngine, blankRows } = require('./helpers.js');
const PAT = '_ _ _ _ _\n'.repeat(5);

test('the same pattern registered twice is stored once', () => {
  const e = mkEngine(); e.loadJSON({ layouts: [{ id: 1, family: 'f', rows: blankRows(5), patterns: [] }] }); const L = e.layouts[0];
  e.addPattern(L, { pattern: PAT, dead: 0, wipe: 2 }); e.addPattern(L, { pattern: PAT, dead: 0, wipe: 2 });
  assert.strictEqual(L.patterns.length, 1);
});

test('a solver fill comes back in the normal grid text form (no trailing spaces)', async () => {
  const out = 'RESULT solved time 0.1s nodes 3\n' + 'A B C D E \n'.repeat(5);
  const e = mkEngine({ answer: () => ({ code: 0, stdout: out, stderr: '' }) });
  e.loadJSON({ layouts: [{ id: 1, family: 'f', rows: blankRows(5), patterns: [] }] });
  const r = await e.solveFill(e.layouts[0], PAT, 50, 5);
  assert.strictEqual(r.status, 'solved');
  assert.strictEqual(r.grid, 'A B C D E\n'.repeat(5));
});

test('a worker that crashes ends its job with code -1 and is replaced', async () => {
  let made = 0;
  const makeWorker = () => { made++; const w = { onmessage: null, onerror: null, terminate() {},
    postMessage(m) { setTimeout(() => { if (m.cmd === 'init') w.onmessage({ data: { type: 'ready' } }); else if (made === 1) w.onerror({ message: 'boom' }); else w.onmessage({ data: { type: 'done', id: m.id, code: 0, stdout: 'fine', stderr: '' } }); }, 5); } };
    return w; };
  const pool = new E.Pool(1, makeWorker, {}, {});
  const r1 = await Promise.race([pool.run({ tool: 'x' }), new Promise(r => setTimeout(() => r('hung'), 1000))]);
  assert.notStrictEqual(r1, 'hung', 'the job ended');
  assert.strictEqual(r1.code, -1);
  const r2 = await Promise.race([pool.run({ tool: 'x' }), new Promise(r => setTimeout(() => r('hung'), 1000))]);
  assert.strictEqual(r2.stdout, 'fine', 'the next job runs on a new worker');
  pool.stop();
});
