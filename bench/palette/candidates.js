const P = require('/home/claude/web/js/puzzle.js'); const { fromOklch, toOklch } = P;
const hexRGB = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgbHex = a => '#' + a.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
const lum = c => { const f = x => (x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const BG = ['#689ef6', '#a4fecf', '#c3504c', '#fdc470', '#a3679f', '#959897', '#ffffff'].map(hexRGB);
const H = { Blue: [255, 270], Green: [140, 155], Red: [20, 30], Orange: [45, 65], Purple: [305, 325], Grey: [0, 0] };
const K = +process.argv[2];
for (const [n, [h0, h1]] of Object.entries(H)) {
  const res = [];
  for (let hd = h0; hd <= h1; hd += 2) for (let L = 0.3; L < 0.95; L += 0.005) {
    let best = null;
    for (let C = n === 'Grey' ? 0 : 0.37; C >= 0; C -= 0.002) { const c = fromOklch(L, C, hd * Math.PI / 180); if (c) { best = [c, C]; break; } }
    if (!best) continue; const [c, C] = best;
    const m = Math.min(...BG.map(b => P.contrast(c, b)));
    if (m >= K) res.push({ hex: rgbHex(c), L: +L.toFixed(3), C: +C.toFixed(3), m: +m.toFixed(2), lum: +lum(c).toFixed(3) });
  }
  res.sort((a, b) => b.C - a.C || b.L - a.L);
  const dark = res.filter(r => r.lum < 0.18), light = res.filter(r => r.lum >= 0.18);
  console.log(n.padEnd(7), 'most saturated:', JSON.stringify(res[0]), '| lighter-than-backgrounds side best:', JSON.stringify(light[0] || null), '| darker side:', JSON.stringify(dark[0] || null));
}
console.log('--- darker side, lightest with strong colour');
for (const [n, [h0, h1]] of Object.entries(H)) {
  let pick = null;
  for (let hd = h0; hd <= h1; hd += 2) for (let L = 0.3; L < 0.95; L += 0.005) {
    let best = null;
    for (let C = n === 'Grey' ? 0 : 0.37; C >= 0; C -= 0.002) { const c = fromOklch(L, C, hd * Math.PI / 180); if (c) { best = [c, C]; break; } }
    if (!best) continue; const [c, C] = best;
    if (lum(c) >= 0.18 || Math.min(...BG.map(b => P.contrast(c, b))) < K) continue;
    const s = L + C * 0.5;   // lighter and more saturated
    if (!pick || s > pick.s) pick = { s, hex: rgbHex(c), L: +L.toFixed(3), C: +C.toFixed(3), lum: +lum(c).toFixed(3) };
  }
  console.log(n.padEnd(7), JSON.stringify(pick));
}
