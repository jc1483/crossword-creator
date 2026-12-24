// Preset shading colours: background presets keep black text at 4.5:1 or better; texture presets (and the texture colour actually
// drawn, darkHex) have at least 2:1 contrast with white and with every background preset.
const P = require('../js/puzzle.js'), fs = require('fs');
const src = fs.readFileSync(__dirname + '/../js/app.js', 'utf8');
const grab = name => [...src.match(new RegExp(`const ${name} = (\\[.*?\\]\\]);`))[1].matchAll(/'(#[0-9a-f]{6})'/g)].map(m => m[1]);
const bg = grab('SHADE_DEFAULTS'), tx = grab('TEX_DEFAULTS');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
P.setShadeBackgrounds(bg);
let ok = true;
for (const c of bg) { const k = P.contrast(rgb(P.tintHex(c)), [0, 0, 0]); console.log('background', c, 'black text', k.toFixed(2)); ok = ok && k >= 4.5; }
for (const c of tx) {
  const d = P.darkHex(c), m = Math.min(...[...bg, '#ffffff'].map(b => P.contrast(rgb(d), rgb(b))));
  console.log('texture', c, 'drawn', d, 'min contrast vs backgrounds + white', m.toFixed(2)); ok = ok && m >= 2 && d === c;
}
// a light custom texture colour is darkened to fit
const d = P.darkHex('#ffd0e0'), m = Math.min(...[...bg, '#ffffff'].map(b => P.contrast(rgb(d), rgb(b))));
console.log('custom #ffd0e0 drawn as', d, m.toFixed(2)); ok = ok && m >= 2;
console.log(ok ? 'PASS' : 'FAIL');
