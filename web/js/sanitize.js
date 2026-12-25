// Checks a saved or pasted session record before the app uses it.
// A session can come from someone else (Sessions → Import pasted session), so every field that is later written
// into the page is reduced to the shape the app itself saves: unknown or damaged parts are dropped, and a record
// that has no usable engine data is refused with a message. The engine's own data is checked by Engine.loadJSON.
(function (root) {
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const HEX = /^#[0-9a-f]{6}$/i;
  const str = (x, max = 500) => typeof x === 'string' ? x.slice(0, max) : undefined;
  const entries = x => isObj(x) ? Object.keys(x).filter(k => !BAD_KEYS.has(k)).map(k => [k, x[k]]) : [];
  const GRIDKEY = /^(L\d+|fb|P)$/, CELLKEY = /^\d{1,3},\d{1,3}$/;

  // shading: {gridKey: {"r,c": {b, t, c}}}; normalise(v) is puzzle.js shadeNorm (known textures, #rrggbb only)
  function cleanShading(x, normalise) {
    const out = {};
    for (const [g, cells] of entries(x)) {
      if (!GRIDKEY.test(g)) continue;
      const m = {}; for (const [k, v] of entries(cells)) { if (!CELLKEY.test(k)) continue; const n = normalise ? normalise(v) : null; if (n) m[k] = n; }
      out[g] = m;
    }
    return out;
  }
  // typed letters: {gridKey: {"r,c": "A"}}
  function cleanLetters(x) {
    const out = {};
    for (const [g, cells] of entries(x)) {
      if (!GRIDKEY.test(g)) continue;
      const m = {}; for (const [k, v] of entries(cells)) if (CELLKEY.test(k) && typeof v === 'string' && /^[A-Z]$/.test(v)) m[k] = v;
      out[g] = m;
    }
    return out;
  }
  // a pasted filled grid: rows of single letters or '#', at least 3×3, all rows the same width
  function cleanPasted(x) {
    if (!Array.isArray(x) || x.length < 3 || x.length > 60) return null;
    const W = Array.isArray(x[0]) ? x[0].length : 0; if (W < 3 || W > 60) return null;
    for (const r of x) if (!Array.isArray(r) || r.length !== W || !r.every(c => typeof c === 'string' && /^[A-Z#]$/.test(c))) return null;
    return x.map(r => r.slice());
  }
  function cleanClues(x) { const out = {}; for (const [k, v] of entries(x)) if (typeof v === 'string' && k.length < 40) out[k] = v.slice(0, 1000); return out; }
  function cleanPresets(p) {
    if (!isObj(p)) return undefined;
    const ok = a => Array.isArray(a) && a.length === 6 && a.every(h => typeof h === 'string' && HEX.test(h));
    const out = {}; if (ok(p.bg)) out.bg = p.bg.slice(); if (ok(p.tx)) out.tx = p.tx.slice(); if (Number.isFinite(p.at)) out.at = p.at;
    return out.bg || out.tx ? out : undefined;
  }
  // returns a cleaned copy of a session record, or throws an Error saying what is wrong
  function cleanRecord(rec, normalise) {
    if (!isObj(rec)) throw new Error('it is not a session record');
    if (!isObj(rec.engine) || !Array.isArray(rec.engine.layouts)) throw new Error('it has no engine data (a list of layouts)');
    if (!isObj(rec.settings)) throw new Error('it has no settings');
    const out = {
      id: str(rec.id, 80), name: str(rec.name, 200) || 'Imported session', savedAt: Number.isFinite(rec.savedAt) ? rec.savedAt : Date.now(),
      key: str(rec.key, 20000), settings: rec.settings, engine: rec.engine,
      clues: cleanClues(rec.clues), pzMeta: { title: str(rec.pzMeta && rec.pzMeta.title, 200) || '', author: str(rec.pzMeta && rec.pzMeta.author, 200) || '' },
      shading: cleanShading(rec.shading, normalise), letters: cleanLetters(rec.letters), pasted: cleanPasted(rec.pasted), presets: cleanPresets(rec.presets),
    };
    if (isObj(rec.summary)) out.summary = { N: Number.isInteger(rec.summary.N) ? rec.summary.N : 0, layouts: Number.isInteger(rec.summary.layouts) ? rec.summary.layouts : 0, best: str(rec.summary.best, 200) || '' };
    return out;
  }
  const api = { cleanRecord, cleanShading, cleanLetters, cleanPasted, cleanClues, cleanPresets };
  if (typeof module !== 'undefined') module.exports = api; else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
