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
        dictExtra: job.dictExtra, stream: true });
    }
  }
  run(job) {
    return new Promise((resolve) => {
      if (this.stopped) return resolve({ code: -3, stdout: '', stderr: 'stopped', timedOut: false });
      this.queue.push(Object.assign({ id: this.nextId++, priority: 0, lines: [], resolve }, job)); this._pump();
    });
  }
  cancel(tag) {   // stop every running and queued job with this tag (running ones: terminate + respawn the worker)
    this.queue = this.queue.filter(j => { if (j.tag !== tag) return true; j.resolve({ code: -3, stdout: '', stderr: 'cancelled', timedOut: true }); return false; });
    for (const slot of this.workers) {
      const j = slot.job; if (!j || j.tag !== tag) continue;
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
class LayScore {
  constructor(words) {                  // words: iterable of fill words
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
  features(g, N, ents) {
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
    f.score = rd(0.4054 * f.room_mean - 0.3174 * gap1 - 1.1347, 3);
    return f;
  }
}

// ---------------------------------------------------------------- the pipeline
class Engine {
  constructor(opts) {
    // pickByScore: picking snapshots by v3 within one generator run showed no benefit (a coin flip on the user's data), so it is off by default
    // opts: {pool, N, TB, minWhite, groups, wordSet, layscore, log(msg), onUpdate(state)}
    Object.assign(this, opts);
    this.themeSet = new Set(this.groups.flatMap(g => g.words));
    this.layouts = []; this.lastId = 0; this.rejected = []; this.events = []; this.focus = null; this.t0 = Date.now();            // evaluated layouts {id, family, src, g, ents, score, m0, struct, probe, patterns:[], best:{wipe,dead,pattern}}
    this.tag = 'stage'; this.abort = false; this.genWeights = this.genWeights || { GPW: 30, RMW: 38 }; this.pickByScore = !!this.pickByScore; this.seen = new Set(); this.seed = 1000 + Math.floor(Math.random() * 1e6); this.stopFlag = false; this.solution = null;
    this.stats = { layoutRuns: 0, snapshots: 0, evaluated: 0, passing: 0, probed: 0, withStart: 0, fillRuns: 0, repairRuns: 0 };
  }
  nextSeed() { return this.seed++; }
  run(job) { return this.pool.run(Object.assign({ tag: this.tag }, job)); }
  halted() { return this.stopFlag || this.abort; }
  hasClean(maxDead = 0, maxWipe = 0) { return this.layouts.some(L => L.best && L.best.dead <= maxDead && L.best.wipe <= maxWipe); }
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
    L.feat = this.layscore.features(g, N, ents); L.score = L.feat.score;
    const files = this.layoutFiles(L), extra = this.dictExtra(L);
    if (this.halted()) return null;
    const m0 = await this.run({ tool: 'exact4', args: ['g.txt', 't.txt', 'd.txt', this.TB, 5, 300000, 100000, 1, 23], files, dictExtra: extra, timeoutMs: 1500, priority: 5 });
    L.m0 = m0.stdout.includes('INFEASIBLE') ? 'impossible' : 'pass';
    if (this.halted()) return null;
    if (L.m0 === 'pass') {
      const st = await this.run({ tool: 'exact_struct', args: ['g.txt', 't.txt', 'none', this.TB, 1, 3000000, 3, 1, 23], files, timeoutMs: 2500, priority: 5 });
      L.struct = st.stdout.includes('INFEASIBLE') ? 'impossible' : (st.stdout.includes('FEASIBLE') ? 'feasible' : 'unknown');
    }
    if (L.m0 !== 'pass' || L.struct === 'impossible') { this.reject(family, src, snap.rows, L.m0 !== 'pass' ? 'impossible (word check)' : 'impossible (structure)', L.feat); return null; }
    if (this.halted()) return null;
    L.t = Date.now() - this.t0;
    this.stats.passing++; L.id = ++this.lastId; this.layouts.push(L);
    if (probe && !this.halted()) await this.probe(L, probeCfg);
    this.update();
    return L;
  }

  reject(family, src, rows, reason, feat) {
    this.stats.rejected = (this.stats.rejected || 0) + 1;
    if (this.rejected.length < 3000) this.rejected.push({ t: Date.now() - this.t0, family, src, reason, rows: rows.map(r => r.join('')), feat: feat || null });
  }

  // --- 10s fill probe (or longer "full attempt"): word-feasible start + short black-square anneal
  async probe(L, cfg, key = 'probe') {
    const N = this.N, files = this.layoutFiles(L), extra = this.dictExtra(L);
    const st = await this.run({ tool: 'exact_pat2', args: ['g.txt', 't.txt', 'd.txt', this.TB, 1, 300000, 100000, this.nextSeed() % 1000 + 1, 23],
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
  async anneal(L, start, secs, priority = 2, temp = 3.0, extraEnv = {}, source = 'anneal') {
    const files = Object.assign(this.layoutFiles(L), { 's.txt': start });
    const res = await this.run({ tool: 'patac6', args: ['g.txt', 't.txt', 'd.txt', this.TB, 1000000000, 20, this.nextSeed(), temp, 's.txt'],
      env: Object.assign({ WALL: secs }, extraEnv), files, dictExtra: this.dictExtra(L), timeoutMs: (secs + 60) * 1000, priority });
    this.stats.fillRuns++;
    const lines = res.stdout.split('\n');
    const si = lines.findIndex(l => l.startsWith('SOLVED'));
    if (si >= 0) {
      const sol = parsePattern(lines.slice(si + 1, si + 1 + this.N), this.N);
      if (sol && this.verifySolution(L, sol)) { this.foundSolution(L, sol); }
    }
    const bi = lines.findIndex(l => l.startsWith('BESTSTATE'));
    if (bi < 0) return null;
    const pat = parsePattern(lines.slice(bi + 1), this.N); if (!pat) return null;
    return this.registerPattern(L, pat, source);
  }

  async evalPattern(L, pat) {
    const res = await this.run({ tool: 'pateval', args: ['g.txt', 't.txt', 'd.txt', 'p.txt'], env: { WIPES: 1 },
      files: Object.assign(this.layoutFiles(L), { 'p.txt': pat }), dictExtra: this.dictExtra(L), timeoutMs: 20000, priority: 6 });
    const m = res.stdout.match(/struct (\d+) conn (\d) dead (\d+) wipeouts (\d+) white (\d+)/);
    if (!m) return null;
    const wipes = res.stdout.split('\n').filter(l => l.startsWith('WIPE')).map(l => l.split(' ').slice(1).map(Number));
    return { struct: +m[1], conn: +m[2], dead: +m[3], wipe: +m[4], white: +m[5], wipes };
  }

  async registerPattern(L, pat, source = 'anneal') {
    const ev = await this.evalPattern(L, pat); if (!ev) return null;
    const rec = Object.assign({ pattern: pat }, ev);
    if (ev.struct === 0 && ev.conn === 1 && ev.white >= this.minWhite) {
      L.patterns.push(rec); if (L.patterns.length > 12) { L.patterns.sort((a, b) => (a.wipe + 5 * a.dead) - (b.wipe + 5 * b.dead)); L.patterns.length = 12; }
      const cost = ev.wipe + 5 * ev.dead, prev = L.best ? L.best.wipe + 5 * L.best.dead : null;
      if (this.events.length < 20000) this.events.push({ t: Date.now() - this.t0, layout: L.id, source, dead: ev.dead, wipe: ev.wipe, white: ev.white, prev, improved: prev === null || cost < prev });
      if (!L.best || cost < L.best.wipe + 5 * L.best.dead) { L.best = rec; this.log(`Layout #${L.id}: ${ev.dead} dead, ${ev.wipe} failing slots (${ev.white} white)`); this.update(); }
    }
    return rec;
  }

  verifySolution(L, sol) {
    const N = this.N, rows = sol.trim().split('\n').map(r => r.split(' '));
    const g = rows.map(r => r.map(ch => ch === '.' || ch === '#' ? null : ch.toLowerCase()));
    let white = 0; for (const r of g) for (const ch of r) if (ch) white++;
    if (white < this.minWhite) return false;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (L.g[r][c] && g[r][c] !== L.g[r][c]) return false;
    const runs = runsOf(g, N);
    for (const e of runs) if (e.w.length < 3 || !(this.wordSet.has(e.w) || this.themeSet.has(e.w))) return false;
    // every letter crossed
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (g[r][c]) {
      const h = (c > 0 && g[r][c - 1]) || (c < N - 1 && g[r][c + 1]), v = (r > 0 && g[r - 1][c]) || (r < N - 1 && g[r + 1][c]);
      if (!h || !v) return false;
    }
    return true;
  }
  foundSolution(L, sol) {
    if (this.solution) return;
    this.solution = { layout: L.id, grid: sol }; this.log(`SOLVED on layout #${L.id}!`); this.stopFlag = true; this.update();
  }

  // --- black-square flipping around the failing slots: steepest descent over single, paired and swapped flips (patac6 FLIP mode)
  async flipRepair(L, secs = 60) {
    if (!L.best || !L.best.wipes.length) return null;
    this.stats.flipRuns = (this.stats.flipRuns || 0) + 1;
    return this.anneal(L, L.best.pattern, secs, 2, 3.0, { FLIP: 2 }, 'flip');
  }

  // --- local exact repair around one wiped-out slot (port of scripts/lnsdrive.py)
  async repair(L, radius = 4, secs = 20) {
    const cur = L.best; if (!cur || !cur.wipes.length) return null;
    const N = this.N, [r0, c0, d, Ln] = cur.wipes[Math.floor(Math.random() * cur.wipes.length)];
    const r1 = d ? r0 + Ln - 1 : r0, c1 = d ? c0 : c0 + Ln - 1;
    const G = cur.pattern.trim().split('\n').map(r => r.split(' ').map(t => t === '.' ? '#' : t));
    const st = G.map((row, a) => row.map((t, b) => (a >= r0 - radius && a <= r1 + radius && b >= c0 - radius && b <= c1 + radius && !/[A-Z]/.test(t)) ? '?' : t).join(' ')).join('\n') + '\n';
    const res = await this.run({ tool: 'lnsrepair', args: ['g.txt', 't.txt', 'd.txt', this.TB, 20, 300000, 1000000, this.nextSeed() % 100000, 's.txt', cur.wipe],
      files: Object.assign(this.layoutFiles(L), { 's.txt': st }), dictExtra: this.dictExtra(L), timeoutMs: secs * 1000, priority: 2 });
    this.stats.repairRuns++;
    const lines = res.stdout.split('\n');
    const si = lines.findIndex(l => l.startsWith('SOLVED'));
    if (si >= 0) { const sol = parsePattern(lines.slice(si + 1, si + 1 + N), N); if (sol && this.verifySolution(L, sol)) this.foundSolution(L, sol); }
    let k = -1; lines.forEach((l, i) => { if (l.startsWith('IMPROVED')) k = i; });
    if (k < 0) return null;
    const pat = parsePattern(lines.slice(k + 1, k + 1 + N).map(l => l.replace(/#/g, '.')), N);
    return pat ? this.registerPattern(L, pat, 'window') : null;
  }

  // ======================= stages =======================
  // Layout search: keep `gens` generator runs going (fresh or elite-seeded), evaluate + probe snapshots.
  async layoutStage({ minutes, runSecs = 40, elite = null, probe = true, probeCfg = { startSecs: 2, annealSecs: 8 }, label = 'Layout search', stopAt = null }) {
    const until = Date.now() + minutes * 60000, pending = new Set(); let k = 0;
    const gens = Math.max(1, Math.floor(this.pool.n / 2));
    const startRun = () => {
      const kk = k++, strat = elite ? 'elite' : (kk % 2 ? 'S0E' : 'S5E');
      const env = { N: this.N, XSW: strat === 'S0E' ? 0 : 20, EDW: 30, CRW: 8, SWW: 60, XMIN: 0, XW: 0, CONNREQ: 0,
        WALL: Math.max(5, Math.min(runSecs, (until - Date.now()) / 1000)), GROUPSFILE: 'groups.txt', DICT: 'xw.txt', GPW: this.genWeights.GPW, RMW: this.genWeights.RMW };
      const files = {};
      let family = `${strat}-${this.seed}`;
      if (elite) { const E = elite[kk % elite.length]; env.SEEDFILE = 'seed.txt'; env.NOFIX = 1; files['seed.txt'] = themeText(E.ents); family = E.family; }
      const snaps = []; const gen = { GPW: env.GPW, RMW: env.RMW };
      const p = this.run({ tool: 'layout', args: [this.nextSeed(), 1000000000], env, files, onLine: this.snapshotParser(s => { s.gen = gen; snaps.push(s); }),
        timeoutMs: (env.WALL + 30) * 1000, priority: 1 }).then(async () => {
          this.stats.layoutRuns++; this.stats.snapshots += snaps.length;
          let sel;
          if (this.pickByScore) {   // the last snapshot plus the 5 with the best quick layout score (v3)
            const sc = snaps.map((s, i) => [quickV3(s.rows, this.N), i]).sort((a, b) => b[0] - a[0]);
            sel = [...new Set([snaps.length - 1, ...sc.slice(0, 5).map(x => x[1])])].filter(i => i >= 0);
          } else {                  // older behaviour: the last snapshot plus 5 spread over the run
            const pick = new Set([snaps.length - 1]); const step = Math.max(1, Math.floor(snaps.length / 5));
            for (let i = 0; i < snaps.length; i += step) pick.add(i);
            sel = [...pick].filter(i => i >= 0).sort((a, b) => b - a).slice(0, 6);
          }
          await Promise.all(sel.map(i => this.evaluate(snaps[i], family, label, probe, probeCfg)));
          this.update();
        });
      pending.add(p); p.then(() => pending.delete(p));
    };
    this.log(`${label}: ${minutes} min, ${gens} generator(s) at a time${elite ? `, seeded from ${elite.length} layout(s)` : ''}`);
    this.abort = false;
    while (!this.stopFlag && Date.now() < until - 4000) {
      if (stopAt && this.hasClean(stopAt.dead, stopAt.wipe)) {
        this.log(`${label}: found a pattern with at most ${stopAt.dead} dead squares and ${stopAt.wipe} failing slots, ending this stage early.`);
        this.abort = true; this.pool.cancel(this.tag); break;
      }
      while (pending.size < gens && Date.now() < until - 4000 && !this.stopFlag) startRun();
      await Promise.race([...pending, new Promise(r => setTimeout(r, 1000))]);
    }
    await Promise.all(pending);
    this.abort = false;
  }

  ranked() {   // best layouts first: probe/fill cost, then score
    const cost = L => L.best ? L.best.wipe + 5 * L.best.dead : (L.probe ? L.probe.cost : 1000);
    const r = [...this.layouts].sort((a, b) => cost(a) - cost(b) || b.score - a.score);
    if (this.focus) { const i = r.findIndex(L => L.id === this.focus); if (i > 0) r.unshift(r.splice(i, 1)[0]); }
    return r;
  }

  // Elite refinement: restart the generator from the best few layouts (different families).
  async eliteStage({ minutes, topK = 2, runSecs = 40, stopAt = null }) {
    if (stopAt && this.hasClean(stopAt.dead, stopAt.wipe)) { const m = `a pattern with at most ${stopAt.dead} dead squares and ${stopAt.wipe} failing slots already exists`; this.log(`Refine best families: skipped, ${m}.`); return { skipped: m }; }
    const fams = new Set(), elite = [];
    for (const L of this.ranked()) { if (fams.has(L.family) || (L.probe && L.probe.cost >= 999)) continue; fams.add(L.family); elite.push(L); if (elite.length >= topK) break; }
    if (!elite.length) { this.log('Refine best families: skipped, no layout has a starting pattern yet.'); return { skipped: 'no layout has a starting pattern yet' }; }
    await this.layoutStage({ minutes, runSecs, elite, label: 'Refine best families', stopAt });
  }

  // Full fill attempt (longer start search + anneal) on the top layouts.
  async fullAttempt({ topK = 3, startSecs = 10, annealSecs = 30 }) {
    const top = this.ranked().filter(L => !L.probe || L.probe.cost < 999).slice(0, topK);
    if (!top.length) { this.log('Full fill attempt: skipped, no layout has a starting pattern yet.'); return { skipped: 'no layout has a starting pattern yet' }; }
    this.log(`Full fill attempt on ${top.length} layout(s)`);
    await Promise.all(top.map(L => this.probe(L, { startSecs, annealSecs }, 'full')));
  }

  // Black-square search: many diverse patac6 restarts (+ optional local repair) on the top layouts until solved or time is up.
  async fillStage({ minutes, topK = 2, restartSecs = 120, repair = true, flip = true, repairShare = 0.35 }) {
    const until = Date.now() + minutes * 60000;
    const top = this.ranked().filter(L => L.patterns.length).slice(0, topK);
    if (!top.length) { this.log('Black-square search: skipped, no layout has a pattern yet.'); return { skipped: 'no layout has a pattern yet' }; }
    this.log(`Black-square search: ${minutes} min on ${top.length} layout(s), ${this.pool.n} parallel runs`);
    const pending = new Set(); let k = 0;
    const one = () => {
      const L = top[k++ % top.length];
      const doRepair = (repair || flip) && L.best && L.best.wipe > 0 && Math.random() < repairShare;
      let p;
      if (doRepair) p = (flip && (!repair || Math.random() < 0.5)) ? this.flipRepair(L, Math.max(15, Math.min(60, (until - Date.now()) / 1000))) : this.repair(L);
      else {
        // diverse restarts: mostly from the best pattern, often from older/worse ones
        const pats = [...L.patterns].sort((a, b) => (a.wipe + 5 * a.dead) - (b.wipe + 5 * b.dead));
        const pick = Math.random() < 0.5 ? pats[0] : pats[Math.floor(Math.random() * pats.length)];
        const secs = Math.max(10, Math.min(restartSecs, (until - Date.now()) / 1000));
        p = this.anneal(L, pick.pattern, secs, 2, Math.random() < 0.25 ? 6.0 : 3.0, {}, 'anneal');
      }
      p = p.then(() => this.update()); pending.add(p); p.then(() => pending.delete(p));
    };
    while (!this.stopFlag && Date.now() < until - 5000) {
      while (pending.size < this.pool.n && Date.now() < until - 5000 && !this.stopFlag) one();
      await Promise.race([...pending, new Promise(r => setTimeout(r, 1000))]);
    }
    await Promise.all(pending);
  }

  // ---- a layout pasted by the user: theme letters g (null = empty) and an optional black-square pattern
  async importLayout(g, pattern, label = 'pasted') {
    const N = this.N, ents = runsOf(g, N);
    const placed = ents.filter(e => this.themeSet.has(e.w)).map(e => e.w);
    const L = { id: ++this.lastId, family: `${label}-${this.lastId}`, src: 'pasted', g, ents, placed, patterns: [], best: null, probe: null, t: Date.now() - this.t0 };
    L.feat = this.layscore.features(g, N, ents); L.score = L.feat.score;
    const files = this.layoutFiles(L), extra = this.dictExtra(L);
    const m0 = await this.run({ tool: 'exact4', args: ['g.txt', 't.txt', 'd.txt', this.TB, 5, 300000, 100000, 1, 23], files, dictExtra: extra, timeoutMs: 3000, priority: 5 });
    L.m0 = m0.stdout.includes('INFEASIBLE') ? 'impossible' : 'pass';
    const st = await this.run({ tool: 'exact_struct', args: ['g.txt', 't.txt', 'none', this.TB, 1, 3000000, 3, 1, 23], files, timeoutMs: 3000, priority: 5 });
    L.struct = st.stdout.includes('INFEASIBLE') ? 'impossible' : (st.stdout.includes('FEASIBLE') ? 'feasible' : 'unknown');
    this.layouts.push(L); this.focus = L.id;
    this.log(`Pasted layout added as #${L.id}: ${placed.length} theme words, layout score ${L.score.toFixed(1)}` +
      (L.m0 !== 'pass' ? ', WARNING: the quick check says it cannot be filled at this black-square budget' : '') + (L.struct === 'impossible' ? ', WARNING: no valid black-square structure exists' : '') + '.');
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
        best: L.best ? { dead: L.best.dead, wipe: L.best.wipe, white: L.best.white, wipes: L.best.wipes, pattern: L.best.pattern } : null,
        patterns: L.patterns.map(p => ({ dead: p.dead, wipe: p.wipe, white: p.white })) })),
      rejected: this.rejected, events: this.events };
  }

  // ---- save / load
  toJSON() {
    return { N: this.N, TB: this.TB, groups: this.groups, solution: this.solution, focus: this.focus, stats: this.stats, rejected: this.rejected, events: this.events, elapsedMs: Date.now() - this.t0,
      layouts: this.layouts.map(L => ({ id: L.id, family: L.family, src: L.src, rows: L.g.map(r => r.map(c => c || '.').join('')), placed: L.placed,
        score: L.score, m0: L.m0, struct: L.struct, t: L.t, gen: L.gen || null, probe: L.probe, full: L.full || null, patterns: L.patterns.map(p => ({ pattern: p.pattern, dead: p.dead, wipe: p.wipe, white: p.white, wipes: p.wipes })) })) };
  }
  loadJSON(j) {
    for (const s of j.layouts) {
      const g = s.rows.map(r => [...r].map(c => c === '.' ? null : c));
      const id = s.id || this.lastId + 1; this.lastId = Math.max(this.lastId, id);
      const L = { id, family: s.family, src: s.src, g, ents: runsOf(g, this.N), placed: s.placed, score: s.score, m0: s.m0, struct: s.struct, t: s.t, gen: s.gen || null, probe: s.probe, full: s.full || null, patterns: s.patterns, best: null };
      L.feat = this.layscore.features(g, this.N, L.ents); L.score = L.feat.score;   // always the current score version
      for (const p of L.patterns) if (p.struct === undefined) { p.struct = 0; p.conn = 1; }
      L.best = [...L.patterns].sort((a, b) => (a.wipe + 5 * a.dead) - (b.wipe + 5 * b.dead))[0] || null;
      this.layouts.push(L); this.seen.add(s.rows.join('').toUpperCase().replace(/\./g, '.'));
    }
    if (j.solution) this.solution = j.solution;
    if (j.focus) this.focus = j.focus;
    if (j.rejected) this.rejected = j.rejected;
    if (j.events) this.events = j.events;
    if (j.stats) Object.assign(this.stats, j.stats);
    if (j.elapsedMs) this.t0 = Date.now() - j.elapsedMs;    // timeline continues where the session left off
  }
}

if (typeof module !== 'undefined') module.exports = { quickV3, wordForms, simpleForms, Pool, Engine, LayScore, parseWordlist, parseGroups, groupsFileText, runsOf, gridText, themeText, parsePattern };
