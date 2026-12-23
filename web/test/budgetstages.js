// The weak-word budget applies only outside the layout stages (full fill attempt, black-square search, fill checks).
const E = require('../js/engine.js');
const assert = (c, m) => { if (!c) { console.error('FAIL: ' + m); process.exit(1); } console.log('ok: ' + m); };
const seen = [];
const e = new E.Engine({ pool: { n: 2, run: async j => { seen.push(j); return { out: '', err: '' }; }, cancel() {} }, N: 21, TB: 88, minWhite: 353,
  groups: [], wordSet: new Set(), layscore: new E.LayScore([]), log: () => {} });
e.weakMax = 3;
(async () => {
  await e.run({ tool: 'patac6', dictExtra: '' });
  assert(seen[0].budget === true && seen[0].env.WEAKMAX === 3, 'outside the layout stages a dictionary job gets the budget');
  await e.strictStage(async () => { await e.run({ tool: 'patac6', dictExtra: '' }); await e.strictStage(async () => e.run({ tool: 'exact_pat2', dictExtra: '' })); await e.run({ tool: 'pateval', dictExtra: '' }); });
  assert(seen.slice(1, 4).every(j => !j.budget && !(j.env && j.env.WEAKMAX)), 'inside the layout stages (also nested) no job gets the budget');
  await e.run({ tool: 'acsolve', dictExtra: '' });
  assert(seen[4].budget === true, 'the budget comes back after the layout stages');
  let threw = false; try { await e.strictStage(async () => { throw new Error('x'); }); } catch (_) { threw = true; }
  await e.run({ tool: 'acsolve', dictExtra: '' });
  assert(threw && seen[5].budget === true, 'the budget comes back even if a layout stage fails');
  console.log('PASS');
})();
