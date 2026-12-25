// shared helpers for the unit tests (node --test web/test/unit)
const E = require('../../js/engine.js');
// an Engine with a stub pool that records jobs and answers with `answer(job)`
function mkEngine(opts = {}) {
  const jobs = [];
  const pool = opts.pool || { n: 2, run: async j => { jobs.push(j); return opts.answer ? opts.answer(j) : { code: 0, stdout: '', stderr: '' }; }, cancel() {}, stop() {} };
  const e = new E.Engine(Object.assign({ pool, N: 5, TB: 5, minWhite: 15, groups: [], wordSet: new Set(), layscore: new E.LayScore([]), log: () => {} }, opts.engine || {}));
  e._jobs = jobs; return e;
}
const blankRows = n => Array.from({ length: n }, () => '.'.repeat(n));
module.exports = { E, mkEngine, blankRows };
