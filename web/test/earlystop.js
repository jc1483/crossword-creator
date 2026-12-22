// Checks that a layout stage with stopOnClean ends soon after a clean pattern appears and cancels its jobs.
const { Worker } = require('worker_threads'); const fs = require('fs'); const E = require('../js/engine.js');
const N = 23, TB = 116, minWhite = 413;
const wl = E.parseWordlist(fs.readFileSync(__dirname + '/../wordlist30.txt', 'utf8'));
const words = [...wl].filter(([w, s]) => s >= 50).map(([w]) => w).sort();
const groups = E.parseGroups(fs.readFileSync('/home/claude/cw/ac/groups27.txt', 'utf8').split('\n').filter(Boolean).map(l => l.split(' ').slice(1).join(' ')).join('\n'));
const mods = {}; for (const t of ['layout', 'exact4', 'exact_struct', 'exact_pat2', 'patac6', 'pateval', 'lnsrepair']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname + '/../wasm/' + t + '.wasm'));
const enc = new TextEncoder();
const makeWorker = () => { const w = new Worker(__dirname + '/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, { 'xw.txt': enc.encode(words.join('\n') + '\n'), 'groups.txt': enc.encode(E.groupsFileText(groups)) });
const t0 = Date.now();
const eng = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), log: m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`) });
(async () => {
  // pretend a clean pattern appears 25 s into a 3-minute stage
  setTimeout(() => { eng.layouts.push({ id: 999, family: 'fake', g: [], ents: [], patterns: [], best: { dead: 0, wipe: 0, wipes: [] }, score: 0 }); console.log('injected clean pattern at', ((Date.now() - t0) / 1000).toFixed(0), 's'); }, 25000);
  await eng.layoutStage({ minutes: 3, stopOnClean: true });
  console.log('stage ended at', ((Date.now() - t0) / 1000).toFixed(1), 's; busy workers', pool.busy, 'queued', pool.queue.length);
  const r = await eng.eliteStage({ minutes: 1, stopOnClean: true });
  console.log('elite stage:', JSON.stringify(r));
  pool.stop(); process.exit(0);
})();
