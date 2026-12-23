// Crossword engine: worker pool + the full search pipeline (port of the Python drivers).
// Works in the browser (Web Workers) and in Node tests (worker_threads adapter passed as makeWorker).
'use strict';

// ---------------------------------------------------------------- worker pool
class Pool {
  constructor(n, makeWorker, modules, files) {
    this.n = n; this.makeWorker = makeWorker; this.modules = modules; this.files = files;
    this.workers = []; this.queue = []; this.jobs = new Map(); this.nextId = 1; this.busy = 0; this.stopped = false;
    for (let i = 0; i < n; i++) this._spawn(i);
  }
  _spawn(i) {
    const w = this.makeWorker();
    const slot = { w, i, job: null, ready: false };
    w.onmessage = (ev) => this._msg(slot, ev.data);
    w.postMessage({ cmd: 'init', modules: this.modules, files: this.files });
    this.workers[i] = slot;
  }
  _msg(slot, m) {
    if (m.type === 'ready') { slot.ready = true; this._pump(); return; }
    const job = this.jobs.get(m.id); if (!job) return;
    if (m.type === 'line') { job.lines.push(m.text); if (job.onLine) job.onLine(m.text); return; }
    if (m.type === 'done') this._finish(slot, job, { code: m.code, stdout: m.stdout, stderr: m.stderr, ms: m.ms, timedOut: false });
  }
  _finish(slot, job, res) {
    if (job.timer) clearTimeout(job.timer);
    this.jobs.delete(job.id); slot.job = null; this.busy--;
    job.resolve(res); this._pump();
  }
  _pump() {
    if (this.stopped) return;
    for (const slot of this.workers) {
      if (!slot.ready || slot.job || !this.queue.length) continue;
      this.queue.sort((a, b) => b.priority - a.priority);
      const job = this.queue.shift(); slot.job = job; this.busy++;
      this.jobs.set(job.id, job);
      if (job.timeoutMs) job.timer = setTimeout(() => {           // hard timeout: kill + respawn worker
        if (slot.job !== job) return;
        slot.w.terminate(); this._spawn(slot.i);
        this.jobs.delete(job.id); this.busy--;
        job.resolve({ code: -9, stdout: job.lines.join('\n'), stderr: '', ms: job.timeoutMs, timedOut: true });
        this._pump();
      }, job.timeoutMs);
      slot.w.postMessage({ cmd: 'run', id: job.id, tool: job.tool, args: job.args, env: job.env || {}, files: job.files || {},
        dictExtra: job.dictExtra, budget: !!job.budget, stream: true });
    }
  }
  run(job) {
    return new Promise((resolve) => {
      if (this.stopped) return resolve({ code: -3, stdout: '', stderr: 'stopped', timedOut: false });
      this.queue.push(Object.assign({ id: this.nextId++, priority: 0, lines: [], resolve }, job)); this._pump();
    });
  }
  cancel(tag) {   // stop every running and queued job with this tag (running ones: terminate + respawn the worker)
    const hit = j => j.tag === tag || (j.key !== undefined && j.key === tag);
    this.queue = this.queue.filter(j => { if (!hit(j)) return true; j.resolve({ code: -3, stdout: '', stderr: 'cancelled', timedOut: true }); return false; });
    for (const slot of this.workers) {
      const j = slot.job; if (!j || !hit(j)) continue;
      if (j.timer) clearTimeout(j.timer);
      slot.w.terminate(); this._spawn(slot.i); this.jobs.delete(j.id); this.busy--;
      j.resolve({ code: -3, stdout: j.lines.join('\n'), stderr: 'cancelled', timedOut: true });
    }
    this._pump();
  }
  idle() { return this.workers.filter(s => s.ready && !s.job).length - this.queue.length; }
  stop() {
    this.stopped = true;
    for (const s of this.workers) { s.w.terminate(); if (s.job) { const j = s.job; s.job = null; if (j.timer) clearTimeout(j.timer); j.resolve({ code: -3, stdout: j.lines.join('\n'), stderr: 'stopped', timedOut: true }); } }
    for (const j of this.queue) j.resolve({ code: -3, stdout: '', stderr: 'stopped' }); this.queue = []; this.jobs.clear(); this.busy = 0;
  }
}

// ---------------------------------------------------------------- word list + themes
function parseWordlist(text) {          // "#score" headers then words, or "word;score" lines, or plain words (score 50)
  const out = new Map(); let cur = 50;
  for (let line of text.split(/\r?\n/)) {
    line = line.trim(); if (!line) continue;
    if (line[0] === '#') { cur = parseInt(line.slice(1)) || cur; continue; }
    let w = line, s = cur; const k = line.indexOf(';'); if (k >= 0) { w = line.slice(0, k); s = parseInt(line.slice(k + 1)); }
    w = w.toLowerCase().replace(/[^a-z]/g, '');
    if (w.length >= 3 && w.length <= 25 && !(out.get(w) >= s)) out.set(w, s);
  }
  return out;
}
function parseGroups(text) {            // one group per line: "preferred alt1 alt2 ..."; prefix "?" = optional group
  const gs = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/#.*/, '').trim(); if (!line) continue;
    let required = true; if (line[0] === '?') { required = false; line = line.slice(1); }
    const words = line.split(/[\s,]+/).map(w => w.toLowerCase().replace(/[^a-z]/g, '')).filter(w => w.length >= 2);
    if (words.length) gs.push({ words, required });
  }
  return gs;
}
const groupsFileText = gs => gs.map(g => (g.required ? 'must ' : 'low ') + g.words.join(' ')).join('\n') + '\n';

// ---------------------------------------------------------------- experiment statistics
function lgam(x) {   // log Gamma (Lanczos, g = 7)
  const g = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgam(1 - x);
  x -= 1; let a = g[0]; const t = x + 7.5; for (let i = 1; i < 9; i++) a += g[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
// log likelihood ratio of a Beta(1,1) mixture against p = 1/2 for b of b+c discordant pairs (mixture sequential test)
function logMix(b, c) { return lgam(b + 1) + lgam(c + 1) - lgam(b + c + 2) + (b + c) * Math.LN2; }
// P(p > 1/2) for p ~ Beta(b+1, c+1), = P(Binomial(b+c+1, 1/2) <= b)
function probShareAbove(b, c) { const n = b + c + 1; let s = 0; for (let k = 0; k <= b; k++) s += Math.exp(lgam(n + 1) - lgam(k + 1) - lgam(n - k + 1) - n * Math.LN2); return Math.min(1, s); }

// ---------------------------------------------------------------- common word forms
// Plural / singular, past tense, -ing, -y and -er forms of a word, kept only if they are real English words (ENABLE list).
// For a compound like BLUESTRIPES only the last word changes (STRIPES -> STRIPED), and both parts must be English words.
function simpleForms(w, nounOnly) {
  const out = new Set(), V = 'aeiou', last = w[w.length - 1], cvc = w.length >= 3 && !V.includes(last) && !'wxy'.includes(last) && V.includes(w[w.length - 2]) && !V.includes(w[w.length - 3]);
  const add = x => { if (x && x !== w && x.length >= 3) out.add(x); };
  // plural (or third person)
  if (/(s|x|z|ch|sh)$/.test(w)) add(w + 'es'); else if (/[^aeiou]y$/.test(w)) add(w.slice(0, -1) + 'ies'); else add(w + 's');
  if (/f$/.test(w)) add(w.slice(0, -1) + 'ves'); if (/fe$/.test(w)) add(w.slice(0, -2) + 'ves');
  // singular
  if (/[^aeiou]ies$/.test(w)) add(w.slice(0, -3) + 'y');
  if (/ves$/.test(w)) { add(w.slice(0, -3) + 'f'); add(w.slice(0, -3) + 'fe'); }
  if (/(ss|x|z|ch|sh|o)es$/.test(w)) add(w.slice(0, -2));
  if (/[^s]s$/.test(w)) add(w.slice(0, -1));
  if (nounOnly) return out;
  // past tense, -ing, adding -y (and taking a final -y off: steamy -> steam)
  const stem = /e$/.test(w) ? w.slice(0, -1) : w;
  if (/e$/.test(w)) add(w + 'd'); else if (/[^aeiou]y$/.test(w)) add(w.slice(0, -1) + 'ied'); else add(w + 'ed');
  add(stem + 'ing'); add(stem + 'y');
  if (cvc) { const d = w + last; add(d + 'ed'); add(d + 'ing'); add(d + 'y'); }
  if (/[^aeiouy]y$/.test(w)) { add(w.slice(0, -1)); add(w.slice(0, -1) + 'e'); }
  return out;
}
function wordForms(w, english) {
  const res = new Set();
  if (english.has(w)) { for (const f of simpleForms(w)) if (english.has(f)) res.add(f); return res; }
  // compounds only get plural / singular forms
  // compound: longest English tail (3+ letters) whose head is also English (or two English words)
  const isEng = h => english.has(h) || [...Array(Math.max(0, h.length - 5)).keys()].some(i => english.has(h.slice(0, i + 3)) && english.has(h.slice(i + 3)));
  for (let k = 1; k <= w.length - 3; k++) {
    const head = w.slice(0, k), tail = w.slice(k);
    if (!english.has(tail) || !isEng(head)) continue;
    for (const f of simpleForms(tail, true)) if (english.has(f)) res.add(head + f);
    break;
  }
  return res;
}

// quick layout score v3 straight from a snapshot's rows (same formula as LayScore.features().score, without the word counts)
function quickV3(rows, N) {
  const g = rows.map(r => r.map(ch => (ch === '.' || ch === '_') ? null : ch));
  const cap = new Set();
  for (const e of runsOf(g, N)) { const L = e.w.length; for (const [rr, cc] of [[e.r - e.d, e.c - (1 - e.d)], [e.r + e.d * L, e.c + (1 - e.d) * L]]) if (rr >= 0 && rr < N && cc >= 0 && cc < N) cap.add(rr * N + cc); }
  let gap1 = 0, room = 0, need = 0;
  for (let d = 0; d < 2; d++) for (let a = 0; a < N; a++) { let prev = -9; for (let b = 0; b < N; b++) if (d === 0 ? g[a][b] : g[b][a]) { if (b - prev === 2) gap1++; prev = b; } }
  const L = (r, c) => r >= 0 && r < N && c >= 0 && c < N && g[r][c];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (!g[r][c]) continue;
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      if (L(r - dr, c - dc) || L(r + dr, c + dc)) continue;
      need++; let lo = 0, hi = 0;
      while (true) { const rr = r - dr * (lo + 1), cc = c - dc * (lo + 1); if (rr < 0 || cc < 0 || cap.has(rr * N + cc)) break; lo++; }
      while (true) { const rr = r + dr * (hi + 1), cc = c + dc * (hi + 1); if (rr >= N || cc >= N || cap.has(rr * N + cc)) break; hi++; }
      room += lo + hi + 1;
    }
  }
  return 0.4054 * (need ? room / need : 0) - 0.3174 * gap1 - 1.1347;
}


// ---- forced fill-run check (nonogram-style line solving; ignores words, black budget and connectivity, so it is sound):
// cells are theme letters (white), caps at the ends of letter runs (black) or open. Every white run in a line must be 3+ long
// (an all-letter run is a theme entry and may be any length 2+), and a run with an open cell may be at most cap long.
// Lines are solved over and over, fixing cells that are white (or black) in every valid line, until nothing changes.
// Returns false when no black-square pattern exists under these rules.
function linesFeasible(g, N, cap) {
  const st = new Uint8Array(N * N);            // 0 open, 1 letter, 2 forced white, 3 black
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (g[r][c]) st[r * N + c] = 1;
  for (const e of runsOf(g, N)) { const L = e.w.length; for (const [rr, cc] of [[e.r - e.d, e.c - (1 - e.d)], [e.r + e.d * L, e.c + (1 - e.d) * L]]) if (rr >= 0 && rr < N && cc >= 0 && cc < N) st[rr * N + cc] = 3; }
  const S = 2 * (N + 2), F = new Uint8Array((N + 1) * S), G = new Uint8Array((N + 1) * S), cells = new Uint8Array(N), canB = new Uint8Array(N), canW = new Uint8Array(N);
  const endOk = (r, h) => r === 0 || r >= 3 || (r >= 2 && !h);
  const solveLine = () => {          // fills canB/canW; false if no valid line
    F.fill(0); G.fill(0); F[0] = 1;
    for (let i = 0; i < N; i++) { const c = cells[i], o = i * S, o2 = o + S;
      for (let x = 0; x < S; x++) { if (!F[o + x]) continue; const r = x >> 1, h = x & 1;
        if (c !== 3) { const r2 = r + 1, h2 = h | (c !== 1 ? 1 : 0); if (!(h2 && r2 > cap) && r2 <= N) F[o2 + (r2 << 1 | h2)] = 1; }
        if (c < 1 || c === 3) { if (endOk(r, h)) F[o2] = 1; } } }
    let any = 0; const oN = N * S; for (let x = 0; x < S; x++) if (F[oN + x] && endOk(x >> 1, x & 1)) { G[oN + x] = 1; any = 1; }
    if (!any) return false;
    canB.fill(0); canW.fill(0);
    for (let i = N - 1; i >= 0; i--) { const c = cells[i], o = i * S, o2 = o + S;
      for (let x = 0; x < S; x++) { if (!F[o + x]) continue; const r = x >> 1, h = x & 1;
        if (c !== 3) { const r2 = r + 1, h2 = h | (c !== 1 ? 1 : 0); if (!(h2 && r2 > cap) && r2 <= N && G[o2 + (r2 << 1 | h2)]) { G[o + x] = 1; canW[i] = 1; } }
        if ((c < 1 || c === 3) && endOk(r, h) && G[o2]) { G[o + x] = 1; canB[i] = 1; } } }
    return true;
  };
  let changed = true;
  while (changed) { changed = false;
    for (let d = 0; d < 2; d++) for (let a = 0; a < N; a++) {
      for (let b = 0; b < N; b++) cells[b] = st[d ? b * N + a : a * N + b];
      if (!solveLine()) return false;
      for (let b = 0; b < N; b++) if (cells[b] === 0 && (!canB[b] || !canW[b])) { st[d ? b * N + a : a * N + b] = canB[b] ? 3 : 2; changed = true; }
    }
  }
  return true;
}
// shortest "longest fill run" any pattern for this layout can have (99 = no valid pattern at all)
function forcedLongest(g, N) {
  if (!linesFeasible(g, N, N)) return 99;
  let lo = 3, hi = N; while (lo < hi) { const m = (lo + hi) >> 1; if (linesFeasible(g, N, m)) hi = m; else lo = m + 1; }
  return lo;
}

// ---------------------------------------------------------------- layout helpers
function runsOf(g, N) {
  const out = [];
  for (let d = 0; d < 2; d++) for (let a = 0; a < N; a++) {
    let b = 0;
    while (b < N) {
      const ch = d === 0 ? g[a][b] : g[b][a];
      if (!ch) { b++; continue; }
      const s = b; let w = '';
      while (b < N && (d === 0 ? g[a][b] : g[b][a])) { w += d === 0 ? g[a][b] : g[b][a]; b++; }
      if (w.length >= 2) out.push(d === 0 ? { w, r: a, c: s, d } : { w, r: s, c: a, d });
    }
  }
  return out;
}
const gridText = (g, N) => g.map(row => row.map(ch => ch ? ch.toUpperCase() : '.').join(' ')).join('\n') + '\n';
const themeText = runs => runs.map(e => `${e.w} ${e.r} ${e.c} ${e.d}`).join('\n') + '\n';
function parsePattern(lines, N) {       // rows of ". _ A" tokens
  const re = new RegExp('^([A-Z_.#] ){' + (N - 1) + '}[A-Z_.#] ?$');
  const rows = lines.filter(l => re.test(l)).slice(0, N);
  return rows.length === N ? rows.map(r => r.trim().split(/\s+/).join(' ')).join('\n') + '\n' : null;
}

// ---------------------------------------------------------------- layout score v2 (port of scripts/layscore.py)
// v4 scale (mean and sd of cross_mean over layouts with valid black squares, three 21x21 user runs, 8,255 layouts), per word-list
// setting, so 0 is an average layout either way: more words fit each crossing with the extra lists, which raised scores ~0.08.
const LAY_SCALE = { main: { mean: 2.7256, sd: 0.2030 }, extra: { mean: 2.7413, sd: 0.2107 } };
class LayScore {
  // words: iterable of fill words; opts.scale: LAY_SCALE entry; opts.key: identifies the word list + scale, so saved scores can be reused
  constructor(words, opts = {}) {
    this.scale = opts.scale || LAY_SCALE.main; this.key = opts.key || '';
    this.idx = {}; this.cache = new Map();
    const byL = {}; for (const w of words) if (w.length >= 3 && w.length <= 9) (byL[w.length] = byL[w.length] || []).push(w);
    for (const L in byL) {
      const ws = byL[L], nb = (ws.length + 31) >>> 5, pos = [];
      for (let i = 0; i < L; i++) { const a = []; for (let c = 0; c < 26; c++) a.push(new Uint32Array(nb)); pos.push(a); }
      ws.forEach((w, k) => { for (let i = 0; i < L; i++) pos[i][w.charCodeAt(i) - 97][k >>> 5] |= 1 << (k & 31); });
      this.idx[L] = { n: ws.length, nb, pos };
    }
  }
  count(pat) {
    let v = this.cache.get(pat); if (v !== undefined) return v;
    const ix = this.idx[pat.length]; if (!ix) return 0;
    const fixed = []; for (let i = 0; i < pat.length; i++) if (pat[i] !== '?') fixed.push(ix.pos[i][pat.charCodeAt(i) - 97]);
    if (!fixed.length) v = ix.n;
    else { v = 0; for (let k = 0; k < ix.nb; k++) { let m = fixed[0][k]; for (let j = 1; j < fixed.length && m; j++) m &= fixed[j][k]; if (m) { m = m - ((m >>> 1) & 0x55555555); m = (m & 0x33333333) + ((m >>> 2) & 0x33333333); v += (((m + (m >>> 4)) & 0xF0F0F0F) * 0x1010101) >>> 24; } } }
    this.cache.set(pat, v); return v;
  }
  features(g, N, ents, known) {         // known.forcedLong: a saved forcedLongest value (it depends only on the theme letters)
    const cap = new Set();
    for (const e of ents) { const L = e.w.length; for (const [rr, cc] of [[e.r - e.d, e.c - (1 - e.d)], [e.r + e.d * L, e.c + (1 - e.d) * L]]) if (rr >= 0 && rr < N && cc >= 0 && cc < N) cap.add(rr * N + cc); }
    const letter = (r, c) => (r >= 0 && r < N && c >= 0 && c < N) ? g[r][c] : null;
    const sup = []; let edge = 0; const room = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!g[r][c]) continue;
      for (let d = 0; d < 2; d++) {
        const dr = d === 0 ? 0 : 1, dc = d === 0 ? 1 : 0;
        if (letter(r - dr, c - dc) || letter(r + dr, c + dc)) continue;
        if ((dr === 1 && (r <= 1 || r >= N - 2)) || (dc === 1 && (c <= 1 || c >= N - 2))) edge++;
        let lo = 0; for (;;) { const rr = r - dr * (lo + 1), cc = c - dc * (lo + 1); if (!(rr >= 0 && rr < N && cc >= 0 && cc < N) || cap.has(rr * N + cc)) break; lo++; }
        let hi = 0; for (;;) { const rr = r + dr * (hi + 1), cc = c + dc * (hi + 1); if (!(rr >= 0 && rr < N && cc >= 0 && cc < N) || cap.has(rr * N + cc)) break; hi++; }
        room.push(lo + hi + 1);
        let tot = 0;
        for (let s = -lo; s <= 0; s++) for (let e = 0; e <= hi; e++) {
          const L = e - s + 1; if (L < 3 || L > 9) continue;
          if (letter(r + dr * (s - 1), c + dc * (s - 1)) || letter(r + dr * (e + 1), c + dc * (e + 1))) continue;
          let p = ''; for (let i = s; i <= e; i++) p += letter(r + dr * i, c + dc * i) || '?';
          tot += this.count(p);
        }
        sup.push(Math.log10(1 + tot));
      }
    }
    let letters = 0, sandw = 0, near = 0;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (g[r][c]) letters++;
      else if (!cap.has(r * N + c) && ((r > 0 && r < N - 1 && g[r - 1][c] && g[r + 1][c]) || (c > 0 && c < N - 1 && g[r][c - 1] && g[r][c + 1]))) sandw++;
    }
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!g[r][c]) continue;
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        if (letter(r - dr, c - dc) || letter(r + dr, c + dc)) continue;
        for (const k of [2, 3]) { if (letter(r - dr * k, c - dc * k)) near++; if (letter(r + dr * k, c + dc * k)) near++; }
      }
    }
    sup.sort((a, b) => a - b);
    const rd = (x, k) => Math.round(x * 10 ** k) / 10 ** k;
    const f = { density: rd(letters / (N * N), 3), sandwich: sandw, crowd: near, edge_need: edge,
      cross_p10: sup.length ? rd(sup[Math.floor(sup.length / 10)], 2) : 0,
      cross_mean: sup.length ? rd(sup.reduce((a, b) => a + b, 0) / sup.length, 2) : 0,
      weak_letters: sup.filter(s => s < 2.0).length };
    f.score_v1 = rd(f.cross_mean + 0.5 * f.cross_p10 - 0.15 * f.weak_letters - 0.02 * f.sandwich - 0.005 * f.crowd - 3.0 * Math.max(0, f.density - 0.30), 3);
    f.score_v2 = rd(f.score_v1 - 0.94 * edge - 2.08 * sandw, 3);
    // one-square gaps: two theme letters in a row or column with exactly one square between them
    let gap1 = 0;
    for (let d = 0; d < 2; d++) for (let a = 0; a < N; a++) {
      let prev = -9;
      for (let b = 0; b < N; b++) if (d === 0 ? g[a][b] : g[b][a]) { if (b - prev === 2) gap1++; prev = b; }
    }
    f.gap1 = gap1; f.room_mean = room.length ? rd(room.reduce((a, b) => a + b, 0) / room.length, 3) : 0;
    // v3 (2026-12-22): refit on 1,160 layouts from a user run (21x21, 74% fill) plus the earlier 77 (78% fill), keeping only
    // features that predict the same way in both (held-out: Spearman 0.21 / 0.42, AUC 0.62 / 0.73; top-10% picks average
    // cost 33.9 vs 44.4 for v2). Higher is better; typical range about -5 to +2.
    f.score_v3 = rd(0.4054 * f.room_mean - 0.3174 * gap1 - 1.1347, 3);
    // v4 (2026-12-22): average crossing options per theme letter, minus a penalty for the longest fill word the layout forces.
    // Checked on three 21x21 user runs (74%/50+, 74%/50+, 80%/55+; layouts with valid black squares): AUC for getting a start
    // 0.64 / 0.67 / 0.72 and Spearman with fill cost 0.31 / 0.29 / 0.37, vs v3 0.56-0.66 / 0.05-0.13. Pooled scale: cross_mean
    // mean 2.7256 sd 0.2030, forced longest mean 11.06 sd 3.30 (layouts with no valid black squares count as N). Higher is better;
    // about -4 to +3 (standard deviations above an average layout).
    f.forcedLong = known && known.forcedLong !== undefined ? known.forcedLong : forcedLongest(g, N);
    f.score = rd((f.cross_mean - this.scale.mean) / this.scale.sd - 0.3 * (Math.min(f.forcedLong, N) - 11.06) / 3.30, 3);
    return f;
  }
}

// ---------------------------------------------------------------- the pipeline
// pattern cost: failing slots + 5 x dead squares; a clean pattern proven unfillable counts like one failing slot
// FNV-1a hash of a string (32-bit, hex): compact keys for patterns
const hashStr = t => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };
const costOf = p => p ? p.wipe + 5 * p.dead + (p.fill === 'unsat' ? 1 : 0) : 1000;
const concatBytes = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a, 0); o.set(b, a.length); return o; };
const patToSolver = pat => pat.trim().split('\n').map(r => r.trim().split(/\s+/).map(t => t === '.' || t === '#' ? '#' : (t === '_' ? '.' : t)).join(' ')).join('\n') + '\n';
class Engine {
  constructor(opts) {
    // pickByScore: picking snapshots by v3 within one generator run showed no benefit (a coin flip on the user's data), so it is off by default
    // opts: {pool, N, TB, minWhite, groups, wordSet, layscore, log(msg), onUpdate(state)}
    Object.assign(this, opts);
    this.themeSet = new Set(this.groups.flatMap(g => g.words));
    this.layouts = []; this.lastId = 0; this.rejected = []; this.events = []; this.focus = null; this.t0 = Date.now();            // evaluated layouts {id, family, src, g, ents, score, m0, struct, probe, patterns:[], best:{wipe,dead,pattern}}
    this.tag = 'stage'; this.abort = false; this.genWeights = this.genWeights || { GPW: 30, RMW: 38 }; this.pickByScore = !!this.pickByScore; this.seen = new Set(); this.seed = 1000 + Math.floor(Math.random() * 1e6); this.stopFlag = false; this.solution = null;
    this.stats = { layoutRuns: 0, snapshots: 0, evaluated: 0, passing: 0, probed: 0, withStart: 0, fillRuns: 0, repairRuns: 0, fillChecks: 0, cleanUnsat: 0, swapRuns: 0, freshRuns: 0 };
    // opts may also give: minScore, dictFor(score) -> Uint8Array word list, wordScore Map, fallbackScores [45, 40], fillCheckSecs, ab (A/B generator test)
    this.fillChecked = new Map(); this.fallbacks = []; this.famStats = {}; this.timeline = []; this.swapTried = new Map(); this.relocTried = new Map();
    // weak-word budget only in the last two stages: in the layout stages it made layouts look better than they were (user, 2026-12-23)
    this.budgetOn = true;
    // estimated fill count in the black-square search (improvement plan idea 1): 'off' | 'on' | 'ab' (alternate runs, keep going after a
    // fill, record each run in abRuns for the export). bpRef: estimates (log2 fills) at or above it cost nothing.
    this.bpMode = this.bpMode || 'off'; this.bpRef = this.bpRef || 60; this.abRuns = this.abRuns || []; this.abCount = 0; this.inFill = false;
    // recombination (idea 2): rcMode off | on | ab (A/B: alternate a crossover with a plain run from one of the layout's best patterns,
    // same time; each recorded in rcRuns)
    this.rcMode = this.rcMode || 'off'; this.rcRuns = this.rcRuns || []; this.rcCount = 0;
    // theme alternates in the fill (idea 4): taMode off | on | ab; each last-stage black-square run recorded in taRuns
    this.taMode = this.taMode || 'off'; this.taRuns = this.taRuns || []; this.taCount = 0;
    this.trials = this.trials || []; this.blockSeq = this.blockSeq || 0;   // experiment trials (see anneal / expSummary)
    this.fillCheckSecs = this.fillCheckSecs || 60; this.fallbackScores = this.fallbackScores || [45, 40]; this.ab = !!this.ab;
  }
  nextSeed() { return this.seed++; }
  // jobs that read the dictionary (dictExtra) get the weak-word budget when it is on (worker appends xwb.txt, tools see WEAKMAX)
  run(job) {
    const j = Object.assign({ tag: this.tag }, job);
    if (this.longMax > 0) j.env = Object.assign({ LONGMAX: this.longMax }, j.env || {});
    if (this.weakMax > 0 && this.budgetOn && j.dictExtra !== undefined && !j.noBudget) { j.budget = true; j.env = Object.assign({ WEAKMAX: this.weakMax }, j.env || {}); }
    return this.pool.run(j);
  }
  // entries of a filled grid that score below the chosen minimum (theme words excepted)
  weakEntries(g) { return runsOf(g, this.N).filter(e => !this.themeSet.has(e.w) && !this.wordSet.has(e.w)).map(e => ({ w: e.w, r: e.r, c: e.c, d: e.d, score: this.wordScore ? this.wordScore.get(e.w) || 0 : 0 })); }
  halted() { return this.stopFlag || this.abort; }
  // early-stop test: a 0/0 target needs a real fill; other targets ignore clean patterns proven unfillable
  hasClean(maxDead = 0, maxWipe = 0) {
    if (maxDead <= 0 && maxWipe <= 0) return !!this.solution;
    return this.layouts.some(L => L.patterns.some(p => p.fill !== 'unsat' && p.dead <= maxDead && p.wipe <= maxWipe));
  }
  update() { if (this.onUpdate) this.onUpdate(this); }
  stop() { this.stopFlag = true; }

  // --- files for one layout
  layoutFiles(L) { return { 'g.txt': gridText(L.g, this.N), 't.txt': themeText(L.ents) }; }
  dictExtra(L) { return L.ents.map(e => e.w).filter(w => !this.wordSet.has(w)).join('\n'); }

  // --- stream parser for layout-generator output
  snapshotParser(onSnap) {
    const N = this.N, re = new RegExp('^([A-Z.] ){' + (N - 1) + '}[A-Z.] ?$'); let cur = null;
    return (line) => {
      if (line.startsWith('BEST')) { cur = { words: [], rows: [] }; return; }
      if (!cur) return;
      if (line.startsWith('  ')) { const t = line.trim().split(/\s+/); if (t[0] !== 'MISSING') cur.words.push(t[0]); return; }
      if (re.test(line)) { cur.rows.push(line.trim().split(/\s+/)); if (cur.rows.length === N) { onSnap(cur); cur = null; } }
    };
  }

  // --- check + score + filter + (probe) one snapshot
  async evaluate(snap, family, src, probe, probeCfg) {
    const N = this.N;
    const g = snap.rows.map(r => r.map(ch => ch === '.' ? null : ch.toLowerCase()));
    const key = snap.rows.map(r => r.join('')).join('');
    if (this.seen.has(key)) return null; this.seen.add(key);
    this.stats.evaluated++;
    const placed = snap.words; if (new Set(placed).size !== placed.length) { this.reject(family, src, snap.rows, 'word used twice'); return null; }        // a word may serve only one group
    const ents = runsOf(g, N);
    for (const e of ents) if (!this.themeSet.has(e.w) && !this.wordSet.has(e.w)) { this.reject(family, src, snap.rows, 'non-word run: ' + e.w); return null; } // incidental runs must be real words
    const L = { id: 0, family, src, g, ents, placed, patterns: [], best: null, probe: null, gen: snap.gen || null };
    this.scoreLayout(L);
    const why = this.forcedCheck(L); if (why) { this.reject(family, src, snap.rows, why, L.feat); return null; }
    const files = this.layoutFiles(L), extra = this.dictExtra(L);
    if (this.halted()) return null;
    const m0 = await this.run({ tool: 'exact4', args: ['g.txt', 't.txt', 'd.txt', this.tb, 5, 300000, 100000, 1, 23], files, dictExtra: extra, timeoutMs: 1500, priority: 5 });
    L.m0 = m0.stdout.includes('INFEASIBLE') ? 'impossible' : 'pass';
    if (this.halted()) return null;
    // the structure check (exact_struct) is no longer run: in the user's exports the line check (forcedCheck) caught all 26 layouts
    // it ever rejected and it never rejected one the line check passes; on hard layouts it only timed out (2.5 s)
    L.struct = 'lines';
    if (L.m0 !== 'pass') { this.reject(family, src, snap.rows, m0.stdout.includes('(lines)') ? 'impossible (word-aware line check)' : 'impossible (word check)', L.feat); if (m0.stdout.includes('(lines)')) this.stats.lineWords = (this.stats.lineWords || 0) + 1; return null; }
    if (this.halted()) return null;
    L.t = Date.now() - this.t0;
    this.stats.passing++; L.id = ++this.lastId; this.layouts.push(L);
    if (probe && !this.halted()) await this.probe(L, probeCfg);
    this.update();
    return L;
  }

  // layout-level check (2 ms): no black-square pattern at all, or every pattern has a fill word longer than longMax
  // (user exports: layouts that force a 13+ letter fill word almost never got close to a fill)
  forcedCheck(L) {
    const fl = L.feat && L.feat.forcedLong !== undefined ? L.feat.forcedLong : forcedLongest(L.g, this.N); if (L.feat) L.feat.forcedLong = fl;
    if (fl === 99) { this.stats.forcedImpossible = (this.stats.forcedImpossible || 0) + 1; return 'impossible (no valid black squares)'; }
    if (this.longMax > 0 && fl > this.longMax) { this.stats.forcedLong = (this.stats.forcedLong || 0) + 1; return `forces a fill word of ${fl}+ letters (limit ${this.longMax})`; }
    return null;
  }

  // black-square budget and white minimum for the tools: during the last stage (black-square search) `slack` extra black squares are
  // allowed (user: don't miss a fill that needs one or two more); patac6 still prefers patterns within the target (env TBSOFT)
  get tb() { return this.TB + (this.slack || 0); }
  get mw() { return this.minWhite - (this.slack || 0); }
  extraBlacks(white) { return Math.max(0, this.minWhite - white); }

  reject(family, src, rows, reason, feat) {
    this.stats.rejected = (this.stats.rejected || 0) + 1;
    if (this.rejected.length < 3000) this.rejected.push({ t: Date.now() - this.t0, family, src, reason, rows: rows.map(r => r.join('')), feat: feat || null });
  }

  // --- 10s fill probe (or longer "full attempt"): word-feasible start + short black-square anneal
  async probe(L, cfg, key = 'probe') {
    const N = this.N, files = this.layoutFiles(L), extra = this.dictExtra(L);
    const st = await this.run({ tool: 'exact_pat2', args: ['g.txt', 't.txt', 'd.txt', this.tb, 1, 300000, 100000, this.nextSeed() % 1000 + 1, 23],
      files, dictExtra: extra, timeoutMs: cfg.startSecs * 1000, priority: 4 });
    if (this.halted() && st.timedOut) return L[key];
    const lines = st.stdout.split('\n'); this.stats.probed++;
    const at = lines.indexOf('PATTERN');
    if (at < 0) { if (!L[key]) L[key] = { cost: 999 }; return L[key]; }
    const start = parsePattern(lines.slice(at + 1, at + 1 + N), N); if (!start) { L[key] = { cost: 999 }; return L[key]; }
    this.stats.withStart++;
    if (this.halted()) { L[key] = L[key] || { cost: 999 }; return L[key]; }
    const r = await this.anneal(L, start, cfg.annealSecs, 4, 3.0, {}, key);
    L[key] = { cost: r ? r.wipe + 5 * r.dead : 999 };
    return L[key];
  }

  // --- one black-square annealing run (patac6) from a start pattern; registers the result
  // ---- last-stage experiments ("A/B test" settings): a full factorial design run in blocks with common random numbers.
  // Every setting in A/B mode is crossed with every other one, so each run informs every test (Fisher's factorial design). A block
  // runs all combinations at the same time, from the same start pattern, with the same random seed: the runs differ only in the
  // settings under test, and the paired differences carry far less noise than comparisons of unrelated runs (common random numbers).
  // Each run is one trial in engine.trials; expSummary() gives paired, always-valid results.
  expFactors(L) {   // settings varied inside a search block (recombination is varied per recombination job, see recombineJob)
    const f = [];
    if (this.bpMode === 'ab') f.push('bp');
    if (this.taMode === 'ab' && this.themeAlt(L)) f.push('ta');
    return f;
  }
  expBlockSize(L) { return this.inFill ? 1 << this.expFactors(L).length : 1; }   // parallel runs one search job becomes

  async anneal(L, start, secs, priority = 2, temp = 3.0, extraEnv = {}, source = 'anneal', meta = null) {
    // blocks only for plain runs and fresh starts, the jobs fillStage0 counts as a block's worth of workers (code review 2026-12-23:
    // a theme-word move or a recombination with the setting On started up to 4 runs while counted as 1)
    const blockable = source === 'anneal' || source === 'fresh';
    const fac = this.inFill && blockable && extraEnv.FLIP === undefined && !(meta && meta.arms) ? this.expFactors(L) : [];
    if (!fac.length) return this.anneal1(L, start, secs, priority, temp, extraEnv, source, meta);
    const block = ++this.blockSeq, seed = this.nextSeed(), metas = [];
    for (let m = 0; m < (1 << fac.length); m++) { const arms = {}; fac.forEach((f, i) => { arms[f] = (m >> i) & 1; }); metas.push({ arms, seed, block, exp: fac }); }
    const recs = await Promise.all(metas.map(m => this.anneal1(L, start, secs, priority, temp, extraEnv, source, m)));
    if (meta) meta.solved = metas.some(m => m.solved);
    return recs.filter(Boolean).sort((x, y) => costOf(x) - costOf(y))[0] || null;
  }
  // one patac6 run; meta.arms fixes the settings under test, meta.seed / meta.block / meta.exp mark it as a trial of a block
  async anneal1(L, start, secs, priority = 2, temp = 3.0, extraEnv = {}, source = 'anneal', meta = null) {
    const files = Object.assign(this.layoutFiles(L), { 's.txt': start });
    if (this.slack) extraEnv = Object.assign({ TBSOFT: this.TB }, extraEnv);
    const arms = (meta && meta.arms) || {}, live = this.inFill && extraEnv.FLIP === undefined;
    // steering by the estimated fill count (flip mode excluded: it has its own score)
    const bp = arms.bp !== undefined ? arms.bp : (live && this.bpMode === 'on' ? 1 : 0);
    if (bp) extraEnv = Object.assign({ BPW: 1, BPREF: this.bpRef }, extraEnv);
    // theme alternates in the fill (idea 4)
    let ta = null, dx = this.dictExtra(L);
    const taOn = arms.ta !== undefined ? arms.ta : (live && this.taMode === 'on' ? 1 : 0);
    if (taOn && (ta = this.themeAlt(L))) { files['ta.txt'] = ta.text; extraEnv = Object.assign({ THEMEALT: 'ta.txt' }, extraEnv); dx = [dx, ...ta.words.filter(w => !this.wordSet.has(w))].filter(Boolean).join('\n'); }
    const t0 = Date.now(), prev = L.best ? costOf(L.best) : null;
    const res = await this.run({ tool: 'patac6', args: ['g.txt', 't.txt', 'd.txt', this.tb, 1000000000, 1, (meta && meta.seed) || this.nextSeed(), temp, 's.txt'],
      env: Object.assign({ WALL: secs }, extraEnv), files, dictExtra: dx, timeoutMs: (secs + 60) * 1000, priority });
    this.stats.fillRuns++;
    const lines = res.stdout.split('\n');
    const si = lines.findIndex(l => l.startsWith('SOLVED'));
    if (meta) meta.solved = si >= 0;
    if (si >= 0) {
      const sol = parsePattern(lines.slice(si + 1, si + 1 + this.N), this.N);
      if (sol && this.verifySolution(L, sol, ta)) { this.foundSolution(L, sol); }
    }
    const cc = lines.find(l => l.startsWith('CLEANCHECK')); if (cc) this.stats.cleanUnsat += +(cc.split(' ')[4] || 0);
    const bi = lines.findIndex(l => l.startsWith('BESTSTATE'));
    const pat = bi < 0 ? null : parsePattern(lines.slice(bi + 1), this.N);
    const rec = pat ? await this.registerPattern(L, pat, source) : null;
    // a run that was stopped, cancelled or killed by its timeout is not a trial: it lost time, not a comparison (code review
    // 2026-12-23: at Stop the queued arm of a block, more often 'on', was counted as a loss); its partner then has no pair
    const cutShort = res.code === -3 || res.timedOut;
    if (meta && meta.block && !cutShort) {   // one trial: settings, outcome (fill, clean grids reached, result cost)
      const c = cc ? cc.split(' ') : [];
      // a run with theme alternates is scored with them open (a fill that changes a theme entry to a family word counts), so both
      // arms are judged on their own terms; scoring it without them (before 2026-12-23 15:00) favoured runs without alternates
      let tcost = rec ? costOf(rec) : null;
      if (ta && pat) { const e2 = await this.evalPattern(L, pat, ta); if (e2) tcost = costOf(e2); }
      this.addTrial({ t: t0 - this.t0, block: meta.block, exp: meta.exp || [], layout: L.id, family: L.family, kind: source,
        f: { bp, ta: ta ? 1 : 0, rc: arms.rc !== undefined ? arms.rc : null }, secs: Math.round((Date.now() - t0) / 100) / 10,
        solved: si >= 0, clean: cc ? [+c[2], +c[4], +c[6]] : null, cost: tcost, costTA: !!ta, prev });
    }
    return rec;
  }
  addTrial(x) { if (this.trials.length < 300000) this.trials.push(x); this.stats.trials = (this.stats.trials || 0) + 1; }

  // paired results of the experiments: for each setting, pairs of runs in the same block that differ only in that setting.
  // Three outcomes per pair: complete fill, reached a clean grid (a fill check ran or it filled), lower result cost. Only pairs whose
  // two runs differ in an outcome count (b = on better, c = off better). Always-valid p (Johari et al.'s mixture sequential test,
  // Beta(1,1) mixture on the share of b among discordant pairs, maximum of the likelihood ratio over time) stays valid however
  // often the results are looked at; "chance on is better" = P(share > 1/2 | data) under a uniform prior.
  expSummary() {
    const names = { bp: 'estimate steering', ta: 'theme alternates', rc: 'recombination' }, out = [];
    const blocks = new Map(); for (const x of this.trials) { if (!blocks.has(x.block)) blocks.set(x.block, []); blocks.get(x.block).push(x); }
    for (const F of ['bp', 'ta', 'rc']) {
      const pairs = [];
      for (const runs of blocks.values()) {
        if (!runs[0].exp.includes(F)) continue;
        const others = runs[0].exp.filter(e => e !== F), groups = new Map();
        for (const x of runs) { const k = others.map(o => x.f[o]).join(','); if (!groups.has(k)) groups.set(k, [null, null]); groups.get(k)[x.f[F] ? 1 : 0] = x; }
        for (const [off, on] of groups.values()) if (off && on) pairs.push([off, on]);
      }
      if (!pairs.length) continue;
      pairs.sort((p, q) => Math.max(p[0].t, p[1].t) - Math.max(q[0].t, q[1].t));
      const reached = x => x.solved || (x.clean && x.clean[0] + x.clean[1] + x.clean[2] > 0);
      const cost = x => x.cost === null || x.cost === undefined ? 1e9 : x.cost;
      const metric = (better) => {   // better(on, off) -> 1 on better, -1 off better, 0 tie
        let b = 0, c = 0, maxL = 0;
        for (const [off, on] of pairs) { const v = better(on, off); if (v > 0) b++; else if (v < 0) c++; else continue; maxL = Math.max(maxL, logMix(b, c)); }
        return { b, c, p: Math.min(1, Math.exp(-maxL)), pBetter: probShareAbove(b, c) };
      };
      out.push({ factor: F, name: names[F], pairs: pairs.length,
        fill: metric((on, off) => on.solved - off.solved),
        clean: metric((on, off) => reached(on) - reached(off)),
        cost: metric((on, off) => Math.sign(cost(off) - cost(on))) });
    }
    return out;
  }
  logExperiments() {
    const pc = v => `${Math.round(100 * v)}%`;
    for (const e of this.expSummary()) this.log(`Experiment, ${e.name}: ${e.pairs} paired runs. Fills: on ahead in ${e.fill.b} pairs, off ahead in ${e.fill.c} (chance on is better ${pc(e.fill.pBetter)}, p ${e.fill.p.toFixed(3)}). ` +
      `Reaching a clean grid: ${e.clean.b} vs ${e.clean.c} (${pc(e.clean.pBetter)}, p ${e.clean.p.toFixed(3)}). Lower final cost: ${e.cost.b} vs ${e.cost.c} (${pc(e.cost.pBetter)}, p ${e.cost.p.toFixed(3)}).`);
  }

  // ---- theme alternates in the fill (idea 4): a theme entry with a same-length word from its own family may change to that word
  // in the fill (each entry stays in its family, so coverage is kept). Squares shared with an entry that has no alternate stay fixed.
  // -> { text (THEMEALT file for aclib), open: Set(r*N+c), slots: [{r,c,d,words:Set}], words } or null
  themeAlt(L) {
    if (L._ta !== undefined) return L._ta;
    const N = this.N, ents = L.ents.filter(e => e.w.length >= 3), variable = [];
    for (const e of ents) {
      const alts = [...new Set(this.groups.filter(g => g.words.includes(e.w)).flatMap(g => g.words))].filter(w => w !== e.w && w.length === e.w.length && /^[a-z]+$/.test(w));
      if (alts.length) variable.push({ e, words: [e.w, ...alts] });
    }
    Object.defineProperty(L, '_ta', { value: null, writable: true, enumerable: false });   // not saved with the session
    if (!variable.length) return null;
    const cells = e => Array.from({ length: e.w.length }, (_, i) => [e.r + e.d * i, e.c + (1 - e.d) * i]);
    const vset = new Set(variable.map(v => v.e)), fixed = new Set(), open = new Set();
    for (const e of ents) if (!vset.has(e)) for (const [r, c] of cells(e)) fixed.add(r * N + c);
    let text = '';
    for (const v of variable) {
      text += `S ${v.e.r} ${v.e.c} ${v.e.d} ${v.words.join(' ')}\n`;
      for (const [r, c] of cells(v.e)) if (!fixed.has(r * N + c)) { open.add(r * N + c); text += `O ${r} ${c}\n`; }
    }
    L._ta = { text, open, slots: variable.map(v => ({ r: v.e.r, c: v.e.c, d: v.e.d, len: v.e.w.length, words: new Set(v.words) })), words: [...new Set(variable.flatMap(v => v.words))] };
    return L._ta;
  }

  // ta (optional): score with the layout's theme alternates open, as a run with alternates sees the grid
  async evalPattern(L, pat, ta = null) {
    const files = Object.assign(this.layoutFiles(L), { 'p.txt': pat }), env = { WIPES: 1 };
    let dx = this.dictExtra(L);
    if (ta) { files['ta.txt'] = ta.text; env.THEMEALT = 'ta.txt'; dx = [dx, ...ta.words.filter(w => !this.wordSet.has(w))].filter(Boolean).join('\n'); }
    const res = await this.run({ tool: 'pateval', args: ['g.txt', 't.txt', 'd.txt', 'p.txt'], env,
      files, dictExtra: dx, timeoutMs: 20000, priority: 6 });
    const m = res.stdout.match(/struct (\d+) conn (\d) dead (\d+) wipeouts (\d+) white (\d+)/);
    if (!m) return null;
    const wipes = res.stdout.split('\n').filter(l => l.startsWith('WIPE')).map(l => l.split(' ').slice(1).map(Number));
    // fill slots longer than the limit count as failing too (5th field 1 marks them for the grid's slot details)
    for (const l of res.stdout.split('\n')) if (l.startsWith('LONG')) wipes.push([...l.split(' ').slice(1).map(Number), 1]);
    return { struct: +m[1], conn: +m[2], dead: +m[3], wipe: +m[4], white: +m[5], wipes };
  }

  async registerPattern(L, pat, source = 'anneal') {
    const ev = await this.evalPattern(L, pat); if (!ev) return null;
    const rec = Object.assign({ pattern: pat }, ev);
    if (ev.struct === 0 && ev.conn === 1 && ev.white >= this.mw) {
      const known = this.fillChecked.get(L.id + '|' + pat); if (known && known !== 'checking') rec.fill = known;
      L.patterns.push(rec); if (L.patterns.length > 12) { L.patterns.sort((a, b) => costOf(a) - costOf(b)); L.patterns.length = 12; }
      const cost = costOf(rec), prev = L.best ? costOf(L.best) : null;
      if (this.events.length < 20000) this.events.push({ t: Date.now() - this.t0, layout: L.id, source, dead: ev.dead, wipe: ev.wipe, white: ev.white, prev, improved: prev === null || cost < prev });
      if (!L.best || cost < costOf(L.best)) { L.best = rec; this.log(`Layout #${L.id}: ${ev.dead} dead, ${ev.wipe} failing slots (${ev.white} white${this.extraBlacks(ev.white) ? `, ${this.extraBlacks(ev.white)} extra black square${this.extraBlacks(ev.white) === 1 ? '' : 's'}` : ''})`); this.noteBest(); this.update(); }
      if (ev.dead === 0 && ev.wipe === 0 && !rec.fill && (!this.solution || this.abTesting())) this.checkFill(L, rec);
    }
    return rec;
  }

  // best cost over time (for the progress chart)
  noteBest() {
    let b = 1000; for (const L of this.layouts) if (L.best) b = Math.min(b, costOf(L.best));
    const last = this.timeline[this.timeline.length - 1];
    if (!last || last.cost !== b) this.timeline.push({ t: Date.now() - this.t0, cost: b, starts: this.stats.withStart, probed: this.stats.probed });
  }

  // ---- complete fill (acsolve) of a black-square pattern at a word score; {status: solved|unsat|timeout, grid}
  async solveFill(L, pattern, score, secs, priority = 3) {
    const files = Object.assign(this.layoutFiles(L), { 'a.txt': patToSolver(pattern) });
    let dict = 'd.txt', extra = this.dictExtra(L);
    if (score !== this.minScore && this.dictFor) { files['f.txt'] = concatBytes(this.dictFor(score), new TextEncoder().encode('\n' + L.ents.map(e => e.w).join('\n') + '\n')); dict = 'f.txt'; extra = undefined; }
    const res = await this.run({ tool: 'acsolve', args: ['a.txt', dict, secs, this.nextSeed() % 100000], files, dictExtra: extra, noBudget: score !== this.minScore, timeoutMs: (secs + 20) * 1000, priority });
    const lines = res.stdout.split('\n'), r = lines.find(l => l.startsWith('RESULT'));
    if (!r) return { status: 'timeout' };
    if (/solved/.test(r)) { const i = lines.indexOf(r); return { status: 'solved', grid: lines.slice(i + 1, i + 1 + this.N).join('\n') + '\n' }; }
    return { status: /timeout/.test(r) ? 'timeout' : 'unsat' };
  }

  // a clean pattern (0 dead, 0 failing) gets a real fill attempt at the chosen word score
  async checkFill(L, rec) {
    const key = L.id + '|' + rec.pattern;
    if (this.fillChecked.has(key)) { const k = this.fillChecked.get(key); if (k !== 'checking') rec.fill = k; return; }
    this.fillChecked.set(key, 'checking'); rec.fill = 'checking'; this.stats.fillChecks++;
    this.log(`Layout #${L.id}: clean pattern found, trying a full fill with words scored ${this.minScore}+…`);
    const r = await this.solveFill(L, rec.pattern, this.minScore, this.fillCheckSecs);
    rec.fill = r.status === 'solved' ? 'solved' : r.status === 'unsat' ? 'unsat' : 'unknown'; this.fillChecked.set(key, rec.fill);
    for (const q of L.patterns) if (q.pattern === rec.pattern) q.fill = rec.fill;
    if (r.status === 'solved' && this.verifySolution(L, r.grid)) this.foundSolution(L, r.grid);
    else {
      this.log(rec.fill === 'unsat' ? `Layout #${L.id}: that clean pattern has no fill at ${this.minScore}+ (proven); the search will move past it.` : `Layout #${L.id}: no fill found for that clean pattern within ${this.fillCheckSecs} s.`);
      if (rec.fill === 'unsat') { L.best = [...L.patterns].sort((a, b) => costOf(a) - costOf(b))[0]; this.noteBest(); this.diagnose(L, rec).then(() => this.fallbackFill(L, rec)); }
    }
    this.update();
  }

  // fallback: when no fill exists at the chosen score, try lower scores (e.g. 45 then 40) and mark the weak entries
  async fallbackFill(L, rec) {
    if (this.solution || L.fallbackTried || !this.dictFor) return; L.fallbackTried = true;
    for (const sc of this.fallbackScores.filter(x => x < this.minScore)) {
      if (this.fallbacks.some(f => f.score >= sc)) return;           // already have one at least this good
      const r = await this.solveFill(L, rec.pattern, sc, this.fillCheckSecs, 2);
      if (r.status !== 'solved') continue;
      const g = r.grid.trim().split('\n').map(row => row.trim().split(/\s+/).map(ch => ch === '.' || ch === '#' ? null : ch.toLowerCase()));
      const weak = runsOf(g, this.N).filter(e => !this.themeSet.has(e.w) && (this.wordScore ? (this.wordScore.get(e.w) || 0) : 0) < this.minScore)
        .map(e => ({ w: e.w, r: e.r, c: e.c, d: e.d, score: this.wordScore ? this.wordScore.get(e.w) || 0 : 0 }));
      const fb = { layout: L.id, score: sc, grid: r.grid, weak, t: Date.now() - this.t0 };
      this.fallbacks.push(fb); this.fallbacks.sort((a, b) => b.score - a.score || a.weak.length - b.weak.length);
      this.log(`Layout #${L.id}: fallback fill found with words scored ${sc}+ (${weak.length} entries below ${this.minScore}).`); if (this.onFallback) this.onFallback(fb);
      this.update(); return;
    }
  }

  verifySolution(L, sol, ta = null) {   // ta: theme alternates allowed in this fill (themeAlt)
    const N = this.N, rows = sol.trim().split('\n').map(r => r.split(' '));
    const g = rows.map(r => r.map(ch => ch === '.' || ch === '#' ? null : ch.toLowerCase()));
    let white = 0; for (const r of g) for (const ch of r) if (ch) white++;
    if (white < this.minWhite - (this.fillExtra || 0)) return false;   // the last stage may use a few extra black squares
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (L.g[r][c] && g[r][c] !== L.g[r][c] && !(ta && ta.open.has(r * N + c))) return false;
    if (ta) for (const s of ta.slots) {   // a changed theme entry must be one of its family's same-length words
      let w = ''; for (let i = 0; i < s.len; i++) w += g[s.r + s.d * i][s.c + (1 - s.d) * i] || '?';
      if (!s.words.has(w)) return false;
    }
    const runs = runsOf(g, N);
    // no entry twice (the fill engine's uniqueness propagation already prevents it; this is a last check on the result)
    if (new Set(runs.map(e => e.w)).size !== runs.length) return false;
    let weak = 0;
    for (const e of runs) {
      if (e.w.length < 3) return false;
      if (this.wordSet.has(e.w) || this.themeSet.has(e.w)) continue;
      const sc = this.wordScore ? this.wordScore.get(e.w) : undefined;   // weaker entry: allowed within the budget
      if (this.weakMax > 0 && sc !== undefined && sc >= (this.weakFloor || 0) && ++weak <= this.weakMax) continue;
      return false;
    }
    // every letter crossed
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (g[r][c]) {
      const h = (c > 0 && g[r][c - 1]) || (c < N - 1 && g[r][c + 1]), v = (r > 0 && g[r - 1][c]) || (r < N - 1 && g[r + 1][c]);
      if (!h || !v) return false;
    }
    return true;
  }
  foundSolution(L, sol) {
    // a fill can arrive for a layout that was just dropped (a theme-word move that tied its parent is removed after its short run, while
    // the fill check of its clean pattern was still going: export 16:15, layout #269); put it back so the fill can be shown and used
    if (!this.layouts.includes(L)) { this.layouts.push(L); this.log(`Layout #${L.id} kept: it was about to be dropped but has a complete fill.`); }
    if (this.solution) {   // an A/B run keeps going after the first fill: keep later fills too (distinct grids only)
      if (!this.moreSolutions) this.moreSolutions = [];
      if (sol !== this.solution.grid && !this.moreSolutions.some(x => x.grid === sol) && this.moreSolutions.length < 200) {
        const g2 = sol.trim().split('\n').map(r => r.trim().split(/\s+/).map(ch => ch === '.' || ch === '#' ? null : ch.toLowerCase()));
        this.moreSolutions.push({ layout: L.id, grid: sol, t: Date.now() - this.t0, weak: this.weakEntries(g2), ws: this.entryScores(g2) });
        this.log(`Another complete fill, on layout #${L.id} (${this.moreSolutions.length + 1} found so far; the first one stays in the Finished puzzle panel, the rest are in the export).`);
        this.update();
      }
      return;
    }
    const g = sol.trim().split('\n').map(r => r.trim().split(/\s+/).map(ch => ch === '.' || ch === '#' ? null : ch.toLowerCase())), weak = this.weakEntries(g);
    let white = 0; for (const r of g) for (const ch of r) if (ch) white++;
    const xb = this.extraBlacks(white);
    // theme entries the fill changed to a family alternate (theme alternates in the fill)
    const themeChanges = [];
    for (const e of L.ents) if (this.themeSet.has(e.w)) {
      let w = ''; for (let i = 0; i < e.w.length; i++) w += g[e.r + e.d * i][e.c + (1 - e.d) * i] || '?';
      if (w !== e.w) themeChanges.push({ from: e.w, to: w });
    }
    this.solution = { layout: L.id, grid: sol, t: Date.now() - this.t0, weak, white, extraBlacks: xb, themeChanges, ws: this.entryScores(g) };
    this.log(`SOLVED on layout #${L.id}!` + (xb ? ` It uses ${xb} black square${xb === 1 ? '' : 's'} more than the target (${white} white, ${(100 * white / (this.N * this.N)).toFixed(1)}%).` : '') + (weak.length ? ` It uses ${weak.length} weaker entr${weak.length === 1 ? 'y' : 'ies'}: ${weak.map(w => `${w.w.toUpperCase()} (${w.score})`).join(', ')}.` : '')); if (!this.abTesting()) this.stopFlag = true;   // A/B test: keep collecting trials
    if (themeChanges.length) this.log(`Theme entries changed by the fill: ${themeChanges.map(x => `${x.from.toUpperCase()} → ${x.to.toUpperCase()}`).join(', ')}.`);
    if (this.onSolved) this.onSolved(this.solution); this.update();
  }

  // word-list scores of a fill's entries when it was found ({word: score}), so its ranking survives a later word-list switch
  entryScores(g) { const o = {}; if (this.wordScore) for (const e of runsOf(g, this.N)) { const v = this.wordScore.get(e.w); if (v !== undefined) o[e.w] = v; } return o; }
  abTesting() { return this.bpMode === 'ab' || this.rcMode === 'ab' || this.taMode === 'ab'; }

  // ---- recombination (idea 2): cross two of a layout's patterns (row cut, column cut, or a box of the second one around a failing
  // slot of the first), re-solve a band along the seam with lnsrepair, then a short black-square search from the child.
  // Offline test (2026-12-23, 5 min per arm): #1434 at 74%/50+ filled in 7 of 12 crossovers vs 2 of 8 plain runs from the pool;
  // at 78%/55+ it tied with plain runs (both ~1 failing slot better than fresh starts).
  uniquePatterns(L) {
    const seen = new Set(), out = [];
    for (const p of [...L.patterns].sort((a, b) => costOf(a) - costOf(b) || b.white - a.white)) if (p.pattern && !seen.has(p.pattern)) { seen.add(p.pattern); out.push(p); }
    return out;
  }
  pickParent(L) {   // tournament of two among the layout's six best distinct patterns
    const top = this.uniquePatterns(L).slice(0, 6); if (top.length < 2) return top[0] || null;
    const i = Math.floor(Math.random() * top.length); let j = Math.floor(Math.random() * (top.length - 1)); if (j >= i) j++;
    return top[Math.min(i, j)];
  }
  async recombine(L, secs = 30, meta = null, parent = null) {
    const N = this.N, pats = this.uniquePatterns(L); if (pats.length < 2) return null;
    const grid = p => p.pattern.trim().split('\n').map(r => r.trim().split(/\s+/).map(t => t === '.' ? '#' : t));
    const top = pats.slice(0, 6), a = parent || this.pickParent(L), A = grid(a);
    const diff = p => { const P = grid(p); let n = 0; for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (P[r][c] !== A[r][c]) n++; return n; };
    const cand = pats.slice(0, 10).filter(p => p !== a && diff(p) >= 12), pool2 = cand.length ? cand : top.filter(p => p !== a);
    const b = pool2[Math.floor(Math.random() * pool2.length)], B = grid(b);
    const ops = ['row', 'col'].concat(a.wipes && a.wipes.length ? ['block'] : []), op = ops[Math.floor(Math.random() * ops.length)];
    const child = A.map(r => r.slice()), open = Array.from({ length: N }, () => Array(N).fill(false)), W = 2;
    if (op !== 'block') {
      const k = 5 + Math.floor(Math.random() * (N - 10));
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const x = op === 'row' ? r : c; if (x >= k) child[r][c] = B[r][c]; if (x >= k - W && x < k + W) open[r][c] = true; }
    } else {
      const [r0, c0, d, len] = a.wipes[Math.floor(Math.random() * a.wipes.length)], r1 = d ? r0 + len - 1 : r0, c1 = d ? c0 : c0 + len - 1;
      const m = 2 + Math.floor(Math.random() * 3), R0 = Math.max(0, r0 - m), R1 = Math.min(N - 1, r1 + m), C0 = Math.max(0, c0 - m), C1 = Math.min(N - 1, c1 + m);
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        if (r >= R0 && r <= R1 && c >= C0 && c <= C1) child[r][c] = B[r][c];
        if (r >= R0 - 1 && r <= R1 + 1 && c >= C0 - 1 && c <= C1 + 1 && !(r > R0 && r < R1 && c > C0 && c < C1)) open[r][c] = true;
      }
    }
    const st = child.map((row, r) => row.map((t, c) => open[r][c] && !/[A-Z]/.test(t) ? '?' : t).join(' ')).join('\n') + '\n';
    const env = this.slack ? { TBSOFT: this.TB } : {}, t0 = Date.now(), rsecs = Math.min(10, Math.max(4, secs / 3));
    this.stats.recombRuns = (this.stats.recombRuns || 0) + 1;
    const res = await this.run({ tool: 'lnsrepair', args: ['g.txt', 't.txt', 'd.txt', this.tb, 3, 300000, 1000000, this.nextSeed() % 100000, 's.txt', 1000], env,
      files: Object.assign(this.layoutFiles(L), { 's.txt': st }), dictExtra: this.dictExtra(L), timeoutMs: rsecs * 1000, priority: 2 });
    const lines = res.stdout.split('\n');
    const si = lines.findIndex(l => l.startsWith('SOLVED'));
    if (si >= 0) { if (meta) meta.solved = true; const sol = parsePattern(lines.slice(si + 1, si + 1 + N), N); if (sol && this.verifySolution(L, sol)) this.foundSolution(L, sol); }
    let k = -1; lines.forEach((l, x) => { if (l.startsWith('IMPROVED')) k = x; });
    if (meta) meta.op = op;
    const pat = k < 0 ? null : parsePattern(lines.slice(k + 1, k + 1 + N).map(l => l.replace(/#/g, '.')), N);
    if (!pat) {   // no child: in an experiment this still counts as a (failed) crossover trial, unless the repair was stopped
      this.stats.recombNoChild = (this.stats.recombNoChild || 0) + 1;
      if (meta && meta.block && res.code !== -3 && !this.halted()) this.addTrial({ t: t0 - this.t0, block: meta.block, exp: meta.exp || [], layout: L.id, family: L.family, kind: 'recombine',
        f: { bp: meta.arms.bp || 0, ta: meta.arms.ta || 0, rc: 1 }, secs: Math.round((Date.now() - t0) / 100) / 10, solved: si >= 0, clean: null, cost: null, prev: L.best ? costOf(L.best) : null, noChild: true });
      return null;
    }
    const left = Math.max(10, secs - (Date.now() - t0) / 1000);
    const m2 = meta && meta.block ? { arms: meta.arms, seed: meta.seed, block: meta.block, exp: meta.exp } : {};
    const rec = await this.anneal(L, pat, left, 2, 3.0, {}, 'recombine', m2);
    if (meta && m2.solved) meta.solved = true;
    return rec;
  }
  // one recombination job in the last stage. In A/B mode it is a block of two runs started together with the same seed: a crossover
  // of parent A with another pattern, and a plain run from parent A itself (the control). Settings varied inside search blocks
  // (steering, theme alternates) get one coin per block here, shared by both runs.
  async recombineJob(L, secs) {
    if (this.rcMode !== 'ab') return this.recombine(L, secs);
    const a = this.pickParent(L); if (!a) return null;
    const arms = {}; for (const f of this.expFactors(L)) arms[f] = Math.random() < 0.5 ? 1 : 0;
    const block = ++this.blockSeq, seed = this.nextSeed();
    const mR = { arms: Object.assign({ rc: 1 }, arms), seed, block, exp: ['rc'] }, mC = { arms: Object.assign({ rc: 0 }, arms), seed, block, exp: ['rc'] };
    const recs = await Promise.all([this.recombine(L, secs, mR, a), this.anneal(L, a.pattern, secs, 2, 3.0, {}, 'rc-control', mC)]);
    return recs.filter(Boolean).sort((x, y) => costOf(x) - costOf(y))[0] || null;
  }

  // --- black-square flipping around the failing slots: steepest descent over single, paired and swapped flips (patac6 FLIP mode)
  async flipRepair(L, secs = 60) {
    if (!L.best || !L.best.wipes.length) return null;
    this.stats.flipRuns = (this.stats.flipRuns || 0) + 1;
    return this.anneal(L, L.best.pattern, secs, 2, 3.0, { FLIP: 2 }, 'flip');
  }

  // --- local exact repair around one wiped-out slot (port of scripts/lnsdrive.py)
  // window repair: around a failing slot, or, for a clean pattern that cannot be filled, around one of its hot slots
  // (the slots that run out of words most often in a fill attempt); every clean result in the window gets a fill attempt
  async repair(L, radius = 4, secs = 20) {
    const useHot = !(L.best && L.best.wipes && L.best.wipes.length) && L.hotPat && L.hotPat.hot.length;
    const cur = useHot ? L.hotPat : L.best; if (!cur || (!useHot && !cur.wipes.length)) return null;
    const targets = useHot ? cur.hot.slice(0, 3) : cur.wipes;
    const N = this.N, [r0, c0, d, Ln] = targets[Math.floor(Math.random() * targets.length)];
    if (useHot) { secs = 30; this.stats.hotRepairs = (this.stats.hotRepairs || 0) + 1; }
    const r1 = d ? r0 + Ln - 1 : r0, c1 = d ? c0 : c0 + Ln - 1;
    const G = cur.pattern.trim().split('\n').map(r => r.split(' ').map(t => t === '.' ? '#' : t));
    const st = G.map((row, a) => row.map((t, b) => (a >= r0 - radius && a <= r1 + radius && b >= c0 - radius && b <= c1 + radius && !/[A-Z]/.test(t)) ? '?' : t).join(' ')).join('\n') + '\n';
    // with extra black squares allowed, prefer results within the target: beat the current pattern's failing slots + extra blacks
    // (a hot-slot repair accepts any clean pattern within the budget)
    const env = this.slack ? { TBSOFT: this.TB, BESTXB: useHot ? this.slack : this.extraBlacks(cur.white || this.minWhite) } : {};
    const res = await this.run({ tool: 'lnsrepair', args: ['g.txt', 't.txt', 'd.txt', this.tb, useHot ? 3 : 20, 300000, 1000000, this.nextSeed() % 100000, 's.txt', useHot ? 1 : cur.wipe], env,
      files: Object.assign(this.layoutFiles(L), { 's.txt': st }), dictExtra: this.dictExtra(L), timeoutMs: secs * 1000, priority: 2 });
    this.stats.repairRuns++;
    const lines = res.stdout.split('\n');
    const si = lines.findIndex(l => l.startsWith('SOLVED'));
    if (si >= 0) { const sol = parsePattern(lines.slice(si + 1, si + 1 + N), N); if (sol && this.verifySolution(L, sol)) this.foundSolution(L, sol); }
    let k = -1; lines.forEach((l, i) => { if (l.startsWith('IMPROVED')) k = i; });
    if (k < 0) return null;
    const pat = parsePattern(lines.slice(k + 1, k + 1 + N).map(l => l.replace(/#/g, '.')), N);
    return pat ? this.registerPattern(L, pat, useHot ? 'hot' : 'window') : null;
  }

  // region check + hot slots of a clean pattern that cannot be filled (jointrep, diagnose mode)
  async diagnose(L, rec) {
    if (!this.pool.modules || !this.pool.modules.jointrep) return null;
    const res = await this.run({ tool: 'jointrep', args: ['g.txt', 't.txt', 'd.txt', 'p.txt', this.tb, this.nextSeed() % 100000, 8],
      files: Object.assign(this.layoutFiles(L), { 'p.txt': rec.pattern }), dictExtra: this.dictExtra(L), timeoutMs: 15000, priority: 3 });
    this.stats.diagRuns = (this.stats.diagRuns || 0) + 1;
    const lines = res.stdout.split('\n');
    const si = lines.findIndex(l => l.startsWith('SOLVED'));
    if (si >= 0) { const sol = parsePattern(lines.slice(si + 1, si + 1 + this.N), this.N); if (sol && this.verifySolution(L, sol)) { this.foundSolution(L, sol); return null; } }
    const regs = (lines.find(l => l.startsWith('REGIONS')) || '').split(' ').slice(2).filter(Boolean).map(Number);
    const failreg = lines.find(l => l.startsWith('REGIONFAIL'));
    const hot = lines.filter(l => l.startsWith('HOT ')).map(l => l.split(' ').slice(1, 5).map(Number));
    rec.hot = hot; rec.regions = regs;
    if (hot.length) { L.hotPat = { pattern: rec.pattern, hot, wipe: 0, dead: 0 }; }
    const nm = (r, c, d) => `row ${r + 1} col ${c + 1} ${d ? 'down' : 'across'}`;
    this.log(`Layout #${L.id}: ` + (regs.length > 1 ? `the open squares form ${regs.length} independent regions (${regs.join(', ')} squares)` + (failreg ? `; region ${+failreg.split(' ')[1] + 1} (${regs[+failreg.split(' ')[1]]} squares) is the one that cannot be filled` : '') + '. ' : '') +
      (hot.length ? `Repairs will target the slots that break the fill most often: ${hot.slice(0, 3).map(h => nm(h[0], h[1], h[2])).join('; ')}.` : 'No hot slots found.'));
    this.update(); return hot;
  }

  // ---- theme-word swap repair (port of scripts/themeswap.py): swap a theme word near the failing slots for an alternate
  //      from its family, check the new layout, then re-solve the black squares in a window around the change
  swapCandidates(L) {
    const N = this.N, cur = L.best; if (!cur || !cur.wipes || !cur.wipes.length) return [];
    const cellsOf = (len, r, c, d) => Array.from({ length: len }, (_, i) => [r + d * i, c + (1 - d) * i]);
    const wcells = cur.wipes.flatMap(([r, c, d, len]) => cellsOf(len, r, c, d));
    const near = cs => cs.some(([a, b]) => wcells.some(([x, y]) => Math.abs(a - x) + Math.abs(b - y) <= 3));
    const themeEnts = L.ents.filter(e => this.themeSet.has(e.w)), used = new Set(themeEnts.map(e => e.w));
    const edgeOk = (w, r, c, d) => w.length <= 5 || cellsOf(w.length, r, c, d).every(([a, b]) => a > 0 && b > 0 && a < N - 1 && b < N - 1);
    const out = [];
    themeEnts.forEach((e, k) => {
      if (!near(cellsOf(e.w.length, e.r, e.c, e.d))) return;
      const alts = new Set(this.groups.filter(g => g.words.includes(e.w)).flatMap(g => g.words).filter(w => w !== e.w && !used.has(w)));
      for (const a of alts) for (const nd of [e.d, 1 - e.d]) for (let dl = -3; dl <= 3; dl++) for (let off = -5; off <= 5; off++) {
        let nr, nc;
        if (nd === e.d) [nr, nc] = e.d === 0 ? [e.r + dl, e.c + off] : [e.r + off, e.c + dl];
        else [nr, nc] = nd === 1 ? [e.r + off, e.c + dl] : [e.r + dl, e.c + off];
        if (!edgeOk(a, nr, nc, nd)) continue;
        const ents = themeEnts.map((x, i) => i === k ? { w: a, r: nr, c: nc, d: nd } : x);
        const g = Array.from({ length: N }, () => Array(N).fill(null)); let ok = true;
        for (const x of ents) for (let i = 0; i < x.w.length && ok; i++) {
          const rr = x.r + x.d * i, cc = x.c + (1 - x.d) * i;
          if (rr < 0 || cc < 0 || rr >= N || cc >= N || (g[rr][cc] && g[rr][cc] !== x.w[i])) ok = false; else g[rr][cc] = x.w[i];
        }
        if (!ok) continue;
        const runs = runsOf(g, N), names = new Set(ents.map(x => x.w));
        if (runs.some(x => !names.has(x.w) && !this.wordSet.has(x.w))) continue;
        if (!this.coverOk(runs.filter(x => names.has(x.w)).map(x => x.w))) continue;
        if (!linesFeasible(g, N, this.longMax > 0 ? this.longMax : N)) continue;
        const changed = [...cellsOf(e.w.length, e.r, e.c, e.d), ...cellsOf(a.length, nr, nc, nd)];
        out.push({ rank: [a.length - e.w.length, Math.abs(dl) + Math.abs(off) + 2 * (nd !== e.d)], from: e.w, to: a, pos: [nr, nc, nd], g, changed, key: `${e.w}>${a}@${nr},${nc},${nd}` });
      }
    });
    out.sort((x, y) => x.rank[0] - y.rank[0] || x.rank[1] - y.rank[1]);
    const seen = {}; return out.filter(x => (seen[x.from + x.to] = (seen[x.from + x.to] || 0) + 1) <= 3);
  }
  coverOk(words) {   // every required family gets its own word (bipartite matching; a word can serve one family)
    const req = this.groups.filter(g => g.required), match = new Map();
    const aug = (gi, seen) => { for (let wi = 0; wi < words.length; wi++) if (req[gi].words.includes(words[wi]) && !seen.has(wi)) { seen.add(wi); if (!match.has(wi) || aug(match.get(wi), seen)) { match.set(wi, gi); return true; } } return false; };
    return req.every((_, gi) => aug(gi, new Set()));
  }
  async swapRepair(L, radius = 3, secs = 20) {
    const cur = L.best; if (!cur || !cur.wipes || !cur.wipes.length) return null;
    const tried = this.swapTried.get(L.id) || new Set(); this.swapTried.set(L.id, tried);
    const cand = this.swapCandidates(L).find(c => !tried.has(c.key)); if (!cand) return null;
    tried.add(cand.key); this.stats.swapRuns++;
    const N = this.N, g = cand.g, ents = runsOf(g, N);
    const L2 = { id: 0, family: L.family, src: 'swap', g, ents, placed: ents.filter(e => this.themeSet.has(e.w)).map(e => e.w), patterns: [], best: null, probe: null, gen: L.gen || null, parent: L.id, swap: `${cand.from}→${cand.to}` };
    const files = this.layoutFiles(L2), extra = this.dictExtra(L2);
    const m0 = await this.run({ tool: 'exact4', args: ['g.txt', 't.txt', 'd.txt', this.tb, 5, 300000, 100000, 1, 23], files, dictExtra: extra, timeoutMs: 1500, priority: 5 });
    if (m0.stdout.includes('INFEASIBLE')) return null;
    const P = cur.pattern.trim().split('\n').map(r => r.trim().split(/\s+/));
    const inWin = (x, y) => cand.changed.some(([p, q]) => Math.abs(p - x) <= radius && Math.abs(q - y) <= radius);
    const st = P.map((row, x) => row.map((t, y) => g[x][y] ? g[x][y].toUpperCase() : (inWin(x, y) ? '?' : (t === '.' || t === '#' ? '#' : '_'))).join(' ')).join('\n') + '\n';
    const res = await this.run({ tool: 'lnsrepair', args: ['g.txt', 't.txt', 'd.txt', this.tb, 20, 300000, 1000000, this.nextSeed() % 100000, 's.txt', 1000],
      env: this.slack ? { TBSOFT: this.TB } : {}, files: Object.assign({}, files, { 's.txt': st }), dictExtra: extra, timeoutMs: secs * 1000, priority: 2 });
    const lines = res.stdout.split('\n');
    let k = -1; lines.forEach((l, i) => { if (l.startsWith('IMPROVED')) k = i; });
    if (k < 0) return null;
    const pat = parsePattern(lines.slice(k + 1, k + 1 + N).map(l => l.replace(/#/g, '.')), N); if (!pat) return null;
    this.scoreLayout(L2); L2.m0 = 'pass'; L2.struct = 'feasible'; L2.t = Date.now() - this.t0;
    const ev = await this.evalPattern(L2, pat);
    if (!ev || ev.struct || !ev.conn || ev.white < this.mw || costOf(ev) > costOf(cur) + 2) return null;   // keep near misses: they can be refined further
    L2.id = ++this.lastId; this.layouts.push(L2);
    await this.registerPattern(L2, pat, 'swap');
    this.log(`Layout #${L.id}: swapped ${cand.from} for ${cand.to}, new layout #${L2.id} has ${ev.dead} dead, ${ev.wipe} failing slots.`);
    return L2.best;
  }

  // ---- theme-word relocation: keep the black squares, move one theme word (or an approved alternate of its family) out of its
  // place into an open slot of the current pattern that it fits exactly. Its old cells become ordinary fill. Every candidate is
  // checked like a layout (incidental runs are real words and complete slots, all families covered, edge rule) and scored
  // with the same pattern (one pateval each); the best one is kept if it beats the current pattern.
  relocateCandidates(L, cur) {
    const patHash = hashStr(cur.pattern);   // a move is tried again once the black squares change
    const N = this.N, P = cur.pattern.trim().split('\n').map(r => r.trim().split(/\s+/));
    const black = (r, c) => r < 0 || c < 0 || r >= N || c >= N || P[r][c] === '.' || P[r][c] === '#';
    const themeEnts = L.ents.filter(e => this.themeSet.has(e.w));
    const cellsOf = (len, r, c, d) => Array.from({ length: len }, (_, i) => [r + d * i, c + (1 - d) * i]);
    const slots = [];
    for (let d = 0; d < 2; d++) for (let a = 0; a < N; a++) { let b = 0;
      while (b < N) { const r0 = d ? b : a, c0 = d ? a : b; if (black(r0, c0)) { b++; continue; } const s0 = b; while (b < N && !black(d ? b : a, d ? a : b)) b++;
        if (b - s0 >= 3) slots.push(d ? { r: s0, c: a, d, len: b - s0 } : { r: a, c: s0, d, len: b - s0 }); } }
    const bad = new Set();       // cells of failing slots and hot slots: words touching them are tried first
    for (const w of (cur.wipes || []).concat(cur.hot || [])) { const [r, c, d, len] = w; for (const [x, y] of cellsOf(len, r, c, d)) bad.add(x * N + y); }
    const near = cells => cells.some(([x, y]) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => bad.has((x + dx) * N + y + dy)));
    const edgeOk = (w, r, c, d) => w.length <= 5 || cellsOf(w.length, r, c, d).every(([a, b]) => a > 0 && b > 0 && a < N - 1 && b < N - 1);
    const out = [];
    themeEnts.forEach((e, k) => {
      const others = themeEnts.filter((_, i) => i !== k), keep = new Set();
      for (const x of others) for (const [a, b] of cellsOf(x.w.length, x.r, x.c, x.d)) keep.add(a * N + b);
      const used = new Set(others.map(x => x.w));
      const alts = new Set(this.groups.filter(g => g.words.includes(e.w)).flatMap(g => g.words).filter(w => !used.has(w)));
      const eCells = cellsOf(e.w.length, e.r, e.c, e.d), prio = near(eCells) ? 0 : 1;
      for (const s of slots) for (const a of alts) {
        if (a.length !== s.len || (s.r === e.r && s.c === e.c && s.d === e.d)) continue;
        if (!edgeOk(a, s.r, s.c, s.d)) continue;
        const g = L.g.map(row => row.slice());
        for (const [x, y] of eCells) if (!keep.has(x * N + y)) g[x][y] = null;
        let ok = true;
        cellsOf(a.length, s.r, s.c, s.d).forEach(([x, y], i) => { if (g[x][y] && g[x][y] !== a[i]) ok = false; else g[x][y] = a[i]; });
        if (!ok) continue;
        const runs = runsOf(g, N), names = new Set(others.map(x => x.w).concat([a]));
        // every letter run of 2+ is a whole slot of this pattern (so its ends are black) and a theme word or a real word
        if (runs.some(x => (!names.has(x.w) && !this.wordSet.has(x.w)) || !black(x.r - x.d, x.c - (1 - x.d)) || !black(x.r + x.d * x.w.length, x.c + (1 - x.d) * x.w.length))) continue;
        if (!this.coverOk(runs.filter(x => names.has(x.w)).map(x => x.w))) continue;
        const tp = cellsOf(a.length, s.r, s.c, s.d).some(([x, y]) => bad.has(x * N + y)) ? 0 : 1;   // a slot in the failing area
        out.push({ rank: prio * 2 + tp + Math.random() * 0.5, from: e.w, to: a, pos: [s.r, s.c, s.d], g, key: `${e.w}>${a}@${s.r},${s.c},${s.d}|${patHash}` });
      }
    });
    return out.sort((x, y) => x.rank - y.rank);
  }

  async relocateRepair(L, batch = 12, annealSecs = 20) {
    const cur = L.best; if (!cur || !cur.pattern) return null;
    const tried = this.relocTried.get(L.id) || new Set(); this.relocTried.set(L.id, tried);
    const cands = this.relocateCandidates(L, cur).filter(c => !tried.has(c.key)).slice(0, batch); if (!cands.length) return null;
    this.stats.relocRuns = (this.stats.relocRuns || 0) + 1;
    const N = this.N, P = cur.pattern.trim().split('\n').map(r => r.trim().split(/\s+/));
    let best = null;
    for (const cand of cands) {
      if (this.halted()) break;
      tried.add(cand.key);
      const g = cand.g, ents = runsOf(g, N);
      const L2 = { id: 0, family: L.family, src: 'relocate', g, ents, placed: ents.filter(e => this.themeSet.has(e.w)).map(e => e.w), patterns: [], best: null, probe: null, gen: L.gen || null, parent: L.id,
        swap: `${cand.from}→${cand.to} at row ${cand.pos[0] + 1}, column ${cand.pos[1] + 1} ${cand.pos[2] ? 'down' : 'across'}` };
      const pat = P.map((row, x) => row.map((t, y) => (t === '.' || t === '#') ? '.' : (g[x][y] ? g[x][y].toUpperCase() : '_')).join(' ')).join('\n') + '\n';
      const ev = await this.evalPattern(L2, pat);
      if (!ev || ev.struct || !ev.conn || ev.white < this.mw) continue;
      if (this.debugReloc) this.debugReloc.push(`${cand.from}>${cand.to}:${costOf(ev)}`);
      if (!best || costOf(ev) < costOf(best.ev)) best = { L2, pat, ev, cand };
    }
    if (!best || costOf(best.ev) > costOf(cur) + 2) return null;
    const { L2, pat, ev, cand } = best;
    this.scoreLayout(L2); L2.m0 = 'pass'; L2.struct = 'feasible'; L2.t = Date.now() - this.t0;
    L2.id = ++this.lastId; this.layouts.push(L2);
    await this.registerPattern(L2, pat, 'relocate');
    // a tie or near miss gets a short black-square run of its own; the moved layout is kept only if it ends up better
    if (costOf(ev) >= costOf(cur) && annealSecs > 0 && !this.halted()) await this.anneal(L2, pat, annealSecs, 2, 3.0, {}, 'relocate');
    // dropped unless it beat the original, has a fill, or a fill check of one of its patterns is still running
    if ((!L2.best || costOf(L2.best) >= costOf(cur)) && !this.fillsOf(L2.id).length && !L2.patterns.some(p => p.fill === 'checking')) { this.layouts.splice(this.layouts.indexOf(L2), 1); return null; }
    if (!L2.best || costOf(L2.best) >= costOf(cur)) return null;
    this.stats.relocKept = (this.stats.relocKept || 0) + 1;
    this.log(`Layout #${L.id}: moved ${cand.from === cand.to ? cand.from : cand.from + ' (as ' + cand.to + ')'} to row ${cand.pos[0] + 1}, column ${cand.pos[1] + 1} ${cand.pos[2] ? 'down' : 'across'}; new layout #${L2.id} has ${L2.best.dead} dead, ${L2.best.wipe} failing slots (was ${cur.dead} dead, ${cur.wipe} failing).`);
    return L2.best;
  }

  // fresh start: a new word-feasible starting pattern (new seed) and a black-square run from it
  async freshStart(L, secs) { this.stats.freshRuns++; return this.probe(L, { startSecs: 5, annealSecs: secs }, 'fresh'); }

  // A/B report: start rate and best cost per generator setting
  abReport() {
    const by = {};
    for (const L of this.layouts) {
      if (!L.gen || L.src === 'pasted' || L.src === 'swap') continue;
      const k = L.gen.GPW || L.gen.RMW ? 'new' : 'old', b = by[k] || (by[k] = { layouts: 0, starts: 0, best: 1000 });
      b.layouts++; if (L.probe && L.probe.cost < 999) b.starts++; if (L.best) b.best = Math.min(b.best, costOf(L.best));
    }
    return by;
  }

  // ======================= stages =======================
  // Layout search: keep `gens` generator runs going (fresh or elite-seeded). Snapshots are checked while the generator runs
  // (the newest one whenever the previous check is done); a run ends a few seconds after its first layout with a starting pattern,
  // since later snapshots of a run get starting patterns less often (user exports: 50% for the first, 16-18% for the last).
  // the layout stages judge layouts with strong words only (no weak-word budget); jobs started here keep that setting
  async layoutStage(opts) { return this.strictStage(() => this.layoutStage0(opts)); }
  async eliteStage(opts) { return this.strictStage(() => this.eliteStage0(opts)); }
  async strictStage(fn) { const prev = this.budgetOn; this.budgetOn = false; try { return await fn(); } finally { this.budgetOn = prev; } }
  async layoutStage0({ minutes, runSecs = 15, elite = null, probe = true, probeCfg = { startSecs: 2, annealSecs: 8 }, label = 'Layout search', stopAt = null, graceSecs = 3 }) {
    const until = Date.now() + minutes * 60000, pending = new Set(); let k = 0;
    const gens = Math.max(1, Math.floor(this.pool.n / 2));
    const startRun = () => {
      const kk = k++, strat = elite ? 'elite' : (kk % 2 ? 'S0E' : 'S5E'), key = 'lay' + this.nextSeed();
      const useNew = this.ab ? Math.floor(kk / 2) % 2 === 0 : true;
      const gw = useNew ? this.genWeights : { GPW: 0, RMW: 0 };
      const env = { N: this.N, XSW: strat === 'S0E' ? 0 : 20, EDW: 30, CRW: 8, SWW: 60, XMIN: 0, XW: 0, CONNREQ: 0,
        WALL: Math.max(5, Math.min(runSecs, (until - Date.now()) / 1000)), GROUPSFILE: 'groups.txt', DICT: 'xw.txt', GPW: gw.GPW, RMW: gw.RMW, LFW: 400 };   // LFW: line check inside the generator (user test: same or slightly better)
      const files = {};
      let family = `${strat}-${this.seed}`, E = null;
      if (elite) { E = elite.pick ? elite.pick() : elite[kk % elite.length]; env.SEEDFILE = 'seed.txt'; env.NOFIX = 1; files['seed.txt'] = themeText(E.ents); family = E.family; }
      const gen = { GPW: env.GPW, RMW: env.RMW };
      let latest = null, nSnaps = 0, busy = null, good = false; const found = [];
      const check = () => {
        if (busy || !latest) return; const snap = latest; latest = null;
        busy = this.evaluate(snap, family, label, probe, probeCfg).then(L => {
          if (L) found.push(L);
          if (L && L.probe && L.probe.cost < 999 && !good) { good = true; setTimeout(() => this.pool.cancel(key), graceSecs * 1000); }
          busy = null; if (latest && !good) check();
        });
      };
      const famBest = E ? Math.min(1000, ...this.layouts.filter(x => x.family === family).map(x => x.best ? costOf(x.best) : (x.probe ? x.probe.cost : 1000))) : null;
      const p = this.run({ tool: 'layout', key, args: [this.nextSeed(), 1000000000], env, files, onLine: this.snapshotParser(s => { s.gen = gen; latest = s; nSnaps++; if (!good) check(); }),
        timeoutMs: (env.WALL + 30) * 1000, priority: 1 }).then(async () => {
          this.stats.layoutRuns++; this.stats.snapshots += nSnaps;
          while (busy) await busy;
          if (!good && latest && !this.halted()) { const L = await this.evaluate(latest, family, label, probe, probeCfg); if (L) found.push(L); }
          if (E && elite.reward) elite.reward(family, found, famBest);
          this.update();
        });
      pending.add(p); p.then(() => pending.delete(p));
    };
    this.log(`${label}: ${minutes} min, ${gens} generator(s) at a time${elite ? `, refining ${elite.label || 'the best families'}` : ''}${this.ab ? ', A/B test of the generator setting on' : ''}`);
    this.abort = false;
    while (!this.stopFlag && Date.now() < until - 4000) {
      if (stopAt && this.hasClean(stopAt.dead, stopAt.wipe)) {
        const what = stopAt.dead <= 0 && stopAt.wipe <= 0 ? 'a complete fill' : `a pattern with at most ${stopAt.dead} dead squares and ${stopAt.wipe} failing slots`;
        this.log(`${label}: found ${what}, ending this stage early.`);
        this.abort = true; this.pool.cancel(this.tag); break;
      }
      while (pending.size < gens && Date.now() < until - 4000 && !this.stopFlag) startRun();
      await Promise.race([...pending, new Promise(r => setTimeout(r, 1000))]);
    }
    await Promise.all(pending);
    this.abort = false;
    if (this.ab && !elite) { const r = this.abReport(); this.log('A/B test so far: ' + Object.entries(r).map(([k, v]) => `${k === 'new' ? 'new setting' : 'old setting'}: ${v.starts} of ${v.layouts} layouts with a starting pattern (${v.layouts ? Math.round(100 * v.starts / v.layouts) : 0}%), best cost ${v.best >= 1000 ? 'none' : v.best}`).join('; ') + '.'); }
  }

  // a layout (from an older session or limit) whose every pattern has a fill word longer than longMax; pasted layouts are kept
  overLong(L) {
    if (!(this.longMax > 0) || L.src === 'pasted' || L.id === this.focus) return false;
    if (!L.feat) L.feat = {};
    if (L.feat.forcedLong === undefined) L.feat.forcedLong = forcedLongest(L.g, this.N);
    return L.feat.forcedLong > this.longMax;
  }

  // complete fills of a layout (the first fill, then later ones), oldest first
  // (indexed by layout and cached until a fill is added or the word list changes: the page asks several times per update, and
  // scanning every fill for every layout took ~17 ms a call on a 13,000-layout session with 200 fills)
  _fillsKey() { return `${this.solution ? this.solution.t + '|' + this.solution.layout : '-'}|${(this.moreSolutions || []).length}|${this.layouts.length}`; }
  _fillIndex() {
    const k = this._fillsKey(); if (this._fiKey === k) return this._fi;
    const m = new Map(); for (const x of [this.solution, ...(this.moreSolutions || [])]) if (x && x.grid) { if (!m.has(x.layout)) m.set(x.layout, []); m.get(x.layout).push(x); }
    this._fi = m; this._fiKey = k; this._rf = null; return m;
  }
  fillsOf(id) { return this._fillIndex().get(id) || []; }
  // quality of a complete fill: average word-list score of its 10 weakest fill entries (theme entries left out: they are fixed by the
  // theme; user choice 2026-12-23, was the average of all fill entries), white-square share, and the ranking score =
  // (worst-10 average + white %) / 2, so one point of that average counts the same as one point of white % (about 4.4 squares on 21x21).
  // Cached per word list.
  fillQuality(fill) {
    if (!this._fq || this._fqWS !== this.wordScore) { this._fq = new Map(); this._fqWS = this.wordScore; }
    const key = fill.layout + '|' + fill.grid; if (this._fq.has(key)) return this._fq.get(key);
    const N = this.N, L = this.layouts.find(x => x.id === fill.layout);
    const g = fill.grid.trim().split('\n').map(r => r.trim().split(/\s+/).map(ch => ch === '.' || ch === '#' ? null : ch.toLowerCase()));
    const themePos = new Set(L ? L.ents.filter(e => this.themeSet.has(e.w)).map(e => `${e.r},${e.c},${e.d},${e.w.length}`) : []);
    let white = 0; for (const r of g) for (const ch of r) if (ch) white++;
    const ent = runsOf(g, N).filter(e => !themePos.has(`${e.r},${e.c},${e.d},${e.w.length}`) && !this.themeSet.has(e.w));
    const sc = ent.map(e => (this.wordScore && this.wordScore.get(e.w)) ?? (fill.ws && fill.ws[e.w]) ?? 0);
    const worst = [...sc].sort((a, b) => a - b).slice(0, 10), mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    const worst10 = mean(worst), whitePct = 100 * white / (N * N);
    const q = { worst10, avg: mean(sc), whitePct, white, entries: sc.length, min: sc.length ? Math.min(...sc) : 0, rank: (worst10 + whitePct) / 2 };
    this._fq.set(key, q); return q;
  }
  // every complete fill, best ranking score first: [{fill, L, k (index in fillsOf), q}]
  rankedFills() {
    const idx = this._fillIndex(); if (this._rf && this._rfWS === this.wordScore) return this._rf;
    const byId = new Map(this.layouts.filter(L => idx.has(L.id)).map(L => [L.id, L])), out = [];
    for (const [id, fills] of idx) { const L = byId.get(id); if (L) fills.forEach((f, k) => out.push({ fill: f, L, k, q: this.fillQuality(f) })); }
    this._rfWS = this.wordScore; return (this._rf = out.sort((a, b) => b.q.rank - a.q.rank || a.fill.t - b.fill.t));
  }
  ranked() {   // filled layouts first (by their best fill's ranking score), then probe/fill cost, then score; over-long layouts go last
    const fr = new Map(); for (const x of this.rankedFills()) if (!fr.has(x.L.id)) fr.set(x.L.id, x.q.rank);
    const cost = L => this.overLong(L) ? 5000 : fr.has(L.id) ? -1 : L.best ? costOf(L.best) : (L.probe ? L.probe.cost : 1000);
    const r = [...this.layouts].sort((a, b) => cost(a) - cost(b) || (fr.has(a.id) && fr.has(b.id) ? fr.get(b.id) - fr.get(a.id) : 0) || b.score - a.score);
    if (this.focus) { const i = r.findIndex(L => L.id === this.focus); if (i > 0) r.unshift(r.splice(i, 1)[0]); }
    return r;
  }

  // Elite refinement: restart the generator from the best layouts of the most promising families. Which family gets the next
  // restart is chosen by its track record (upper confidence bound): variants with starting patterns and new family bests earn reward.
  async eliteStage0({ minutes, topK = 2, runSecs = 15, stopAt = null }) {
    if (stopAt && this.hasClean(stopAt.dead, stopAt.wipe)) { const m = stopAt.dead <= 0 && stopAt.wipe <= 0 ? 'a complete fill already exists' : `a pattern with at most ${stopAt.dead} dead squares and ${stopAt.wipe} failing slots already exists`; this.log(`Refine best families: skipped, ${m}.`); return { skipped: m }; }
    const cands = () => { const fams = new Set(), out = [];
      for (const L of this.ranked()) { if (fams.has(L.family) || this.overLong(L) || !(L.probe && L.probe.cost < 999) && !L.patterns.length) continue; fams.add(L.family); out.push(L); if (out.length >= Math.max(3 * topK, 6)) break; }
      return out; };
    if (!cands().length) { this.log('Refine best families: skipped, no layout has a starting pattern yet.'); return { skipped: 'no layout has a starting pattern yet' }; }
    const fs = this.famStats; let total = 0;
    const elite = {
      label: `up to ${Math.max(3 * topK, 6)} families, more time to the ones that improve`,
      pick: () => {
        const c = cands().slice(0, Math.max(3 * topK, 6)); let best = c[0], bv = -1;
        c.forEach((L, i) => {
          const st = fs[L.family] || { runs: 0, reward: 0 };
          const prior = i < topK ? 1 : 0.6;                      // the top families start with a little more credit
          const v = st.runs ? st.reward / st.runs + Math.sqrt(2 * Math.log(total + 1) / st.runs) : 10 + prior - i * 0.01;
          if (v > bv) { bv = v; best = L; }
        });
        total++; return best;
      },
      reward: (family, found, famBest) => {
        const st = fs[family] || (fs[family] = { runs: 0, reward: 0, starts: 0, improved: 0 }); st.runs++;
        const costs = found.map(L => L.best ? costOf(L.best) : (L.probe ? L.probe.cost : 1000));
        const any = costs.some(c => c < 999), better = costs.some(c => c < famBest);
        if (any) st.starts++; if (better) st.improved++;
        st.reward += (any ? 0.4 : 0) + (better ? 0.6 : 0);
      }
    };
    await this.layoutStage({ minutes, runSecs, elite, label: 'Refine best families', stopAt });
    const top = Object.entries(fs).sort((a, b) => b[1].runs - a[1].runs).slice(0, 4);
    if (top.length) this.log('Refine best families, time by family: ' + top.map(([f, v]) => `${f}: ${v.runs} restarts, ${v.starts} with a starting pattern, ${v.improved} new family bests`).join('; ') + '.');
  }

  // Full fill attempt (longer start search + anneal) on the top layouts.
  async fullAttempt({ topK = 3, startSecs = 10, annealSecs = 30 }) {
    const top = this.ranked().filter(L => !this.overLong(L) && (!L.probe || L.probe.cost < 999)).slice(0, topK);
    if (!top.length) { this.log('Full fill attempt: skipped, no layout has a starting pattern yet.'); return { skipped: 'no layout has a starting pattern yet' }; }
    this.log(`Full fill attempt on ${top.length} layout(s)`);
    await Promise.all(top.map(L => this.probe(L, { startSecs, annealSecs }, 'full')));
  }

  // Black-square search + fill. Each run is one of: a fresh starting pattern (new seed) on one of the top ~3k layouts,
  // a run from an existing pattern of the top k layouts, or a repair of the failing slots (window search, flipping, theme-word swap).
  // User data: 150 long restarts from the current best improved nothing; fresh attempts gave every improvement.
  async fillStage(opts) {
    this.slack = Math.max(0, this.fillExtra || 0);
    if (this.slack) this.log(`Black-square search: up to ${this.slack} extra black square${this.slack === 1 ? '' : 's'} allowed (at least ${this.mw} white instead of ${this.minWhite}); patterns within the target are preferred.`);
    if (this.bpMode !== 'off') this.log(this.bpMode === 'on' ? `Black-square search: steering by the estimated fill count.`
      : `Black-square search: A/B test of steering by the estimated fill count (paired runs from the same start and seed); the search keeps going after a fill to collect more trials.`);
    if (this.rcMode !== 'off') this.log(this.rcMode === 'on' ? `Black-square search: recombining near-miss patterns (a quarter of the runs).`
      : `Black-square search: A/B test of recombining near-miss patterns (each crossover paired with a plain run from the same parent); the search keeps going after a fill to collect more trials.`);
    if (this.taMode !== 'off') this.log(this.taMode === 'on' ? `Black-square search: theme entries may change to a same-length word from their family during the fill.`
      : `Black-square search: A/B test of theme alternates in the fill (paired runs from the same start and seed); the search keeps going after a fill to collect more trials.`);
    this.inFill = true;
    try { return await this.fillStage0(opts); } finally { this.slack = 0; this.inFill = false; }
  }
  // Overnight user run (2026-12-23): the top 2-6 layouts were all one or two families (moves and swaps make new layouts in the same
  // family), so 5 h went to 4 families, and restarts from existing patterns improved 1.3% of the time vs 6-8% for fresh starts and
  // repairs. Now: one layout per family, a family that makes no progress for staleMin minutes is set aside (all come back once every
  // family is set aside), and the shares lean to fresh starts and repairs.
  async fillStage0({ minutes, topK = 2, restartSecs = 60, repair = true, flip = true, swap = true, relocate = true, freshShare = 0.5, repairShare = 0.4, staleMin = 10 }) {
    const until = Date.now() + minutes * 60000;
    const usable = () => this.ranked().filter(L => !this.overLong(L) && (L.patterns.length || (L.probe && L.probe.cost < 999)));
    if (!usable().length) { this.log('Black-square search: skipped, no layout has a pattern yet.'); return { skipped: 'no layout has a pattern yet' }; }
    this.log(`Black-square search: ${minutes} min, ${this.pool.n} parallel runs; fresh starts on the top ${topK * 3} layouts, deeper work on the top ${topK}`);
    const pending = new Map(), famState = new Map(), staleMs = staleMin * 60000, win = Math.max(10, 5 * topK);
    const famBest = new Map();   // family -> lowest cost of any of its layouts (refreshed each pick)
    // complete fills per family: a family at cost 0 cannot improve its cost, so a new fill counts as progress (export 14:55: the family
    // that filled at 27 and 31 min was set aside 10 min later and got no more work)
    const famFills = () => {
      const fam = new Map(this.layouts.map(L => [L.id, L.family])), n = new Map();
      for (const x of [this.solution, ...(this.moreSolutions || [])]) if (x && fam.has(x.layout)) n.set(fam.get(x.layout), (n.get(fam.get(x.layout)) || 0) + 1);
      return n;
    };
    // the clock of a family starts when it first gets work (before, every usable family's clock started at the stage start, so
    // families that never got a run were set aside as 'no progress')
    const touch = L => { if (!famState.has(L.family)) famState.set(L.family, { best: famBest.has(L.family) ? famBest.get(L.family) : 999, t: Date.now(), stale: false, fills: famFills().get(L.family) || 0 }); };
    const perFamily = () => {
      famBest.clear(); for (const L of this.layouts) if (L.best) { const c = costOf(L.best); if (!famBest.has(L.family) || c < famBest.get(L.family)) famBest.set(L.family, c); }
      const now = Date.now(), seen = new Set(), out = [], fills = famFills();
      // only the top `win` families take part: walking further down the ranking (as set-asides pile up) would leave the best
      // families idle for the rest of the stage (code review 2026-12-23: a 200-family simulation drifted to ranks 38-51)
      for (const L of usable()) {
        if (seen.has(L.family)) continue; if (seen.size >= win) break; seen.add(L.family);
        const st = famState.get(L.family), c = famBest.has(L.family) ? famBest.get(L.family) : 999, nf = fills.get(L.family) || 0;
        if (!st) { out.push(L); continue; }
        if (c < st.best || nf > st.fills) { st.best = Math.min(st.best, c); st.fills = nf; st.t = now; st.stale = false; }
        else if (!st.stale && now - st.t > staleMs) { st.stale = true; this.stats.famSetAside = (this.stats.famSetAside || 0) + 1;
          this.log(`Black-square search: layout family ${L.family} made no progress in ${staleMin} min (best ${c}); moving on to other families.`); }
        if (!st.stale) out.push(L);
      }
      if (!out.length && seen.size) {   // every family in the window set aside: start over with all of them
        for (const [f, st] of famState) { st.stale = false; st.t = now; st.fills = fills.get(f) || 0; }
        this.log(`Black-square search: every layout family in the top ${win} has been set aside once; going round them again.`);
        return perFamily();
      }
      return out;
    };
    const one = () => {
      const all = perFamily(), core = all.slice(0, topK), wide = all.slice(0, topK * 3);
      const secs = Math.max(10, Math.min(restartSecs, (until - Date.now()) / 1000));
      const kinds = [repair && 'window', flip && 'flip', swap && 'swap', relocate && 'relocate'].filter(Boolean);
      const roll = Math.random(); let p, w = 1;   // w: parallel runs this job takes (experiment blocks run several)
      const coreFail = core.filter(L => L.best && (L.best.wipe > 0 || (L.hotPat && repair)));
      // recombination on: a quarter of the runs, taken proportionally from the other kinds
      const rc = this.rcMode !== 'off', rcShare = rc ? 0.25 : 0, sc = 1 - rcShare, fS = freshShare * sc, rS = repairShare * sc;
      const rcCands = rc ? all.slice(0, topK * 3).filter(L => this.uniquePatterns(L).length >= 2) : [];
      if (rc && roll >= 1 - rcShare && rcCands.length) {
        const L = rcCands[Math.floor(rcCands.length * Math.random() * Math.random())];
        touch(L); p = this.recombineJob(L, Math.min(secs, 30)); w = this.rcMode === 'ab' ? 2 : 1;
      } else if (roll < fS || !core.some(L => L.patterns.length)) {
        const L = wide[Math.floor(wide.length * Math.random() * Math.random())];
        touch(L); p = this.freshStart(L, secs); w = this.expBlockSize(L);
      } else if (roll < fS + rS && kinds.length && coreFail.length) {
        const L = coreFail[Math.floor(Math.random() * coreFail.length)], kind = kinds[Math.floor(Math.random() * kinds.length)];
        touch(L); const hotOnly = !(L.best && L.best.wipe > 0);   // a clean pattern that cannot be filled: only the window repair can aim at its hot slots
        p = kind === 'relocate' ? this.relocateRepair(L).then(r => r || (hotOnly ? this.repair(L) : null))
          : hotOnly ? this.repair(L) : kind === 'flip' ? this.flipRepair(L, Math.min(60, secs)) : kind === 'swap' ? this.swapRepair(L) : this.repair(L);
      } else {
        const withPats = core.filter(L => L.patterns.length), L = withPats[Math.floor(Math.random() * withPats.length)];
        touch(L); const pats = [...L.patterns].sort((a, b) => costOf(a) - costOf(b));
        const pick = Math.random() < 0.5 ? pats[0] : pats[Math.floor(Math.random() * pats.length)];
        p = this.anneal(L, pick.pattern, secs, 2, Math.random() < 0.25 ? 6.0 : 3.0, {}, 'anneal'); w = this.expBlockSize(L);
      }
      p = Promise.resolve(p).then(() => this.update()); pending.set(p, w); p.then(() => pending.delete(p));
    };
    const load = () => { let n = 0; for (const v of pending.values()) n += v; return n; };
    let nextLog = Date.now() + 10 * 60000;
    while (!this.stopFlag && Date.now() < until - 5000) {
      while (load() < this.pool.n && Date.now() < until - 5000 && !this.stopFlag) one();
      await Promise.race([...pending.keys(), new Promise(r => setTimeout(r, 1000))]);
      if (this.trials.length && Date.now() > nextLog) { nextLog = Date.now() + 10 * 60000; this.logExperiments(); }
    }
    await Promise.all([...pending.keys()]);
    if (this.trials.length) this.logExperiments();
  }

  // ---- a layout pasted by the user: theme letters g (null = empty) and an optional black-square pattern
  // ents (optional): the theme entries, when g also holds letters the user locked by hand (those are not theme entries)
  async importLayout(g, pattern, label = 'pasted', themeEnts = null) {
    const N = this.N, ents = themeEnts || runsOf(g, N);
    const placed = ents.filter(e => this.themeSet.has(e.w)).map(e => e.w);
    const L = { id: ++this.lastId, family: `${label}-${this.lastId}`, src: 'pasted', g, ents, placed, patterns: [], best: null, probe: null, t: Date.now() - this.t0 };
    this.scoreLayout(L);
    const files = this.layoutFiles(L), extra = this.dictExtra(L);
    const m0 = await this.run({ tool: 'exact4', args: ['g.txt', 't.txt', 'd.txt', this.tb, 5, 300000, 100000, 1, 23], files, dictExtra: extra, timeoutMs: 3000, priority: 5 });
    L.m0 = m0.stdout.includes('INFEASIBLE') ? 'impossible' : 'pass';
    L.struct = linesFeasible(g, N, N) ? 'lines' : 'impossible';
    this.layouts.push(L); this.focus = L.id;
    this.log(`Pasted layout added as #${L.id}: ${placed.length} theme words, layout score ${L.score.toFixed(1)}` +
      (L.m0 !== 'pass' ? ', WARNING: the quick check says it cannot be filled at this black-square budget' : '') + (L.struct === 'impossible' ? ', WARNING: no valid black-square structure exists' : '') +
      (L.feat.forcedLong < 99 && this.longMax > 0 && L.feat.forcedLong > this.longMax ? `, WARNING: its theme words force a fill word of ${L.feat.forcedLong}+ letters (limit ${this.longMax})` : '') + '.');
    if (pattern) {
      const rec = await this.registerPattern(L, pattern, 'pasted');
      if (!rec) this.log('The pasted black squares could not be evaluated.');
      else if (rec.struct || !rec.conn || rec.white < this.minWhite) this.log(`The pasted black squares were not kept: ${rec.struct ? 'some runs are shorter than 3 letters, ' : ''}${!rec.conn ? 'the white squares are not connected, ' : ''}${rec.white < this.minWhite ? `only ${rec.white} white squares (need ${this.minWhite})` : ''}`.replace(/, $/, '') + '.');
      else this.log(rec.wipe >= 999 ? `Pasted black squares: ${rec.dead} dead squares; some slots have no possible word at all at this word-quality setting.` : `Pasted black squares: ${rec.dead} dead squares, ${rec.wipe} failing slots.`);
    }
    this.update();
    return L;
  }

  // ---- export for analysis (everything the run learned)
  exportJSON() {
    const rows = g => g.map(r => r.map(c => c || '.').join(''));
    return { N: this.N, TB: this.TB, minWhite: this.minWhite, elapsedMs: Date.now() - this.t0, stats: this.stats, solution: this.solution, focus: this.focus,
      layouts: this.layouts.map(L => ({ id: L.id, family: L.family, src: L.src, t: L.t, gen: L.gen || null, rows: rows(L.g), placed: L.placed, features: L.feat, score: L.score,
        m0: L.m0, struct: L.struct, probe: L.probe, full: L.full || null,
        fresh: L.fresh || null, parent: L.parent || null, swap: L.swap || null,
        best: L.best ? { dead: L.best.dead, wipe: L.best.wipe, white: L.best.white, wipes: L.best.wipes, pattern: L.best.pattern, fill: L.best.fill || null } : null,
        patterns: L.patterns.map(p => ({ dead: p.dead, wipe: p.wipe, white: p.white, fill: p.fill || null })) })),
      rejected: this.rejected, events: this.events, fallbacks: this.fallbacks, timeline: this.timeline, famStats: this.famStats, ab: this.ab ? this.abReport() : null, abRuns: this.abRuns, bpMode: this.bpMode, bpRef: this.bpRef, moreSolutions: this.moreSolutions || [], rcRuns: this.rcRuns, rcMode: this.rcMode, taRuns: this.taRuns, taMode: this.taMode, trials: this.trials, experiments: this.expSummary() };
  }

  // ---- layout score: features + v4 score; reuses saved features made with the same word list and scale (key), and the saved
  // forced-longest value (word-independent) otherwise, so loading a big session doesn't redo ~2 ms of line solving per layout
  scoreLayout(L, saved) {
    const key = this.layscore.key, sf = saved && saved.feat;
    if (sf && key && saved.featKey === key && sf.score !== undefined && sf.forcedLong !== undefined) L.feat = Object.assign({}, sf);
    else L.feat = this.layscore.features(L.g, this.N, L.ents, sf || (L.feat && L.feat.forcedLong !== undefined ? L.feat : null));
    L.featKey = key; L.score = L.feat.score;
  }
  // rescore every layout after the word list (or its scale) changed; yields now and then so the page stays responsive
  async rescore(onProgress) {   // one at a time (a run may start while a loaded session is still being rescored)
    while (this._rescoring) await this._rescoring;
    this._rescoring = this._rescore(onProgress);
    try { return await this._rescoring; } finally { this._rescoring = null; }
  }
  async _rescore(onProgress) {
    const key = this.layscore.key, todo = this.layouts.filter(L => L.featKey !== key || !key);
    for (let i = 0; i < todo.length; i++) {
      this.scoreLayout(todo[i]);
      if (i % 250 === 249) { if (onProgress) onProgress(i + 1, todo.length); await new Promise(r => setTimeout(r, 0)); }
    }
    return todo.length;
  }

  // ---- save / load
  toJSON() {
    return { N: this.N, TB: this.TB, groups: this.groups, solution: this.solution, moreSolutions: this.moreSolutions || [], focus: this.focus, stats: this.stats, rejected: this.rejected, events: this.events, abRuns: this.abRuns, rcRuns: this.rcRuns, taRuns: this.taRuns, trials: this.trials, blockSeq: this.blockSeq, elapsedMs: Date.now() - this.t0,
      fallbacks: this.fallbacks, timeline: this.timeline, famStats: this.famStats, fillChecked: [...this.fillChecked].filter(([, v]) => v !== 'checking'),
      layouts: this.layouts.map(L => ({ id: L.id, family: L.family, src: L.src, rows: L.g.map(r => r.map(c => c || '.').join('')), placed: L.placed,
        score: L.score, feat: L.feat || null, featKey: L.featKey || '', m0: L.m0, struct: L.struct, t: L.t, gen: L.gen || null, probe: L.probe, full: L.full || null, fresh: L.fresh || null, parent: L.parent || null, swap: L.swap || null, hotPat: L.hotPat || null,
        patterns: L.patterns.map(p => ({ pattern: p.pattern, dead: p.dead, wipe: p.wipe, white: p.white, wipes: p.wipes, fill: p.fill === 'checking' ? undefined : p.fill })) })) };
  }
  // opts.defer: keep saved scores made with another word list (marked stale) and let the caller run rescore() in the background
  loadJSON(j, opts = {}) {
    let skipped = 0;
    for (const s of j.layouts) {
      if (!s.rows || s.rows.length !== this.N || s.rows.some(r => r.length !== this.N)) { skipped++; continue; }   // never mix grid sizes
      const g = s.rows.map(r => [...r].map(c => c === '.' ? null : c));
      const id = s.id || this.lastId + 1; this.lastId = Math.max(this.lastId, id);
      const L = { id, family: s.family, src: s.src, g, ents: runsOf(g, this.N), placed: s.placed, score: s.score, m0: s.m0, struct: s.struct, t: s.t, gen: s.gen || null, probe: s.probe, full: s.full || null, fresh: s.fresh || null, parent: s.parent || null, swap: s.swap || null, hotPat: s.hotPat || null, patterns: s.patterns, best: null };
      if (opts.defer && !(s.feat && s.featKey === this.layscore.key)) { L.feat = s.feat ? Object.assign({}, s.feat) : {}; L.score = s.score || 0; L.featKey = 'stale'; }
      else this.scoreLayout(L, s);   // saved features are reused when they were made with the same word list and score version
      L.patterns = (L.patterns || []).filter(p => p.pattern);   // exported runs keep only the best pattern's text
      if (s.best && s.best.pattern && !L.patterns.some(p => p.pattern === s.best.pattern)) L.patterns.push(Object.assign({}, s.best));
      for (const p of L.patterns) if (p.struct === undefined) { p.struct = 0; p.conn = 1; }
      L.best = [...L.patterns].sort((a, b) => costOf(a) - costOf(b))[0] || null;
      this.layouts.push(L); this.seen.add(s.rows.join('').toUpperCase().replace(/\./g, '.'));
    }
    if (skipped && this.log) this.log(`${skipped} saved layouts were left out because they are not ${this.N}×${this.N}.`);
    if (j.solution) this.solution = j.solution;
    if (Array.isArray(j.moreSolutions)) this.moreSolutions = j.moreSolutions;
    if (j.focus) this.focus = j.focus;
    if (Array.isArray(j.abRuns)) this.abRuns = j.abRuns;
    if (Array.isArray(j.rcRuns)) this.rcRuns = j.rcRuns;
    if (Array.isArray(j.taRuns)) this.taRuns = j.taRuns;
    if (Array.isArray(j.trials)) { this.trials = j.trials; this.blockSeq = Math.max(j.blockSeq || 0, ...j.trials.map(x => x.block || 0), 0); }
    if (j.rejected) this.rejected = j.rejected;
    if (j.events) this.events = j.events;
    if (j.stats) Object.assign(this.stats, j.stats);
    if (j.fallbacks) this.fallbacks = j.fallbacks;
    if (j.timeline) this.timeline = j.timeline;
    if (j.famStats) this.famStats = j.famStats;
    if (j.fillChecked) this.fillChecked = new Map(j.fillChecked);
    if (j.elapsedMs) this.t0 = Date.now() - j.elapsedMs;    // timeline continues where the session left off
  }
}

if (typeof module !== 'undefined') module.exports = { lgam, logMix, probShareAbove, LAY_SCALE, hashStr, linesFeasible, forcedLongest, costOf, quickV3, wordForms, simpleForms, Pool, Engine, LayScore, parseWordlist, parseGroups, groupsFileText, runsOf, gridText, themeText, parsePattern };
