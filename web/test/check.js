// tiny assertion helper for the Node integration tests: check() prints ok/FAIL, finish() exits non-zero on any failure
const fails = [];
function check(cond, msg) { console.log((cond ? 'ok: ' : 'FAIL: ') + msg); if (!cond) fails.push(msg); }
function finish(pool) { if (pool) pool.stop(); if (fails.length) { console.log(`${fails.length} check(s) failed`); process.exit(1); } console.log('PASS'); process.exit(0); }
module.exports = { check, finish };
