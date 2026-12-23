// The black-square search spreads over layout families: one layout per family, stale families set aside, all come back when every
// family is stale. Stubbed jobs (no tools run).
const E = require('../js/engine.js');
const assert = (c, m) => { if (!c) { console.error('FAIL: ' + m); process.exit(1); } console.log('ok: ' + m); };
const logs = [];
const e = new E.Engine({ pool: { n: 2, run: async () => ({ out: '', err: '' }), cancel() {} }, N: 21, TB: 88, minWhite: 353, groups: [], wordSet: new Set(),
  layscore: new E.LayScore([]), log: m => logs.push(m) });
const pat = '_ _ _\n';
// family A has 4 layouts that rank on top (as moves/swaps would make), then B, C, D, E with one each
let id = 0; const mk = (fam, cost) => ({ id: ++id, family: fam, src: fam, g: [], ents: [], score: 10 - id * 0.01, patterns: [{ pattern: pat, wipe: cost, dead: 0 }], best: { pattern: pat, wipe: cost, dead: 0 }, probe: { cost } });
e.layouts = [mk('A', 3), mk('A', 3), mk('A', 4), mk('A', 4), mk('B', 5), mk('C', 6), mk('D', 7), mk('E', 8)];
e.ranked = () => [...e.layouts].sort((a, b) => b.score - a.score);
e.overLong = () => false;
const touched = []; const job = L => { touched.push(L.family); return new Promise(r => setTimeout(r, 20)); };
e.freshStart = L => job(L); e.anneal = L => job(L); e.repair = L => job(L); e.flipRepair = L => job(L); e.swapRepair = L => job(L); e.relocateRepair = L => job(L).then(() => null);
e.update = () => {};
(async () => {
  await e.fillStage0({ minutes: 0.15, topK: 2, staleMin: 0.02, restartSecs: 10 });   // stale after 1.2 s
  const fams = new Set(touched); console.log('jobs', touched.length, 'per family', JSON.stringify(touched.reduce((m, f) => (m[f] = (m[f] || 0) + 1, m), {})));
  assert(fams.size === 5, 'every family got work (not just the top-ranked family A)');
  assert(logs.some(l => /made no progress/.test(l)), 'a family without progress was set aside');
  assert(logs.some(l => /every layout family has been set aside/.test(l)), 'all families come back once every family is set aside');
  const firstFew = touched.slice(0, 12); assert(new Set(firstFew).size >= 2, 'from the start, the top two families share the work');
  console.log('PASS');
})();
