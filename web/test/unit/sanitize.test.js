// C1/M6: session records are reduced to the shapes the app saves
const test = require('node:test'), assert = require('node:assert');
const S = require('../../js/sanitize.js'), P = require('../../js/puzzle.js');
const base = () => ({ name: 'x', settings: {}, engine: { layouts: [] } });
test('refuses a record without engine layouts or settings', () => {
  assert.throws(() => S.cleanRecord({ settings: {}, engine: { layouts: 'no' } }));
  assert.throws(() => S.cleanRecord({ engine: { layouts: [] } }));
});
test('keeps only #rrggbb colours and known textures in shading', () => {
  const r = S.cleanRecord(Object.assign(base(), { shading: { P: { '0,0': { t: 'topthird', c: "red'><img>" }, '0,1': { b: '#112233' }, 'x': { b: '#112233' } }, '__proto__': {} } }), P.shadeNorm);
  assert.deepStrictEqual(Object.keys(r.shading.P), ['0,0', '0,1']);
  assert.deepStrictEqual(r.shading.P['0,0'], { t: 'topthird' });      // the bad colour is dropped, the texture stays
});
test('keeps only single capital letters as typed letters', () => {
  const r = S.cleanRecord(Object.assign(base(), { letters: { P: { '0,0': 'A', '0,1': '<b>', '0,2': 'ab' } } }));
  assert.deepStrictEqual(r.letters, { P: { '0,0': 'A' } });
});
test('drops a pasted grid with anything but letters and #', () => {
  assert.strictEqual(S.cleanRecord(Object.assign(base(), { pasted: [['A', 'B', 'C'], ['D', '#', 'F'], ['G', 'H', '<i>']] })).pasted, null);
  assert.ok(S.cleanRecord(Object.assign(base(), { pasted: [['A', 'B', 'C'], ['D', '#', 'F'], ['G', 'H', 'I']] })).pasted);
});
test('summary fields are numbers and short text only', () => {
  const r = S.cleanRecord(Object.assign(base(), { summary: { N: '<img>', layouts: 3, best: 'ok' } }));
  assert.deepStrictEqual(r.summary, { N: 0, layouts: 3, best: 'ok' });
});
