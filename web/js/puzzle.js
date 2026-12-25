// Finished-puzzle helpers: numbering, .puz (Across Lite) and ipuz files, printable pages. Pure functions (also used by Node tests).
'use strict';

// grid: array of rows, each an array of letters (A-Z) or null for black squares
function numberGrid(grid) {
  const N = grid.length, W = grid[0].length, nums = grid.map(r => r.map(() => 0)), across = [], down = [];
  let n = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) {
    if (!grid[r][c]) continue;
    const a = (c === 0 || !grid[r][c - 1]) && c + 1 < W && grid[r][c + 1];
    const d = (r === 0 || !grid[r - 1][c]) && r + 1 < N && grid[r + 1][c];
    if (!a && !d) continue;
    nums[r][c] = ++n;
    if (a) { let w = ''; for (let k = c; k < W && grid[r][k]; k++) w += grid[r][k]; across.push({ n, r, c, d: 0, w }); }
    if (d) { let w = ''; for (let k = r; k < N && grid[k][c]; k++) w += grid[k][c]; down.push({ n, r, c, d: 1, w }); }
  }
  return { nums, across, down };
}

const latin1 = s => { const out = []; for (const ch of String(s)) { const k = ch.codePointAt(0); out.push(k < 256 ? k : 63); } return out; };   // ? for characters .puz can't hold
const plain = s => String(s || '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...');
function cksum(bytes, c) { for (const b of bytes) { c = (c & 1) ? ((c >> 1) + 0x8000) : (c >> 1); c = (c + b) & 0xffff; } return c; }

// Across Lite .puz (version 1.3). clueOf(entry) -> clue text.
function buildPuz(grid, meta, clueOf) {
  const N = grid.length, W = grid[0].length, { across, down } = numberGrid(grid);
  const order = [];       // clues in cell-number order, across before down for the same number
  const byN = new Map(); for (const e of [...across, ...down]) { if (!byN.has(e.n)) byN.set(e.n, []); byN.get(e.n).push(e); }
  for (const k of [...byN.keys()].sort((a, b) => a - b)) order.push(...byN.get(k).sort((a, b) => a.d - b.d));
  const sol = [], st = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) { sol.push(grid[r][c] ? grid[r][c].charCodeAt(0) : 46); st.push(grid[r][c] ? 45 : 46); }
  const title = latin1(plain(meta.title)), author = latin1(plain(meta.author)), copyright = latin1(plain(meta.copyright || '')), notes = latin1(plain(meta.notes || ''));
  const clues = order.map(e => latin1(plain(clueOf(e) || '')));
  const cib = [W, N, clues.length & 255, clues.length >> 8, 1, 0, 0, 0];
  const strPart = (c) => {
    if (title.length) c = cksum([...title, 0], c);
    if (author.length) c = cksum([...author, 0], c);
    if (copyright.length) c = cksum([...copyright, 0], c);
    for (const q of clues) c = cksum(q, c);
    if (notes.length) c = cksum([...notes, 0], c);
    return c;
  };
  const cCib = cksum(cib, 0);
  let g = cCib; g = cksum(sol, g); g = cksum(st, g); g = strPart(g);
  const cSol = cksum(sol, 0), cGrid = cksum(st, 0), cPart = strPart(0);
  const low = [0x49 ^ (cCib & 255), 0x43 ^ (cSol & 255), 0x48 ^ (cGrid & 255), 0x45 ^ (cPart & 255)];
  const high = [0x41 ^ (cCib >> 8), 0x54 ^ (cSol >> 8), 0x45 ^ (cGrid >> 8), 0x44 ^ (cPart >> 8)];
  const head = [g & 255, g >> 8, ...latin1('ACROSS&DOWN'), 0, cCib & 255, cCib >> 8, ...low, ...high, ...latin1('1.3'), 0, 0, 0, 0, 0, ...Array(12).fill(0), ...cib];
  const body = [...sol, ...st, ...title, 0, ...author, 0, ...copyright, 0];
  for (const q of clues) body.push(...q, 0);
  body.push(...notes, 0);
  return new Uint8Array([...head, ...body]);
}

function buildIpuz(grid, meta, clueOf, shade) {
  const { nums, across, down } = numberGrid(grid);
  return {
    version: 'http://ipuz.org/v2', kind: ['http://ipuz.org/crossword#1'],
    title: meta.title || '', author: meta.author || '', copyright: meta.copyright || '', notes: meta.notes || '',
    dimensions: { width: grid[0].length, height: grid.length },
    puzzle: grid.map((row, r) => row.map((ch, c) => { if (!ch) return '#'; const sh = shadeAt(shade, r, c);   // ipuz has no textures: shaded squares keep their colour
      return sh ? { cell: nums[r][c] || 0, style: { color: (sh.b || sh.c).replace('#', '').toUpperCase() } } : nums[r][c]; })),
    solution: grid.map(row => row.map(ch => ch || '#')),
    clues: { Across: across.map(e => [e.n, clueOf(e) || '']), Down: down.map(e => [e.n, clueOf(e) || '']) }
  };
}

// ---------------------------------------------------------------- square shading (textures)
// shade: { "r,c": [texture, colour] }, texture one of stripes / hexes / squiggles / solid, colour "#rrggbb".
// Textures are small repeating SVG tiles drawn in the colour over white; solid is a light tint so letters stay readable.
const TEXTURES = ['stripes', 'hexes', 'squiggles', 'topthird', 'solid'];
function textureSVG(t, color) {
  const st = `stroke="${color}" fill="none" stroke-linecap="round"`;
  if (t === 'stripes') return `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><path d="M-2 2l4-4M0 8L8 0M6 10l4-4" ${st} stroke-width="1.6"/></svg>`;
  if (t === 'hexes') return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="10.392"><path d="M0 5.196L3 0H9L12 5.196L9 10.392H3ZM12 5.196H18" ${st} stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  if (t === 'squiggles') return `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="7"><path d="M0 3.5Q3 0.5 6 3.5T12 3.5" ${st} stroke-width="1.4"/></svg>`;
  return '';
}
// A shaded square is { b: background colour, t: texture, c: texture colour } (either layer may be missing); the older one-layer
// form [texture, colour] still loads. Colours are "#rrggbb"; the background is drawn as an opaque light tint (35% colour on white),
// so it looks the same on screen and on paper, and the texture lines are drawn on top of it.
// Preset colours (2026-12-24, second version): black text keeps 4.5:1 or better on every form (solid, texture lines, lines over any
// preset solid); Blue / Red / Orange are as far apart in WCAG contrast as that allows (1.70 / 1.71 / 2.91); solids stay clearly different
// for normal vision and deuteranopia, protanopia, tritanopia (CIEDE2000 >= 15.5) (bench/palette). Earlier presets map to the new ones.
const OLD_PRESETS = { '#2f6fb3': '#689ef6', '#47bfff': '#689ef6', '#2e8b57': '#a4fecf', '#a1d58e': '#a4fecf', '#c0392b': '#c3504c', '#e3332d': '#c3504c',
  '#d4840a': '#fdc470', '#f59901': '#fdc470', '#7b4fa0': '#a3679f', '#8e5691': '#a3679f', '#666666': '#959897', '#9d9d9d': '#959897' };
const presetFix = c => c && OLD_PRESETS[String(c).toLowerCase()] || c;
function shadeNorm(v) {
  if (!v) return null;
  if (Array.isArray(v)) v = v[0] === 'solid' ? { b: v[1] } : { t: v[0], c: v[1] };
  if (!v || typeof v !== 'object') return null;
  // only known textures and #rrggbb colours get through: these values are written into style attributes
  const hex = h => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(presetFix(h)) ? presetFix(h).toLowerCase() : null;
  const out = {}, b = hex(v.b), t = TEXTURES.includes(v.t) ? v.t : null, c = hex(v.c);
  if (b) out.b = b;
  if (t) { out.t = t; if (c) out.c = c; }
  return out.t || out.b ? out : null;
}
const TINT_A = 1.0;   // solid = the colour itself (lightened only if black text would fall below 4.5:1)
const hexRGB = h => { const n = parseInt(String(h).replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgbHex = a => '#' + a.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
const relLum = a => { const f = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
const blackContrast = a => (relLum(a) + 0.05) / 0.05;
// light tint of a colour (a = share of colour on white), lightened further if black text would fall below 4.5:1 (custom colours)
function tintHex(hex, a = TINT_A) {
  const c = hexRGB(hex);
  for (let k = a; k >= 0; k -= 0.02) { const t = c.map(x => 255 - (255 - x) * k); if (blackContrast(t) >= 4.5) return rgbHex(t); }
  return '#ffffff';
}
// Texture colours (stripes, hexes, squiggles, top third): the preset defaults keep at least TX_CONTRAST (1.25:1) WCAG contrast with
// white and with every solid background preset (BG_SET), so a texture shows on any background; colours the person picks are drawn
// exactly as picked (user decision 2026-12-24). darkHex (lower OKLCH lightness, keep hue and chroma) is kept for checks and tools.
// Letters on textured squares get a white halo (see .tx) so black text stays readable.
const TX_CONTRAST = 1.25;
let BG_SET = ['#689ef6', '#a4fecf', '#c3504c', '#fdc470', '#a3679f', '#959897'];
function setShadeBackgrounds(list) { BG_SET = list.slice(); darkCache.clear(); }
const darkCache = new Map();
const contrast = (a, b) => { const x = relLum(a), y = relLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const s2l = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4, l2s = c => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function toOklch(rgb) {
  const [r, g, b] = rgb.map(s2l);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}
function fromOklch(L, C, h) {   // null if outside the sRGB gamut
  const A = C * Math.cos(h), B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  if (lin.some(x => x < -1e-4 || x > 1 + 1e-4)) return null;
  return lin.map(x => Math.round(l2s(Math.min(1, Math.max(0, x)))));
}
function darkHex(hex) {
  hex = String(hex).toLowerCase(); if (darkCache.has(hex)) return darkCache.get(hex);
  const bgs = [...BG_SET, '#ffffff'].map(hexRGB), fits = c => bgs.every(b => contrast(c, b) >= TX_CONTRAST);
  let out = hexRGB(hex);
  if (!fits(out)) {
    const [L0, C0, h] = toOklch(out); out = [0, 0, 0];
    for (let L = L0; L > 0; L -= 0.004) {
      let c = null; for (let C = C0; C >= 0 && !c; C -= 0.004) c = fromOklch(L, C, h);   // keep as much colour as the gamut allows
      if (c && fits(c)) { out = c; break; }
    }
  }
  const res = rgbHex(out); darkCache.set(hex, res); return res;
}
const lineHex = darkHex;   // older name
function shadeCSS(v) {
  v = shadeNorm(v); if (!v) return '';
  const bg = v.b ? tintHex(v.b) : '#fff';
  if (!v.t) return `background:${bg};`;
  // top third: a band of the texture colour across the top third of the square (the clue number on it gets the white halo)
  if (v.t === 'topthird') return `background:linear-gradient(to bottom,${v.c} 0,${v.c} 33.333%,transparent 33.333%),${bg};`;
  return `background:url("data:image/svg+xml,${encodeURIComponent(textureSVG(v.t, v.c))}") repeat,${bg};`;
}
function textureCSS(t, color) { return t && color ? shadeCSS(t === 'solid' ? { b: color } : { t, c: color }) : ''; }
const shadeAt = (shade, r, c) => shadeNorm(shade && shade[r + ',' + c]);

const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Printable page (puzzle with empty squares, or the answer key with letters)
// Printable page: one A4 sheet (210 × 297 mm, 10 mm margins). The grid sits top left; clues flow into columns beside it and then
// across the page below it. A script in the page places the clues one by one and picks the largest grid and clue size that fit
// (a 125 mm grid with clues at 8 pt or more first, then 115 / 105 / 95 mm grids with clues down to 7.5 pt, then smaller type), so
// everything prints on a single page.
function buildPrintable(grid, meta, clueOf, key, shade) {
  const { nums, across, down } = numberGrid(grid), N = grid.length, W = grid[0].length;
  const cells = grid.map((row, r) => row.map((ch, c) => ch
    ? `<td${shadeAt(shade, r, c) ? `${shadeAt(shade, r, c).t ? ' class="tx"' : ''} style='${shadeCSS(shadeAt(shade, r, c))}'` : ''}>${nums[r][c] ? `<span class="n">${nums[r][c]}</span>` : ''}${key ? `<span class="l">${escH(ch)}</span>` : ''}</td>` : '<td class="b"></td>').join('')).map(r => `<tr>${r}</tr>`).join('');
  const items = (es, name) => `<div class="it h">${name}</div>` + es.map(e => `<div class="it c"><b>${e.n}</b> ${escH(clueOf(e) || '')}${key ? ` <i>${escH(e.w)}</i>` : ''}</div>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${escH(meta.title || 'Crossword')}${key ? ' (answers)' : ''}</title>
<style>
@page{size:A4 portrait;margin:10mm}
html,body{margin:0;padding:0;background:#fff;color:#000}
.page{position:relative;width:190mm;height:277mm;overflow:hidden;font-family:Georgia,'Times New Roman',serif}
@media screen{body{background:#ddd;padding:10mm 0}.page{margin:0 auto;padding:10mm;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.35);box-sizing:content-box}}
.hd{height:9mm;display:flex;align-items:baseline;gap:4mm;white-space:nowrap;overflow:hidden}
.hd h1{font-size:15pt;margin:0}.hd .by{font-size:9.5pt}
table{position:absolute;left:0;top:9mm;border-collapse:collapse;table-layout:fixed}
td{border:0.3mm solid #000;position:relative;padding:0;vertical-align:top;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}
td.b{background:#000}
.n{position:absolute;top:0.2mm;left:0.4mm;font-family:Arial,sans-serif;line-height:1}
.l{display:block;text-align:center;font-family:Arial,sans-serif;font-weight:bold}
.tx .n,.tx .l{text-shadow:0 0 2px #fff,0 0 2px #fff,0 0 3px #fff,0 0 3px #fff}
.col{position:absolute;overflow:hidden}
.it{line-height:1.18;margin:0 0 0.35em;padding-left:1.6em;text-indent:-1.6em;break-inside:avoid}
.it b{display:inline-block;min-width:1.6em;text-indent:0}
.it.h{font-weight:bold;font-size:1.15em;padding-left:0;text-indent:0;margin:0.2em 0 0.3em}
.it i{font-style:normal;font-weight:bold;font-family:Arial,sans-serif}
#src{display:none}
</style></head><body>
<div class="page" id="page">
<div class="hd"><h1>${escH(meta.title || 'Crossword')}${key ? ' – answers' : ''}</h1>${meta.author ? `<span class="by">by ${escH(meta.author)}</span>` : ''}</div>
<table id="grid" aria-label="${N} by ${W} crossword grid">${cells}</table>
</div>
<div id="src">${items(across, 'Across')}${items(down, 'Down')}</div>
<script>
(function () {
  var PAGE_W = 190, PAGE_H = 277, TOP = 9, GAP = 4, COLW = 44, W = ${W}, N = ${N};
  var page = document.getElementById('page'), table = document.getElementById('grid'), src = document.getElementById('src');
  var all = Array.prototype.slice.call(src.children);
  function layout(G, pt) {
    var cell = (G - 0.3 * (W + 1)) / W;   // collapsed 0.3 mm borders add about 0.3 mm per cell
    table.style.width = G + 'mm'; table.style.height = (cell * N) + 'mm';
    Array.prototype.forEach.call(table.querySelectorAll('td'), function (td) { td.style.width = td.style.height = cell + 'mm'; });
    Array.prototype.forEach.call(table.querySelectorAll('.n'), function (e) { e.style.fontSize = (cell * 0.3) + 'mm'; });
    Array.prototype.forEach.call(table.querySelectorAll('.l'), function (e) { e.style.fontSize = (cell * 0.58) + 'mm'; e.style.lineHeight = cell + 'mm'; });
    Array.prototype.forEach.call(page.querySelectorAll('.col'), function (c) { c.remove(); });
    var r = table.getBoundingClientRect(), pxmm = 96 / 25.4;   // the table's real size (borders included)
    var gh = r.height / pxmm, gw = r.width / pxmm, cols = [], sideW = PAGE_W - gw - GAP, nSide = Math.max(0, Math.floor((sideW + GAP) / (COLW + GAP)));
    if (nSide > 0) { var w = (sideW - (nSide - 1) * GAP) / nSide; for (var i = 0; i < nSide; i++) cols.push([gw + GAP + i * (w + GAP), TOP, w, gh]); }
    var belowTop = TOP + gh + GAP, belowH = PAGE_H - belowTop, nBelow = Math.max(1, Math.floor((PAGE_W + GAP) / (COLW + GAP))), bw = (PAGE_W - (nBelow - 1) * GAP) / nBelow;
    for (var j = 0; j < nBelow; j++) cols.push([j * (bw + GAP), belowTop, bw, belowH]);
    var k = 0;
    for (var ci = 0; ci < cols.length && k < all.length; ci++) {
      var c = cols[ci], div = document.createElement('div');
      div.className = 'col'; div.style.cssText = 'left:' + c[0] + 'mm;top:' + c[1] + 'mm;width:' + c[2] + 'mm;height:' + c[3] + 'mm;font-size:' + pt + 'pt';
      page.appendChild(div);
      while (k < all.length) {
        var it = all[k].cloneNode(true); div.appendChild(it);
        if (div.scrollHeight > div.clientHeight + 0.5) { div.removeChild(it); break; }
        k++;
      }
      var last = div.lastElementChild;   // a heading never ends a column
      if (last && last.classList.contains('h') && k < all.length) { div.removeChild(last); k--; }
    }
    return k >= all.length;
  }
  // a big grid (room to write) comes first, as long as clues stay at 7.5 pt or more; then smaller grids, then smaller type
  var tries = [[125, 9], [125, 8.5], [125, 8]];
  [115, 105, 95].forEach(function (g) { [9, 8.5, 8, 7.5].forEach(function (pt) { tries.push([g, pt]); }); });
  [7, 6.5, 6].forEach(function (pt) { tries.push([95, pt]); });
  for (var t = 0; t < tries.length; t++) if (layout(tries[t][0], tries[t][1])) { page.dataset.fit = tries[t].join(','); return; }
  layout(95, 6); page.dataset.fit = 'overflow';
})();
</script></body></html>`;
}

if (typeof module !== 'undefined') module.exports = { numberGrid, buildPuz, buildIpuz, buildPrintable, cksum, TEXTURES, textureSVG, textureCSS, shadeCSS, shadeNorm, tintHex, lineHex, darkHex, setShadeBackgrounds, contrast, toOklch, fromOklch, OLD_PRESETS };
