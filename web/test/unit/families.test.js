// m4: the UI's "required families without a word" check uses proper matching, like the engine
const test = require('node:test'), assert = require('node:assert');
const E = require('../../js/engine.js');
test('a word that fits two families is assigned so that both are covered', () => {
  const groups = [{ words: ['xx', 'yy'], required: true }, { words: ['xx'], required: true }];
  assert.deepStrictEqual(E.missingFamilies(groups, ['xx', 'yy']), []);
});
test('a family no found word can cover is reported', () => {
  const groups = [{ words: ['aa'], required: true }, { words: ['bb'], required: true }, { words: ['cc'], required: false }];
  assert.deepStrictEqual(E.missingFamilies(groups, ['aa']).map(g => g.words[0]), ['bb']);
});
