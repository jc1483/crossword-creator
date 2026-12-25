// Streaming layout stage, refine with family time allocation and A/B, new fill stage; user's 22-family theme, 21x21, 74%, 50+
const { Worker } = require('worker_threads'); const fs = require('fs');
const E = require('../js/engine.js');
const { check, finish } = require('./check.js');
const N = 21, fill = 0.74, TB = Math.floor(N * N * (1 - fill) + 1e-9), minWhite = Math.ceil(N * N * fill - 1e-9), MIN = 50;
const wl = E.parseWordlist(fs.readFileSync(__dirname + '/../wordlist30.txt', 'utf8'));
const byScore = s => [...wl].filter(([w, sc]) => sc >= s).map(([w]) => w).sort();
const words = byScore(MIN), enc = new TextEncoder();
const exp = JSON.parse(fs.readFileSync(__dirname + '/../../archive/exports/user_run_20261222-1506.json', 'utf8'));
const groups = E.parseGroups(exp.familiesText.split('\n').map(l => l.replace(/^[+]/, '').replace(/^\?\+/, '?')).join('\n'));
const mods = {}; for (const t of ['layout', 'exact4', 'exact_struct', 'exact_pat2', 'patac6', 'pateval', 'lnsrepair', 'acsolve']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname + '/../wasm/' + t + '.wasm'));
const makeWorker = () => { const w = new Worker(__dirname + '/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, { 'xw.txt': enc.encode(words.join('\n') + '\n'), 'groups.txt': enc.encode(E.groupsFileText(groups)) });
const t0 = Date.now();
const eng = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), minScore: MIN, ab: true,
  dictFor: s => enc.encode(byScore(s).join('\n') + '\n'), wordScore: wl, log: m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`) });
(async () => {
  const M = +(process.env.MIN || 1.5);
  await eng.layoutStage({ minutes: M, runSecs: 15 });
  console.log('after layout', JSON.stringify(eng.stats));
  await eng.eliteStage({ minutes: M, topK: 2, runSecs: 15 });
  console.log('after refine', JSON.stringify(eng.stats), 'famStats', JSON.stringify(eng.famStats));
  await eng.fillStage({ minutes: M, topK: 2, restartSecs: 30 });
  console.log('after fill', JSON.stringify(eng.stats));
  console.log('top', eng.ranked().slice(0, 4).map(L => `#${L.id} ${L.src} probe ${L.probe && L.probe.cost} best ${L.best ? L.best.dead + '/' + L.best.wipe + (L.best.fill ? ' ' + L.best.fill : '') : '-'}`).join(' | '));
  console.log('ab', JSON.stringify(eng.abReport()), 'events by source', JSON.stringify(eng.events.reduce((a, e) => (a[e.source] = (a[e.source] || 0) + 1, a), {})));
  check(eng.layouts.length > 0 && eng.layouts.some(L => L.probe && L.probe.cost < 999), 'the stages make layouts with a starting pattern');
  check(eng.stats.jobErrors === 0, 'no job errors');
  finish(pool);
})();
