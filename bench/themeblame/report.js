// Summarise blame.js output: which theme words / families / letters sit in failing slots at the target score.
// Usage: node report.js BLAME.json MINSCORE
const fs = require('fs'), zlib = require('zlib');
const WEB = '/home/claude/web', E = require(WEB + '/js/engine.js');
const [IN, MINS] = process.argv.slice(2), MIN = +MINS;
const main = E.parseWordlist(fs.readFileSync(WEB + '/wordlist30.txt', 'utf8'));
const b64 = fs.readFileSync(WEB + '/js/wordlist_extra.js', 'utf8').match(/"([A-Za-z0-9+/=]{1000,})"/)[1];
const W = new Map(E.parseWordlist(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString())); for (const [w, s] of main) W.set(w, s);
const byLen = new Map(); for (const [w, s] of W) { if (!byLen.has(w.length)) byLen.set(w.length, []); byLen.get(w.length).push([w, s]); }
const cache = new Map();
const count = (pat, s) => { const k = pat + '|' + s; if (cache.has(k)) return cache.get(k); let n = 0;
  for (const [w, v] of byLen.get(pat.length) || []) { if (v < s) continue; let ok = true; for (let i = 0; i < pat.length; i++) if (pat[i] !== '?' && pat[i] !== w[i].toUpperCase()) { ok = false; break; } if (ok) n++; }
  cache.set(k, n); return n; };
const recs = JSON.parse(fs.readFileSync(IN, 'utf8')).filter(x => x.wipe < 999);
const runs = [...new Set(recs.map(x => x.run))];
console.log(`${recs.length} layouts (${runs.map(r => r + ' ' + recs.filter(x => x.run === r).length).join(', ')}), checked at ${MIN}+; mean failing slots ${(recs.reduce((a, x) => a + x.wipe, 0) / recs.length).toFixed(1)}, dead squares ${(recs.reduce((a, x) => a + x.dead, 0) / recs.length).toFixed(2)}`);
// per word and per family
const wst = new Map(), fst = new Map();
const add = (m, k, f) => { if (!m.has(k)) m.set(k, { app: 0, letters: 0, fails: 0, root: 0, lay: 0, fam: null }); f(m.get(k)); };
let totFails = 0, totRoot = 0, totLetters = 0;
for (const x of recs) {
  const seenW = new Set();
  for (const e of x.ents) { if (seenW.has(e.w)) continue; seenW.add(e.w); add(wst, e.w, s => { s.app++; s.letters += e.len; s.fam = e.fam; }); add(fst, e.fam, s => { s.app++; s.letters += e.len; }); totLetters += e.len; }
  const famsHit = new Set(), wordsHit = new Set();
  for (const f of x.fails) {
    f.n55 = count(f.pat, MIN); f.n50 = count(f.pat, 50); const root = f.n55 === 0; totFails++; if (root) totRoot++;
    const fams = new Set(f.theme.map(w => (x.ents.find(e => e.w === w) || {}).fam).filter(Boolean));
    for (const w of new Set(f.theme)) add(wst, w, s => { s.fails++; if (root) s.root++; wordsHit.add(w); });
    for (const fm of fams) add(fst, fm, s => { s.fails++; if (root) s.root++; famsHit.add(fm); });
  }
  for (const w of wordsHit) wst.get(w).lay++;
  for (const fm of famsHit) fst.get(fm).lay++;
}
const perLetter = totFails / totLetters;
console.log(`\n${totFails} failing slots; ${totRoot} (${(100 * totRoot / totFails).toFixed(0)}%) have no ${MIN}+ word fitting the theme letters alone (forced by theme letters + black squares).`);
console.log(`\nFamilies (appearances = layouts that use the family; share = layouts where it touches a failing slot; per letter: failing slots per theme letter vs the average):`);
console.log('family'.padEnd(14), 'layouts', 'fails/layout', 'root/layout', 'share', 'vs avg/letter');
for (const [k, s] of [...fst].sort((a, b) => b[1].fails / b[1].app - a[1].fails / a[1].app))
  console.log(String(k).padEnd(14), String(s.app).padStart(7), (s.fails / s.app).toFixed(2).padStart(12), (s.root / s.app).toFixed(2).padStart(11), (s.lay / s.app).toFixed(2).padStart(5), ((s.fails / s.letters) / perLetter).toFixed(2).padStart(13));
console.log(`\nTheme words used in at least 20 layouts:`);
console.log('word'.padEnd(16), 'family'.padEnd(12), 'layouts', 'fails/layout', 'root/layout', 'vs avg/letter');
for (const [w, s] of [...wst].filter(([w, s]) => s.app >= 20).sort((a, b) => b[1].fails / b[1].app - a[1].fails / a[1].app))
  console.log(w.padEnd(16), String(s.fam).padEnd(12), String(s.app).padStart(7), (s.fails / s.app).toFixed(2).padStart(12), (s.root / s.app).toFixed(2).padStart(11), ((s.fails / s.letters) / perLetter).toFixed(2).padStart(13));
// theme letters in failing slots vs all theme letters
const lAll = {}, lFail = {};
for (const x of recs) {
  const N = 21, cellL = new Map(); for (const e of x.ents) for (let i = 0; i < e.len; i++) cellL.set((e.r + e.d * i) * N + e.c + (1 - e.d) * i, e.w[i]);
  for (const ch of cellL.values()) lAll[ch] = (lAll[ch] || 0) + 1;
  const hit = new Set(); for (const f of x.fails) for (let i = 0; i < f.L; i++) { const k = (f.r + f.d * i) * N + f.c + (1 - f.d) * i; if (cellL.has(k)) hit.add(k); }
  for (const k of hit) { const ch = cellL.get(k); lFail[ch] = (lFail[ch] || 0) + 1; }
}
const tA = Object.values(lAll).reduce((a, b) => a + b, 0), tF = Object.values(lFail).reduce((a, b) => a + b, 0);
console.log(`\nTheme letters: share of each letter's squares that lie in a failing slot, relative to all theme letters (1.00 = average; letters with 200+ squares):`);
console.log(Object.keys(lAll).filter(c => lAll[c] >= 200).sort((a, b) => (lFail[b] || 0) / lAll[b] - (lFail[a] || 0) / lAll[a]).map(c => `${c.toUpperCase()} ${(((lFail[c] || 0) / lAll[c]) / (tF / tA)).toFixed(2)}`).join('  '));
// most common forced failing patterns
const pc = new Map(); for (const x of recs) for (const f of x.fails) if (f.n55 === 0 && /[A-Z]/.test(f.pat)) { const k = f.pat; if (!pc.has(k)) pc.set(k, { n: 0, n50: f.n50, words: new Map() }); const p = pc.get(k); p.n++; for (const w of f.theme) p.words.set(w, (p.words.get(w) || 0) + 1); }
console.log(`\nMost common failing slot shapes with no ${MIN}+ word (count, words at 50+, theme words involved):`);
for (const [k, p] of [...pc].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) console.log(k.padEnd(12), String(p.n).padStart(4), String(p.n50).padStart(5), [...p.words].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w).join(', '));
