// Crossword generator UI: theme families, settings, stage runner, live grid, ranking table, saved sessions.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEFAULT_GROUPS = `stockingstuffers stocking
bluestripes bluestrokes bluetracks bluestreak bluebands bluestriations blueveins bluegrooves bluechannels azulstripes azulstrokes azultracks azulstreak azulbands azulstriations azulveins azulgrooves azulchannels cobaltstripes cobaltstrokes cobalttracks cobaltstreak cobaltbands cobaltstriations cobaltveins cobaltgrooves cobaltchannels indigostripes indigostrokes indigotracks indigostreak indigobands indigostriations indigoveins indigogrooves indigochannels navystripes navystrokes navytracks navystreak navybands navystriations navyveins navygrooves navychannels sapphirestripes sapphirestrokes sapphiretracks sapphirestreak sapphirebands sapphirestriations sapphireveins sapphiregrooves sapphirechannels
goldlines goldenlines aurumlines goldhexes goldstrokes goldgeometry
solidgold puregold unmixedgold solidgolden solidaurum pureaurum allgold
blueferns navyferns navyflora bluefronds navyfronds blueleaves navyleaves blueplants navyplants blueflora bluefern navyfern
telescope telescopic spyglass optics scope
exit game escape
dandelion chocolates confections caramels truffles
embroidery embroider needlework needlepoint
stickerbook stickers stickerscenes
carve carving whittling whittle chisels knives carvingtools carvingknives
headset gamingheadset microphone gamingmic headphones
diamond diamondart gemart gemcoasters
needlepunch punchneedle tufting
sakura train trainpuzzle cherrytree cherryblossom blossom jtrain japanesetrain cherrypuzzle
greenhouse plantshop woodpuzzle threedpuzzle woodenpuzzle hothouse
booknook bookpuzzle woodnook puzzlenook nookpuzzle
clothing halara clothes cuteclothing cuteclothes apparel attire outfits
hedgehog hedge
steamers steam showersteam steamy
wafers cookies wafer piroulines
tractor metalpuzzle metal farming farmpuzzle
stitch crossstitch stitchery
adhesives stickies
felt felted felting feltneedle feltneedling tufting
bookshelf shelf cubbies cubes cubicles
treadmill walkingpad runningpad pad`;

// ---------------------------------------------------------------- settings
const FIELDS = ['size', 'fill', 'minscore', 'workers', 'st-layout', 'min-layout', 'layout-run', 'stop-layout', 'stopd-layout', 'stopw-layout',
  'st-elite', 'min-elite', 'elite-k', 'stop-elite', 'stopd-elite', 'stopw-elite', 'st-full', 'full-k', 'st-fill', 'min-fill', 'fill-run', 'fill-k', 'st-repair', 'st-flip', 'gen-v3'];
const val = id => { const e = $(id); return e.type === 'checkbox' ? e.checked : e.value; };
const setVal = (id, v) => { const e = $(id); if (!e || v === undefined) return; if (e.type === 'checkbox') e.checked = !!v; else { e.value = v; if (e.tagName === 'SELECT' && e.selectedIndex < 0) e.selectedIndex = 0; } };
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } } };

// ---------------------------------------------------------------- theme families (preferred word + alternates)
let families = [];
const cleanWord = w => w.toLowerCase().replace(/[^a-z]/g, '');
let ENGLISH = null;              // ENABLE English word list (loaded with the engine), used for word forms
function famFromText(text) {     // lines "word alt alt"; prefix ? = optional, + = word forms on
  const out = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/#.*/, '').trim(); if (!line) continue;
    const m = line.match(/^[?+]+/); const flags = m ? m[0] : ''; line = line.slice(flags.length);
    const words = line.split(/[\s,]+/).map(cleanWord).filter(w => w.length >= 2);
    if (words.length) out.push({ p: words[0], alts: words.slice(1).join(', '), opt: flags.includes('?'), forms: flags.includes('+') });
  }
  return out;
}
const famToText = () => families.filter(f => f.p.trim() || f.alts.trim()).map(f => (f.opt ? '?' : '') + (f.forms ? '+' : '') + famWords(f).join(' ')).join('\n');
const famWords = f => [...new Set([f.p, ...f.alts.split(/[\s,]+/)].map(cleanWord).filter(w => w.length >= 2))];
function famForms(f) {           // common forms of every word in the family that are real English words and not already listed
  if (!f.forms || !ENGLISH) return [];
  const have = new Set(famWords(f)), add = new Set();
  for (const w of have) for (const x of wordForms(w, ENGLISH)) if (!have.has(x)) add.add(x);
  return [...add];
}
function famGroups() {           // -> [{words, required}] for the engine
  const out = [];
  for (const f of families) {
    const words = [...famWords(f), ...famForms(f)];
    if (words.length) out.push({ words, required: !f.opt });
  }
  return out;
}
const formsNote = f => { if (!f.forms) return ''; if (!ENGLISH) return 'Word forms: loading dictionary…'; const a = famForms(f); return a.length ? `Adds: ${a.join(', ')}` : 'No common forms found that are English words.'; };
function renderFams(focusLast) {
  $('fams').innerHTML = families.map((f, i) => `<div class="fam" data-i="${i}">
    <input type="text" class="pref" value="${esc(f.p)}" aria-label="Family ${i + 1}: preferred word" placeholder="Preferred word" autocomplete="off" spellcheck="false">
    <input type="text" class="alts" value="${esc(f.alts)}" aria-label="Family ${i + 1}: alternates" placeholder="Alternates, separated by commas or spaces" autocomplete="off" spellcheck="false">
    <label class="ck"><input type="checkbox" class="frm"${f.forms ? ' checked' : ''}> Forms</label>
    <label class="ck"><input type="checkbox" class="opt"${f.opt ? ' checked' : ''}> Optional</label>
    <button type="button" class="del" aria-label="Remove family ${i + 1}${f.p ? ' (' + esc(f.p) + ')' : ''}">×</button>
    <div class="fx" aria-live="polite">${esc(formsNote(f))}</div></div>`).join('');
  if (focusLast) { const ins = $('fams').querySelectorAll('.pref'); if (ins.length) ins[ins.length - 1].focus(); }
  groupInfo();
}
$('fams').addEventListener('input', e => {
  const row = e.target.closest('.fam'); if (!row) return; const f = families[+row.dataset.i];
  if (e.target.classList.contains('pref')) f.p = e.target.value;
  if (e.target.classList.contains('alts')) f.alts = e.target.value;
  if (e.target.classList.contains('opt')) f.opt = e.target.checked;
  if (e.target.classList.contains('frm')) f.forms = e.target.checked;
  if (f.forms) row.querySelector('.fx').textContent = formsNote(f); else row.querySelector('.fx').textContent = '';
  saveSettings(); groupInfo();
});
$('fams').addEventListener('change', e => {
  const row = e.target.closest('.fam'); if (!row) return; const f = families[+row.dataset.i];
  if (e.target.classList.contains('opt')) f.opt = e.target.checked;
  if (e.target.classList.contains('frm')) { f.forms = e.target.checked; row.querySelector('.fx').textContent = formsNote(f); }
  saveSettings(); groupInfo();
});
$('formsall').addEventListener('click', () => {
  const on = !families.every(f => f.forms); for (const f of families) f.forms = on;
  renderFams(); saveSettings(); log(`Word forms turned ${on ? 'on' : 'off'} for every family.`);
});
$('fams').addEventListener('click', e => {
  const b = e.target.closest('.del'); if (!b) return;
  const i = +b.closest('.fam').dataset.i; families.splice(i, 1); renderFams(); saveSettings();
  const btns = $('fams').querySelectorAll('.del'); (btns[Math.min(i, btns.length - 1)] || $('addfam')).focus();
});
$('addfam').addEventListener('click', () => { families.push({ p: '', alts: '', opt: false, forms: false }); renderFams(true); saveSettings(); });
$('bulkshow').addEventListener('click', () => { $('bulk').value = famToText(); });
$('copyfams').addEventListener('click', () => copy(famToText() + '\n', `${families.length} families`));
$('pastefams').addEventListener('click', async () => {
  $('bulkbox').open = true;
  try { const t = await navigator.clipboard.readText(); if (t && t.trim()) { $('bulk').value = t; log('Pasted families from the clipboard: check them, then press Replace families with this text.'); } }
  catch (e) { /* reading the clipboard is often blocked: the person pastes into the box instead */ }
  $('bulk').focus();
});
$('bulkload').addEventListener('click', () => {
  const f = famFromText($('bulk').value); if (!f.length) { log('No families found in the pasted text.'); return; }
  families = f; renderFams(); saveSettings(); log(`Loaded ${f.length} families from text.`);
});
function groupInfo() {
  const gs = famGroups(), req = gs.filter(g => g.required).length, N = +val('size');
  const tooLong = gs.filter(g => Math.min(...g.words.map(w => w.length)) > N);
  $('groupinfo').textContent = `${gs.length} families (${req} required, ${gs.length - req} optional), ${gs.reduce((a, g) => a + g.words.length, 0)} words.` +
    (tooLong.length ? ` ${tooLong.length} ${tooLong.length === 1 ? 'family has' : 'families have'} no word short enough for ${N}×${N}.` : '');
}

// ---------------------------------------------------------------- settings persistence
const getSettings = () => Object.assign(Object.fromEntries(FIELDS.map(id => [id, val(id)])), { families: families.map(f => ({ ...f })) });
function applySettings(s) {
  if (!s) return;
  for (const id of FIELDS) setVal(id, s[id]);
  if (s.families) families = s.families.map(f => ({ p: f.p || '', alts: f.alts || '', opt: !!f.opt, forms: !!f.forms }));
  else if (s.groups) families = famFromText(s.groups);          // older saved format
  renderFams(); drawTrack();
}
function saveSettings() { store.set('xwgen-settings', getSettings()); }
for (let n = 13; n <= 25; n++) $('size').insertAdjacentHTML('beforeend', `<option value="${n}"${n === 23 ? ' selected' : ''}>${n} × ${n}</option>`);
$('workers').value = Math.max(1, Math.min(64, navigator.hardwareConcurrency || 4));
families = famFromText(DEFAULT_GROUPS);
applySettings(store.get('xwgen-settings'));
const hot = window.claude && window.claude.hot;
if (hot) { hot.snapshot(() => ({ settings: getSettings() })); hot.ready(d => { if (d && d.settings) applySettings(d.settings); }); }
for (const id of FIELDS) $(id).addEventListener('change', () => { saveSettings(); groupInfo(); drawTrack(); autoLabels(); });

// ---------------------------------------------------------------- metro track
function drawTrack() {
  const metro = $('metro'), svg = metro.querySelector('svg'), st = [...metro.querySelectorAll('.stn')];
  svg.innerHTML = '';
  const ys = st.map(s => s.offsetTop + 16);
  for (let i = 0; i < st.length; i++) {
    const on = st[i].querySelector('h3 input').checked;
    const y0 = ys[i], y1 = i + 1 < st.length ? ys[i + 1] : st[i].offsetTop + st[i].offsetHeight - 8, x = 19, j = i % 2 ? -10 : 10, m = (y0 + y1) / 2;
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', i + 1 < st.length ? `M${x} ${y0}V${m - 10}l${j} 10l${-j} 10V${y1}` : `M${x} ${y0}V${y1}`);
    p.setAttribute('fill', 'none'); p.setAttribute('stroke-width', '10'); p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke', getComputedStyle(st[i]).getPropertyValue('--c').trim() || '#767d89');
    if (!on) p.setAttribute('stroke-dasharray', '2 14');
    svg.appendChild(p);
    st[i].classList.toggle('on', on);
  }
}
new ResizeObserver(drawTrack).observe($('metro'));

// ---------------------------------------------------------------- log
const logLines = [];
function log(msg) { logLines.push(`${new Date().toTimeString().slice(0, 8)}  ${msg}`); if (logLines.length > 400) logLines.shift(); $('log').textContent = logLines.slice().reverse().join('\n'); }

// ---------------------------------------------------------------- saved sessions (IndexedDB, with an in-memory fallback)
const DB = (() => {
  let dbp = null; const mem = new Map();
  const open = () => dbp || (dbp = new Promise((res) => {
    try {
      const r = indexedDB.open('xwgen', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('sessions', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch (e) { res(null); }
  }));
  const tx = async (mode, fn) => {
    const db = await open(); if (!db) return fn(null);
    return new Promise((res, rej) => { const t = db.transaction('sessions', mode); const s = t.objectStore('sessions'); const out = fn(s); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); });
  };
  return {
    put: rec => tx('readwrite', s => s ? s.put(rec) : mem.set(rec.id, rec)),
    del: id => tx('readwrite', s => s ? s.delete(id) : mem.delete(id)),
    all: () => tx('readonly', s => s ? s.getAll() : [...mem.values()]),
    get: id => tx('readonly', s => s ? s.get(id) : mem.get(id)),
    persistent: async () => !!(await open()),
  };
})();

let engine = null, pool = null, running = false, selected = null, sessKey = null;
let session = { id: null, name: '' };            // the current session's id and name
const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const stamp = () => new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
function startNewSession(name) { session = { id: newId(), name: name || `Session ${stamp()}` }; $('sessname').value = session.name; }
function bestSummary(e) {
  if (!e) return '–'; if (e.solution) return 'Filled';
  const L = e.ranked ? e.ranked()[0] : null;
  return L && L.best ? (L.best.wipe >= 999 ? `${L.best.dead} dead, a slot has no word` : `${L.best.dead} dead, ${L.best.wipe} failing`) : (L ? 'layouts only' : '–');
}
async function saveSession(reason) {
  if (!engine || !session.id) return;
  const rec = { id: session.id, name: session.name, savedAt: Date.now(), key: sessKey, settings: getSettings(), engine: engine.toJSON(),
    summary: { N: engine.N, layouts: engine.layouts.length, best: bestSummary(engine) } };
  try { await DB.put(rec); if (reason) log(`Session saved (${reason}).`); }
  catch (e) { log('Could not save the session in this browser: ' + e.message + '. Use Copy in the session list.'); }
  renderSessions();
}
async function loadSession(rec) {
  if (running) { log('Stop the run before loading another session.'); return; }
  if (engine && session.id && session.id !== rec.id) await saveSession('before switching');
  applySettings(rec.settings);
  const c = config(); newEngine(c, rec.id, rec.name); engine.loadJSON(rec.engine); render();
  for (const s of STAGES) stationState(s, '', false);
  log(`Loaded session “${rec.name}”: ${engine.layouts.length} layouts${engine.solution ? ', with a filled grid' : ''}.`);
  renderSessions();
}
async function renderSessions() {
  const all = (await DB.all()).sort((a, b) => b.savedAt - a.savedAt);
  $('sessions').innerHTML = all.length ? all.map(r => `<tr data-id="${esc(r.id)}"${r.id === session.id ? ' class="cur"' : ''}>
    <td>${esc(r.name)}${r.id === session.id ? ' (current)' : ''}</td><td>${esc(new Date(r.savedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}</td>
    <td>${r.summary ? `${r.summary.N} × ${r.summary.N}, ${r.summary.layouts} layouts` : ''}</td><td>${esc(r.summary ? r.summary.best : '')}</td>
    <td><div class="acts"><button class="sm" data-act="load"${r.id === session.id || running ? ' disabled' : ''}>Load</button><button class="sm" data-act="copy">Copy</button><button class="sm" data-act="del"${r.id === session.id && running ? ' disabled' : ''}>Delete</button></div></td></tr>`).join('')
    : '<tr><td colspan="5">No saved sessions yet. One is saved automatically when you start a run.</td></tr>';
}
$('sessions').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.closest('tr').dataset.id, rec = await DB.get(id); if (!rec) return;
  if (b.dataset.act === 'load') loadSession(rec);
  if (b.dataset.act === 'copy') copy(JSON.stringify(rec), `session “${rec.name}”`);
  if (b.dataset.act === 'del') {
    if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Confirm delete'; setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = 'Delete'; } }, 4000); return; }
    await DB.del(id); log(`Deleted session “${rec.name}”.`);
    if (id === session.id) { engine = null; sessKey = null; startNewSession(); resetView(); }
    renderSessions();
  }
});
$('rename').addEventListener('click', async () => {
  const n = $('sessname').value.trim(); if (!n) return; session.name = n;
  if (engine) await saveSession(); else renderSessions(); log(`Session renamed to “${n}”.`);
});
$('saveas').addEventListener('click', async () => {
  if (!engine) { log('Nothing to save yet: run a stage first.'); return; }
  const n = ($('sessname').value.trim() && $('sessname').value.trim() !== session.name) ? $('sessname').value.trim() : `${session.name} (copy)`;
  session = { id: newId(), name: n }; $('sessname').value = n; await saveSession('saved as a copy');
});
$('newsess').addEventListener('click', async () => {
  if (running) return;
  if (engine) await saveSession('before starting a new one');
  engine = null; sessKey = null; startNewSession(); resetView(); renderSessions(); log('New session.');
});
$('importsess').addEventListener('click', async () => {
  try {
    const rec = JSON.parse($('sessbox').value);
    if (!rec.engine || !rec.settings) throw new Error('missing data');
    rec.id = newId(); rec.name = (rec.name || 'Imported session') + ' (imported)'; rec.savedAt = Date.now();
    await DB.put(rec); $('sessbox').value = ''; await loadSession(rec);
  } catch (e) { log('That is not a valid session: ' + e.message); }
});
function resetView() {
  selected = null; for (const s of STAGES) stationState(s, '', false);
  $('rows').innerHTML = ''; drawGrid(null); $('gridcap').innerHTML = 'No layout yet<small>Run the layout search to see the best grid here.</small>';
  $('status').textContent = 'Ready'; ui();
}

// ---------------------------------------------------------------- pasted layout
let pendingImport = null;
function parseLayoutText(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const rows = lines.map(l => /\s/.test(l) ? l.split(/\s+/) : [...l]);
  const N = rows.length;
  if (N < 13 || N > 25) throw new Error(`the grid has ${N} rows; it must be between 13 and 25`);
  rows.forEach((r, i) => { if (r.length !== N) throw new Error(`row ${i + 1} has ${r.length} squares, expected ${N}`); });
  const all = rows.flat(), hasHash = all.includes('#'), dotIsBlack = !hasHash && all.includes('_') && all.includes('.');
  const isBlack = t => t === '#' || (t === '.' && dotIsBlack);
  const letter = (r, c) => /^[A-Za-z]$/.test(rows[r][c]) ? rows[r][c].toLowerCase() : null;
  const theme = new Set(famGroups().flatMap(g => g.words));
  const keep = rows.map(r => r.map(() => false)); const found = [], other = [];
  for (let d = 0; d < 2; d++) for (let a = 0; a < N; a++) {
    let b = 0;
    while (b < N) {
      const at = i => d ? letter(i, a) : letter(a, i);
      if (!at(b)) { b++; continue; }
      const s0 = b; let w = ''; while (b < N && at(b)) { w += at(b); b++; }
      if (w.length < 2) continue;
      if (theme.has(w)) { found.push(w); for (let i = s0; i < b; i++) keep[d ? i : a][d ? a : i] = true; } else other.push(w);
    }
  }
  const g = rows.map((r, i) => r.map((t, j) => keep[i][j] ? letter(i, j) : null));
  const dropped = rows.reduce((n, r, i) => n + r.filter((t, j) => letter(i, j) && !keep[i][j]).length, 0);
  const blacks = all.filter(isBlack).length;
  const pattern = blacks ? rows.map((r, i) => r.map((t, j) => isBlack(t) ? '.' : (g[i][j] ? g[i][j].toUpperCase() : '_')).join(' ')).join('\n') + '\n' : null;
  // which required families are not covered (each family needs its own word)
  const fams = famGroups(), used = new Set(), missing = [];
  fams.forEach(f => { const w = found.find(x => f.words.includes(x) && !used.has(x)); if (w) used.add(w); else if (f.required) missing.push(f.words[0]); });
  return { N, g, pattern, found: [...new Set(found)], other: [...new Set(other)], dropped, blacks, missing };
}
$('uselayout').addEventListener('click', () => {
  if (running) { $('layoutinfo').textContent = 'Stop the current run first.'; return; }
  try {
    const P = parseLayoutText($('layoutin').value);
    if (String(P.N) !== val('size')) { setVal('size', P.N); groupInfo(); autoLabels(); }
    setVal('st-layout', false); drawTrack(); saveSettings();
    pendingImport = P;
    const parts = [`${P.N}×${P.N} grid, ${P.found.length} theme words recognised`];
    if (P.missing.length) parts.push(`missing required families: ${P.missing.join(', ')}`);
    if (P.dropped) parts.push(`${P.dropped} letters outside theme words ignored${P.other.length ? ` (${P.other.slice(0, 8).join(', ')}${P.other.length > 8 ? ', …' : ''})` : ''}`);
    parts.push(P.blacks ? `${P.blacks} black squares will be tried as the starting pattern` : 'no black squares (the stages will find them)');
    $('layoutinfo').textContent = parts.join('; ') + '. Press Run selected stages.';
    log(`Layout ready to run: ${parts.join('; ')}.`);
  } catch (e) { $('layoutinfo').textContent = 'Could not read that layout: ' + e.message + '.'; }
});
$('clearfocus').addEventListener('click', () => {
  pendingImport = null; $('layoutin').value = ''; $('layoutinfo').textContent = '';
  if (engine && engine.focus) { engine.focus = null; log('The pasted layout is no longer run first.'); render(); }
});

// ---------------------------------------------------------------- export for analysis
const dlNS = (window.claude && window.claude.use) ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null);
async function saveFile(name, text, what) {
  const blob = new Blob([text], { type: 'application/json' });
  const d = await Promise.race([dlNS, new Promise(r => setTimeout(() => r(null), 3000))]);
  if (d) {
    try { await d.save({ filename: name, data: blob }); log(`Saved ${name}.`); return; }
    catch (e) { if (e && e.code === 'declined') { log('Save cancelled.'); return; } if (e && e.code === 'rate_limited') { log('A save is already waiting for your answer.'); return; } }
  }
  try {   // opened from a file or another host: an ordinary download
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000); log(`Downloaded ${name} (if nothing appeared, use Copy session instead).`);
  } catch (e) { copy(text, what); }
}
$('export').addEventListener('click', () => {
  if (!engine) { log('Nothing to export yet: run a stage first.'); return; }
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  const name = `crossword-results-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  const data = { app: 'crossword-generator', format: 1, exportedAt: d.toISOString(), session: { id: session.id, name: session.name },
    settings: getSettings(), familiesText: famToText(), config: (({ N, fill, TB, minWhite, minScore, workers }) => ({ N, fill, TB, minWhite, minScore, workers }))(config()),
    cores: navigator.hardwareConcurrency || null, log: logLines.slice(), results: engine.exportJSON() };
  saveFile(name, JSON.stringify(data), 'the run results');
});

// ---------------------------------------------------------------- engine assets
let MODULES = null, WORDS = null, workerURL = null;
const lsCache = new Map();
function b64bytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
async function loadAssets() {
  const t0 = performance.now();
  MODULES = {};
  for (const [k, b] of Object.entries(window.WASM_B64)) MODULES[k] = await WebAssembly.compile(b64bytes(b));
  workerURL = URL.createObjectURL(new Blob(['(' + CROSSWORD_WORKER.toString() + ')()'], { type: 'text/javascript' }));
  const text = await new Response(new Blob([b64bytes(window.WORDLIST_GZ_B64)]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  WORDS = parseWordlist(text);
  if (window.ENGLISH_GZ_B64) ENGLISH = new Set((await new Response(new Blob([b64bytes(window.ENGLISH_GZ_B64)]).stream().pipeThrough(new DecompressionStream('gzip'))).text()).split('\n'));
  renderFams();
  $('wlinfo').textContent = `Word list: Crossword Nexus collaborative list (MIT licence), ${WORDS.size.toLocaleString()} entries scored 30+.`;
  log(`Engine ready in ${((performance.now() - t0) / 1000).toFixed(1)}s: 7 WebAssembly tools, ${WORDS.size.toLocaleString()} words.`);
}
$('wlfile').addEventListener('change', async () => {
  const f = $('wlfile').files[0]; if (!f) return;
  WORDS = parseWordlist(await f.text()); lsCache.clear();
  $('wlinfo').textContent = `Word list: ${f.name}, ${WORDS.size.toLocaleString()} entries (lines "word;score", or one word per line = score 50).`;
  log(`Loaded word list ${f.name} (${WORDS.size} entries).`);
});

// ---------------------------------------------------------------- run
function config() {
  const N = +val('size'), fill = +val('fill') / 100;
  return { N, fill, TB: Math.floor(N * N * (1 - fill) + 1e-9), minWhite: Math.ceil(N * N * fill - 1e-9), minScore: +val('minscore'),
    groups: famGroups(), workers: Math.max(1, +val('workers') || 1) };
}
const keyOf = c => JSON.stringify([c.N, c.fill, c.minScore, c.groups]);
// "Auto" restart lengths, from two user exports (2026-12-22): within a layout restart the first snapshot gets a
// starting pattern most often (50%) and later ones steadily less (16-18% for the last), and most seeds place every
// family within ~7 s, so short layout restarts win. Fill restarts from the current best (300 s) improved nothing
// in 150 tries; gains came from fresh attempts, so fill restarts are kept short too.
const autoLayoutSecs = () => (+val('size') <= 23 ? 15 : 20);
const autoFillSecs = () => 60;
const layoutSecs = () => val('layout-run') === 'auto' ? autoLayoutSecs() : +val('layout-run');
const fillSecs = () => val('fill-run') === 'auto' ? autoFillSecs() : +val('fill-run');
function autoLabels() {
  $('layout-run').options[0].textContent = `Auto (recommended: ${autoLayoutSecs()} s)`;
  $('fill-run').options[0].textContent = `Auto (recommended: ${autoFillSecs()} s)`;
}
const stopAt = st => val('stop-' + st) ? { dead: Math.max(0, +val('stopd-' + st) || 0), wipe: Math.max(0, +val('stopw-' + st) || 0) } : null;
function wordsFor(minScore) {
  if (!lsCache.has(minScore)) {
    const words = [...WORDS].filter(([w, s]) => s >= minScore).map(([w]) => w).sort();
    lsCache.set(minScore, { words, set: new Set(words), layscore: new LayScore(words), bytes: new TextEncoder().encode(words.join('\n') + '\n') });
  }
  return lsCache.get(minScore);
}
function newEngine(c, id, name) {
  const W = wordsFor(c.minScore);
  engine = new Engine({ pool: null, N: c.N, TB: c.TB, minWhite: c.minWhite, groups: c.groups, wordSet: W.set, layscore: W.layscore, log, onUpdate: scheduleRender });
  sessKey = keyOf(c); selected = null;
  if (id) { session = { id, name }; $('sessname').value = name; }
  return engine;
}
const STAGES = ['layout', 'elite', 'full', 'fill'];
function stationState(name, text, active) { $('s-' + name).textContent = text || ''; $('stn-' + name).classList.toggle('run', !!active); }
let currentStage = null, stageEnd = 0;
async function run() {
  const c = config();
  if (!c.groups.length) { log('Add at least one theme family first.'); return; }
  if (!engine || keyOf(c) !== sessKey) {
    if (engine && engine.layouts.length) { await saveSession('settings changed'); log('Grid, fill, word-quality or theme settings changed: starting a new session.'); startNewSession(); }
    if (!session.id) startNewSession();
    newEngine(c);
  }
  await saveSession('run started');
  const W = wordsFor(c.minScore);
  pool = new Pool(c.workers, () => new Worker(workerURL), MODULES, { 'xw.txt': W.bytes, 'groups.txt': new TextEncoder().encode(groupsFileText(c.groups)) });
  engine.genWeights = val('gen-v3') ? { GPW: 30, RMW: 38 } : { GPW: 0, RMW: 0 };
  engine.pool = pool; engine.stopFlag = !!engine.solution; running = true; ui(); renderSessions();
  if (pendingImport) {
    if (pendingImport.N !== c.N) log('The pasted layout does not match the grid size; it was skipped.');
    else { const L = await engine.importLayout(pendingImport.g, pendingImport.pattern); selected = L.id; render(); }
    pendingImport = null;
  }
  log(`Run started: ${c.N}×${c.N}, at most ${c.TB} black squares (${c.minWhite}+ white), fill words scored ${c.minScore}+, ${c.workers} workers.`);
  const t0 = Date.now(); const saver = setInterval(() => saveSession(), 15000);
  const ticker = setInterval(() => { $('status').innerHTML = statusText(); }, 1000);
  try {
    for (const s of STAGES) {
      if (engine.stopFlag) break;
      if (!val('st-' + s)) continue;
      const start = Date.now(); currentStage = s;
      const mins = s === 'full' ? 0 : +val('min-' + s);
      stageEnd = mins ? start + mins * 60000 : 0;
      stationState(s, 'Running…', true);
      let r = null;
      if (s === 'layout') r = await engine.layoutStage({ minutes: mins, runSecs: layoutSecs(), stopAt: stopAt('layout') });
      if (s === 'elite') r = await engine.eliteStage({ minutes: mins, topK: +val('elite-k'), runSecs: layoutSecs(), stopAt: stopAt('elite') });
      if (s === 'full') r = await engine.fullAttempt({ topK: +val('full-k') });
      if (s === 'fill') r = await engine.fillStage({ minutes: mins, restartSecs: fillSecs(), topK: +val('fill-k'), repair: val('st-repair'), flip: val('st-flip') });
      stationState(s, r && r.skipped ? `Skipped: ${r.skipped}.` : `Done in ${fmt((Date.now() - start) / 1000)}. ` + stageSummary(s), false);
    }
  } catch (e) { log('Error: ' + e.message); console.error(e); }
  clearInterval(saver); clearInterval(ticker); if (pool) pool.stop(); pool = null; running = false; currentStage = null;
  log(engine.solution ? 'Finished: the crossword is filled.' : `Run finished after ${fmt((Date.now() - t0) / 1000)}.`);
  await saveSession('run ended'); render();
}
const fmt = s => s >= 60 ? `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s` : `${Math.round(s)}s`;
function stageSummary(s) {
  const st = engine.stats, best = engine.ranked()[0];
  const clean = engine.hasClean() ? ' Found a pattern with 0 dead squares and 0 failing slots.' : '';
  const fl = engine.stats.flipRuns ? `, ${engine.stats.flipRuns} flipping repairs` : '';
  if (s === 'layout' || s === 'elite') return `${st.layoutRuns} generator runs, ${st.passing} layouts kept, ${st.withStart} with a starting pattern.` + clean;
  if (s === 'full') return best && best.best ? `Best: ${best.best.dead} dead, ${best.best.wipe} failing slots.` : 'No pattern found yet.';
  return engine.solution ? 'Filled!' : best && best.best ? `Best: ${best.best.dead} dead, ${best.best.wipe} failing slots${fl}.` : '';
}
function statusText() {
  if (!engine) return 'Ready';
  const busy = pool ? pool.busy : 0, n = pool ? pool.n : +val('workers');
  const b = engine.solution ? '<b>Filled!</b>' : `best <b>${esc(bestSummary(engine))}</b>`;
  const left = running && stageEnd ? ` · ${fmt(Math.max(0, (stageEnd - Date.now()) / 1000))} left in stage` : '';
  return `${running ? `Running <b>${currentStage || ''}</b> · ${busy}/${n} workers busy${left} · ` : ''}${engine.layouts.length} layouts · ${b}`;
}
function ui() {
  $('run').disabled = running || !MODULES; $('stop').disabled = !running; $('newsess').disabled = running;
  $('copysol').disabled = !(engine && engine.solution);
}

// ---------------------------------------------------------------- render
let renderTimer = null;
function scheduleRender() { if (!renderTimer) renderTimer = setTimeout(() => { renderTimer = null; render(); }, 400); }
function render() {
  $('status').innerHTML = statusText(); ui();
  if (!engine) return;
  const ranked = engine.ranked();
  if (running && currentStage) $('s-' + currentStage).textContent = 'Running… ' + stageSummary(currentStage);
  $('rows').innerHTML = ranked.slice(0, 20).map(L => {
    const best = L.best ? (L.best.wipe >= 999 ? `${L.best.dead} dead, a slot has no word` : `${L.best.dead} dead, ${L.best.wipe} failing`) : '–';
    const sol = (engine.solution && engine.solution.layout === L.id ? ' (filled)' : '') + (engine.focus === L.id ? ' (your layout, run first)' : '');
    return `<tr data-id="${L.id}" tabindex="0" aria-selected="${selected === L.id}"${selected === L.id ? ' class="sel"' : ''}><td>${L.id}</td><td>${esc(L.family)}</td><td>${best}${sol}</td><td>${L.probe ? (L.probe.cost >= 999 ? 'no start' : L.probe.cost) : '–'}</td><td>${L.score.toFixed(1)}</td><td>${L.feat ? Math.round(L.feat.density * 100) : '–'}%</td></tr>`;
  }).join('');
  drawGrid(currentLayout());
}
const currentLayout = () => engine && ((selected && engine.layouts.find(x => x.id === selected)) || (engine.solution && engine.layouts.find(x => x.id === engine.solution.layout)) || engine.ranked()[0]);
function drawGrid(L) {
  const N = engine ? engine.N : +val('size'), el = $('grid');
  el.style.gridTemplateColumns = `repeat(${N},minmax(0,1fr))`;
  if (!L) { el.innerHTML = Array(N * N).fill('<div></div>').join(''); el.setAttribute('aria-label', 'Empty grid'); return; }
  const solved = engine.solution && engine.solution.layout === L.id;
  const P = solved ? engine.solution.grid : (L.best ? L.best.pattern : null);
  const rows = P ? P.trim().split('\n').map(r => r.split(' ')) : null;
  const bad = new Set();
  if (!solved && L.best) for (const [r, c, d, len] of L.best.wipes) for (let i = 0; i < len; i++) bad.add(d ? (r + i) * N + c : r * N + c + i);
  let h = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const t = L.g[r][c], p = rows ? rows[r][c] : null;
    if (p === '.' || p === '#') { h += '<div class="b"></div>'; continue; }
    const cls = [t ? 't' : '', bad.has(r * N + c) ? 'x' : ''].filter(Boolean).join(' ');
    const ch = t ? t.toUpperCase() : (solved && p && p !== '_' ? p : '');
    h += `<div${cls ? ` class="${cls}"` : ''}>${ch}</div>`;
  }
  el.innerHTML = h;
  const res = solved ? 'Filled crossword' : L.best ? (L.best.wipe >= 999 ? `${L.best.dead} dead squares, and a slot with no possible word` : `${L.best.dead} dead squares, ${L.best.wipe} failing slot${L.best.wipe === 1 ? '' : 's'}`) : (L.probe && L.probe.cost >= 999 ? 'Layout only (no starting pattern found)' : 'Layout only (no pattern yet)');
  const white = L.best ? ` · ${L.best.white} white (${(100 * L.best.white / (N * N)).toFixed(1)}%)` : '';
  $('gridcap').innerHTML = `${esc(res)}<small>Layout #${L.id} · ${esc(L.family)} · ${L.placed ? L.placed.length : ''} theme words${white}</small>`;
  el.setAttribute('aria-label', `${N} by ${N} grid, layout ${L.id}: ${res}`);
}
const pick = tr => { if (!tr) return; selected = +tr.dataset.id; render(); const again = $('rows').querySelector(`tr[data-id="${selected}"]`); if (again) again.focus(); };
$('rows').addEventListener('click', e => pick(e.target.closest('tr')));
$('rows').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e.target.closest('tr')); } });

// ---------------------------------------------------------------- copy (downloads are blocked inside the hosted page)
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); log(`Copied ${what} to the clipboard.`); }
  catch (e) { const d = $('sessbox').closest('details'); d.open = true; $('sessbox').value = text; $('sessbox').focus(); $('sessbox').select(); log(`Clipboard blocked: ${what} is in the box under Sessions; copy it from there.`); }
}
function gridAsText(L, sol) {
  const N = engine.N, P = sol ? engine.solution.grid : (L.best ? L.best.pattern : null);
  const rows = P ? P.trim().split('\n').map(r => r.split(' ')) : null;
  return Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) => {
    const p = rows ? rows[r][c] : null; if (p === '.' || p === '#') return '#';
    return L.g[r][c] ? L.g[r][c].toUpperCase() : (sol && p ? p : '_');
  }).join(' ')).join('\n');
}
$('copygrid').addEventListener('click', () => { const L = currentLayout(); if (L) copy(gridAsText(L, engine.solution && engine.solution.layout === L.id) + '\n', 'the grid'); });
$('copysol').addEventListener('click', () => {
  const L = engine.layouts.find(x => x.id === engine.solution.layout); const txt = gridAsText(L, true);
  const runs = runsOf(txt.split('\n').map(r => r.split(' ').map(c => c === '#' ? null : c.toLowerCase())), engine.N);
  const list = d => runs.filter(e => e.d === d).map(e => `  r${e.r + 1} c${e.c + 1}: ${e.w.toUpperCase()}`).join('\n');
  copy(`${txt}\n\nAcross:\n${list(0)}\n\nDown:\n${list(1)}\n`, 'the filled crossword');
});
$('run').addEventListener('click', run);
$('stop').addEventListener('click', () => { if (engine) engine.stop(); if (pool) pool.stop(); log('Stopping…'); });

// ---------------------------------------------------------------- start
renderFams(); drawTrack(); drawGrid(null); autoLabels();
loadAssets().then(async () => {
  // move a session saved by the previous version (localStorage) into the session list once
  const old = store.get('xwgen-session');
  if (old && old.engine && old.engine.layouts && old.engine.layouts.length) {
    await DB.put({ id: newId(), name: 'Earlier session', savedAt: Date.now(), key: old.key, settings: old.settings, engine: old.engine,
      summary: { N: old.engine.N, layouts: old.engine.layouts.length, best: old.engine.solution ? 'Filled' : '' } });
    try { localStorage.removeItem('xwgen-session'); } catch (e) {}
  }
  const all = (await DB.all()).sort((a, b) => b.savedAt - a.savedAt);
  if (all.length) await loadSession(all[0]); else startNewSession();
  if (!(await DB.persistent())) log('This browser blocks storage here: sessions last until the page closes. Use Copy to keep one.');
  renderSessions(); render(); ui();
}).catch(e => { $('status').textContent = 'Could not start the engine: ' + e.message; log('Startup error: ' + e.message); });
}
