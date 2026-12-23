// Improve finished fills (engine.polishFill) on the fills of an export. Usage: node polish.js EXPORT.json [seconds per fill] [max fills]
// Word lists as in the run: main + extra lists (main-list scores win); min score / weak budget from the export's settings.
const { Worker } = require('worker_threads'); const fs = require('fs'), zlib = require('zlib');
const WEB = '/home/claude/web', E = require(WEB + '/js/engine.js');
const exp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), st = exp.settings, R = exp.results;
const SECS = +(process.argv[3] || 90), MAXF = +(process.argv[4] || 99), N = R.N, MIN = +st.minscore;
const main = E.parseWordlist(fs.readFileSync(WEB + '/wordlist30.txt', 'utf8'));
const src = fs.readFileSync(WEB + '/js/wordlist_extra.js', 'utf8'), b64 = src.match(/"([A-Za-z0-9+/=]{1000,})"/)[1];
const W = new Map(st.xwextra ? E.parseWordlist(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString()) : []); for (const [w, s] of main) W.set(w, s);
const enc = new TextEncoder(), cache = new Map();
const dictFor = s => { if (!cache.has(s)) cache.set(s, enc.encode([...W].filter(([w, v]) => v >= s).map(([w]) => w).sort().join('\n') + '\n')); return cache.get(s); };
const strong = [...W].filter(([w, s]) => s >= MIN).map(([w]) => w);
// families as the app builds them: a '+' line also gets its words' forms (plural, past, -ing, +y) that are ENABLE words
const EN = new Set(zlib.gunzipSync(Buffer.from(fs.readFileSync(WEB + '/js/english.js', 'utf8').match(/"([A-Za-z0-9+/=]+)"/)[1], 'base64')).toString().split('\n'));
const groups = exp.familiesText.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const fl = l.match(/^[?+]*/)[0], ws = l.slice(fl.length).trim().split(/[\s,]+/).map(w => w.toLowerCase().replace(/[^a-z]/g, '')).filter(w => w.length >= 2);
  const have = new Set(ws); if (fl.includes('+')) for (const w of ws) for (const x of E.wordForms(w, EN)) have.add(x); return { words: [...have], required: !fl.includes('?') }; });
const mods = { acsolve: new WebAssembly.Module(fs.readFileSync(WEB + '/wasm/acsolve.wasm')) };
const makeWorker = () => { const w = new Worker(WEB + '/test/nodeworker.js'); return { postMessage: m => w.postMessage(m), terminate: () => w.terminate(), set onmessage(f) { w.on('message', d => f({ data: d })); } }; };
const pool = new E.Pool(2, makeWorker, mods, {});
const t0 = Date.now(), log = m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`);
const eng = new E.Engine({ pool, N, TB: R.TB, minWhite: R.minWhite, groups, wordSet: new Set(strong), layscore: { key: 'x', features: () => ({}) }, minScore: MIN,
  dictFor, wordScore: W, log: () => {} });
eng.weakMax = +st.weakmax || 0; eng.weakFloor = +st.weakfloor || 0; eng.fillExtra = +st['fill-xb'] || 0;
eng.loadJSON(R, { defer: true });
(async () => {
  const fills = eng.rankedFills().slice(0, MAXF); log(`${fills.length} fills, ${SECS} s each`);
  const out = []; let next = 0;
  const work = async () => { while (next < fills.length) { const k = next++, x = fills[k]; const q0 = x.q;
    const r = await eng.polishFill(x.fill, { seconds: SECS, secs: +(process.env.PS || 3), levels: (process.env.LV || "0,1,2").split(",").map(Number), log: m => log(`  [fill ${k + 1}] ${m}`) });
    const q1 = r.q; out.push({ k, layout: x.L.id, steps: r.steps, tries: r.tries, before: q0, after: q1, grid: r.fill.grid, weak: r.fill.weak.map(w => w.w + ':' + w.score) });
    log(`fill ${k + 1} (#${x.L.id}): 10 weakest ${q0.worst10.toFixed(1)} -> ${q1.worst10.toFixed(1)}, rank ${q0.rank.toFixed(2)} -> ${q1.rank.toFixed(2)}, min ${q0.min} -> ${q1.min}, steps ${r.steps}, tries ${r.tries}; weaker: ${r.fill.weak.map(w => w.w + ':' + w.score).join(' ') || 'none'}`); } };
  await Promise.all([work(), work()]);
  fs.writeFileSync(process.env.OUT || '/tmp/polish_out.json', JSON.stringify(out, null, 1)); pool.stop(); process.exit(0);
})();
