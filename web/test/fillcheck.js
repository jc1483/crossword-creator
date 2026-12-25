// Fill check + fallback + new fill stage on the user's layout #1434 (21x21, 74%, min score 50; clean pattern proven unfillable at 50+)
const { Worker } = require('worker_threads'); const fs = require('fs');
const E = require('../js/engine.js');
const { check, finish } = require('./check.js');
const N = 21, fill = 0.74, TB = Math.floor(N * N * (1 - fill) + 1e-9), minWhite = Math.ceil(N * N * fill - 1e-9), MIN = 50;
const wl = E.parseWordlist(fs.readFileSync(__dirname + '/../wordlist30.txt', 'utf8'));
const byScore = s => [...wl].filter(([w, sc]) => sc >= s).map(([w]) => w).sort();
const words = byScore(MIN), enc = new TextEncoder();
const exp = JSON.parse(fs.readFileSync(__dirname + '/../../archive/exports/user_run_20261222-1506.json', 'utf8'));
const groups = E.parseGroups(exp.familiesText.split('\n').map(l => l.replace(/^[+]/, '').replace(/^\?\+/, '?')).join('\n'));
const mods = {}; for (const t of ['layout', 'exact4', 'exact_struct', 'exact_pat2', 'patac6', 'pateval', 'lnsrepair', 'acsolve', 'jointrep']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname + '/../wasm/' + t + '.wasm'));
const makeWorker = () => { const w = new Worker(__dirname + '/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, { 'xw.txt': enc.encode(words.join('\n') + '\n'), 'groups.txt': enc.encode(E.groupsFileText(groups)) });
const t0 = Date.now();
const eng = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), minScore: MIN, fillCheckSecs: +(process.env.FC || 60),
  dictFor: s => enc.encode(byScore(s).join('\n') + '\n'), wordScore: wl, log: m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`) });
(async () => {
  const rows = fs.readFileSync(__dirname + '/fixtures/rows_1434.txt', 'utf8').trim().split('\n');
  const g = rows.map(r => [...r.trim()].map(c => c === '.' ? null : c));
  const pat = fs.readFileSync(__dirname + '/fixtures/pat_1434.txt', 'utf8');
  const L = await eng.importLayout(g, pat);
  console.log('best', L.best && L.best.dead, L.best && L.best.wipe, 'fill', L.best && L.best.fill);
  if (process.env.TAMODE) eng.taMode = process.env.TAMODE;   // theme alternates in the fill: off | on | ab
  if (process.env.STAGE) await eng.fillStage({ minutes: +(process.env.STAGE), topK: 1, restartSecs: 60 });
  // MORE=minutes: a second run on the same engine after a fill, as the app does (it used to stop at once): it should keep finding fills
  if (process.env.MORE && eng.solution) {
    eng.moreFills = true; eng.fillsAtStart = eng.fillCount(); eng.stopFlag = false;
    console.log('second run: fills at start', eng.fillsAtStart, 'hasClean(0,0) at start', eng.hasClean(0, 0));
    await eng.fillStage({ minutes: +process.env.MORE, topK: 1, restartSecs: 30 });
    console.log('second run: fills now', eng.fillCount(), 'new', eng.fillCount() - eng.fillsAtStart, 'hasClean(0,0)', eng.hasClean(0, 0));
  }
  // wait for pending fill checks / fallbacks
  for (let i = 0; i < 300 && [...eng.fillChecked.values()].includes('checking'); i++) await new Promise(r => setTimeout(r, 1000));
  for (let i = 0; i < 200 && !eng.fallbacks.length && !eng.solution && eng.layouts.some(x => x.fallbackTried) && pool.busy; i++) await new Promise(r => setTimeout(r, 1000));
  console.log('fill states', JSON.stringify([...eng.fillChecked.values()]), 'stats', JSON.stringify(eng.stats));
  console.log('solution', !!eng.solution, 'fallbacks', eng.fallbacks.map(f => `${f.score}+ weak ${f.weak.length}: ${f.weak.slice(0, 8).map(w => w.w + ':' + w.score).join(' ')}`));
  console.log('hasClean(0,0)', eng.hasClean(0, 0), 'hasClean(0,2)', eng.hasClean(0, 2));
  fs.writeFileSync('/tmp/fillcheck_session.json', JSON.stringify(eng.toJSON()));
  if (eng.taRuns.length) console.log('taRuns', eng.taRuns.length, JSON.stringify(eng.taRuns.slice(0, 4)), 'fills by arm', eng.stats.taFills0 || 0, eng.stats.taFills1 || 0, 'changes', JSON.stringify(eng.solution && eng.solution.themeChanges));
  if (eng.rcRuns.length) console.log('rcRuns', eng.rcRuns.length, JSON.stringify(eng.rcRuns.slice(0, 4)), 'recomb runs', eng.stats.recombRuns || 0, 'no child', eng.stats.recombNoChild || 0);
  if (eng.abRuns.length) console.log('abRuns', eng.abRuns.length, JSON.stringify(eng.abRuns.slice(0, 3)), 'fills by arm', eng.stats.abFills0 || 0, eng.stats.abFills1 || 0);
  fs.writeFileSync('/tmp/fillcheck_export.json', JSON.stringify({ config: { minScore: MIN }, cores: 2, results: eng.exportJSON() }));
  check(eng.stats.jobErrors === 0 && eng.stats.toolErrors === 0, 'no job or tool errors');
  if (process.env.STAGE) check(!!eng.solution, 'the black-square search fills layout #1434');
  if (process.env.MORE) check(eng.fillCount() > (eng.fillsAtStart || 0), 'a second run on a filled session finds more fills');
  finish(pool);
})();
