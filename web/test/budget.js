// Weak-word budget through the engine: two fill words of the known #1434 fill are marked weak (score 45);
// strict fill check must fail, budget 2 must fill and report the two weak entries. Usage: WK=0|2 node test/budget.js
// Fill check + fallback + new fill stage on the user's layout #1434 (21x21, 74%, min score 50; clean pattern proven unfillable at 50+)
const { Worker } = require('worker_threads'); const fs = require('fs');
const E = require('../js/engine.js');
const { check, finish } = require('./check.js');
const N = 21, fill = 0.74, TB = Math.floor(N * N * (1 - fill) + 1e-9), minWhite = Math.ceil(N * N * fill - 1e-9), MIN = 50;
const wl = E.parseWordlist(fs.readFileSync(__dirname + '/../wordlist30.txt', 'utf8'));
const byScore = s => [...wl].filter(([w, sc]) => sc >= s).map(([w]) => w).sort();
const WEAK = new Set(['kodiak', 'catacomb']);   // pretend these two fill words score 45
for (const w of WEAK) wl.set(w, 45);
const words = byScore(MIN).filter(w => !WEAK.has(w)), enc = new TextEncoder();
const exp = JSON.parse(fs.readFileSync(__dirname + '/../../archive/exports/user_run_20261222-1506.json', 'utf8'));
const groups = E.parseGroups(exp.familiesText.split('\n').map(l => l.replace(/^[+]/, '').replace(/^\?\+/, '?')).join('\n'));
const mods = {}; for (const t of ['layout', 'exact4', 'exact_struct', 'exact_pat2', 'patac6', 'pateval', 'lnsrepair', 'acsolve', 'jointrep']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname + '/../wasm/' + t + '.wasm'));
const makeWorker = () => { const w = new Worker(__dirname + '/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, { 'xw.txt': enc.encode(words.join('\n') + '\n'), 'xwb.txt': enc.encode([...WEAK].map(w => w + '*').join('\n') + '\n'), 'groups.txt': enc.encode(E.groupsFileText(groups)) });
const t0 = Date.now();
const eng = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), minScore: MIN, fillCheckSecs: +(process.env.FC || 60), weakMax: +(process.env.WK || 0), weakFloor: 40,
  dictFor: s => enc.encode(byScore(s).join('\n') + '\n'), wordScore: wl, log: m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`) });
(async () => {
  const rows = fs.readFileSync(__dirname + '/fixtures/rows_1434.txt', 'utf8').trim().split('\n');
  const g = rows.map(r => [...r.trim()].map(c => c === '.' ? null : c));
  const pat = fs.readFileSync(__dirname + '/fixtures/sat1434.txt', 'utf8').trim().split('\n').map(r => r.trim().split(/\s+/).map(t => t === '#' ? '.' : (t === '.' ? '_' : t)).join(' ')).join('\n') + '\n';
  const L = await eng.importLayout(g, pat);
  console.log('best', L.best && L.best.dead, L.best && L.best.wipe, 'fill', L.best && L.best.fill);
  if (process.env.STAGE) await eng.fillStage({ minutes: +(process.env.STAGE), topK: 1, restartSecs: 60 });
  // wait for pending fill checks / fallbacks
  for (let i = 0; i < 300 && [...eng.fillChecked.values()].includes('checking'); i++) await new Promise(r => setTimeout(r, 1000));
  for (let i = 0; i < 200 && !eng.fallbacks.length && !eng.solution && eng.layouts.some(x => x.fallbackTried) && pool.busy; i++) await new Promise(r => setTimeout(r, 1000));
  console.log('fill states', JSON.stringify([...eng.fillChecked.values()]), 'stats', JSON.stringify(eng.stats));
  console.log('weak entries in the solution:', JSON.stringify(eng.solution && eng.solution.weak));
  console.log('solution', !!eng.solution, 'fallbacks', eng.fallbacks.map(f => `${f.score}+ weak ${f.weak.length}: ${f.weak.slice(0, 8).map(w => w.w + ':' + w.score).join(' ')}`));
  console.log('hasClean(0,0)', eng.hasClean(0, 0), 'hasClean(0,2)', eng.hasClean(0, 2));
  fs.writeFileSync('/tmp/fillcheck_session.json', JSON.stringify(eng.toJSON()));
  check(eng.stats.jobErrors === 0, 'no job errors');
  if (process.env.WK === '0') check(!eng.solution, 'with no weak words allowed the grid does not fill');
  if (+process.env.WK >= 2) check(!!eng.solution && eng.solution.weak && eng.solution.weak.length === 2, 'budget 2 fills and reports both weak entries');
  finish(pool);
})();
