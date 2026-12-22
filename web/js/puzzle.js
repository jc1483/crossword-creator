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

function buildIpuz(grid, meta, clueOf) {
  const { nums, across, down } = numberGrid(grid);
  return {
    version: 'http://ipuz.org/v2', kind: ['http://ipuz.org/crossword#1'],
    title: meta.title || '', author: meta.author || '', copyright: meta.copyright || '', notes: meta.notes || '',
    dimensions: { width: grid[0].length, height: grid.length },
    puzzle: grid.map((row, r) => row.map((ch, c) => ch ? nums[r][c] : '#')),
    solution: grid.map(row => row.map(ch => ch || '#')),
    clues: { Across: across.map(e => [e.n, clueOf(e) || '']), Down: down.map(e => [e.n, clueOf(e) || '']) }
  };
}

const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Printable page (puzzle with empty squares, or the answer key with letters)
function buildPrintable(grid, meta, clueOf, key) {
  const { nums, across, down } = numberGrid(grid), N = grid.length, W = grid[0].length;
  const cell = Math.min(36, Math.floor(680 / W));
  const cells = grid.map((row, r) => row.map((ch, c) => ch
    ? `<td>${nums[r][c] ? `<span class="n">${nums[r][c]}</span>` : ''}${key ? `<span class="l">${ch}</span>` : ''}</td>` : '<td class="b"></td>').join('')).map(r => `<tr>${r}</tr>`).join('');
  const list = (es, name) => `<div class="cl"><h2>${name}</h2><ol>${es.map(e => `<li value="${e.n}">${escH(clueOf(e) || '')}${key ? ` <b>${e.w}</b>` : ''}</li>`).join('')}</ol></div>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${escH(meta.title || 'Crossword')}${key ? ' (answers)' : ''}</title>
<style>body{font:14px/1.4 Georgia,serif;color:#000;margin:24px}h1{font-size:24px;margin:0}p.by{margin:2px 0 14px}
table{border-collapse:collapse;margin-bottom:18px}td{width:${cell}px;height:${cell}px;border:1px solid #000;position:relative;padding:0;vertical-align:top}
td.b{background:#000}.n{position:absolute;top:1px;left:2px;font:${Math.max(7, Math.round(cell * 0.28))}px Arial,sans-serif}.l{display:block;text-align:center;font:bold ${Math.round(cell * 0.55)}px Arial,sans-serif;line-height:${cell}px}
.cls{columns:2;column-gap:28px}.cl h2{font-size:16px;margin:0 0 4px}.cl ol{margin:0 0 12px;padding-left:2.4em}.cl li{break-inside:avoid}
@media print{body{margin:0}}</style></head><body>
<h1>${escH(meta.title || 'Crossword')}${key ? ' – answers' : ''}</h1>${meta.author ? `<p class="by">by ${escH(meta.author)}</p>` : '<p class="by"></p>'}
<table aria-label="${N} by ${W} crossword grid">${cells}</table>
<div class="cls">${list(across, 'Across')}${list(down, 'Down')}</div></body></html>`;
}

if (typeof module !== 'undefined') module.exports = { numberGrid, buildPuz, buildIpuz, buildPrintable, cksum };
