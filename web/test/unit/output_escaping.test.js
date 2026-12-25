// C1: values from a pasted session must never break out of the HTML or CSS they are written into
const test = require('node:test'), assert = require('node:assert');
const P = require('../../js/puzzle.js');
const EVIL = "red'><img src=x onerror=\"alert(1)\"><i x='";

test('shadeCSS drops a colour that is not #rrggbb (top third texture)', () => {
  const css = P.shadeCSS({ t: 'topthird', c: EVIL });
  assert.ok(!/[<>'"]/.test(css), css);
});

test('shadeCSS drops a background colour that is not #rrggbb', () => {
  const css = P.shadeCSS({ b: EVIL });
  assert.ok(!/[<>'"]/.test(css), css);
});

test('shadeNorm drops an unknown texture name', () => {
  assert.strictEqual(P.shadeNorm({ t: '<script>' }), null);
});

test('the answer key escapes letters and answers it prints', () => {
  const g = [['A', 'B', 'C'], ['D', null, 'F'], ['G', 'H', '<img src=x onerror=alert(1)>']];
  const html = P.buildPrintable(g, { title: 't', author: 'a' }, () => 'clue', true, {});
  assert.ok(!html.includes('<img src=x'), 'raw tag in the answer key');
});
