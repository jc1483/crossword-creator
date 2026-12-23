// Fill improvement (engine.polishFill / queuePolish) on 2 fills of export 16:15 with the app's wasm solver; checks the improved
// fills pass verifySolution, keep the black squares and theme letters, and never get a lower 10-weakest average.
const { Worker } = require('worker_threads'); const fs = require('fs'), zlib = require('zlib');
const E = require('../js/engine.js');
const exp = JSON.parse(fs.readFileSync('/home/claude/crossword-creator/bench/fit_v3/user_run_20261223-1615.json', 'utf8')), st = exp.settings, R = exp.results;
const N = R.N, MIN = +st.minscore;
const main = E.parseWordlist(fs.readFileSync(__dirname + '/../wordlist30.txt', 'utf8'));
const b64 = fs.readFileSync(__dirname + '/../js/wordlist_extra.js', 'utf8').match(/"([A-Za-z0-9+/=]{1000,})"/)[1];
const W = new Map(E.parseWordlist(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString())); for (const [w, s] of main) W.set(w, s);
const enc = new TextEncoder(), cache = new Map();
const dictFor = s => { if (!cache.has(s)) cache.set(s, enc.encode([...W].filter(([w, v]) => v >= s).map(([w]) => w).sort().join('\n') + '\n')); return cache.get(s); };
// families as the app builds them: a '+' line also gets its words' forms (plural, past, -ing, +y) that are ENABLE words
const EN = new Set(zlib.gunzipSync(Buffer.from(fs.readFileSync(__dirname + '/..' + '/js/english.js', 'utf8').match(/"([A-Za-z0-9+/=]+)"/)[1], 'base64')).toString().split('\n'));
const groups = exp.familiesText.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const fl = l.match(/^[?+]*/)[0], ws = l.slice(fl.length).trim().split(/[\s,]+/).map(w => w.toLowerCase().replace(/[^a-z]/g, '')).filter(w => w.length >= 2);
  const have = new Set(ws); if (fl.includes('+')) for (const w of ws) for (const x of E.wordForms(w, EN)) have.add(x); return { words: [...have], required: !fl.includes('?') }; });
const mods = { acsolve: new WebAssembly.Module(fs.readFileSync(__dirname + '/../wasm/acsolve.wasm')) };
const makeWorker = () => { const w = new Worker(__dirname + '/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, {});
const logs = [];
const eng = new E.Engine({ pool, N, TB: R.TB, minWhite: R.minWhite, groups, wordSet: new Set([...W].filter(([w, s]) => s >= MIN).map(([w]) => w)), layscore: { key: 'x', features: () => ({}) },
  minScore: MIN, dictFor, wordScore: W, log: m => logs.push(m) });
eng.weakMax = +st.weakmax; eng.weakFloor = +st.weakfloor; eng.fillExtra = +st['fill-xb'];
eng.loadJSON(R, { defer: true });
(async () => {
  const fills = [eng.solution, eng.moreSolutions[0]]; const before = fills.map(f => ({ grid: f.grid, q: eng.fillQuality(f) }));
  eng.polishOn = true; eng.polishSecs = +(process.env.SECS || 40); for (const f of fills) eng.queuePolish(f);
  await eng.polishPending(); let ok = true;
  fills.forEach((f, i) => {
    const q = eng.fillQuality(f), L = eng.layouts.find(x => x.id === f.layout);
    const a = before[i].grid.trim().split('\n').map(r => r.trim().split(/\s+/)), b = f.grid.trim().split('\n').map(r => r.trim().split(/\s+/));
    let same = true; for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { if ((a[r][c] === '.') !== (b[r][c] === '.')) same = false; if (L.g[r][c] && b[r][c] !== a[r][c]) same = false; }
    const v = eng.verifySolution(L, f.grid, f.themeChanges && f.themeChanges.length ? eng.themeAlt(L) : null), up = q.worst10 >= before[i].q.worst10;
    console.log(`fill ${i + 1} #${f.layout}: ${before[i].q.worst10.toFixed(1)} -> ${q.worst10.toFixed(1)} polished ${f.polished || 0} orig ${!!f.orig} verify ${v} blacks+theme kept ${same}`);
    ok = ok && v && same && up;
  });
  console.log(logs.filter(l => /improved|no better/.test(l)).join('\n')); console.log(ok ? 'PASS' : 'FAIL'); pool.stop(); process.exit(ok ? 0 : 1);
})();
