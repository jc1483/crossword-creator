// Apples-to-apples layout-search benchmark: env GPW, RMW (generator weights), PICK (1 = pick snapshots by v3), MIN, W, N, FILL
const { Worker } = require('worker_threads'); const fs = require('fs'); const E = require('../js/engine.js');
const N = +(process.env.N || 21), fill = +(process.env.FILL || 0.74), TB = Math.floor(N * N * (1 - fill) + 1e-9), minWhite = Math.ceil(N * N * fill - 1e-9);
const wl = E.parseWordlist(fs.readFileSync(__dirname + '/../wordlist30.txt', 'utf8'));
const words = [...wl].filter(([w, s]) => s >= 50).map(([w]) => w).sort();
const groups = E.parseGroups(fs.readFileSync(__dirname + '/fixtures/groups22.txt', 'utf8').split('\n').filter(Boolean).map(l => l.split(' ').slice(1).join(' ')).join('\n'));
const mods = {}; for (const t of ['layout', 'exact4', 'exact_struct', 'exact_pat2', 'patac6', 'pateval', 'lnsrepair']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname + '/../wasm/' + t + '.wasm'));
const enc = new TextEncoder();
const makeWorker = () => { const w = new Worker(__dirname + '/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(+(process.env.W || 2), makeWorker, mods, { 'xw.txt': enc.encode(words.join('\n') + '\n'), 'groups.txt': enc.encode(E.groupsFileText(groups)) });
const eng = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), log: () => {},
  genWeights: { GPW: +(process.env.GPW || 0), RMW: +(process.env.RMW || 0) }, pickByScore: process.env.PICK === '1' });
(async () => {
  await eng.layoutStage({ minutes: +(process.env.MIN || 4), runSecs: 40 });
  const Ls = eng.layouts, probed = Ls.filter(L => L.probe), st = probed.filter(L => L.probe.cost < 999).map(L => L.probe.cost).sort((a, b) => a - b);
  const med = a => a.length ? a[Math.floor(a.length / 2)] : null;
  console.log(JSON.stringify({ GPW: eng.genWeights.GPW, RMW: eng.genWeights.RMW, pick: eng.pickByScore, runs: eng.stats.layoutRuns, kept: Ls.length, probed: probed.length,
    withStart: st.length, startRate: +(st.length / Math.max(1, probed.length)).toFixed(2), bestCost: st[0] ?? null, top5: st.slice(0, 5), medianCost: med(st),
    meanV3: +(Ls.reduce((a, L) => a + L.score, 0) / Math.max(1, Ls.length)).toFixed(2), meanGap1: +(Ls.reduce((a, L) => a + L.feat.gap1, 0) / Math.max(1, Ls.length)).toFixed(1) }));
  pool.stop(); process.exit(0);
})();
