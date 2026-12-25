// Crossword engine: worker pool + the full search pipeline (port of the Python drivers).
// Works in the browser (Web Workers) and in Node tests (worker_threads adapter passed as makeWorker).
'use strict';

// ---------------------------------------------------------------- worker pool
// required families that cannot each get their own word from `words` (maximum bipartite matching: a word serves one family)
function missingFamilies(groups, words) {
  const req = groups.filter(g => g.required), match = new Map();
  const aug = (gi, seen) => { for (let wi = 0; wi < words.length; wi++) if (req[gi].words.includes(words[wi]) && !seen.has(wi)) { seen.add(wi); if (!match.has(wi) || aug(match.get(wi), seen)) { match.set(wi, gi); return true; } } return false; };
  return req.filter((_, gi) => !aug(gi, new Set()));
}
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
    w.onerror = w.onmessageerror = (ev) => this._crash(slot, ev && ev.message || 'worker error');
    w.postMessage({ cmd: 'init', modules: this.modules, files: this.files });
    this.workers[i] = slot;
  }
  _msg(slot, m) {
    if (m.type === 'ready') { slot.ready = true; this._pump(); return; }
    const job = this.jobs.get(m.id); if (!job) return;
    if (m.type === 'line') { job.lines.push(m.text); if (job.onLine) job.onLine(m.text); return; }
    if (m.type === 'done') this._finish(slot, job, { code: m.code, stdout: m.stdout, stderr: m.stderr, ms: m.ms, timedOut: false });
  }
  // a worker that fails outside a job's own error handling: end its job (code -1, like a crashed tool) and start a fresh worker
  _crash(slot, why) {
    if (this.stopped || this.workers[slot.i] !== slot) return;
    try { slot.w.terminate(); } catch (e) {}
    const job = slot.job; this._spawn(slot.i);
    if (job) { if (job.timer) clearTimeout(job.timer); this.jobs.delete(job.id); this.busy--; job.resolve({ code: -1, stdout: job.lines.join('\n'), stderr: 'worker failed: ' + why, timedOut: false }); }
    this._pump();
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
    this.runId = 1;   // patterns found in this engine's current run carry it (see beginRun, hasClean)
    this.stats = { jobErrors: 0, toolErrors: 0, layoutRuns: 0, snapshots: 0, evaluated: 0, passing: 0, probed: 0, withStart: 0, fillRuns: 0, repairRuns: 0, fillChecks: 0, cleanUnsat: 0, swapRuns: 0, freshRuns: 0 };
    // opts may also give: minScore, dictFor(score) -> Uint8Array word list, wordScore Map, fallbackScores [45, 40], fillCheckSecs, ab (A/B generator test)
    this.fillChecked = new Map(); this.fallbacks = []; this.famStats = Object.create(null); this.timeline = []; this.swapTried = new Map(); this.relocTried = new Map();
    // weak-word budget only in the last two stages: in the layout stages it made layouts look better than they were (user, 2026-12-23)
    this.budgetOn = true;
    // estimated fill count in the black-square search (improvement plan idea 1): 'off' | 'on' | 'ab' (alternate runs, keep going after a
    // fill, record each run in abRuns for the export). bpRef: estimates (log2 fills) at or above it cost nothing.
    this.bpMode = this.bpMode || 'off'; this.bpRef = this.bpRef || 60; this.abRuns = this.abRuns || []; this.abCount = 0; this.inFill = false;
    // recombination (idea 2) was dropped on 2026-12-23 after three user runs (0 vs 5 fills against plain runs from the same parents);
    // rcRuns are still read from old sessions and exports
    this.rcRuns = this.rcRuns || [];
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
    return this.pool.run(j).then(res => {
      const m = /^(?:RESULT error|ERROR) (.+)$/m.exec((res && res.stdout) || '');
      if (m) this.noteToolError(j.tool, m[1].trim());
      return res;
    });
  }
  // a search tool refused its input (a limit, a damaged file): say so once per message; the layout stage stops on one
  noteToolError(tool, msg) {
    this.stats.toolErrors = (this.stats.toolErrors || 0) + 1;
    const k = tool + ': ' + msg; this._toolErrs = this._toolErrs || new Set();
    if (!this._toolErrs.has(k)) { this._toolErrs.add(k); this.log(`Search tool problem (${tool}): ${msg}.`); }
    if (tool === 'layout') this.layoutError = msg;
  }
  // M5: every stage job goes through here, so one that throws is logged and counted and the others carry on
  trackJob(pending, p, w = 1) {
    const q = Promise.resolve(p).catch(e => { this.stats.jobErrors = (this.stats.jobErrors || 0) + 1; this.log(`A search job failed: ${e && e.message || e}. The run carries on.`); });
    if (pending instanceof Map) pending.set(q, w); else pending.add(q);
    q.finally(() => pending.delete(q));
    return q;
  }
  // a run starts: results found from now on count for "stop early" (patterns carry the run id they were found in)
  beginRun() { this.runId = (this.runId || 1) + 1; this.layoutError = null; }
  // entries of a filled grid that score below the chosen minimum (theme words excepted)
  weakEntries(g) { return runsOf(g, this.N).filter(e => !this.themeSet.has(e.w) && !this.wordSet.has(e.w)).map(e => ({ w: e.w, r: e.r, c: e.c, d: e.d, score: this.wordScore ? this.wordScore.get(e.w) || 0 : 0 })); }
  halted() { return this.stopFlag || this.abort; }
  // early-stop test: a 0/0 target needs a real fill; other targets ignore clean patterns proven unfillable
  // (in a run started when fills already exist, "a complete fill" means a new one found in this run)
  hasClean(maxDead = 0, maxWipe = 0) {
    if (maxDead <= 0 && maxWipe <= 0) return this.fillCount() > (this.moreFills ? this.fillsAtStart || 0 : 0);
    return this.layouts.some(L => L.patterns.some(p => p.run === this.runId && p.fill !== 'unsat' && p.dead <= maxDead && p.wipe <= maxWipe));
  }
  fillCount() { return (this.solution ? 1 : 0) + (this.moreSolutions || []).length; }
  update() { this.rev = (this.rev || 0) + 1; if (this.onUpdate) this.onUpdate(this); }   // rev: the app saves a session only when it changed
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
  expFactors(L) {   // settings varied inside a search block
    const f = [];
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
    // (steering by the estimated fill count, idea 1, was removed 2026-12-23: no effect in four user A/B runs; old trials keep their bp field)
    const bp = 0;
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

  // stores a pattern record on a layout once (the 12 lowest-cost ones are kept); false if that pattern is already there
  addPattern(L, rec) {
    if (L.patterns.some(q => q.pattern === rec.pattern)) return false;
    L.patterns.push(rec); if (L.patterns.length > 12) { L.patterns.sort((a, b) => costOf(a) - costOf(b)); L.patterns.length = 12; }
    return true;
  }
  async registerPattern(L, pat, source = 'anneal') {
    const ev = await this.evalPattern(L, pat); if (!ev) return null;
    const rec = Object.assign({ pattern: pat, run: this.runId }, ev);
    if (ev.struct === 0 && ev.conn === 1 && ev.white >= this.mw) {
      const known = this.fillChecked.get(L.id + '|' + pat); if (known && known !== 'checking') rec.fill = known;
      if (!this.addPattern(L, rec)) return L.patterns.find(q => q.pattern === pat) || rec;   // already stored: nothing new
      const cost = costOf(rec), prev = L.best ? costOf(L.best) : null;
      if (this.events.length < 20000) this.events.push({ t: Date.now() - this.t0, layout: L.id, source, dead: ev.dead, wipe: ev.wipe, white: ev.white, prev, improved: prev === null || cost < prev });
      if (!L.best || cost < costOf(L.best)) { L.best = rec; this.log(`Layout #${L.id}: ${ev.dead} dead, ${ev.wipe} failing slots (${ev.white} white${this.extraBlacks(ev.white) ? `, ${this.extraBlacks(ev.white)} extra black square${this.extraBlacks(ev.white) === 1 ? '' : 's'}` : ''})`); this.noteBest(); this.update(); }
      if (ev.dead === 0 && ev.wipe === 0 && !rec.fill && (!this.solution || this.abTesting() || this.moreFills)) this.checkFill(L, rec).catch(e => this.log(`A fill check failed: ${e && e.message || e}.`));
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
  async solveFill(L, pattern, score, secs, priority = 3, tag) {
    const files = Object.assign(this.layoutFiles(L), { 'a.txt': patToSolver(pattern) });
    let dict = 'd.txt', extra = this.dictExtra(L);
    if (score !== this.minScore && this.dictFor) { files['f.txt'] = concatBytes(this.dictFor(score), new TextEncoder().encode('\n' + L.ents.map(e => e.w).join('\n') + '\n')); dict = 'f.txt'; extra = undefined; }
    const res = await this.run(Object.assign({ tool: 'acsolve', args: ['a.txt', dict, secs, this.nextSeed() % 100000], files, dictExtra: extra, noBudget: score !== this.minScore, timeoutMs: (secs + 20) * 1000, priority }, tag ? { tag } : {}));
    const lines = res.stdout.split('\n'), r = lines.find(l => l.startsWith('RESULT'));
    if (!r) return { status: 'aborted' };                   // stopped, cancelled, killed by its time limit or crashed: no verdict
    if (/^RESULT error/.test(r)) return { status: 'error', why: r.slice(13).trim() };
    if (/solved/.test(r)) { const i = lines.indexOf(r); return { status: 'solved', grid: lines.slice(i + 1, i + 1 + this.N).map(l => l.trim().split(/\s+/).join(' ')).join('\n') + '\n' }; }
    return { status: /timeout/.test(r) ? 'timeout' : 'unsat' };
  }

  // a clean pattern (0 dead, 0 failing) gets a real fill attempt at the chosen word score
  async checkFill(L, rec) {
    const key = L.id + '|' + rec.pattern;
    if (this.fillChecked.has(key)) { const k = this.fillChecked.get(key); if (k !== 'checking') rec.fill = k; return; }
    this.fillChecked.set(key, 'checking'); rec.fill = 'checking'; this.stats.fillChecks++;
    this.log(`Layout #${L.id}: clean pattern found, trying a full fill with words scored ${this.minScore}+…`);
    const r = await this.solveFill(L, rec.pattern, this.minScore, this.fillCheckSecs, 3, 'fill-check');
    if (r.status === 'aborted') {     // no answer: forget it, so the pattern is checked again next time it comes up (never saved as "unknown")
      this.fillChecked.delete(key); for (const q of L.patterns) if (q.pattern === rec.pattern) q.fill = undefined; rec.fill = undefined;
      if (!this.halted()) this.log(`Layout #${L.id}: the fill check of a clean pattern stopped before an answer; it will be checked again.`);
      return;
    }
    rec.fill = r.status === 'solved' ? 'solved' : r.status === 'unsat' ? 'unsat' : r.status === 'error' ? 'error' : 'unknown'; this.fillChecked.set(key, rec.fill);
    if (r.status === 'error') { for (const q of L.patterns) if (q.pattern === rec.pattern) q.fill = rec.fill; return; }
    for (const q of L.patterns) if (q.pattern === rec.pattern) q.fill = rec.fill;
    if (r.status === 'solved' && this.verifySolution(L, r.grid)) this.foundSolution(L, r.grid);
    else {
      this.log(rec.fill === 'unsat' ? `Layout #${L.id}: that clean pattern has no fill at ${this.minScore}+ (proven); the search will move past it.` : `Layout #${L.id}: no fill found for that clean pattern within ${this.fillCheckSecs} s.`);
      if (rec.fill === 'unsat') { L.best = [...L.patterns].sort((a, b) => costOf(a) - costOf(b))[0]; this.noteBest(); this.diagnose(L, rec).then(() => this.fallbackFill(L, rec)).catch(e => this.log(`Diagnosing a clean pattern failed: ${e && e.message || e}.`)); }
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
      if (sol !== this.solution.grid && sol !== this.solution.orig && !this.moreSolutions.some(x => x.grid === sol || x.orig === sol) && this.moreSolutions.length < 200) {
        const g2 = sol.trim().split('\n').map(r => r.trim().split(/\s+/).map(ch => ch === '.' || ch === '#' ? null : ch.toLowerCase()));
        const f = { layout: L.id, grid: sol, t: Date.now() - this.t0, weak: this.weakEntries(g2), ws: this.entryScores(g2) }; this.moreSolutions.push(f); this.queuePolish(f);
        this.log(`Another complete fill, on layout #${L.id} (${this.moreSolutions.length + 1} found so far; each is listed in Best layouts).`);
        if (this.onMoreFill) this.onMoreFill(f);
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
    if (this.onSolved) this.onSolved(this.solution); this.update(); this.queuePolish(this.solution);
  }

  // word-list scores of a fill's entries when it was found ({word: score}), so its ranking survives a later word-list switch
  entryScores(g) { const o = {}; if (this.wordScore) for (const e of runsOf(g, this.N)) { const v = this.wordScore.get(e.w); if (v !== undefined) o[e.w] = v; } return o; }
  // ---- repair-method choice by measured success (idea 8). A job succeeds if it fills a grid of the layout's family, lowers the
  // layout's best cost, or (when the layout is already clean) gives it a new clean pattern to fill-check. Score = sampled success
  // chance (Beta posterior) / mean seconds per job, so a method that succeeds as often in half the time is preferred.
  chooseKind(avail) {
    if (avail.length === 1) return avail[0];
    if (Math.random() < 0.1) return avail[Math.floor(Math.random() * avail.length)];
    const st = this.kindStats || (this.kindStats = Object.create(null));
    const beta = (a, b) => { const g = k => { let x = 0; for (let i = 0; i < k; i++) x -= Math.log(Math.random()); return x; };   // small integer shapes
      const A = Math.min(a, 200), B = Math.min(b, 200), x = g(A), y = g(B); return x / (x + y); };
    let best = avail[0], bs = -1;
    for (const k of avail) { const s = st[k] || { n: 0, wins: 0, secs: 0 };
      const sc = beta(1 + s.wins, 1 + s.n - s.wins) / ((s.secs + 20) / (s.n + 1));
      if (sc > bs) { bs = sc; best = k; } }
    return best;
  }
  noteKind(kind, L, before, r) {
    const st = this.kindStats || (this.kindStats = Object.create(null)), s = st[kind] || (st[kind] = { n: 0, wins: 0, secs: 0 });
    const fams = this.fillsOf(L.id).length > before.fills || (1 + (this.moreSolutions || []).length > before.nfill && [this.solution, ...(this.moreSolutions || [])].slice(before.nfill).some(x => x && this.layouts.some(Y => Y.id === x.layout && Y.family === L.family)));
    const rc = r && r.dead !== undefined ? costOf(r) : null, now = L.best ? costOf(L.best) : 999;
    const win = !!(fams || now < before.cost || (rc !== null && rc < before.cost) || (before.cost === 0 && rc === 0 && r.pattern !== (L.best && L.best.pattern)));
    s.n++; s.secs += (Date.now() - before.t) / 1000; if (win) s.wins++;
  }
  logKinds() {
    const st = this.kindStats || {}, ks = Object.keys(st); if (!ks.length) return;
    this.log('Black-square search, deeper work by method: ' + ks.sort((a, b) => st[b].n - st[a].n).map(k => `${k} ${st[k].wins} of ${st[k].n} jobs succeeded (${Math.round(st[k].secs / Math.max(1, st[k].n))} s each)`).join('; ') + '.');
  }
  abTesting() { return this.taMode === 'ab'; }

  // --- black-square flipping around the failing slots: steepest descent over single, paired and swapped flips (patac6 FLIP mode)
  async flipRepair(L, secs = 60) {
    if (!L.best || !L.best.wipes.length) return null;
    this.stats.flipRuns = (this.stats.flipRuns || 0) + 1;
    return this.anneal(L, L.best.pattern, secs, 2, 3.0, { FLIP: 2 }, 'flip');
  }

  // --- local exact repair around one wiped-out slot (port of scripts/lnsdrive.py)
  // window repair: around a failing slot, or, for a clean pattern that cannot be filled, around one of its hot slots
  // (the slots that run out of words most often in a fill attempt); every clean result in the window gets a fill attempt
  // shape 'square': every square within `radius` of the target slot; 'related' (idea 8, Shaw's related neighbourhoods): the target
  // slot, the runs that cross it and a one-square margin, so the reopened area follows the slots linked to the failure
  async repair(L, radius = 4, secs = 20, shape = 'square') {
    const useHot = !(L.best && L.best.wipes && L.best.wipes.length) && L.hotPat && L.hotPat.hot.length;
    const cur = useHot ? L.hotPat : L.best; if (!cur || (!useHot && !cur.wipes.length)) return null;
    const targets = useHot ? cur.hot.slice(0, 3) : cur.wipes;
    const N = this.N, [r0, c0, d, Ln] = targets[Math.floor(Math.random() * targets.length)];
    if (useHot) { secs = 30; this.stats.hotRepairs = (this.stats.hotRepairs || 0) + 1; }
    const r1 = d ? r0 + Ln - 1 : r0, c1 = d ? c0 : c0 + Ln - 1;
    const G = cur.pattern.trim().split('\n').map(r => r.split(' ').map(t => t === '.' ? '#' : t));
    let inWin = (a, b) => a >= r0 - radius && a <= r1 + radius && b >= c0 - radius && b <= c1 + radius;
    if (shape === 'related') {
      const keep = new Set(), add = (a, b) => { if (a >= 0 && b >= 0 && a < N && b < N) keep.add(a * N + b); };
      for (let i = 0; i < Ln; i++) {
        const a0 = r0 + d * i, b0 = c0 + (1 - d) * i; add(a0, b0);
        const da = 1 - d, db = d;   // the crossing run through this square
        for (const sg of [-1, 1]) for (let a = a0 + sg * da, b = b0 + sg * db; a >= 0 && b >= 0 && a < N && b < N && G[a][b] !== '#'; a += sg * da, b += sg * db) add(a, b);
      }
      const core = [...keep]; for (const x of core) { const a = Math.floor(x / N), b = x % N; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) add(a + u, b + v); }
      inWin = (a, b) => keep.has(a * N + b);
    }
    const st = G.map((row, a) => row.map((t, b) => (inWin(a, b) && !/[A-Z]/.test(t)) ? '?' : t).join(' ')).join('\n') + '\n';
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
    return pat ? this.registerPattern(L, pat, useHot ? 'hot' : shape === 'related' ? 'related' : 'window') : null;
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
  coverOk(words) { return missingFamilies(this.groups, words).length === 0; }   // every required family gets its own word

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
        }).catch(e => { busy = null; this.stats.jobErrors = (this.stats.jobErrors || 0) + 1; this.log(`Checking a layout failed: ${e && e.message || e}.`); });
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
      this.trackJob(pending, p);
    };
    this.log(`${label}: ${minutes} min, ${gens} generator(s) at a time${elite ? `, refining ${elite.label || 'the best families'}` : ''}${this.ab ? ', A/B test of the generator setting on' : ''}`);
    this.abort = false;
    while (!this.stopFlag && Date.now() < until - 4000) {
      if (stopAt && this.hasClean(stopAt.dead, stopAt.wipe)) {
        const what = stopAt.dead <= 0 && stopAt.wipe <= 0 ? 'a complete fill' : `a pattern with at most ${stopAt.dead} dead squares and ${stopAt.wipe} failing slots`;
        this.log(`${label}: found ${what}, ending this stage early.`);
        this.abort = true; this.pool.cancel(this.tag); break;
      }
      if (this.layoutError) { this.log(`${label}: stopped, the layout generator cannot run (${this.layoutError}).`); break; }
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
  // ---- improve a finished fill (2026-12-23): keep its black squares and theme letters, reopen the area around one of its weakest
  // fill entries (the entry; + the runs crossing it; + the runs crossing those) and fill it again with only better-scored words
  // (threshold T: the minimum score to drop a weaker entry, the 10th-weakest score so the change cannot pull the 10-weakest average
  // down, or one point above the entry). A result is kept only if it ranks better (10-weakest average up, or equal with fewer
  // weaker entries / a better sorted score list), never with more weaker entries. Runs with no reopened square keep their word
  // (added to the dictionary; uniqueness propagation stops it being reused). Returns {fill, q, steps, tries}.
  fillEntries(L, g) {
    const themePos = new Set(L ? L.ents.filter(e => this.themeSet.has(e.w)).map(e => `${e.r},${e.c},${e.d},${e.w.length}`) : []);
    return runsOf(g, this.N).map(e => Object.assign(e, { theme: themePos.has(`${e.r},${e.c},${e.d},${e.w.length}`) || this.themeSet.has(e.w) }));
  }
  _polishDict(floor) {   // words scored >= floor, best first (ties alphabetical); per length the scores in that order
    const k = floor; if (this._pdWS === this.wordScore && this._pd && this._pd.floor === k) return this._pd;
    const w = [...this.wordScore].filter(([x, v]) => v >= floor && x.length >= 3).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    const byLen = new Map(); for (const [x, v] of w) { if (!byLen.has(x.length)) byLen.set(x.length, []); byLen.get(x.length).push(v); }
    this._pdWS = this.wordScore; return (this._pd = { floor: k, byLen, set: new Set(w.map(x => x[0])), bytes: new TextEncoder().encode(w.map(x => x[0]).join('\n') + '\n') });
  }
  async polishFill(fill, opts = {}) {
    const N = this.N, L = this.layouts.find(x => x.id === fill.layout); if (!L || !this.dictFor || !this.wordScore) return null;
    const secs = opts.secs || 3, until = Date.now() + (opts.seconds || 120) * 1000, minS = this.minScore, log = opts.log || (() => {});
    const parse = s => s.trim().split('\n').map(r => r.trim().split(/\s+/).map(ch => ch === '.' || ch === '#' ? null : ch.toLowerCase()));
    const text = g => g.map(r => r.map(ch => ch ? ch.toUpperCase() : '.').join(' ')).join('\n') + '\n';
    const ws = Object.assign({}, fill.ws || {}), score = w => this.wordScore.get(w) ?? ws[w] ?? 0;
    const qual = g => {   // 10-weakest average, weaker entries, sorted fill scores (for ties)
      const sc = this.fillEntries(L, g).filter(e => !e.theme).map(e => score(e.w)).sort((a, b) => a - b);
      const w10 = sc.slice(0, 10); return { worst10: w10.reduce((a, b) => a + b, 0) / Math.max(1, w10.length), weak: sc.filter(s => s < minS).length, sc };
    };
    const better = (a, b) => {
      if (a.weak > b.weak) return false;
      if (Math.abs(a.worst10 - b.worst10) > 1e-9) return a.worst10 > b.worst10;
      if (a.weak !== b.weak) return a.weak < b.weak;
      for (let i = 0; i < Math.min(a.sc.length, b.sc.length); i++) if (a.sc[i] !== b.sc[i]) return a.sc[i] > b.sc[i];
      return false;
    };
    let g = parse(fill.grid), q = qual(g), steps = 0, tries = 0; const tried = new Set();
    const ta = fill.themeChanges && fill.themeChanges.length ? this.themeAlt(L) : null;   // a fill that used a theme alternate keeps it
    // one dictionary, best-scored first, so "score at least X" is a prefix of each length's table (aclib SLOTMIN)
    const floor = Math.min(minS, this.weakFloor || minS, ...q.sc), pd = this._polishDict(floor), enc = new TextEncoder();
    const atLeast = (len, X) => { const a = pd.byLen.get(len) || []; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] >= X) lo = m + 1; else hi = m; } return lo; };
    // whole grid first: refill every fill square with at most K weaker entries, all scored F or more, for the (K, F) pairs whose
    // guaranteed 10-weakest average beats the current one (best guarantee first); most pairs fail at once on a slot the theme pins
    if (opts.global !== false) {
      const floors = [...new Set([45, 40, 35, 30, ...q.sc.filter(x => x < minS).map(x => x + 1)])].filter(F => F < minS && F >= (this.weakFloor || 0)).sort((a, b) => b - a);
      const pairs = [{ K: 0, F: minS }]; for (let K = 1; K <= Math.min(this.weakMax || 0, q.weak); K++) for (const F of floors) pairs.push({ K, F });
      const guar = ({ K, F }) => (K * F + (10 - K) * minS) / 10;
      const sg = g.map((row, r) => row.map((ch, c) => !ch ? '#' : L.g[r][c] ? ch : '.').join(' ')).join('\n') + '\n';
      const extra = enc.encode('\n' + this.fillEntries(L, g).filter(e => e.theme).map(e => e.w).filter(w => !this.wordSet.has(w)).join('\n') + '\n');
      for (const pr of pairs.filter(p => guar(p) > q.worst10 + 1e-9 && (p.K < q.weak || p.F > q.sc[0])).sort((a, b) => guar(b) - guar(a) || a.K - b.K)) {
        if (Date.now() >= until) break; tries++;
        const weakB = pr.K ? enc.encode([...this.wordScore].filter(([w, v]) => v >= pr.F && v < minS).map(([w]) => w + '*').join('\n') + '\n') : new Uint8Array(0);
        const files = { 'a.txt': sg, 'f.txt': concatBytes(concatBytes(this.dictFor(minS), extra), weakB) };
        const res = await this.run({ tool: 'acsolve', args: ['a.txt', 'f.txt', opts.globalSecs || 10, this.nextSeed() % 100000], files, env: pr.K ? { WEAKMAX: pr.K } : {}, noBudget: true, timeoutMs: ((opts.globalSecs || 10) + 20) * 1000, priority: opts.priority ?? 2, ...(opts.tag ? { tag: opts.tag } : {}) });
        const lines = res.stdout.split('\n'), rl = lines.find(l => l.startsWith('RESULT'));
        if (!rl || !/solved/.test(rl)) continue;
        const i = lines.indexOf(rl), out = lines.slice(i + 1, i + 1 + N).join('\n') + '\n';
        if (!this.verifySolution(L, out, ta)) continue;
        const g2 = parse(out), q2 = qual(g2);
        if (better(q2, q)) { g = g2; q = q2; steps++; log(`Layout #${L.id}: fill improved (whole grid, at most ${pr.K} weaker entries scored ${pr.F}+): 10 weakest average ${q.worst10.toFixed(1)}`); break; }
      }
    }
    while (Date.now() < until) {
      const ents = this.fillEntries(L, g), fe = ents.filter(e => !e.theme).sort((a, b) => score(a.w) - score(b.w));
      const cellRun = new Map(); for (const e of ents) for (let i = 0; i < e.w.length; i++) cellRun.set(`${e.r + e.d * i},${e.c + (1 - e.d) * i},${e.d}`, e);
      const cells = e => Array.from({ length: e.w.length }, (_, i) => [e.r + e.d * i, e.c + (1 - e.d) * i]);
      const crossing = e => cells(e).map(([r, c]) => cellRun.get(`${r},${c},${1 - e.d}`)).filter(Boolean);
      const v10 = q.sc[Math.min(9, q.sc.length - 1)];
      let improved = false;
      // targets: the weakest entries (the bottom 10 and ties with the 10th)
      const targets = fe.filter((e, i) => i < 10 || score(e.w) <= v10);
      outer: for (const level of (opts.levels || [0, 1, 2])) for (const e of targets) {
        const s = score(e.w), Ts = [...new Set([s < minS ? minS : null, v10 > s ? v10 : null, s + 1].filter(x => x !== null && x > s))].sort((a, b) => b - a);
        let runs = [e], ring = [e]; for (let l = 0; l < level && ring.length; l++) { const nx = [...new Set(ring.flatMap(crossing))].filter(x => !runs.includes(x)); runs = runs.concat(nx); ring = nx; }
        const open = new Set(); for (const x of runs) if (!x.theme) for (const [r, c] of cells(x)) if (!L.g[r][c]) open.add(r * N + c);
        if (!open.size) continue;
        const touched = ents.filter(x => cells(x).some(([r, c]) => open.has(r * N + c)));
        const keep = ents.filter(x => !touched.includes(x)).map(x => x.w).filter(w => !pd.set.has(w));
        const sg = g.map((row, r) => row.map((ch, c) => !ch ? '#' : open.has(r * N + c) ? '.' : ch).join(' ')).join('\n') + '\n';
        for (const T of Ts) {
          if (Date.now() >= until) break outer;
          const key = `${[...open].sort((a, b) => a - b).join(',')}|${T}`; if (tried.has(key)) continue; tried.add(key); tries++;
          // the target must reach T; every other reopened run keeps at least min(its score, T), so nothing gets weaker than it was or than T
          const sm = touched.map(x => `${x.r} ${x.c} ${x.d} ${atLeast(x.w.length, x === e ? T : Math.min(score(x.w), T))}`).join('\n') + '\n';
          const files = { 'a.txt': sg, 'f.txt': keep.length ? concatBytes(pd.bytes, enc.encode(keep.join('\n') + '\n')) : pd.bytes, 'm.txt': sm };
          const res = await this.run({ tool: 'acsolve', args: ['a.txt', 'f.txt', secs, this.nextSeed() % 100000], files, env: { SLOTMIN: 'm.txt' }, noBudget: true, timeoutMs: (secs + 20) * 1000, priority: opts.priority ?? 2, ...(opts.tag ? { tag: opts.tag } : {}) });
          const lines = res.stdout.split('\n'), rl = lines.find(l => l.startsWith('RESULT'));
          if (!rl || !/solved/.test(rl)) continue;
          const i = lines.indexOf(rl), out = lines.slice(i + 1, i + 1 + N).join('\n') + '\n';
          if (!this.verifySolution(L, out, ta)) continue;
          const g2 = parse(out), q2 = qual(g2);
          if (better(q2, q)) {
            const was = e.w; g = g2; q = q2; steps++; tried.clear(); improved = true;
            log(`Layout #${L.id}: fill improved (${was} ${s} replaced, window ${level}, words ${T}+): 10 weakest average ${q.worst10.toFixed(1)}, ${q.weak} weaker entries`);
            break outer;
          }
        }
      }
      if (!improved) break;
    }
    const grid = text(g); for (const e of runsOf(g, N)) { const v = this.wordScore.get(e.w); if (v !== undefined) ws[e.w] = v; }
    const nf = { layout: fill.layout, grid, t: fill.t, weak: this.weakEntries(g), ws, polished: steps > 0 ? (fill.polished || 0) + steps : (fill.polished || 0) };
    return { fill: nf, q: this.fillQuality(nf), steps, tries };
  }
  // every new complete fill is improved in the background, one at a time (polishOn; app setting), and the fill is updated in place
  // (its first grid kept as orig). The app waits for this before it ends a run, unless the user pressed Stop.
  queuePolish(f) {
    if (!this.polishOn || !f) return;
    this._polishChain = (this._polishChain || Promise.resolve()).then(async () => {
      const L = this.layouts.find(x => x.id === f.layout); if (!L) return;
      const q0 = this.fillQuality(f), r = await this.polishFill(f, { seconds: this.polishSecs || 120, secs: 3, levels: [0, 1, 2, 3], tag: 'polish', priority: 2 }).catch(e => this.log(`Improving a fill stopped with an error: ${e && e.message || e}.`));
      if (!r || !r.steps) { this.log(`Layout #${f.layout}: no better words found for that fill's weakest entries (10 weakest average ${q0.worst10.toFixed(1)}).`); return; }
      const all = [this.solution, ...(this.moreSolutions || [])].filter(x => x && x !== f);
      if (all.some(x => x.grid === r.fill.grid)) return;   // same grid as another fill already: keep this one as it was
      f.orig = f.orig || f.grid; f.grid = r.fill.grid; f.ws = r.fill.ws; f.weak = r.fill.weak; f.polished = r.fill.polished;
      this.stats.polished = (this.stats.polished || 0) + 1; this._fiKey = null; this._rf = null;
      this.log(`Layout #${f.layout}: fill improved: ${r.q.worst10 > q0.worst10 + 1e-9 ? `10 weakest average ${q0.worst10.toFixed(1)} → ${r.q.worst10.toFixed(1)}, weakest word ${q0.min} → ${r.q.min}` : `fewer entries at its lowest scores (10 weakest average still ${q0.worst10.toFixed(1)})`}${f.weak.length ? `, weaker entries ${f.weak.map(w => `${w.w.toUpperCase()} (${w.score})`).join(', ')}` : ', no weaker entries'}.`);
      if (f === this.solution && this.onSolved) this.onSolved(this.solution);
      this.update();
    }).catch(e => this.log('Fill improvement error: ' + e.message));
  }
  polishPending() { return this._polishChain || Promise.resolve(); }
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
        const st = this.famStat(family); st.runs++;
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
      // half the jobs are fresh starts (the steadiest source of improvements in every export); the other half go to the "deeper work"
      // kind with the best measured success per worker-second (idea 8: Thompson sampling, 10% spread evenly to keep measuring)
      let kind = 'fresh', L = null;
      if (!(roll < freshShare || !core.some(X => X.patterns.length))) {
        const avail = ['anneal'].concat(coreFail.length ? kinds.concat(repair ? ['related'] : []) : []);
        kind = this.chooseKind(avail);
        if (kind === 'anneal') { const withPats = core.filter(X => X.patterns.length); L = withPats[Math.floor(Math.random() * withPats.length)]; }
        else L = coreFail[Math.floor(Math.random() * coreFail.length)];
      } else L = wide[Math.floor(wide.length * Math.random() * Math.random())];
      touch(L);
      const before = { cost: L.best ? costOf(L.best) : 999, fills: this.fillsOf(L.id).length, nfill: 1 + (this.moreSolutions || []).length, t: Date.now() };
      if (kind === 'fresh') { p = this.freshStart(L, secs); w = this.expBlockSize(L); }
      else if (kind === 'anneal') {
        const pats = [...L.patterns].sort((a, b) => costOf(a) - costOf(b));
        const pick = Math.random() < 0.5 ? pats[0] : pats[Math.floor(Math.random() * pats.length)];
        p = this.anneal(L, pick.pattern, secs, 2, Math.random() < 0.25 ? 6.0 : 3.0, {}, 'anneal'); w = this.expBlockSize(L);
      } else {
        const hotOnly = !(L.best && L.best.wipe > 0);   // a clean pattern that cannot be filled: only the window repairs can aim at its hot slots
        p = kind === 'relocate' ? this.relocateRepair(L).then(r => r || (hotOnly ? this.repair(L) : null))
          : kind === 'related' ? this.repair(L, 4, 20, 'related')
          : hotOnly ? this.repair(L) : kind === 'flip' ? this.flipRepair(L, Math.min(60, secs)) : kind === 'swap' ? this.swapRepair(L) : this.repair(L);
      }
      this.trackJob(pending, Promise.resolve(p).then(r => { if (kind !== 'fresh') this.noteKind(kind, L, before, r); this.update(); }), w);
    };
    const load = () => { let n = 0; for (const v of pending.values()) n += v; return n; };
    let nextLog = Date.now() + 10 * 60000;
    while (!this.stopFlag && Date.now() < until - 5000) {
      while (load() < this.pool.n && Date.now() < until - 5000 && !this.stopFlag) one();
      await Promise.race([...pending.keys(), new Promise(r => setTimeout(r, 1000))]);
      if (Date.now() > nextLog) { nextLog = Date.now() + 10 * 60000; if (this.trials.length) this.logExperiments(); this.logKinds(); }
    }
    await Promise.all([...pending.keys()]);
    if (this.trials.length) this.logExperiments();
    this.logKinds();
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
      rejected: this.rejected, events: this.events, fallbacks: this.fallbacks, timeline: this.timeline, famStats: this.famStats, ab: this.ab ? this.abReport() : null, abRuns: this.abRuns, bpMode: this.bpMode, bpRef: this.bpRef, moreSolutions: this.moreSolutions || [], rcRuns: this.rcRuns, taRuns: this.taRuns, taMode: this.taMode, trials: this.trials, experiments: this.expSummary(), kindStats: this.kindStats || {} };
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
    return { N: this.N, TB: this.TB, groups: this.groups, solution: this.solution, moreSolutions: this.moreSolutions || [], focus: this.focus, stats: this.stats, rejected: this.rejected, events: this.events, abRuns: this.abRuns, rcRuns: this.rcRuns, taRuns: this.taRuns, trials: this.trials, blockSeq: this.blockSeq, kindStats: this.kindStats || {}, elapsedMs: Date.now() - this.t0,
      fallbacks: this.fallbacks, timeline: this.timeline, famStats: this.famStats, fillChecked: [...this.fillChecked].filter(([, v]) => v !== 'checking'),
      layouts: this.layouts.map(L => ({ id: L.id, family: L.family, src: L.src, rows: L.g.map(r => r.map(c => c || '.').join('')), placed: L.placed,
        score: L.score, feat: L.feat || null, featKey: L.featKey || '', m0: L.m0, struct: L.struct, t: L.t, gen: L.gen || null, probe: L.probe, full: L.full || null, fresh: L.fresh || null, parent: L.parent || null, swap: L.swap || null, hotPat: L.hotPat || null,
        patterns: L.patterns.map(p => ({ pattern: p.pattern, dead: p.dead, wipe: p.wipe, white: p.white, wipes: p.wipes, fill: p.fill === 'checking' ? undefined : p.fill })) })) };
  }
  // opts.defer: keep saved scores made with another word list (marked stale) and let the caller run rescore() in the background
  // statistics of one layout family (null-prototype map: a family may be called anything, even "__proto__")
  famStat(family) { const fs = this.famStats; return fs[family] || (fs[family] = { runs: 0, reward: 0, starts: 0, improved: 0 }); }

  // Loads a saved or pasted session. Everything is checked first and applied only at the end, so a bad field
  // throws without leaving a half-loaded engine. Layouts of another grid size are skipped (counted in the log).
  loadJSON(j, opts = {}) {
    if (!j || typeof j !== 'object' || !Array.isArray(j.layouts)) throw new Error('the session has no list of layouts');
    const list = (x, name) => { if (x === undefined || x === null) return undefined; if (!Array.isArray(x)) throw new Error(`"${name}" is not a list`); return x; };
    const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
    const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
    const numbers = (x, name) => {           // a flat {key: number} map, copied into a null-prototype object
      if (x === undefined || x === null) return undefined; if (!isObj(x)) throw new Error(`"${name}" is not an object`);
      const out = Object.create(null); for (const k of Object.keys(x)) if (!BAD_KEYS.has(k) && Number.isFinite(x[k])) out[k] = x[k]; return out; };
    const nested = (x, name) => {            // {key: {field: number}} (family and method statistics)
      if (x === undefined || x === null) return undefined; if (!isObj(x)) throw new Error(`"${name}" is not an object`);
      const out = Object.create(null); for (const k of Object.keys(x)) if (!BAD_KEYS.has(k) && isObj(x[k])) out[k] = Object.assign({}, numbers(x[k], name)); return out; };
    const gridOk = g => typeof g === 'string' && /^[A-Za-z#._ \n]*$/.test(g);
    const fillOk = f => isObj(f) && gridOk(f.grid) && (f.orig === undefined || gridOk(f.orig));
    const patOk = p => isObj(p) && typeof p.pattern === 'string' && /^[A-Za-z#._? \n]*$/.test(p.pattern) && Number.isFinite(p.dead) && Number.isFinite(p.wipe);
    const fillChecked = list(j.fillChecked, 'fillChecked');
    if (fillChecked && !fillChecked.every(e => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && typeof e[1] === 'string')) throw new Error('"fillChecked" has entries of the wrong shape');
    const trials = list(j.trials, 'trials'), more = list(j.moreSolutions, 'moreSolutions');
    const arrays = {}; for (const k of ['abRuns', 'rcRuns', 'taRuns', 'rejected', 'events', 'fallbacks', 'timeline']) arrays[k] = list(j[k], k);
    const stats = numbers(j.stats, 'stats'), famStats = nested(j.famStats, 'famStats'), kindStats = nested(j.kindStats, 'kindStats');
    if (j.solution !== undefined && j.solution !== null && !fillOk(j.solution)) throw new Error('"solution" is not a filled grid');
    // layouts: rows of letters and dots only; ids must be distinct positive integers (others get new ids)
    let skipped = 0, bad = 0; const good = [];
    for (const s of j.layouts) {
      if (!isObj(s)) { bad++; continue; }
      if (!Array.isArray(s.rows) || s.rows.length !== this.N || s.rows.some(r => typeof r !== 'string' || r.length !== this.N)) { skipped++; continue; }   // never mix grid sizes
      if (s.rows.some(r => !/^[A-Za-z.]+$/.test(r))) { bad++; continue; }
      good.push(s);
    }
    const used = new Set(this.layouts.map(L => L.id)); let lastId = this.lastId;
    for (const s of good) if (Number.isInteger(s.id) && s.id > 0) lastId = Math.max(lastId, s.id);
    const built = [];
    for (const s of good) {
      let id = Number.isInteger(s.id) && s.id > 0 && !used.has(s.id) ? s.id : ++lastId; used.add(id);
      const g = s.rows.map(r => [...r].map(c => c === '.' ? null : c));
      const str = x => typeof x === 'string' ? x : undefined;
      const L = { id, family: str(s.family) || 'imported', src: str(s.src), g, ents: runsOf(g, this.N), placed: Array.isArray(s.placed) ? s.placed : undefined, score: Number.isFinite(s.score) ? s.score : 0,
        m0: s.m0, struct: s.struct, t: Number.isFinite(s.t) ? s.t : 0, gen: s.gen || null, probe: isObj(s.probe) ? s.probe : undefined, full: isObj(s.full) ? s.full : null, fresh: isObj(s.fresh) ? s.fresh : null,
        parent: Number.isInteger(s.parent) ? s.parent : null, swap: isObj(s.swap) ? s.swap : null, hotPat: isObj(s.hotPat) && typeof s.hotPat.pattern === 'string' && /^[A-Za-z#._? \n]*$/.test(s.hotPat.pattern) && Array.isArray(s.hotPat.hot) ? s.hotPat : null, patterns: [], best: null };
      if (opts.defer && !(isObj(s.feat) && s.featKey === this.layscore.key)) { L.feat = isObj(s.feat) ? Object.assign({}, s.feat) : {}; L.featKey = 'stale'; }
      else this.scoreLayout(L, isObj(s.feat) ? s : {});   // saved features are reused when they were made with the same word list and score version
      L.patterns = (Array.isArray(s.patterns) ? s.patterns : []).filter(patOk).map(p => Object.assign({}, p, { wipes: Array.isArray(p.wipes) ? p.wipes : [], run: undefined }));   // exported runs keep only the best pattern's text
      if (patOk(s.best) && !L.patterns.some(p => p.pattern === s.best.pattern)) L.patterns.push(Object.assign({}, s.best, { wipes: Array.isArray(s.best.wipes) ? s.best.wipes : [], run: undefined }));
      for (const p of L.patterns) if (p.struct === undefined) { p.struct = 0; p.conn = 1; }
      L.best = [...L.patterns].sort((a, b) => costOf(a) - costOf(b))[0] || null;
      built.push([L, s.rows.join('').toUpperCase()]);
    }
    // everything checked: apply
    for (const [L, key] of built) { this.layouts.push(L); this.seen.add(key); }
    this.lastId = lastId;
    if (skipped && this.log) this.log(`${skipped} saved layouts were left out because they are not ${this.N}×${this.N}.`);
    if (bad && this.log) this.log(`${bad} saved layouts were left out because they are damaged.`);
    if (j.solution) this.solution = j.solution;
    if (more) this.moreSolutions = more.filter(fillOk);
    if (Number.isInteger(j.focus)) this.focus = j.focus;
    for (const k of Object.keys(arrays)) if (arrays[k]) this[k] = arrays[k];
    if (kindStats) this.kindStats = kindStats;
    if (trials) { this.trials = trials.filter(isObj); this.blockSeq = this.trials.reduce((m, x) => Number.isFinite(x.block) && x.block > m ? x.block : m, Number.isFinite(j.blockSeq) ? j.blockSeq : 0); }
    if (stats) for (const k of Object.keys(stats)) this.stats[k] = stats[k];
    if (famStats) this.famStats = famStats;
    if (fillChecked) this.fillChecked = new Map(fillChecked);
    if (Number.isFinite(j.elapsedMs)) this.t0 = Date.now() - j.elapsedMs;    // timeline continues where the session left off
    this.rev = (this.rev || 0) + 1;
  }
}

if (typeof module !== 'undefined') module.exports = { missingFamilies, lgam, logMix, probShareAbove, LAY_SCALE, hashStr, linesFeasible, forcedLongest, costOf, quickV3, wordForms, simpleForms, Pool, Engine, LayScore, parseWordlist, parseGroups, groupsFileText, runsOf, gridText, themeText, parsePattern };
