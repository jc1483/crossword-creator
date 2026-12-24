// Preset shading colours: black text keeps 4.5:1 on the solid tint, on texture lines over white and on lines over every preset tint.
const P = require('../js/puzzle.js'), fs = require('fs');
const src = fs.readFileSync(__dirname + '/../js/app.js', 'utf8');
const cols = [...src.match(/const SHADE_DEFAULTS = (\[.*?\]\]);/)[1].matchAll(/'(#[0-9a-f]{6})'/g)].map(m => m[1]);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = a => { const f = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
const cr = a => (lum(a) + 0.05) / 0.05, over = (fg, bg) => fg.map((x, i) => Math.round(x * 0.7 + bg[i] * 0.3));
let worst = 99;
for (const c of cols) {
  const t = rgb(P.tintHex(c)), l = rgb(P.lineHex(c)), onWhite = cr(over(l, [255, 255, 255]));
  const onTints = Math.min(...cols.map(m => cr(over(l, rgb(P.tintHex(m))))));
  console.log(c, 'tint', cr(t).toFixed(2), 'lines', onWhite.toFixed(2), 'lines over any tint', onTints.toFixed(2));
  worst = Math.min(worst, cr(t), onWhite, onTints);
}
console.log(cols.length, 'presets; worst black-text contrast', worst.toFixed(2), worst >= 4.5 ? 'PASS' : 'FAIL');
