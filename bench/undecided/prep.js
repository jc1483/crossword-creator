// Build the run's dictionary (main + extra lists; 50+ strong, 30-49 weak with '*') and layout dirs for the chosen layouts
const fs = require('fs'), zlib = require('zlib'), E = require('/home/claude/web/js/engine.js');
const main = E.parseWordlist(fs.readFileSync('/home/claude/web/wordlist30.txt', 'utf8'));
const src = fs.readFileSync('/home/claude/web/js/wordlist_extra.js', 'utf8'); const b64 = src.match(/"([A-Za-z0-9+/=]{1000,})"/)[1];
const extra = E.parseWordlist(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString());
const W = new Map(extra); for (const [w, s] of main) W.set(w, s);   // main-list scores win
const strong = [], weak = []; for (const [w, s] of W) { if (s >= 50) strong.push(w); else if (s >= 30) weak.push(w + '*'); }
const d = JSON.parse(fs.readFileSync('/tmp/ex2/r.json', 'utf8')), r = d.results, N = 21;
const ids = process.argv.slice(2).map(Number);
for (const id of ids) {
  const L = r.layouts.find(x => x.id === id); const g = L.rows.map(row => [...row].map(c => c === '.' ? null : c.toLowerCase()));
  const ents = E.runsOf(g, N), dir = `/tmp/ud/L${id}`; fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(dir + '/g.txt', E.gridText(g, N)); fs.writeFileSync(dir + '/t.txt', E.themeText(ents));
  const set = new Set(strong); const ex = ents.map(e => e.w).filter(w => !set.has(w));
  fs.writeFileSync(dir + '/d.txt', strong.concat(ex, weak).join('\n') + '\n');
  fs.writeFileSync(dir + '/s.txt', L.best.pattern);
  console.log(id, L.family, 'best', L.best.dead, L.best.wipe, L.best.fill || '', 'ents', ents.length);
}
console.log('strong', strong.length, 'weak', weak.length);
