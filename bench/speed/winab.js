// window repair A/B: square vs related-slots window, from the same near-miss patterns (export 16:15 layouts, 72%, main list 50+)
const { Worker } = require('worker_threads'); const fs = require('fs');
const E = require('/home/claude/web/js/engine.js');
const N = 21, fill = 0.72, TB = Math.floor(N * N * (1 - fill) + 1e-9), minWhite = Math.ceil(N * N * fill - 1e-9), MIN = 50;
const zlib = require('zlib'); const wl = E.parseWordlist(fs.readFileSync('/home/claude/web/wordlist30.txt', 'utf8'));
{ const src = fs.readFileSync('/home/claude/web/js/wordlist_extra.js', 'utf8'); const b64 = src.match(/"([A-Za-z0-9+/=]{1000,})"/)[1];
  for (const [w, sc] of E.parseWordlist(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString())) if (!wl.has(w)) wl.set(w, sc); }
const words = [...wl].filter(([w, s]) => s >= MIN).map(([w]) => w).sort(), enc = new TextEncoder();
const exp = JSON.parse(fs.readFileSync('/tmp/ex2/r.json', 'utf8'));
const groups = E.parseGroups(exp.familiesText.split('\n').map(l => l.replace(/^[+]/, '')).join('\n'));
const mods = {}; for (const t of ['pateval', 'lnsrepair', 'acsolve', 'jointrep', 'exact4', 'patac6']) mods[t] = new WebAssembly.Module(fs.readFileSync('/home/claude/web/wasm/' + t + '.wasm'));
const makeWorker = () => { const w = new Worker('/home/claude/web/test/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, { 'xw.txt': enc.encode(words.join('\n') + '\n'), 'groups.txt': enc.encode(E.groupsFileText(groups)) });
const eng = new E.Engine({ pool, N, TB, minWhite, groups, wordSet: new Set(words), layscore: new E.LayScore(words), minScore: MIN, fillCheckSecs: 5, log: () => {} });
eng.longMax = 11;
(async () => {
  const ids = process.argv.slice(2).map(Number), res = { square: [], related: [] };
  for (const id of ids) {
    const X = exp.results.layouts.find(x => x.id === id), g = X.rows.map(r => [...r].map(c => c === '.' ? null : c.toLowerCase()));
    for (const shape of ['square', 'related']) for (let k = 0; k < 3; k++) {
      const L = await eng.importLayout(g, X.best.pattern, 'ab'); eng.focus = null;
      const c0 = L.best ? L.best.wipe + 5 * L.best.dead : 999; if (!L.best || !L.best.wipes.length) { console.log(id, 'no failing slot here'); break; }
      const t = Date.now(); const r = await eng.repair(L, 4, 20, shape); const c1 = r ? r.wipe + 5 * r.dead : null;
      res[shape].push({ id, c0, c1, secs: (Date.now() - t) / 1000 }); console.log(id, shape, k, 'start', c0, '->', c1, ((Date.now() - t) / 1000).toFixed(1) + 's');
    }
  }
  for (const s in res) { const a = res[s]; console.log(s, 'improved', a.filter(x => x.c1 !== null && x.c1 < x.c0).length, 'of', a.length, 'mean secs', (a.reduce((p, x) => p + x.secs, 0) / Math.max(1, a.length)).toFixed(1)); }
  pool.stop(); process.exit(0);
})();
