// Fill-word length limit + theme-word relocation on the user's A/B export (21x21, 74%, min score 50)
const { Worker } = require('worker_threads'); const fs = require('fs');
const E = require('../js/engine.js');
const { check, finish } = require('./check.js');
const N = 21, fill = 0.74, TB = Math.floor(N * N * (1 - fill) + 1e-9), minWhite = Math.ceil(N * N * fill - 1e-9), MIN = 50;
const wl = E.parseWordlist(fs.readFileSync(__dirname + '/../wordlist30.txt', 'utf8'));
const byScore = s => [...wl].filter(([w, sc]) => sc >= s).map(([w]) => w).sort();
const words = byScore(MIN), enc = new TextEncoder();
const exp = JSON.parse(fs.readFileSync(__dirname + '/../../archive/exports/user_run_20261222-1814.json', 'utf8'));
const zlib = require('zlib'); global.window = {}; eval(fs.readFileSync(__dirname + '/../js/english.js', 'utf8'));
const ENGLISH = new Set(zlib.gunzipSync(Buffer.from(window.ENGLISH_GZ_B64, 'base64')).toString().split('\n'));
// families as the app builds them: a + prefix adds the common forms of every word (kept only if in ENABLE)
const groups = exp.familiesText.split('\n').filter(l => l.trim()).map(l => { const opt = /^\?/.test(l), forms = /^\??\+/.test(l);
  const ws = l.replace(/^\??\+?/, '').trim().split(/\s+/).map(w => w.toLowerCase()); const all = new Set(ws);
  if (forms) for (const w of ws) for (const x of E.wordForms(w, ENGLISH)) all.add(x);
  return { words: [...all], required: !opt }; });
const mods = {}; for (const t of ['layout', 'exact4', 'exact_struct', 'exact_pat2', 'patac6', 'pateval', 'lnsrepair', 'acsolve', 'jointrep']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname + '/../wasm/' + t + '.wasm'));
const makeWorker = () => { const w = new Worker(__dirname + '/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, { 'xw.txt': enc.encode(words.join('\n') + '\n'), 'groups.txt': enc.encode(E.groupsFileText(groups)) });
const t0 = Date.now();
const eng = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), minScore: MIN, fillCheckSecs: 20,
  dictFor: s => enc.encode(byScore(s).join('\n') + '\n'), wordScore: wl, log: m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`) });
eng.longMax = +(process.env.LM || 12);
(async () => {
  // layout stage with the new checks (line check, word-aware line check in exact4, no structure check)
  eng.seed = 7; const t1 = Date.now();
  // weak-word budget on: no layout-stage job may carry it (it is for the last two stages only)
  if (process.env.WK) { eng.weakMax = +process.env.WK; const orig = pool.run.bind(pool); eng.budgetJobs = 0; eng.dictJobs = 0;
    pool.run = j => { if (j.dictExtra !== undefined) eng.dictJobs++; if (j.budget) eng.budgetJobs++; return orig(j); }; }
  await eng.layoutStage({ minutes: +(process.env.MIN || 1.5), runSecs: 15 });
  const reasons = {}; for (const r of eng.rejected) { const k = r.reason.replace(/:.*/, '').replace(/\d+\+ letters \(limit \d+\)/, 'N+ letters'); reasons[k] = (reasons[k] || 0) + 1; }
  console.log('stats', JSON.stringify({ evaluated: eng.stats.evaluated, passing: eng.stats.passing, withStart: eng.stats.withStart, probed: eng.stats.probed, lineWords: eng.stats.lineWords, forcedLong: eng.stats.forcedLong, forcedImpossible: eng.stats.forcedImpossible }));
  console.log('rejected', JSON.stringify(reasons), 'best', eng.ranked()[0] && eng.ranked()[0].best ? `${eng.ranked()[0].best.dead} dead ${eng.ranked()[0].best.wipe} failing` : '-', 'secs', ((Date.now() - t1) / 1000).toFixed(0));
  if (process.env.WK) { console.log(`budget check: ${eng.dictJobs} dictionary jobs in the layout stage, ${eng.budgetJobs} with the weak-word budget`);
    if (!eng.dictJobs || eng.budgetJobs) { console.error('FAIL: layout-stage jobs must not use the weak-word budget'); pool.stop(); process.exit(1); } }
  check(eng.stats.evaluated > 0 && eng.stats.withStart > 0, 'layouts are evaluated and some get a starting pattern');
  finish(pool);
})();
