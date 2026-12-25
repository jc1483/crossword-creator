// M6: loading a session (pasted or stored JSON) must not trust its contents
const test = require('node:test'), assert = require('node:assert');
const { mkEngine, blankRows } = require('./helpers.js');

test('stats with an own __proto__ key do not replace the prototype of engine.stats', () => {
  const e = mkEngine();
  e.loadJSON(JSON.parse('{"layouts":[],"stats":{"__proto__":{"polluted":1},"fillRuns":3}}'));
  assert.strictEqual(Object.getPrototypeOf(e.stats), Object.prototype);
  assert.ok(!('polluted' in e.stats));
  assert.strictEqual(e.stats.fillRuns, 3);
});

test('a family named __proto__ cannot reach Object.prototype through the family statistics', () => {
  const e = mkEngine();
  e.loadJSON(JSON.parse('{"layouts":[],"famStats":{"__proto__":{"runs":5}}}'));
  const st = e.famStat('__proto__'); st.runs++;
  assert.strictEqual(({}).runs, undefined);
  assert.strictEqual(Object.getPrototypeOf(e.famStats), null);
});

test('a non-numeric layout id does not turn the id counter into NaN', () => {
  const e = mkEngine();
  e.loadJSON({ layouts: [{ id: 'x7', family: 'f', rows: blankRows(5), patterns: [] }, { id: 3, family: 'f', rows: blankRows(5), patterns: [] }] });
  assert.ok(Number.isInteger(e.lastId) && e.lastId >= 3, 'lastId ' + e.lastId);
  const ids = e.layouts.map(L => L.id);
  assert.ok(ids.every(Number.isInteger), 'ids ' + ids);
  assert.strictEqual(new Set(ids).size, ids.length, 'ids are unique');
});

test('rows with characters other than letters and dots are rejected', () => {
  const e = mkEngine();
  const rows = blankRows(5); rows[0] = 'ab*<.';
  e.loadJSON({ layouts: [{ id: 1, family: 'f', rows, patterns: [] }] });
  assert.strictEqual(e.layouts.length, 0);
});

test('a malformed later field leaves the engine unchanged (no half-loaded session)', () => {
  const e = mkEngine();
  e.loadJSON({ layouts: [{ id: 1, family: 'f', rows: blankRows(5), patterns: [] }] });
  assert.throws(() => e.loadJSON({ layouts: [{ id: 2, family: 'g', rows: blankRows(5), patterns: [] }], fillChecked: { not: 'an array' } }));
  assert.deepStrictEqual(e.layouts.map(L => L.id), [1]);
});

test('a very long trials list loads (no argument-spread limit)', () => {
  const e = mkEngine();
  const trials = Array.from({ length: 300000 }, (_, i) => ({ block: i % 1000 }));
  e.loadJSON({ layouts: [], trials });
  assert.strictEqual(e.blockSeq, 999);
});
