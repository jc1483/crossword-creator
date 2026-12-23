// prints expanded families (forms on) for the user's families text: one family per line, words space-separated
const fs = require('fs'), zlib = require('zlib'), E = require('/home/claude/web/js/engine.js');
const js = fs.readFileSync('/home/claude/web/js/english.js', 'utf8'); const b = js.match(/"([A-Za-z0-9+/=]+)"/)[1];
const EN = new Set(zlib.gunzipSync(Buffer.from(b, 'base64')).toString().split('\n'));
const txt = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n');
for (const l of txt) { const forms = l.startsWith('+'); const ws = l.replace(/^[?+]+/, '').trim().split(/\s+/); const have = new Set(ws);
  if (forms) for (const w of ws) for (const x of E.wordForms(w, EN)) have.add(x); console.log([...have].join(' ')); }
