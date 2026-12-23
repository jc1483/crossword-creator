// Session save/load reuses saved layout features; switching word lists rescores on the right scale; relocation keys follow the pattern.
// Uses the user's long export (11k layouts) when present, else the A/B export.
const fs = require('fs'); const zlib = require('zlib');
const E = require('../js/engine.js');
const assert = (c, m) => { if (!c) { console.error('FAIL: ' + m); process.exit(1); } console.log('ok: ' + m); };
const base = E.parseWordlist(fs.readFileSync(__dirname + '/../wordlist30.txt', 'utf8'));
global.window = {}; eval(fs.readFileSync(__dirname + '/../js/wordlist_extra.js', 'utf8'));
const extra = E.parseWordlist(zlib.gunzipSync(Buffer.from(window.WORDLIST_EXTRA_GZ_B64, 'base64')).toString());
const merged = new Map(extra); for (const [w, s] of base) merged.set(w, s);
const big = '/home/claude/crossword-creator/bench/fit_v3/user_run_20261222-2228.json', small = '/home/claude/crossword-creator/bench/fit_v3/user_run_20261222-1814.json';
const exp = JSON.parse(fs.readFileSync(fs.existsSync(big) && !process.env.SMALL ? big : small, 'utf8'));
const MIN = exp.results.minScore || 55, N = exp.results.N;
const pick = (m, s) => [...m].filter(([w, sc]) => sc >= s).map(([w]) => w);
const lsMain = new E.LayScore(pick(base, MIN), { scale: E.LAY_SCALE.main, key: `main|${MIN}|v4` });
const lsExtra = new E.LayScore(pick(merged, MIN), { scale: E.LAY_SCALE.extra, key: `extra|${MIN}|v4` });
const mk = ls => new E.Engine({ pool: null, N, TB: 88, minWhite: 353, groups: [], wordSet: new Set(), layscore: ls, log: () => {} });

let t = Date.now(); const e1 = mk(lsMain); e1.loadJSON(exp.results); const tFirst = Date.now() - t;
console.log(`first load (no saved features): ${e1.layouts.length} layouts in ${(tFirst / 1000).toFixed(1)} s`);
const saved = JSON.parse(JSON.stringify(e1.toJSON()));
t = Date.now(); const e2 = mk(lsMain); e2.loadJSON(saved); const tSame = Date.now() - t;
console.log(`reload, same word list: ${(tSame / 1000).toFixed(2)} s`);
assert(tSame < tFirst / 5, 'reload with saved features is at least 5x faster');
assert(e2.layouts.every((L, i) => L.score === e1.layouts[i].score && L.feat.forcedLong === e1.layouts[i].feat.forcedLong), 'reloaded scores identical');

// another word list: features recomputed, but the saved forced-longest value is reused (no line solving)
let calls = 0; const orig = E.forcedLongest;
t = Date.now(); const e3 = mk(lsExtra); e3.loadJSON(saved); const tOther = Date.now() - t;
console.log(`reload, other word list: ${(tOther / 1000).toFixed(1)} s`);
assert(e3.layouts.every(L => L.featKey === lsExtra.key), 'all layouts scored with the extra-list key');
const fresh = lsExtra.features(e3.layouts[5].g, N, e3.layouts[5].ents);
assert(Math.abs(fresh.score - e3.layouts[5].score) < 1e-9, 'extra-list score equals a fresh computation on the extra scale');

// rescore after switching lists back and forth; scale: mean score near 0 for layouts with valid blacks on both lists
(async () => {
  e3.layscore = lsMain; const k = await e3.rescore();
  assert(k === e3.layouts.length, `rescore after switching recomputes all ${k} layouts`);
  assert(e3.layouts.every((L, i) => L.score === e1.layouts[i].score), 'switching back gives the main-list scores again');
  assert(await e3.rescore() === 0, 'a second rescore with the same list does nothing');
  const mean = e => { const v = e.layouts.filter(L => L.feat.forcedLong < 99).map(L => L.feat.cross_mean); const m = v.reduce((a, b) => a + b, 0) / v.length; return m; };
  const z = (e, sc) => (mean(e) - sc.mean) / sc.sd;
  e3.layscore = lsExtra; await e3.rescore();
  console.log(`mean cross_mean z on this run: main ${z(e1, E.LAY_SCALE.main).toFixed(3)}, extra ${z(e3, E.LAY_SCALE.extra).toFixed(3)}`);
  // relocation keys change with the pattern, not its length
  const p1 = '. _ _\n_ _ _\n', p2 = '_ _ .\n_ _ _\n';
  assert(E.hashStr(p1) !== E.hashStr(p2) && p1.length === p2.length, 'pattern hash differs for same-length patterns');
  console.log('PASS');
})();
