// Which theme words sit in the failing slots of the best near misses, checked strictly at a target word score.
// Usage: node blame.js OUT.json MINSCORE PERRUN EXPORT1.json [EXPORT2.json ...]   (env PROMO=file: extra words counted as MINSCORE+)
// For each export: the PERRUN layouts with the lowest recorded best cost; their best black-square pattern is re-evaluated with
// native pateval (WIPES=1) at MINSCORE+ (main + extra lists, no weaker-entry budget). Each failing slot is attributed to the theme
// entries whose letters it contains. Writes one record per layout: {run, id, white, wipe, dead, ents:[{w, fam, r, c, d}], fails:[{r,c,d,L,pat,theme:[w...]}]}.
const fs = require('fs'), zlib = require('zlib'), path = require('path'), { execFileSync } = require('child_process');
const WEB = '/home/claude/web', E = require(WEB + '/js/engine.js');
const [OUT, MINS, PERRUN, ...EXPS] = process.argv.slice(2);
const MIN = +MINS, K = +PERRUN, TMP = '/tmp/tb';
const main = E.parseWordlist(fs.readFileSync(WEB + '/wordlist30.txt', 'utf8'));
const b64 = fs.readFileSync(WEB + '/js/wordlist_extra.js', 'utf8').match(/"([A-Za-z0-9+/=]{1000,})"/)[1];
const W = new Map(E.parseWordlist(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString())); for (const [w, s] of main) W.set(w, s);
const base = [...W].filter(([w, s]) => s >= MIN).map(([w]) => w).concat(process.env.PROMO ? fs.readFileSync(process.env.PROMO, 'utf8').split('\n').filter(w => w && (W.get(w) || 0) < MIN) : []), baseSet = new Set(base), baseTxt = base.join('\n') + '\n';
const EN = new Set(zlib.gunzipSync(Buffer.from(fs.readFileSync(WEB + '/js/english.js', 'utf8').match(/"([A-Za-z0-9+/=]+)"/)[1], 'base64')).toString().split('\n'));
const famsOf = txt => txt.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const fl = l.match(/^[?+]*/)[0], ws = l.slice(fl.length).trim().split(/[\s,]+/).map(w => w.toLowerCase().replace(/[^a-z]/g, '')).filter(w => w.length >= 2);
  const have = new Set(ws); if (fl.includes('+')) for (const w of ws) for (const x of E.wordForms(w, EN)) have.add(x);
  return { key: ws[0], words: have };
});
const out = [];
for (const ex of EXPS) {
  const d = JSON.parse(fs.readFileSync(ex, 'utf8')), R = d.results, N = R.N, run = path.basename(ex).replace(/^user_run_|\.json$/g, '');
  const fams = famsOf(d.familiesText || ''), famOf = w => { const f = fams.find(f => f.words.has(w)); return f ? f.key : null; };
  const cost = L => L.best ? (L.best.dead || 0) * 5 + (L.best.wipe || 0) : 1e9;
  const Ls = R.layouts.filter(L => L.best && L.best.pattern && L.rows && L.rows.length === N).sort((a, b) => cost(a) - cost(b)).slice(0, K);
  let n = 0;
  for (const L of Ls) {
    const g = L.rows.map(r => [...r].map(c => c === '.' ? null : c.toLowerCase()));
    const ents = E.runsOf(g, N).filter(e => e.w.length >= 2);
    fs.writeFileSync(TMP + '/g.txt', E.gridText(g, N)); fs.writeFileSync(TMP + '/t.txt', E.themeText(ents));
    fs.writeFileSync(TMP + '/d.txt', baseTxt + ents.map(e => e.w).filter(w => !baseSet.has(w)).join('\n') + '\n');
    fs.writeFileSync(TMP + '/p.txt', L.best.pattern);
    let so = ''; try { so = execFileSync(TMP + '/pateval', ['g.txt', 't.txt', 'd.txt', 'p.txt'], { cwd: TMP, env: { WIPES: '1' }, encoding: 'utf8', timeout: 60000 }); } catch (e) { so = e.stdout || ''; }
    const m = so.match(/struct (\d+) conn (\d) dead (\d+) wipeouts (\d+) white (\d+)/); if (!m) continue;
    const pat = L.best.pattern.trim().split('\n').map(r => r.trim().split(/\s+/));
    const tents = ents.filter(e => famOf(e.w)).map(e => ({ w: e.w, fam: famOf(e.w), r: e.r, c: e.c, d: e.d, len: e.w.length }));
    const owner = new Map(); for (const e of tents) for (let i = 0; i < e.len; i++) { const k = (e.r + e.d * i) * N + e.c + (1 - e.d) * i; if (!owner.has(k)) owner.set(k, []); owner.get(k).push(e.w); }
    const fails = so.split('\n').filter(l => l.startsWith('WIPE')).map(l => { const [r, c, dd, len] = l.split(' ').slice(1).map(Number);
      let p = '', th = new Set(); for (let i = 0; i < len; i++) { const rr = r + dd * i, cc = c + (1 - dd) * i, ch = g[rr][cc]; p += ch ? ch.toUpperCase() : '?';
        for (const w of owner.get(rr * N + cc) || []) th.add(w); }
      return { r, c, d: dd, L: len, pat: p, theme: [...th] }; });
    out.push({ run, id: L.id, white: +m[5], dead: +m[3], wipe: +m[4], recorded: cost(L), ents: tents, fails });
    if (++n % 50 === 0) console.error(run, n);
  }
  console.error(run, 'done', n, 'layouts, N', N);
}
fs.writeFileSync(OUT, JSON.stringify(out));
