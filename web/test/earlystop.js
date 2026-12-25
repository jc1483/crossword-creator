// Checks early stop: a 0/0 target needs a real fill (a clean pattern alone, or one proven unfillable, does not stop the stage);
// a 0 dead / 2 failing target stops soon after such a pattern appears and cancels the stage's jobs.
const { Worker } = require('worker_threads'); const fs = require('fs'); const E = require('../js/engine.js');
const N = 23, TB = 116, minWhite = 413;
const wl = E.parseWordlist(fs.readFileSync(__dirname + '/../wordlist30.txt', 'utf8'));
const words = [...wl].filter(([w, s]) => s >= 50).map(([w]) => w).sort();
const groups = E.parseGroups(fs.readFileSync(__dirname + '/fixtures/groups22.txt', 'utf8').split('\n').filter(Boolean).map(l => l.split(' ').slice(1).join(' ')).join('\n'));
const mods = {}; for (const t of ['layout', 'exact4', 'exact_struct', 'exact_pat2', 'patac6', 'pateval', 'lnsrepair']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname + '/../wasm/' + t + '.wasm'));
const enc = new TextEncoder();
const makeWorker = () => { const w = new Worker(__dirname + '/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, { 'xw.txt': enc.encode(words.join('\n') + '\n'), 'groups.txt': enc.encode(E.groupsFileText(groups)) });
const t0 = Date.now();
const assert = (c, m) => { if (!c) { console.error('FAIL: ' + m); pool.stop(); process.exit(1); } console.log('ok: ' + m); };
const eng = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), log: m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`) });
(async () => {
  const unsat = { dead: 0, wipe: 0, wipes: [], fill: 'unsat', run: eng.runId }, two = { dead: 0, wipe: 2, wipes: [], run: eng.runId };   // found in this run
  eng.layouts.push({ id: 998, family: 'fake0', g: [], ents: [], patterns: [unsat], best: unsat, score: 0 });
  assert(!eng.hasClean(0, 0) && !eng.hasClean(0, 2), 'an unfillable clean pattern meets neither target');
  setTimeout(() => { eng.layouts.push({ id: 999, family: 'fake', g: [], ents: [], patterns: [two], best: two, score: 0 }); console.log('injected a 0 dead / 2 failing pattern at', ((Date.now() - t0) / 1000).toFixed(0), 's'); }, 25000);
  await eng.layoutStage({ minutes: 1.5, stopAt: { dead: 0, wipe: 2 } });
  const tEnd = (Date.now() - t0) / 1000; assert(tEnd < 45, `the layout stage ends soon after the 0/2 pattern appears (${tEnd.toFixed(1)} s)`);
  assert(!eng.hasClean(0, 0), 'no fill yet, so the 0/0 target is not met');
  const r = await eng.eliteStage({ minutes: 1, stopAt: { dead: 0, wipe: 2 } });
  assert(r && r.skipped, 'the refine stage is skipped: a qualifying pattern already exists in this run');
  const old = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), log: () => {} });
  old.loadJSON(JSON.parse(JSON.stringify(eng.toJSON()))); old.beginRun();
  assert(!old.hasClean(0, 2), 'after a reload, patterns from the earlier run do not count for this run');
  console.log('PASS');
  pool.stop(); process.exit(0);
})();
