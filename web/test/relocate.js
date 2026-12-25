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
const mods = {}; for (const t of ['exact4', 'exact_struct', 'exact_pat2', 'patac6', 'pateval', 'lnsrepair', 'acsolve', 'jointrep']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname + '/../wasm/' + t + '.wasm'));
const makeWorker = () => { const w = new Worker(__dirname + '/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, { 'xw.txt': enc.encode(words.join('\n') + '\n'), 'groups.txt': enc.encode(E.groupsFileText(groups)) });
const t0 = Date.now();
const eng = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), minScore: MIN, fillCheckSecs: 20,
  dictFor: s => enc.encode(byScore(s).join('\n') + '\n'), wordScore: wl, log: m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`) });
eng.longMax = +(process.env.LM || 12);
(async () => {
  eng.loadJSON(exp.results);
  const over = eng.layouts.filter(L => eng.overLong(L)).length;
  console.log(`layouts ${eng.layouts.length}, over the ${eng.longMax}-letter limit: ${over}`);
  // LONG lines from pateval: layout #582 has a 20-letter open across slot
  const L582 = eng.layouts.find(L => L.id === 582);
  const ev = await eng.evalPattern(L582, L582.best.pattern);
  console.log('#582 stored', L582.best.dead, L582.best.wipe, '-> with limit', ev.dead, ev.wipe, 'long slots', JSON.stringify(ev.wipes.filter(w => w[4])));
  const top = eng.ranked().filter(L => L.best && L.best.pattern).slice(0, +(process.env.K || 6));
  for (const L of top) {
    const ev0 = await eng.evalPattern(L, L.best.pattern); Object.assign(L.best, ev0);
    const nc = eng.relocateCandidates(L, L.best).length;
    const base = Object.assign({}, L, { patterns: [], best: null });
    const pb = eng.anneal(base, L.best.pattern, 20, 2, 3.0, {}, 'anneal');
    eng.debugReloc = []; const r = await eng.relocateRepair(L, +(process.env.B || 12), 20); await pb;
    console.log(`#${L.id}: ${ev0.dead} dead ${ev0.wipe} failing, ${nc} relocation candidates -> relocate: ${r ? `${r.dead} dead ${r.wipe} failing (new layout)` : 'no improvement'}; plain 20 s run: ${base.best ? `${base.best.dead} dead ${base.best.wipe} failing` : '-'}  [${eng.debugReloc.slice(0, 6).join(' ')}]`);
  }
  console.log('stats', JSON.stringify({ relocRuns: eng.stats.relocRuns, relocKept: eng.stats.relocKept }));
  check((eng.stats.relocRuns || 0) > 0, 'theme-word relocation ran on the near misses');
  check(eng.stats.jobErrors === 0, 'no job errors');
  finish(pool);
})();
