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
  assert(logs.some(l => /every layout family in the top \d+ has been set aside/.test(l)), 'all families come back once every family is set aside');
  const firstFew = touched.slice(0, 12); assert(new Set(firstFew).size >= 2, 'from the start, the top two families share the work');
  // (2) a family at cost 0 that keeps finding fills is not set aside; families that never got work are never 'set aside'
  logs.length = 0; touched.length = 0; id = 0;
  e.layouts = [mk('F', 0), mk('G', 2), mk('H', 3)]; for (let k = 0; k < 30; k++) e.layouts.push(mk('Z' + k, 9));
  e.solution = { layout: 1, t: 0 }; e.moreSolutions = [];
  let n = 0; e.anneal = L => { touched.push(L.family); if (L.family === 'F') e.moreSolutions.push({ layout: 1, grid: 'g' + (++n), t: 0 }); return new Promise(r => setTimeout(r, 20)); };
  await e.fillStage0({ minutes: 0.15, topK: 1, staleMin: 0.02, restartSecs: 10 });
  assert(!logs.some(l => /family F made no progress/.test(l)), 'a family that keeps filling stays in the search');
  const set = logs.filter(l => /made no progress/.test(l)).map(l => l.match(/family (\S+)/)[1]);
  const worked = new Set(touched); assert(set.every(f => worked.has(f)), 'only families that got work are set aside (' + set.length + ' set aside)');
  // (3) many families: the search stays on the top ones and comes back to them (it used to drift down the ranking for good)
  logs.length = 0; touched.length = 0; id = 0; e.solution = null; e.moreSolutions = [];
  e.layouts = Array.from({ length: 200 }, (_, i) => mk('M' + i, 1 + Math.floor(i / 10)));
  e.anneal = job;
  await e.fillStage0({ minutes: 0.15, topK: 2, staleMin: 0.01, restartSecs: 10 });
  const tail = touched.slice(-Math.floor(touched.length / 4)).map(f => +f.slice(1));
  assert(Math.max(...tail) < 10, 'late in the stage the work is still on the top 10 families (max rank ' + Math.max(...tail) + ')');
  assert(tail.includes(0), 'the top family gets work again after being set aside');
  console.log('PASS');
})();
