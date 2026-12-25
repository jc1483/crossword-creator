// Crossword generator UI: theme families, settings, stage runner, live grid, ranking table, saved sessions.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEFAULT_GROUPS = `+telescope telescopic spyglass farscope farsight
+exit game escape exitgame escapegame
+dandelion chocolates chocolate chocolatey
+embroidery embroider embroiders embroidered needlework needlepoint
+stickerbook stickerscenes stickerscene scenebook
+whittling whittle whittles woodcarve woodcarving woodcarver carvingtools carvingknives
+headset gamingheadset microphone gamingmic headphones
+diamondart gemart gemcoasters
+needlepunch punchneedle tufting
+trainpuzzle woodtrain puzzletrain
+greenhouse plantshop woodpuzzle woodenpuzzle hothouse
+booknook bookpuzzle woodnook puzzlenook nookpuzzle
+clothing halara clothes cuteclothing cuteclothes apparel attire outfits
+hedgehog threedpuzzle
+steamers showersteam steamy steamshower fragrance
+wafers cookies wafer pirouline
+tractor metalpuzzle tractorpuzzle
+stitching crossstitch stitchery
+adhesives stickies sticker
+felt felting feltneedling
+bookshelf shelf cubbies
+treadmill walkingpad`;

// ---------------------------------------------------------------- settings
const FIELDS = ['size', 'fill', 'minscore', 'workers', 'st-layout', 'min-layout', 'layout-run', 'stop-layout', 'stopw-layout',
  'st-elite', 'min-elite', 'elite-k', 'stop-elite', 'stopw-elite', 'st-full', 'st-fill', 'min-fill', 'fill-run', 'fill-k', 'fill-xb', 'fill-ta', 'st-repair', 'st-flip',
  'st-swap', 'st-relocate', 'st-polish', 'al-notify', 'al-sound', 'weakmax', 'weakfloor', 'longmax', 'xwextra'];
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
  $('fams').innerHTML = !families.length ? '<p class="empty">No families yet. Add one, or paste a list of families.</p>' : families.map((f, i) => `<div class="fam" data-i="${i}">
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
  const i = +b.closest('.fam').dataset.i; famSnapshot(`removing “${families[i].p || 'family ' + (i + 1)}”`); families.splice(i, 1); renderFams(); saveSettings();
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
  const f = famFromText($('bulk').value); if (!f.length) { notify('No families found in that text.', 'error', 'bulk'); return; }
  famSnapshot(`replacing ${families.length} families`); families = f; renderFams(); saveSettings(); notify(`Loaded ${f.length} families from the text. Use Undo to get the previous ${famUndo.fams.length} back.`, 'ok', 'bulk');
});
// one step of undo for removing or replacing families
let famUndo = null;
function famSnapshot(what) { famUndo = { fams: families.map(f => Object.assign({}, f)), what }; showFamUndo(); }
function showFamUndo() {
  let b = $('fam-undo');
  if (!b) { b = document.createElement('button'); b.id = 'fam-undo'; b.type = 'button'; b.className = 'sm'; $('addfam').parentElement.appendChild(b);
    b.addEventListener('click', () => { if (!famUndo) return; const n = famUndo.fams.length; families = famUndo.fams; famUndo = null; renderFams(); saveSettings(); showFamUndo(); notify(`Restored ${n} families.`, 'ok', 'addfam'); $('addfam').focus(); }); }
  b.hidden = !famUndo; if (famUndo) b.textContent = `Undo ${famUndo.what}`;
}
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
  if (Array.isArray(s.families)) families = s.families.filter(f => f && typeof f === 'object').map(f => ({ p: String(f.p || ''), alts: String(f.alts || ''), opt: !!f.opt, forms: !!f.forms }));
  else if (typeof s.groups === 'string') families = famFromText(s.groups);          // older saved format
  renderFams(); drawTrack();
  if (typeof stationSummaries === 'function') stationSummaries();
  if (window.xwWordsReady) applyWordLists();   // the extra-lists switch may have changed (settings restore can run before the lists load)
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
function drawTrack() {   // stage rows: on/off state in words (the old metro track drawing is gone)
  for (const st of ['layout', 'elite', 'full', 'fill']) { const stn = $('stn-' + st); if (!stn || stn.dataset.state === 'running') continue;   // runs before STAGES is defined (settings restore)
    const on = $('st-' + st).checked, t = $('s-' + st).textContent;
    if (!on) { stn.dataset.state = 'off'; $('s-' + st).textContent = 'Off'; }
    else if (stn.dataset.state === 'off' || !t || t === 'Off') { stn.dataset.state = 'idle'; $('s-' + st).textContent = 'Waiting'; } }
}
new ResizeObserver(drawTrack).observe($('metro'));

// ---------------------------------------------------------------- log
const logLines = [];
// Messages people need to see go on screen, not only in the Log: next to the control that caused them when there
// is one (an element with id `${near}-msg`, made on demand after it), else in the notice area. Errors use role=alert.
function announce(msg) { const a = $('announce'); if (!a) return; a.textContent = ''; setTimeout(() => { a.textContent = msg; }, 50); }
// save state in words (shown in the header)
function setSaveState(st) { const e = $('savestate'); if (!e) return; e.dataset.state = st; e.textContent = st === 'saved' ? `Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : st === 'error' ? "Couldn't save" : st === 'saving' ? 'Saving…' : ''; }
function notify(msg, kind = 'info', near) {
  log(msg);
  let box = near && document.getElementById(near) ? document.getElementById(near + '-msg') : null;
  if (near && !box && document.getElementById(near)) { box = document.createElement('p'); box.id = near + '-msg'; box.className = 'msg'; document.getElementById(near).insertAdjacentElement('afterend', box); }
  if (!box) {
    let area = document.getElementById('notices');
    if (!area) { area = document.createElement('div'); area.id = 'notices'; document.body.appendChild(area); }
    box = document.createElement('div'); box.className = 'notice'; area.appendChild(box);
    const close = document.createElement('button'); close.type = 'button'; close.className = 'x'; close.textContent = 'Dismiss'; close.addEventListener('click', () => box.remove());
    const t = document.createElement('span'); box.append(t, close); box._text = t;
    if (kind !== 'error') setTimeout(() => box.remove(), 12000);
  }
  box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  box.dataset.kind = kind; (box._text || box).textContent = msg;
}
// does the current session hold anything a reset would lose?
function hasWork() {
  const some = m => Object.values(m || {}).some(x => x && Object.keys(x).length);
  return !!(engine && (engine.layouts.length || engine.solution)) || !!pasted || Object.keys(clues || {}).length > 0 || some(shading) || some(letters);
}
function log(msg) { logLines.push(`${new Date().toTimeString().slice(0, 8)}  ${msg}`); if (logLines.length > 400) logLines.shift(); $('log').textContent = logLines.slice().reverse().join('\n'); }

// ---------------------------------------------------------------- saved sessions (IndexedDB, with an in-memory fallback)
const DB = (() => {
  let dbp = null; const mem = new Map();
  const open = () => dbp || (dbp = new Promise((res) => {
    try {
      const r = indexedDB.open('xwgen', 2);
      // v2: 'meta' holds {id, name, savedAt, summary} per session, so the session list never reads whole sessions
      r.onupgradeneeded = ev => { const db = r.result, tx = r.transaction;
        if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) { const m = db.createObjectStore('meta', { keyPath: 'id' });
          if (ev.oldVersion >= 1) tx.objectStore('sessions').openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; m.put(metaOf(c.value)); c.continue(); }; } };
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch (e) { res(null); }
  }));
  const metaOf = r => ({ id: r.id, name: r.name, savedAt: r.savedAt, summary: r.summary });
  const memMeta = new Map();
  const tx = async (mode, fn, stores = ['sessions']) => {
    const db = await open(); if (!db) return fn(null);
    return new Promise((res, rej) => { const t = db.transaction(stores, mode); const s = stores.length > 1 ? stores.map(n => t.objectStore(n)) : t.objectStore(stores[0]); const out = fn(s); const timer = setTimeout(() => { try { t.abort(); } catch (e) {} rej(new Error('the browser did not finish saving within 20 s')); }, 20000);
      t.oncomplete = () => { clearTimeout(timer); res(out && out.result !== undefined ? out.result : out); };
      t.onerror = () => { clearTimeout(timer); rej(t.error || new Error('the save failed')); };
      t.onabort = () => { clearTimeout(timer); rej(t.error || new Error('the browser stopped the save (storage may be full)')); }; });
  };
  return {
    put: rec => tx('readwrite', s => { if (!s) { memMeta.set(rec.id, metaOf(rec)); return mem.set(rec.id, rec); } s[1].put(metaOf(rec)); return s[0].put(rec); }, ['sessions', 'meta']),
    del: id => tx('readwrite', s => { if (!s) { memMeta.delete(id); return mem.delete(id); } s[1].delete(id); return s[0].delete(id); }, ['sessions', 'meta']),
    all: () => tx('readonly', s => s ? s.getAll() : [...mem.values()]),
    meta: () => tx('readonly', s => s ? s.getAll() : [...memMeta.values()], ['meta']),
    get: id => tx('readonly', s => s ? s.get(id) : mem.get(id)),
    persistent: async () => !!(await open()),
  };
})();

let engine = null, pool = null, running = false, starting = false, selected = null, sessKey = null, userStopped = false;
const isBusy = () => running || starting;   // a run is starting or running: sessions can't be switched
let selFill = null;   // {id, k}: fill k of layout id, picked in the Best layouts table
let session = { id: null, name: '' };            // the current session's id and name
let sessSettings = null;                          // the settings the current session's engine was made with (saved with it)
const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const stamp = () => new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
function startNewSession(name) { session = { id: newId(), name: name || `Session ${stamp()}` }; $('sessname').value = session.name; }
function bestSummary(e) {
  if (!e) return '–'; if (e.solution) return 'Filled';
  const L = e.ranked ? e.ranked()[0] : null;
  const fb = e.fallbacks && e.fallbacks.length ? ` (fallback fill at ${e.fallbacks[0].score}+)` : '';
  return L && L.best ? resultText(L.best) + fb : (L ? 'layouts only' : '–');
}
let lastSaveSig = null, lastSaveMs = 0;
async function saveSession(reason) {
  if (!engine || !session.id) return;
  const sig = [session.id, session.name, sessKey, engine.rev, engine.layouts.length, engine.events.length, engine.fillCount(), JSON.stringify({ clues, pzMeta, shading, pasted, letters }), presetsAt].join('|');
  if (sig === lastSaveSig) return;                       // nothing changed since the last save (M9)
  const t0 = performance.now();
  // if the form now shows another grid size, fill or word score, keep the settings this session was actually run with
  const settings = keyOf(config()) === sessKey ? getSettings() : Object.assign(getSettings(), sessSettings ? { size: sessSettings.size, fill: sessSettings.fill, minscore: sessSettings.minscore, families: sessSettings.families } : {});
  const rec = { id: session.id, name: session.name, savedAt: Date.now(), key: sessKey, settings, engine: engine.toJSON(), clues, pzMeta, shading, pasted, letters, presets: { bg: shadePresets, tx: texPresets, at: presetsAt },
    summary: { N: engine.N, layouts: engine.layouts.length, best: bestSummary(engine) } };
  try { await DB.put(rec); lastSaveSig = sig; if (reason) log(`Session saved (${reason}).`); setSaveState('saved'); }
  catch (e) { setSaveState('error'); notify('Could not save the session in this browser: ' + e.message + '. Use Copy in Sessions to keep a copy.', 'error'); }
  lastSaveMs = performance.now() - t0;
  renderSessions();
}
async function loadSession(rec, opts = {}) {
  if (isBusy()) { notify('Stop the run before loading another session.', 'error'); return false; }
  rec = cleanRecord(rec, shadeNorm);                     // a session can come from someone else: keep only well-formed parts
  if (engine && session.id && session.id !== rec.id && !opts.noSave) await saveSession('before switching');
  // everything the load changes, so a session that fails to load leaves the current one as it was
  const prev = { engine, session: Object.assign({}, session), sessKey, sessSettings, settings: getSettings(), families: families.map(f => Object.assign({}, f)), clues, pzMeta, shading, pasted, letters };
  try {
    applySettings(rec.settings);
    const L0 = rec.engine.layouts.find(s => s && Array.isArray(s.rows));
    if (L0) {
      const N = L0.rows.length; let k = null; try { k = JSON.parse(rec.key); } catch (e) {}
      if (!Number.isInteger(N) || N < 5 || N > 25) throw new Error(`its layouts are ${N}×${N}, outside 5–25`);
      if (String(N) !== val('size') || (Array.isArray(k) && k[0] !== N)) log(`Session “${rec.name}” was saved with ${val('size')}×${val('size')} settings but holds ${N}×${N} layouts; restored ${N}×${N}.`);
      setVal('size', N);
      if (Array.isArray(k) && k[0] === N && Number.isFinite(k[1]) && Number.isFinite(k[2])) { setVal('fill', Math.round(k[1] * 100)); setVal('minscore', k[2]); }
      groupInfo(); autoLabels();
    }
    const c = config(); newEngine(c, rec.id, rec.name); engine.loadJSON(rec.engine, { defer: true });
  } catch (e) {
    engine = prev.engine; session = prev.session; sessKey = prev.sessKey; sessSettings = prev.sessSettings; applySettings(prev.settings); families = prev.families; renderFams();
    clues = prev.clues; pzMeta = prev.pzMeta; shading = prev.shading; pasted = prev.pasted; letters = prev.letters; $('sessname').value = session.name || '';
    throw e;
  }
  saveSettings();
  clues = rec.clues; pzMeta = rec.pzMeta; if (rec.presets) restorePresets(rec.presets); shading = rec.shading; migrateShading(!rec.presets); pasted = rec.pasted; letters = rec.letters; shadeSig = ''; resetUndo(); render();
  for (const s of STAGES) stationState(s, '', false);
  log(`Loaded session “${rec.name}”: ${engine.layouts.length} layouts${engine.solution ? ', with a filled grid' : ''}.`);
  renderSessions();
  // layouts saved with another word list (or by an older version) are rescored in the background; a failure there is logged, not fatal
  const stale = engine.layouts.filter(L => L.featKey === 'stale').length;
  if (stale) { const eng = engine; log(`Updating the layout score of ${stale.toLocaleString()} layouts…`);
    eng.rescore().then(() => { if (eng === engine) { log('Layout scores updated.'); render(); } }).catch(e => log('Could not update the layout scores: ' + e.message)); }
  return true;
}
async function renderSessions() {
  const box = $('sessions');
  if (box.contains(document.activeElement)) { box.dataset.stale = '1'; return; }   // never rebuild the list under keyboard focus (M12)
  box.dataset.stale = '';
  const all = (await DB.meta()).sort((a, b) => b.savedAt - a.savedAt);
  $('sessions').innerHTML = all.length ? all.map(r => `<tr data-id="${esc(r.id)}"${r.id === session.id ? ' class="cur"' : ''}>
    <td>${esc(r.name)}${r.id === session.id ? ' (current)' : ''}</td><td>${esc(new Date(r.savedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}</td>
    <td>${r.summary ? esc(`${r.summary.N} × ${r.summary.N}, ${r.summary.layouts} layouts`) : ''}</td><td>${esc(r.summary ? r.summary.best : '')}</td>
    <td><div class="acts"><button class="sm" data-act="load"${r.id === session.id || isBusy() ? ' disabled' : ''}>Load</button><button class="sm" data-act="copy">Copy</button><button class="sm" data-act="del"${r.id === session.id && isBusy() ? ' disabled' : ''}>Delete</button></div></td></tr>`).join('')
    : '<tr><td class="empty" colspan="5">No saved sessions yet. One is saved automatically when you start a run.</td></tr>';
  labelCells($('sessions'));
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
  if (isBusy()) return;
  if (engine) await saveSession('before starting a new one');
  engine = null; sessKey = null; startNewSession(); resetView(); renderSessions(); log('New session.');
});
$('importsess').addEventListener('click', async () => {
  if (isBusy()) { notify('Stop the run before importing a session.', 'error', 'sessbox'); return; }
  let rec;
  try { rec = JSON.parse($('sessbox').value); } catch (e) { notify('That is not a session: the text is not valid JSON.', 'error', 'sessbox'); return; }
  try {
    if (!rec || typeof rec !== 'object') throw new Error('it is not a session record');
    rec.id = newId(); rec.name = (typeof rec.name === 'string' && rec.name ? rec.name.slice(0, 180) : 'Imported session') + ' (imported)'; rec.savedAt = Date.now();
    if (engine && session.id) await saveSession('before importing');
    if (!(await loadSession(rec, { noSave: true }))) return;
    await saveSession('imported');                       // stored only once it has loaded
    $('sessbox').value = ''; notify(`Imported “${session.name}”.`, 'ok', 'sessbox');
  } catch (e) { notify('That session could not be imported: ' + e.message + '. Nothing was changed.', 'error', 'sessbox'); }
});
function resetView() {
  selected = null; for (const s of STAGES) stationState(s, '', false);
  $('rows').innerHTML = ROWS_EMPTY; editing = null; view = 'best'; clues = {}; shading = {}; letters = {}; pasted = null; shadeSig = ''; resetUndo(); drawGrid(null); $('gridcap').innerHTML = 'No layout yet<small>Run the layout search to see the best grid here.</small>';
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
  const missing = missingFamilies(famGroups(), [...new Set(found)]).map(f => f.words[0]);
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
    // the session's own settings (the form may show different ones by now)
    settings: keyOf(config()) === sessKey ? getSettings() : Object.assign(getSettings(), sessSettings || {}),
    familiesText: famToText(), config: (() => { let k = null; try { k = JSON.parse(sessKey); } catch (e) {}
      return { N: engine.N, fill: k ? k[1] : +val('fill') / 100, TB: engine.TB, minWhite: engine.minWhite, minScore: engine.minScore, workers: +val('workers') }; })(),
    cores: navigator.hardwareConcurrency || null, log: logLines.slice(), results: engine.exportJSON() };
  saveFile(name, JSON.stringify(data), 'the run results');
});

// ---------------------------------------------------------------- engine assets
let MODULES = null, WORDS = null, workerURL = null;
// word lists: the main list (or the user's own file), plus the extra lists when "Use extra word lists" is ticked; main-list scores win
let WORDS_BASE = null, WORDS_EXTRA = null, PROMOTED = null, builtinBase = true, baseName = 'Crossword Nexus collaborative list (MIT licence)', wordsKey = '', usingExtra = false;
// Under-rated words (always on, built-in list only): main-list words scored exactly 50 that other lists rate in their top tier
// count as 55 (js/wordlist_promoted.js, bench/promote/promo.py, 2026-12-23)
const PROMOTED_SCORE = 55;
function applyWordLists() {
  const useExtra = !!(WORDS_EXTRA && $('xwextra').checked), promote = !!(PROMOTED && builtinBase), key = baseName + '|' + useExtra + (promote ? '|p' + PROMOTED.size : '');
  if (key === wordsKey && WORDS) return false;
  WORDS = new Map(useExtra ? WORDS_EXTRA : []); for (const [w, sc] of WORDS_BASE) WORDS.set(w, sc);
  let raised = 0; if (promote) for (const w of PROMOTED) if (WORDS.get(w) === 50) { WORDS.set(w, PROMOTED_SCORE); raised++; }
  wordsKey = key; usingExtra = useExtra; lsCache.clear();
  $('wlinfo').textContent = `Word list: ${baseName}` + (useExtra ? ` plus the extra lists (Spread the Word(list), CC BY-NC-SA 4.0; Will Nediger, MIT; John Kugelman, MIT; Peter Broda)` : '') + `: ${WORDS.size.toLocaleString()} entries scored 30+.`
    + (raised ? ` ${raised.toLocaleString()} words the main list scores 50 count as ${PROMOTED_SCORE}, because at least two other word lists rate them highly, or one does and they are common English words. They were picked automatically, so a few are partial phrases (such as ATE IT) or words you may not like.` : '');
  return true;
}
const lsCache = new Map();
function b64bytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
async function loadAssets() {
  const t0 = performance.now();
  MODULES = {};
  for (const [k, b] of Object.entries(window.WASM_B64)) MODULES[k] = await WebAssembly.compile(b64bytes(b));
  workerURL = URL.createObjectURL(new Blob(['(' + CROSSWORD_WORKER.toString() + ')()'], { type: 'text/javascript' }));
  const text = await new Response(new Blob([b64bytes(window.WORDLIST_GZ_B64)]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  WORDS_BASE = parseWordlist(text);
  if (window.WORDLIST_PROMOTED_GZ_B64) PROMOTED = new Set((await new Response(new Blob([b64bytes(window.WORDLIST_PROMOTED_GZ_B64)]).stream().pipeThrough(new DecompressionStream('gzip'))).text()).split('\n').filter(Boolean));
  if (window.WORDLIST_EXTRA_GZ_B64) WORDS_EXTRA = parseWordlist(await new Response(new Blob([b64bytes(window.WORDLIST_EXTRA_GZ_B64)]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  window.xwWordsReady = true; applyWordLists();
  if (window.ENGLISH_GZ_B64) ENGLISH = new Set((await new Response(new Blob([b64bytes(window.ENGLISH_GZ_B64)]).stream().pipeThrough(new DecompressionStream('gzip'))).text()).split('\n'));
  renderFams();
  log(`Engine ready in ${((performance.now() - t0) / 1000).toFixed(1)}s: ${Object.keys(MODULES).length} WebAssembly tools, ${WORDS.size.toLocaleString()} words.`);
}
// the layout score has its own scale for each word-list setting, so every layout is rescored when the lists change
async function rescoreEngine() {
  if (!engine || running) return;
  const W = wordsFor(engine.minScore);
  if (engine.layscore === W.layscore) return;
  engine.wordSet = W.set; engine.layscore = W.layscore; engine.wordScore = WORDS;
  const n = engine.layouts.length > 2000 ? engine.layouts.length : 0;
  if (n) log(`Rescoring ${n.toLocaleString()} layouts for the new word list…`);
  const k = await engine.rescore();
  if (k) log(`Rescored ${k.toLocaleString()} layouts with the ${usingExtra ? 'main + extra' : 'main'} word list.`);
  render();
}
$('xwextra').addEventListener('change', async () => { if (WORDS_BASE && applyWordLists()) await rescoreEngine(); });
$('wlfile').addEventListener('change', async () => {
  const f = $('wlfile').files[0]; if (!f) return;
  WORDS_BASE = parseWordlist(await f.text()); builtinBase = false; baseName = `${f.name} (lines "word;score", or one word per line = score 50)`; wordsKey = '';
  applyWordLists();
  log(`Loaded word list ${f.name} (${WORDS_BASE.size} entries).`);
  await rescoreEngine();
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
// early stop on failing slots only (dead squares are always gone before failing slots reach 0); 0 means a complete fill
const stopAt = st => val('stop-' + st) ? { dead: 0, wipe: Math.max(0, +val('stopw-' + st) || 0) } : null;
function wordsFor(minScore) {
  if (!lsCache.has(minScore)) {
    const words = [...WORDS].filter(([w, s]) => s >= minScore).map(([w]) => w).sort();
    lsCache.set(minScore, { words, set: new Set(words), layscore: new LayScore(words, { scale: usingExtra ? LAY_SCALE.extra : LAY_SCALE.main, key: `${wordsKey}|${minScore}|v4` }), bytes: new TextEncoder().encode(words.join('\n') + '\n') });
  }
  return lsCache.get(minScore);
}
function weakBudget(minScore) {
  const max = Math.max(0, Math.min(20, Math.round(+val('weakmax') || 0))), floor = Math.min(minScore, Math.max(20, +val('weakfloor') || 40));
  if (!max || floor >= minScore) return { max: 0, floor, n: 0, bytes: new Uint8Array(0) };
  const words = [...WORDS].filter(([w, s]) => s >= floor && s < minScore).map(([w]) => w + '*');
  return { max, floor, n: words.length, bytes: new TextEncoder().encode(words.join('\n') + '\n') };
}
function newEngine(c, id, name) {
  const W = wordsFor(c.minScore);
  engine = new Engine({ pool: null, N: c.N, TB: c.TB, minWhite: c.minWhite, groups: c.groups, wordSet: W.set, layscore: W.layscore, log, onUpdate: scheduleRender,
    minScore: c.minScore, dictFor: s => wordsFor(s).bytes, wordScore: WORDS, fillCheckSecs: 60,
    onSolved: () => alertUser('Crossword filled!', 'A complete fill was found.'),
    onMoreFill: () => { if (engine && engine.moreFills) alertUser('Another fill found', `${engine.fillCount()} complete fills so far.`); },
    onFallback: fb => alertUser('Fallback fill found', `A fill with words scored ${fb.score}+ (${fb.weak.length} weak entries).`) });
  clues = {}; pzMeta = { title: '', author: '' }; shading = {}; letters = {}; pasted = null; shadeSig = ''; resetUndo();
  sessKey = keyOf(c); selected = null; sessSettings = getSettings();
  if (id) { session = { id, name }; $('sessname').value = name; }
  return engine;
}
const STAGES = ['layout', 'elite', 'full', 'fill'];
const STAGE_NAMES = { layout: 'Layout search', elite: 'Refine best families', full: 'Full fill attempt', fill: 'Black-square search' };
function stationState(name, text, active) {
  const stn = $('stn-' + name), on = $('st-' + name).checked;
  stn.dataset.state = active ? 'running' : !on ? 'off' : !text ? 'idle' : /^Skipped/.test(text) ? 'skipped' : /^Done/.test(text) ? 'done' : 'idle';
  $('s-' + name).textContent = text || (on ? 'Waiting' : 'Off');
}
let currentStage = null, stageEnd = 0;
// m3: number settings are checked before a run; a bad one is named next to its field
function checkSettings() {
  document.querySelectorAll('p.msg[data-kind=error]').forEach(m => { if (m.id.endsWith('-msg') && $(m.id.slice(0, -4)) && $(m.id.slice(0, -4)).type === 'number') m.remove(); });
  for (const el of document.querySelectorAll('input[type=number]')) {
    if (el.disabled) continue;
    const name = (el.labels && el.labels[0] ? el.labels[0].textContent : el.id).replace(/\s+/g, ' ').trim().replace(/:$/, '');
    if (el.value === '' || !el.checkValidity()) {
      const d = el.closest('dialog'); if (d && !d.open) { showScreen('generate', { focus: false }); openDialog(d.id, document.querySelector(`[data-dialog="${d.id}"]`)); }   // show the field where it lives
      notify(`${name}: ${el.value === '' ? 'enter a number' : el.validationMessage}`, 'error', el.id);
      el.setAttribute('aria-invalid', 'true'); el.focus(); return false;
    }
    el.removeAttribute('aria-invalid');
  }
  return true;
}
let saverTimer = null, tickerTimer = null;
async function run() {
  if (isBusy()) return;                                   // M7: a second click while a run starts or runs does nothing
  if (!checkSettings()) return;
  starting = true; ui();
  try { await run0(); }
  catch (e) { notify('The run stopped with an error: ' + e.message, 'error'); console.error(e); }
  finally {                                               // whatever happened, the run's timers and workers end with it
    clearTimeout(saverTimer); clearInterval(tickerTimer); if (pool) pool.stop(); pool = null;
    running = false; starting = false; currentStage = null; ui();
  }
}
async function run0() {
  const c = config();
  if (!c.groups.length) { notify('Add at least one theme family first.', 'error', 'run'); return; }
  if (!engine || keyOf(c) !== sessKey) {
    if (engine && hasWork()) { const old = session.name; await saveSession('settings changed'); startNewSession(); notify(`Settings changed, so this run starts a new session. “${old}” is saved with its grid, clues and shading.`, 'info'); log(`Grid, fill, word-quality or theme settings changed: “${old}” is saved and the run starts a new session.`); }
    if (!session.id) startNewSession();
    newEngine(c);
  }
  sessSettings = getSettings();
  await saveSession('run started');
  applyWordLists();
  const W = wordsFor(c.minScore);
  engine.wordSet = W.set; engine.layscore = W.layscore; engine.wordScore = WORDS;   // the word lists in use for this run
  { const k = await engine.rescore(); if (k) log(`Rescored ${k.toLocaleString()} layouts for the current word list.`); }
  // weak-word budget: words scoring from the floor up to (not including) the quality score, marked with '*' for the solvers
  const wk = weakBudget(c.minScore);
  pool = new Pool(c.workers, () => new Worker(workerURL), MODULES, { 'xw.txt': W.bytes, 'xwb.txt': wk.bytes, 'groups.txt': new TextEncoder().encode(groupsFileText(c.groups)) });
  engine.weakMax = wk.max; engine.weakFloor = wk.floor;
  engine.longMax = Math.max(0, Math.min(c.N, Math.round(+val('longmax') || 0)));
  engine.fillExtra = Math.max(0, Math.min(10, Math.round(+val('fill-xb') || 0)));
  engine.taMode = ['off', 'on', 'ab'].includes(val('fill-ta')) ? val('fill-ta') : 'off';
  engine.polishOn = !!val('st-polish'); userStopped = false;
  if (engine.longMax) log(`Longest fill word: ${engine.longMax} letters. Layouts that force a longer one are skipped, and longer fill slots count as failing.`);
  if (wk.max) log(`Weaker entries: up to ${wk.max} entries scored ${wk.floor}–${c.minScore - 1} allowed in the full fill attempt and black-square search (${wk.n.toLocaleString()} such words); the layout stages use strong words only.`);
  // the "room for crossing words / avoid one-square gaps" generator setting did not raise fill chances (user A/B export), so it is off;
  // the 45+/40+ fallback fill is replaced by the weaker-entries budget
  engine.genWeights = { GPW: 0, RMW: 0 }; engine.ab = false; engine.fallbackScores = [];
  // a run started when the session already has a fill searches for more fills (it used to stop at once); only the first fill of a
  // session ends a run by itself
  engine.beginRun(); engine.moreFills = !!engine.solution; engine.fillsAtStart = engine.fillCount();
  if (engine.moreFills) log(`This session already has ${engine.fillsAtStart} complete fill${engine.fillsAtStart === 1 ? '' : 's'}; this run looks for more (new fills are added to Results) until its time is up or you press Stop.`);
  engine.pool = pool; engine.stopFlag = false; running = true; starting = false; ui(); renderSessions(); announce('Run started.');
  if (pendingImport) {
    if (pendingImport.N !== c.N) log('The pasted layout does not match the grid size; it was skipped.');
    else { const L = await engine.importLayout(pendingImport.g, pendingImport.pattern, pendingImport.label || 'pasted', pendingImport.ents); selected = L.id; render(); }
    pendingImport = null;
  }
  log(`Run started: ${c.N}×${c.N}, at most ${c.TB} black squares (${c.minWhite}+ white), fill words scored ${c.minScore}+ (${W.words.length.toLocaleString()} words${WORDS !== WORDS_BASE ? ', extra word lists on' : ''}), ${c.workers} workers.`);
  const t0 = Date.now();
  // periodic saves, spaced out for big sessions: the next one waits at least 40× as long as the last save took (M9)
  const saveLoop = async () => { await saveSession(); saverTimer = setTimeout(saveLoop, Math.max(15000, 40 * lastSaveMs)); }; saverTimer = setTimeout(saveLoop, 15000);
  tickerTimer = setInterval(() => { $('status').innerHTML = statusText(); }, 1000);
  try {
    for (const s of STAGES) {
      if (engine.stopFlag) break;
      if (!val('st-' + s)) continue;
      const start = Date.now(); currentStage = s; stageT0[s] = Date.now() - engine.t0; delete stageT1[s];
      const mins = s === 'full' ? 0 : +val('min-' + s);
      stageEnd = mins ? start + mins * 60000 : 0;
      stationState(s, 'Running…', true); announce(`${STAGE_NAMES[s]} started.`);
      let r = null;
      if (s === 'layout') r = await engine.layoutStage({ minutes: mins, runSecs: layoutSecs(), stopAt: stopAt('layout') });
      if (s === 'elite') r = await engine.eliteStage({ minutes: mins, topK: +val('elite-k'), runSecs: layoutSecs(), stopAt: stopAt('elite') });
      if (s === 'full') r = await engine.fullAttempt({ topK: c.workers });   // one layout per worker
      if (s === 'fill') r = await engine.fillStage({ minutes: mins, restartSecs: fillSecs(), topK: +val('fill-k'), repair: val('st-repair'), flip: val('st-flip'), swap: val('st-swap'), relocate: val('st-relocate') });
      stageT1[s] = Date.now() - engine.t0;
      stationState(s, r && r.skipped ? `Skipped: ${r.skipped}.` : `Done in ${fmt((Date.now() - start) / 1000)}. ` + stageSummary(s), false);
    }
  } catch (e) { log('Error: ' + e.message); console.error(e); }
  if (!userStopped && engine.polishOn && engine.solution) {   // let the last fills finish improving (at most a couple of minutes each)
    $('status').textContent = 'Improving the complete fills…'; try { await engine.polishPending(); } catch (e) { }
  }
  clearTimeout(saverTimer); clearInterval(tickerTimer); if (pool) pool.stop(); pool = null; running = false; currentStage = null; announce('Run finished.');
  const newFills = engine.fillCount() - (engine.moreFills ? engine.fillsAtStart : 0);
  log(engine.moreFills ? `Run finished after ${fmt((Date.now() - t0) / 1000)}: ${newFills} new complete fill${newFills === 1 ? '' : 's'} (${engine.fillCount()} in all).` : engine.solution ? 'Finished: the crossword is filled.' : `Run finished after ${fmt((Date.now() - t0) / 1000)}.`);
  const wasMore = engine.moreFills; engine.moreFills = false;
  if (!engine.solution) alertUser('Crossword run finished', `Best: ${bestSummary(engine)}.`);
  else if (wasMore) alertUser('Crossword run finished', `${newFills} new complete fill${newFills === 1 ? '' : 's'} (${engine.fillCount()} in all).`);
  await saveSession('run ended'); render();
}
function resultText(b) {
  if (!b) return '–';
  if (b.wipe >= 999) return `${b.dead} dead, a slot has no word`;
  const base = `${b.dead} dead, ${b.wipe} failing`;
  return base + (b.fill === 'unsat' ? ' (no fill exists at this quality)' : b.fill === 'checking' ? ' (checking for a fill…)' : b.fill === 'unknown' ? ' (no fill found in time)' : '');
}
const fmt = s => s >= 60 ? `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s` : `${Math.round(s)}s`;
// best pattern reached while a stage ran (from the engine's event timeline)
const stageT0 = {};
function stageBest(s) {
  if (!engine || stageT0[s] === undefined) return '';
  const t0 = stageT0[s], t1 = stageT1[s] === undefined ? Infinity : stageT1[s];
  if (engine.solution && engine.solution.t >= t0 && engine.solution.t <= t1) return ` Best grid in this stage: layout #${engine.solution.layout}, completely filled.`;
  let b = null; for (const e of engine.events) if (e.t >= t0 && e.t <= t1 && (!b || e.wipe + 5 * e.dead < b.wipe + 5 * b.dead)) b = e;
  if (!b) return ' No black-square pattern reached in this stage.';
  let note = '';
  if (!b.dead && !b.wipe) { const L = engine.layouts.find(x => x.id === b.layout), cl = L ? L.patterns.filter(p => !p.dead && !p.wipe) : [];
    if (cl.length && cl.every(p => p.fill === 'unsat')) note = ', but it cannot be filled at this quality'; else if (cl.some(p => p.fill === 'checking')) note = ' (checking for a fill…)'; }
  return ` Best grid in this stage: layout #${b.layout}, ${b.wipe >= 999 ? `${b.dead} dead squares and a slot with no word` : `${b.dead} dead square${b.dead === 1 ? '' : 's'}, ${b.wipe} failing slot${b.wipe === 1 ? '' : 's'}`}${note}.`;
}
const stageT1 = {};
function stageSummary(s) {
  return stageSummary0(s) + stageBest(s);
}
function stageSummary0(s) {
  const st = engine.stats, best = engine.ranked()[0];
  const filledNow = engine.moreFills ? engine.fillCount() > engine.fillsAtStart : !!engine.solution;
  const clean = filledNow ? (engine.moreFills ? ' Found another complete fill.' : ' Found a complete fill.') : '';
  const extra = [st.freshRuns && `${st.freshRuns} fresh starts`, st.flipRuns && `${st.flipRuns} flipping repairs`, st.repairRuns && `${st.repairRuns} window repairs`, st.swapRuns && `${st.swapRuns} theme-word swaps`, st.relocRuns && `${st.relocRuns} theme-word moves (${st.relocKept || 0} kept)`, st.fillChecks && `${st.fillChecks} full fill checks`].filter(Boolean).join(', ');
  const skipped = [st.forcedLong && `${st.forcedLong} skipped for forcing a fill word over ${engine.longMax} letters`, st.forcedImpossible && `${st.forcedImpossible} with no valid black squares`, st.lineWords && `${st.lineWords} where no words fit the possible runs`].filter(Boolean).join(', ');
  if (s === 'layout' || s === 'elite') return `${st.layoutRuns} generator runs, ${st.passing} layouts kept, ${st.withStart} with a starting pattern${skipped ? ' (' + skipped + ')' : ''}.` + clean;
  if (s === 'full') return best && best.best ? `Best: ${resultText(best.best)}.` : 'No pattern found yet.';
  return engine.solution ? 'Filled!' : best && best.best ? `Best: ${resultText(best.best)}${extra ? '; ' + extra : ''}.` : '';
}
function statusText() {
  if (!engine) return 'Ready';
  const busy = pool ? pool.busy : 0, n = pool ? pool.n : +val('workers');
  const b = engine.solution ? '<b>Filled!</b>' : `best <b>${esc(bestSummary(engine))}</b>`;
  const left = running && stageEnd ? ` · ${fmt(Math.max(0, (stageEnd - Date.now()) / 1000))} left in stage` : '';
  return `${running ? `Running <b>${currentStage || ''}</b> · ${busy}/${n} workers busy${left} · ` : ''}${engine.layouts.length} layouts · ${b}`;
}
function ui() {
  if ($('sessname-show')) $('sessname-show').textContent = session.name || '–';
  if ($('sum-own')) $('sum-own').textContent = pendingImport ? 'Your pasted grid, used at the next run' : engine && engine.focus ? `Your layout #${engine.focus}, tried first` : 'Theme words placed from scratch';
  $('run').disabled = isBusy() || !MODULES; $('stop').disabled = !running; $('xwextra').disabled = isBusy(); $('wlfile').disabled = isBusy(); $('newsess').disabled = isBusy();
  $('copysol').disabled = !(engine && engine.solution);
}

// ---------------------------------------------------------------- render
let renderTimer = null;
function scheduleRender() { if (!renderTimer) renderTimer = setTimeout(() => { renderTimer = null; render(); }, 400); }
function render() {
  $('status').innerHTML = statusText(); ui();
  if (!engine) { $('rows').innerHTML = ROWS_EMPTY; $('rows-note').textContent = ''; renderPuzzle(); return; }
  const ranked = engine.ranked();
  if (running && currentStage) $('s-' + currentStage).textContent = 'Running… ' + stageSummary(currentStage);
  // complete fills first, one row per fill, best ranking score first; then layouts without a fill
  const tail = L => `<td>${L.probe ? (L.probe.cost >= 999 ? 'no start' : L.probe.cost) : '–'}</td><td>${L.score.toFixed(1)}</td><td>${L.feat ? Math.round(L.feat.density * 100) : '–'}%</td></tr>`;
  const fills = engine.rankedFills(), fsel = x => selected === x.L.id && selFill && selFill.id === x.L.id && selFill.k === x.k;
  const fillRows = fills.slice(0, 20).map(x => {
    const n = engine.fillsOf(x.L.id).length, q = x.q, on = fsel(x);
    const best = `<strong>Completely filled</strong>${n > 1 ? ` (fill ${x.k + 1} of ${n})` : ''}: average of the 10 weakest fill words ${q.worst10.toFixed(1)}, ${q.whitePct.toFixed(1)}% white → ranking score ${q.rank.toFixed(1)}${x.fill.polished ? ' (weakest words improved)' : ''}`;
    return `<tr data-id="${esc(x.L.id)}" data-fill="${esc(x.k)}" tabindex="0" aria-selected="${on}"${on ? ' class="sel"' : ''}><td>${esc(x.L.id)}</td><td>${esc(x.L.family)}</td><td>${best}</td>` + tail(x.L);
  }).join('');
  const focusRow = (() => { const a = document.activeElement; return a && a.closest && $('rows').contains(a) && a.closest('tr[data-id]') ? [a.closest('tr').dataset.id, a.closest('tr').dataset.fill] : null; })();
  $('rows').innerHTML = fillRows + ranked.filter(L => !engine.fillsOf(L.id).length).slice(0, 20).map(L => {
    const best = L.best ? resultText(L.best) + (L.swap ? ` · swapped ${L.swap}` : '') : '–', on = selected === L.id && !selFill;
    const sol = (engine.focus === L.id ? ' (your layout, run first)' : '');
    return `<tr data-id="${esc(L.id)}" tabindex="0" aria-selected="${on}"${on ? ' class="sel"' : ''}><td>${esc(L.id)}</td><td>${esc(L.family)}</td><td>${best}${sol}</td>` + tail(L);
  }).join('');
  { const nf = engine.rankedFills().length, rest = ranked.filter(L => !engine.fillsOf(L.id).length).length;
    $('rows-note').textContent = !engine.layouts.length ? '' : `${nf ? `${nf} complete fill${nf === 1 ? '' : 's'}, then ` : ''}${rest > 20 ? `the 20 best of ${rest.toLocaleString()} layouts without a fill` : `${rest} layout${rest === 1 ? '' : 's'} without a fill`}.`;
    if (!engine.layouts.length) $('rows').innerHTML = ROWS_EMPTY; }
  labelCells($('rows'));
  if (focusRow) { const t = [...$('rows').querySelectorAll('tr[data-id]')].find(tr => tr.dataset.id === focusRow[0] && (tr.dataset.fill || '') === (focusRow[1] || '')); if (t) t.focus({ preventScroll: true }); }
  drawGrid(currentLayout()); renderFallback(); renderPuzzle(); drawChart();
}
// stacked tables on phones show each cell's column name (data-l)
function labelCells(tbody) { const th = [...tbody.closest('table').querySelectorAll('thead th')].map(t => t.textContent.trim()); for (const tr of tbody.rows) [...tr.cells].forEach((td, i) => { if (th[i] && td.colSpan === 1) td.dataset.l = th[i]; }); }
const ROWS_EMPTY = '<tr><td class="empty" colspan="6">No layouts yet. Start a run on Generate: layouts appear here as they are found.</td></tr>';
const currentLayout = () => { if (!engine) return null; const top = engine.rankedFills()[0];
  return (selected && engine.layouts.find(x => x.id === selected)) || (top && top.L) || engine.ranked()[0]; };
// the complete fill shown for layout L: the one picked in the table, else its best-ranked fill (null if L has none)
function fillFor(L) {
  const fills = engine.fillsOf(L.id); if (!fills.length) return null;
  if (selFill && selFill.id === L.id && selected === L.id && fills[selFill.k]) return fills[selFill.k];
  const top = engine.rankedFills().find(x => x.L.id === L.id); return top ? top.fill : fills[0];
}

// ---------------------------------------------------------------- grid view: what is shown, cursor, slot details
let view = 'best';          // 'best' (pattern or filled grid) or 'fallback'
let cursor = [0, 0], shown = null;    // shown: {N, cells[r][c] = {black, ch, kind}, wipes, weak, L}
const byLen = new Map();    // word lists by length, for slot details
function wordsOfLen(n) {
  if (!engine) return [];
  if (!byLen.has(engine.wordSet) ) byLen.clear(), byLen.set(engine.wordSet, new Map());
  const m = byLen.get(engine.wordSet); if (!m.has(n)) m.set(n, [...engine.wordSet, ...engine.themeSet].filter(w => w.length === n));
  return m.get(n);
}
function slotAt(cells, N, r, c, d) {   // the run through (r,c) in direction d: {r0,c0,len,pat}
  if (cells[r][c].black) return null;
  let a = d ? r : c; while (a > 0 && !(d ? cells[a - 1][c] : cells[r][a - 1]).black) a--;
  let pat = '', k = a; while (k < N && !(d ? cells[k][c] : cells[r][k]).black) { const x = d ? cells[k][c] : cells[r][k]; pat += x.ch ? x.ch.toLowerCase() : '?'; k++; }
  return { r0: d ? a : r, c0: d ? c : a, len: k - a, pat, d };
}
const fitCount = pat => { if (pat.length < 3) return 0; const ws = wordsOfLen(pat.length); let n = 0; for (const w of ws) { let ok = true; for (let i = 0; i < pat.length; i++) if (pat[i] !== '?' && pat[i] !== w[i]) { ok = false; break; } if (ok) n++; } return n; };
const deadCache = new Map();
function deadCells(cells, N, key) {   // white squares where no across word and down word agree on a letter
  if (deadCache.has(key)) return deadCache.get(key);
  const lettersFor = new Map(), out = new Set();
  const slotLetters = sl => { const k = sl.d + ':' + sl.r0 + ':' + sl.c0; if (lettersFor.has(k)) return lettersFor.get(k);
    const sets = Array.from({ length: sl.len }, () => new Set());
    if (sl.len >= 3) for (const w of wordsOfLen(sl.len)) { let ok = true; for (let i = 0; i < sl.len; i++) if (sl.pat[i] !== '?' && sl.pat[i] !== w[i]) { ok = false; break; } if (ok) for (let i = 0; i < sl.len; i++) sets[i].add(w[i]); }
    lettersFor.set(k, sets); return sets; };
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const x = cells[r][c]; if (x.black || x.ch) continue;
    const A = slotAt(cells, N, r, c, 0), D = slotAt(cells, N, r, c, 1);
    if (!A || !D || A.len < 3 || D.len < 3) { out.add(r * N + c); continue; }
    const sa = slotLetters(A)[c - A.c0], sd = slotLetters(D)[r - D.r0];
    let any = false; for (const ch of sa) if (sd.has(ch)) { any = true; break; }
    if (!any) out.add(r * N + c);
  }
  if (deadCache.size > 50) deadCache.clear(); deadCache.set(key, out); return out;
}
function viewCells(L) {   // build what the grid shows for layout L
  const N = engine.N, fill = fillFor(L), solved = !!fill;
  const fb = view === 'fallback' && engine.fallbacks.length ? engine.fallbacks[0] : null;
  const useFb = fb && fb.layout === L.id;
  const P = solved ? fill.grid : useFb ? fb.grid : (L.best ? L.best.pattern : null);
  const rows = P ? P.trim().split('\n').map(r => r.trim().split(/\s+/)) : null;
  const cells = [];
  for (let r = 0; r < N; r++) { cells.push([]); for (let c = 0; c < N; c++) {
    const t = L.g[r][c], p = rows ? rows[r][c] : null;
    if (p === '.' || p === '#') { cells[r].push({ black: true }); continue; }
    const filled = (solved || useFb) && p && /^[A-Za-z]$/.test(p);
    cells[r].push({ black: false, ch: filled ? p.toUpperCase() : t ? t.toUpperCase() : (filled ? p.toUpperCase() : (p && /^[A-Z]$/.test(p) ? p : '')), kind: t && engine.themeSet.size && isThemeCell(L, r, c) ? 't' : (t ? 'lk' : '') });
  } }
  const wipes = (!solved && !useFb && L.best && L.best.wipes) ? L.best.wipes : [];
  const weak = new Set(); const wl = useFb ? fb.weak : (solved && fill.weak ? fill.weak : []); if (wl.length) for (const e of wl) for (let i = 0; i < e.w.length; i++) weak.add(e.d ? (e.r + i) * N + e.c : e.r * N + e.c + i);
  const dead = (!solved && !useFb && L.best && L.best.dead > 0) ? deadCells(cells, N, L.id + '|' + L.best.pattern) : new Set();
  return { N, cells, wipes, weak, dead, L, solved, fb: useFb ? fb : null };
}
function isThemeCell(L, r, c) { return L.ents.some(e => engine.themeSet.has(e.w) && (e.d ? (c === e.c && r >= e.r && r < e.r + e.w.length) : (r === e.r && c >= e.c && c < e.c + e.w.length))); }
function drawGrid(L) {
  const N = engine ? engine.N : +val('size'), el = $('grid');
  el.style.gridTemplateColumns = `repeat(${N},minmax(0,1fr))`; el.style.setProperty('--w', N);
  if (editing) { drawEdit(); return; }
  if (!L) { shown = null; el.innerHTML = Array(N * N).fill('<div></div>').join(''); el.setAttribute('aria-label', 'Empty grid'); return; }
  shown = viewCells(L);
  const bad = new Set(); for (const [r, c, d, len] of shown.wipes) for (let i = 0; i < len; i++) bad.add(d ? (r + i) * N + c : r * N + c + i);
  let h = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const x = shown.cells[r][c], k = r * N + c, cur = cursor[0] === r && cursor[1] === c && document.activeElement === el ? ' cur' : '';
    if (x.black) { h += `<div class="b${cur}" data-k="${k}"></div>`; continue; }
    const cls = [x.kind, bad.has(k) ? 'x' : '', shown.dead.has(k) ? 'dead' : '', shown.weak.has(k) ? 'weak' : ''].filter(Boolean).join(' ') + cur;
    h += `<div data-k="${k}"${cls.trim() ? ` class="${cls.trim()}"` : ''}>${esc(x.ch || '')}</div>`;
  }
  el.innerHTML = h;
  const solved = shown.solved, fbv = shown.fb;
  const sf = solved ? fillFor(L) : null, nw = sf && sf.weak ? sf.weak.length : 0;
  const res = solved ? 'Filled crossword' + (nw ? ` (${nw} weaker entr${nw === 1 ? 'y' : 'ies'}, underlined)` : '') : fbv ? `Fallback fill at ${fbv.score}+ (${fbv.weak.length} entries below ${engine.minScore}, underlined)` : L.best ? resultText(L.best) + (L.best.dead ? ` (dead squares shown in red)` : '') : (L.probe && L.probe.cost >= 999 ? 'Layout only (no starting pattern found)' : 'Layout only (no pattern yet)');
  const wc = shown.cells.flat().filter(x => !x.black).length, white = (L.best || solved || fbv) ? ` · ${wc} white (${(100 * wc / (N * N)).toFixed(1)}%)` : '';
  $('gridcap').innerHTML = `${esc(res)}<small>Layout #${L.id} · ${esc(L.family)} · ${L.placed ? L.placed.length : ''} theme words${white}</small>`;
  el.setAttribute('aria-label', `${N} by ${N} grid, layout ${L.id}: ${res}`);
}
function cellInfo() {
  const box = $('cellinfo'), [r, c] = cursor;
  const S = editing ? editView() : shown; if (!S) { box.textContent = ''; return; }
  const x = S.cells[r][c], where = `Row ${r + 1}, column ${c + 1}`;
  if (x.black) { box.innerHTML = `<b>${where}</b>: black square.`; return; }
  const parts = [];
  for (const d of [0, 1]) {
    const sl = slotAt(S.cells, S.N, r, c, d); if (!sl) continue;
    const name = d ? 'Down' : 'Across', show = sl.pat.toUpperCase().replace(/\?/g, '_');
    if (sl.len < 3) { parts.push(`${name}: ${sl.len === 1 ? 'no word (the letter is not crossed this way)' : 'only 2 squares (too short)'}`); continue; }
    const hit = S.wipes && S.wipes.find(([a, b, dd, len]) => dd === d && (d ? (b === c && r >= a && r < a + len) : (a === r && c >= b && c < b + len)));
    const failing = !!hit, tooLong = !!(hit && hit[4]);
    const n = sl.pat.includes('?') ? fitCount(sl.pat) : null;
    parts.push(`${name} <b>${esc(show)}</b>${n === null ? '' : `: ${n.toLocaleString()} word${n === 1 ? '' : 's'} fit`}${tooLong ? ` (failing slot: longer than ${engine.longMax} letters, too long to fill)` : failing ? ' (failing slot: no fill works with its crossings)' : ''}`);
  }
  const dead = S.dead && S.dead.has(r * S.N + c) ? ' Dead square: no across word and down word agree on a letter here.' : '';
  box.innerHTML = `<b>${where}</b>: ${parts.join(' · ')}.${dead}`;
}
$('grid').addEventListener('mousemove', e => { const d = e.target.closest('[data-k]'); if (!d) return; $('cellinfo').setAttribute('aria-live', 'off'); const k = +d.dataset.k, N = engine ? engine.N : 0; if (!N) return; const nc = [Math.floor(k / N), k % N]; if (nc[0] !== cursor[0] || nc[1] !== cursor[1]) { cursor = nc; cellInfo(); } });
$('grid').addEventListener('focus', () => { drawGrid(currentLayout()); cellInfo(); });
$('grid').addEventListener('blur', () => { if (!editing) drawGrid(currentLayout()); });
$('grid').addEventListener('click', e => {
  const d = e.target.closest('[data-k]'); if (!d || !engine) return; const k = +d.dataset.k; cursor = [Math.floor(k / engine.N), k % engine.N];
  if (editing) editClick(); else { $('grid').focus(); drawGrid(currentLayout()); } cellInfo();
});
$('grid').addEventListener('keydown', e => { $('cellinfo').setAttribute('aria-live', 'polite');
  if (!engine) return; const N = engine.N, mv = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
  if (editing && editKey(e)) { e.preventDefault(); return; }
  if (mv) { e.preventDefault(); cursor = [Math.max(0, Math.min(N - 1, cursor[0] + mv[0])), Math.max(0, Math.min(N - 1, cursor[1] + mv[1]))]; editing ? drawEdit() : drawGrid(currentLayout()); cellInfo(); }
});

// ---------------------------------------------------------------- fallback fill panel
function renderFallback() {
  const box = $('fallbackbox');
  if (!engine || engine.solution || !engine.fallbacks.length) { box.hidden = true; if (view === 'fallback') view = 'best'; return; }
  const fb = engine.fallbacks[0]; box.hidden = false;
  const list = fb.weak.slice(0, 40).map(w => `${w.w.toUpperCase()} (${w.score})`).join(', ');
  box.innerHTML = `<b>No fill at ${engine.minScore}+ yet.</b> A fallback fill with words scored ${fb.score}+ exists on layout #${fb.layout}, with ${fb.weak.length} entries below ${engine.minScore}: ${esc(list)}${fb.weak.length > 40 ? ', …' : ''}.
    <div class="runbar"><button class="sm" id="fbshow" aria-pressed="${view === 'fallback'}">${view === 'fallback' ? 'Show the best pattern' : 'Show the fallback fill'}</button><button class="sm" id="fbedit">Edit from the fallback fill</button></div>`;
  $('fbshow').onclick = () => { view = view === 'fallback' ? 'best' : 'fallback'; if (view === 'fallback') selected = fb.layout; render(); };
  $('fbedit').onclick = () => { view = 'fallback'; selected = fb.layout; startEdit(); };
}

// ---------------------------------------------------------------- alerts (browser notification, sound)
function beep() {
  try { const A = new (window.AudioContext || window.webkitAudioContext)(); const t = A.currentTime;
    [[660, 0], [880, 0.18]].forEach(([f, d]) => { const o = A.createOscillator(), g = A.createGain(); o.frequency.value = f; o.type = 'sine'; g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.25, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.16); o.connect(g).connect(A.destination); o.start(t + d); o.stop(t + d + 0.2); });
    setTimeout(() => A.close(), 800); } catch (e) {}
}
function alertUser(title, body) {
  announce(`${title}: ${body}`);
  document.title = (title.startsWith('Crossword filled') ? '✓ ' : '• ') + 'Crossword generator';
  if (val('al-sound')) beep();
  if (val('al-notify') && 'Notification' in window && Notification.permission === 'granted') { try { new Notification(title, { body }); } catch (e) {} }
}
window.addEventListener('focus', () => { document.title = 'Crossword generator'; });
$('al-notify').addEventListener('change', async () => {
  if (!$('al-notify').checked) return;
  if (!('Notification' in window)) { $('al-notify').checked = false; saveSettings(); log('This browser page cannot show notifications; use the sound instead.'); return; }
  let p = Notification.permission;
  if (p === 'default') { try { p = await Notification.requestPermission(); } catch (e) { p = 'denied'; } }
  if (p !== 'granted') { $('al-notify').checked = false; saveSettings(); log('Notifications are blocked for this page (the browser or the page that hosts it did not allow them). The sound still works.'); }
});
$('al-test').addEventListener('click', () => { const s = val('al-sound'), n = val('al-notify'); if (!s && !n) { beep(); log('Played the sound (tick a box to get alerts during runs).'); return; } alertUser('Test alert', 'Alerts are working.'); log('Sent a test alert.'); setTimeout(() => { document.title = 'Crossword generator'; }, 3000); });

// ---------------------------------------------------------------- presets
// Timing from the user's exports (2026-12-22/23): layout search finds most of its best layouts in the first 5-10 minutes, then near
// misses trickle in; refine turns the best families into many near misses within a few minutes (the 13:21 fill came from a refined
// layout); every complete fill came from the full attempt and the black-square search, at a steady rate once good layouts exist
// (13:21: 10 fills in 20 minutes; first fills at 11 and 15 minutes). So the black-square search gets most of the time.
const PRESETS = {
  quick: { label: 'Quick check (5 min)', 'min-layout': 1.5, 'min-elite': 0.5, 'min-fill': 3 },
  balanced: { label: 'Balanced (30 min)', 'min-layout': 6, 'min-elite': 4, 'min-fill': 20 },
  long: { label: 'Long (2 hours)', 'min-layout': 15, 'min-elite': 10, 'min-fill': 95 },
  overnight: { label: 'Overnight (8 hours)', 'min-layout': 45, 'min-elite': 30, 'min-fill': 405 },
};
document.querySelector('.presets').addEventListener('click', e => {
  const b = e.target.closest('[data-preset]'); if (!b) return; const P = PRESETS[b.dataset.preset];
  for (const [k, v] of Object.entries(P)) if (k !== 'label') setVal(k, v);
  for (const st of ['st-layout', 'st-elite', 'st-full', 'st-fill', 'stop-layout', 'stop-elite']) setVal(st, true);
  setVal('layout-run', 'auto'); setVal('fill-run', 'auto'); saveSettings(); drawTrack(); autoLabels(); if (typeof stationSummaries === 'function') stationSummaries();
  $('presetinfo').textContent = `${P.label}: layout search ${P['min-layout']} min, refine ${P['min-elite']} min, full fill attempt, black-square search ${P['min-fill']} min; all stages on, Auto restart lengths, stop at a complete fill.`;
  log(`Preset: ${P.label}.`);
});

// ---------------------------------------------------------------- progress chart
function drawChart() {
  const svg = $('chart'); if (!engine) { svg.innerHTML = ''; $('chartinfo').textContent = ''; return; }
  const tl = engine.timeline || [], W = 600, H = 160, pad = { l: 34, r: 8, t: 10, b: 22 };
  const now = (Date.now() - engine.t0) / 1000, T = Math.max(60, now, ...tl.map(p => p.t / 1000));
  const vals = tl.map(p => Math.min(p.cost, 60)), Y = Math.max(5, ...vals);
  const x = t => pad.l + (W - pad.l - pad.r) * t / T, y = v => pad.t + (H - pad.t - pad.b) * (1 - v / Y);
  let d = ''; tl.forEach((p, i) => { const v = Math.min(p.cost, 60); d += i ? `H${x(p.t / 1000).toFixed(1)}V${y(v).toFixed(1)}` : `M${x(p.t / 1000).toFixed(1)} ${y(v).toFixed(1)}`; });
  if (tl.length) d += `H${x(now).toFixed(1)}`;
  const ticks = [0, Math.round(Y / 2), Math.round(Y)];
  svg.innerHTML = `<g class="ax">${ticks.map(v => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" fill="var(--mute)" font-size="12">${v}</text>`).join('')}
    <text x="${pad.l}" y="${H - 4}" fill="var(--mute)" font-size="12">0</text><text x="${W - pad.r}" y="${H - 4}" text-anchor="end" fill="var(--mute)" font-size="12">${fmt(T)}</text></g>
    ${d ? `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="2.5"/>` : ''}`;
  const st = engine.stats, rate = st.probed ? Math.round(100 * st.withStart / st.probed) : 0, last = tl[tl.length - 1];
  const txt = last ? `Best cost ${last.cost >= 999 ? '(a slot has no word)' : last.cost} (failing slots + 5 × dead squares; lower is better), reached at ${fmt(last.t / 1000)}. ${st.withStart} of ${st.probed} probes found a starting pattern (${rate}%).${engine.solution ? ' Filled at ' + fmt((engine.solution.t || 0) / 1000) + '.' : ''}`
    : 'The best result over time appears here once a run finds a pattern.';
  $('chartinfo').textContent = txt; svg.setAttribute('aria-label', 'Best result over time. ' + txt);
}
setInterval(() => { if (running) drawChart(); }, 5000);

// ---------------------------------------------------------------- hand editing
// draft: {N, ents:[{w,r,c,d}] theme words, black:Set(k), locked:Map(k -> letter), sel: index into ents or -1}
let editing = null;
function startEdit() {
  const L = currentLayout(); if (!engine || !L) { log('Nothing to edit yet: run a stage or paste a layout first.'); return; }
  if (running) { log('Stop the run before editing.'); return; }
  const S = viewCells(L), N = engine.N, black = new Set(), locked = new Map();
  const ents = L.ents.filter(e => engine.themeSet.has(e.w)).map(e => ({ ...e }));
  const themeK = new Set(); for (const e of ents) for (let i = 0; i < e.w.length; i++) themeK.add(e.d ? (e.r + i) * N + e.c : e.r * N + e.c + i);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const x = S.cells[r][c], k = r * N + c; if (x.black) black.add(k); else if (L.g[r][c] && !themeK.has(k)) locked.set(k, L.g[r][c]); }
  editing = { N, ents, black, locked, sel: -1, from: L.id };
  $('editbox').hidden = false; $('editbtn').setAttribute('aria-pressed', 'true'); $('editbtn').textContent = 'Stop editing'; $('grid').classList.add('editing');
  $('editmsg').textContent = `Editing layout #${L.id}${S.solved || S.fb ? ' (fill letters are not kept: lock the ones you want)' : ''}.`;
  drawEdit(); $('grid').focus(); cellInfo();
}
function stopEdit() { editing = null; $('editbox').hidden = true; $('editbtn').setAttribute('aria-pressed', 'false'); $('editbtn').textContent = 'Edit grid'; $('grid').classList.remove('editing'); render(); cellInfo(); }
$('editbtn').addEventListener('click', () => editing ? stopEdit() : startEdit());
$('editcancel').addEventListener('click', stopEdit);
function themeLetters(ents, N) {   // k -> letter for theme words, or null on a clash
  const m = new Map();
  for (const e of ents) for (let i = 0; i < e.w.length; i++) {
    const r = e.r + e.d * i, c = e.c + (1 - e.d) * i; if (r < 0 || c < 0 || r >= N || c >= N) return null;
    const k = r * N + c; if (m.has(k) && m.get(k) !== e.w[i]) return null; m.set(k, e.w[i]);
  }
  return m;
}
function editView() {
  const E = editing, N = E.N, T = themeLetters(E.ents, N) || new Map(), cells = [];
  for (let r = 0; r < N; r++) { cells.push([]); for (let c = 0; c < N; c++) { const k = r * N + c;
    if (T.has(k)) cells[r].push({ black: false, ch: T.get(k).toUpperCase(), kind: 't' });
    else if (E.black.has(k)) cells[r].push({ black: true });
    else cells[r].push({ black: false, ch: E.locked.has(k) ? E.locked.get(k).toUpperCase() : '', kind: E.locked.has(k) ? 'lk' : '' }); } }
  return { N, cells, wipes: [], dead: new Set(), weak: new Set() };
}
function drawEdit() {
  const E = editing, N = E.N, V = editView(), el = $('grid'), selK = new Set();
  if (E.sel >= 0) { const e = E.ents[E.sel]; for (let i = 0; i < e.w.length; i++) selK.add(e.d ? (e.r + i) * N + e.c : e.r * N + e.c + i); }
  let h = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const x = V.cells[r][c], k = r * N + c, cur = cursor[0] === r && cursor[1] === c ? ' cur' : '';
    if (x.black) { h += `<div class="b${cur}" data-k="${k}"></div>`; continue; }
    const cls = [x.kind, selK.has(k) ? 'sw' : ''].filter(Boolean).join(' ') + cur;
    h += `<div data-k="${k}"${cls.trim() ? ` class="${cls.trim()}"` : ''}>${x.ch || ''}</div>`;
  }
  el.innerHTML = h;
  const blacks = E.black.size, white = N * N - blacks;
  $('gridcap').innerHTML = `Editing<small>${E.ents.length} theme words · ${blacks} black squares · ${white} white (${(100 * white / (N * N)).toFixed(1)}%) · ${E.locked.size} locked letters</small>`;
  el.setAttribute('aria-label', `${N} by ${N} grid, editing`);
  const e = E.sel >= 0 ? E.ents[E.sel] : null;
  $('selword').textContent = e ? `Selected: ${e.w.toUpperCase()} (${e.d ? 'down' : 'across'}, row ${e.r + 1}, column ${e.c + 1})` : 'No theme word selected.';
  const fam = e ? engine.groups.filter(g => g.words.includes(e.w)).flatMap(g => g.words).filter(w => w !== e.w && !E.ents.some(x => x.w === w)) : [];
  $('swapsel').innerHTML = '<option value="">–</option>' + [...new Set(fam)].sort().map(w => `<option value="${esc(w)}">${esc(w.toUpperCase())}</option>`).join('');
  $('swapsel').disabled = !e; for (const b of document.querySelectorAll('[data-mv],#rotword')) b.disabled = !e;
}
function editTry(ents, msg) {   // apply a theme-word change if letters still agree and nothing leaves the grid
  const T = themeLetters(ents, editing.N); if (!T) { $('editmsg').textContent = 'That would clash with another theme word or leave the grid.'; return false; }
  for (const k of T.keys()) { editing.black.delete(k); editing.locked.delete(k); }
  editing.ents = ents; $('editmsg').textContent = msg; drawEdit(); cellInfo(); return true;
}
function moveSel(dr, dc) { const E = editing; if (E.sel < 0) return; const ents = E.ents.map((e, i) => i === E.sel ? { ...e, r: e.r + dr, c: e.c + dc } : e); const e = ents[E.sel]; editTry(ents, `Moved ${e.w.toUpperCase()} to row ${e.r + 1}, column ${e.c + 1}.`); }
document.querySelectorAll('[data-mv]').forEach(b => b.addEventListener('click', () => { const [dr, dc] = b.dataset.mv.split(',').map(Number); moveSel(dr, dc); }));
$('rotword').addEventListener('click', () => { const E = editing; if (E.sel < 0) return; const ents = E.ents.map((e, i) => i === E.sel ? { ...e, d: 1 - e.d } : e); editTry(ents, `Turned ${ents[E.sel].w.toUpperCase()} to ${ents[E.sel].d ? 'down' : 'across'}.`); });
$('swapsel').addEventListener('change', () => { const E = editing, w = $('swapsel').value; if (!w || E.sel < 0) return; const old = E.ents[E.sel].w; const ents = E.ents.map((e, i) => i === E.sel ? { ...e, w } : e); if (!editTry(ents, `Swapped ${old.toUpperCase()} for ${w.toUpperCase()}.`)) $('swapsel').value = ''; });
function editClick() {
  const E = editing, N = E.N, [r, c] = cursor, k = r * N + c;
  const hits = E.ents.map((e, i) => [e, i]).filter(([e]) => e.d ? (c === e.c && r >= e.r && r < e.r + e.w.length) : (r === e.r && c >= e.c && c < e.c + e.w.length)).map(([, i]) => i);
  if (hits.length) { const at = hits.indexOf(E.sel); E.sel = hits[(at + 1) % hits.length]; } else E.sel = -1;
  $('grid').focus(); drawEdit();
}
function editKey(e) {
  const E = editing, N = E.N, [r, c] = cursor, k = r * N + c, T = themeLetters(E.ents, N) || new Map();
  const mv = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
  if (mv && e.altKey) { moveSel(mv[0], mv[1]); return true; }
  if (e.key === 'Escape') { E.sel = -1; drawEdit(); return true; }
  if (e.key === 'Enter') { editClick(); return true; }
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (T.has(k)) { if (e.key === ' ' || e.key === '.' || /^[a-z]$/i.test(e.key) || e.key === 'Backspace' || e.key === 'Delete') { $('editmsg').textContent = 'That square belongs to a theme word: select the word to move or swap it.'; return true; } return false; }
  if (e.key === ' ' || e.key === '.' || e.key === '#') { if (E.black.has(k)) E.black.delete(k); else { E.black.add(k); E.locked.delete(k); } drawEdit(); cellInfo(); return true; }
  if (/^[a-z]$/i.test(e.key)) { E.black.delete(k); E.locked.set(k, e.key.toLowerCase()); cursor = [r, Math.min(N - 1, c + 1)]; drawEdit(); cellInfo(); return true; }
  if (e.key === 'Backspace' || e.key === 'Delete') { E.black.delete(k); E.locked.delete(k); drawEdit(); cellInfo(); return true; }
  return false;
}
$('editrun').addEventListener('click', () => {
  const E = editing, N = E.N, T = themeLetters(E.ents, N);
  if (!T) { $('editmsg').textContent = 'Two theme words clash: fix that first.'; return; }
  const g = Array.from({ length: N }, () => Array(N).fill(null));
  for (const [k, ch] of T) g[Math.floor(k / N)][k % N] = ch;
  const themeOnly = g.map(r => r.slice());
  for (const [k, ch] of E.locked) g[Math.floor(k / N)][k % N] = ch;
  const words = new Set(E.ents.map(e => e.w)), bad = runsOf(themeOnly, N).filter(x => !words.has(x.w) && !engine.wordSet.has(x.w)).map(x => x.w.toUpperCase());
  const missing = missingFamilies(engine.groups, [...words]).map(f => f.words[0].toUpperCase());
  const pattern = Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) => { const k = r * N + c; return E.black.has(k) ? '.' : (g[r][c] ? g[r][c].toUpperCase() : '_'); }).join(' ')).join('\n') + '\n';
  pendingImport = { N, g, pattern: E.black.size ? pattern : null, ents: E.ents.map(e => ({ ...e })), label: 'edited' };
  setVal('st-layout', false); drawTrack(); saveSettings();
  const warn = [bad.length && `letters next to each other spell non-words: ${bad.join(', ')}`, missing.length && `required families without a word: ${missing.join(', ')}`].filter(Boolean);
  log(`Edited grid ready: ${E.ents.length} theme words, ${E.black.size} black squares, ${E.locked.size} locked letters. Press Run selected stages (layout search is turned off).` + (warn.length ? ' Warning: ' + warn.join('; ') + '.' : ''));
  $('layoutinfo').textContent = 'The edited grid will be used for the next run.';
  stopEdit();
});

// ---------------------------------------------------------------- finished puzzle: clues and exports
let clues = {}, pzMeta = { title: '', author: '' }, shading = {}, shadeSig = '', pasted = null, letters = {};   // letters: { 'L<id>' | 'fb' | 'P': { 'r,c': 'X' } } hand-typed letters   // pasted: rows of letters / '#' (a filled grid the person pasted)   // shading: { 'L<id>' or 'fb': { 'r,c': [texture, colour] } }
// the complete fill the puzzle section uses: the fill shown in the grid (a picked fill row, or a filled layout's best-ranked fill),
// else the best-ranked fill overall; null if nothing has filled
function puzzleFill() {
  if (!engine) return null;
  const L = currentLayout(), f = L && fillFor(L);
  if (f) return { fill: f, L };
  const top = engine.rankedFills()[0]; return top ? { fill: top.fill, L: top.L } : null;
}
function finishedGrid() {   // the filled grid shown in the puzzle section: a pasted grid, else the selected fill, else the fallback fill
  if (pasted) return withLetters({ kind: 'pasted', g: pasted.map(row => row.map(x => x === '#' ? null : x)) });
  if (!engine) return null;
  const pf = puzzleFill();
  const src = pf ? { grid: pf.fill.grid, kind: 'fill', fill: pf.fill, L: pf.L } : (engine.fallbacks.length ? { grid: engine.fallbacks[0].grid, kind: 'fallback', fb: engine.fallbacks[0] } : null);
  if (!src) return null;
  const L = src.L || engine.layouts.find(x => x.id === src.fb.layout);
  const rows = src.grid.trim().split('\n').map(r => r.trim().split(/\s+/));
  // letters from the fill itself (a fill may change a theme entry to a family alternate); unfilled squares fall back to the layout
  const g = rows.map((row, r) => row.map((t, c) => t === '.' || t === '#' ? null : (/^[A-Za-z]$/.test(t) ? t : (L && L.g[r][c]) || t).toUpperCase()));
  return withLetters(Object.assign(src, { g }));
}
// letters typed into the shading grid replace the fill's letters (kept per grid, like shading)
function withLetters(F) {
  const m = letters[shadeKey(F)]; F.edited = 0;
  if (m) for (const [id, ch] of Object.entries(m)) { const [r, c] = id.split(',').map(Number); if (F.g[r] && F.g[r][c]) { if (F.g[r][c] !== ch) F.edited++; F.g[r][c] = ch; } }
  return F;
}
const clueKey = e => e.w;
function renderPuzzle(force) {
  const F = finishedGrid(), sec = $('puzzle');
  sec.hidden = false; $('pz-work').hidden = !F; $('pz-unpaste').hidden = !pasted;
  if (!F) { $('puzzleinfo').textContent = 'No complete fill yet. Run the search on Generate, or import a grid you filled yourself (below).'; return; }
  const { across, down } = numberGrid(F.g), weak = new Set((F.fb ? F.fb.weak : (F.fill && F.fill.weak) || []).map(w => w.w.toUpperCase()));
  const nf = F.L ? engine.fillsOf(F.L.id).length : 0, k = F.L ? engine.fillsOf(F.L.id).indexOf(F.fill) : -1;
  const which = F.kind === 'fill' && F.L ? `Layout #${F.L.id}${nf > 1 ? `, fill ${k + 1} of ${nf}` : ''} (pick another fill in Results to use it here). ` : '';
  if (F.kind === 'pasted') {
    const all = [...across, ...down], unknown = all.filter(e => e.w.length > 2 && !WORDS.has(e.w.toLowerCase())).length, short = all.filter(e => e.w.length < 3).length;
    $('puzzleinfo').textContent = `Your pasted grid: ${F.g.length}×${F.g[0].length}, ${across.length} across and ${down.length} down entries${unknown ? `, ${unknown} not in the word list (fine for theme words or words you chose)` : ''}${short ? `, ${short} of 2 letters` : ''}. Write a clue for each; they are saved with the session.`;
  } else $('puzzleinfo').textContent = F.kind === 'fill' ? `${which}Filled grid, ${across.length} across and ${down.length} down entries${weak.size ? ` (${weak.size} weaker, underlined)` : ''}. Write a clue for each; they are saved with the session.`
    : `No fill at ${engine.minScore}+ yet, so this uses the fallback fill at ${F.fb.score}+ (underlined entries score below ${engine.minScore}). Clues you write are kept per answer, so they carry over to a later fill that reuses the word.`;
  if (F.edited) $('puzzleinfo').textContent += ` ${F.edited} square${F.edited === 1 ? '' : 's'} changed by hand (Undo under the grid takes changes back; typing the original letter restores a square).`;
  renderShade(F);
  if (!force && document.activeElement && document.activeElement.closest && document.activeElement.closest('#puzzle')) return;   // don't redraw under the person's typing
  closeCluePop();
  const row = e => {
    const id = `cl-${e.n}${e.d ? 'd' : 'a'}`, sug = clueSuggestions(e.w), lab = `Clue for ${e.n} ${e.d ? 'down' : 'across'}, ${e.w.length} letters${weak.has(e.w) ? ', weak entry' : ''}`;
    const inp = sug.length
      ? `<input type="text" id="${id}" role="combobox" aria-autocomplete="none" aria-expanded="false" aria-controls="clue-pop" data-key="${esc(clueKey(e))}" data-w="${esc(e.w)}" value="${esc(clues[clueKey(e)] || '')}" aria-label="${lab}, ${sug.length} suggestion${sug.length > 1 ? 's' : ''} (Down arrow to list)"><button type="button" class="cbtn" tabindex="-1" data-for="${id}" aria-label="Show suggestions for ${e.n} ${e.d ? 'down' : 'across'}">▾</button>`
      : `<input type="text" id="${id}" data-key="${esc(clueKey(e))}" value="${esc(clues[clueKey(e)] || '')}" aria-label="${lab}${CLUE_SUG ? ', no suggestions' : ''}">`;
    return `<div class="clue${weak.has(e.w) ? ' weak' : ''}"><b>${e.n}</b><code>${esc(e.w)}</code><span class="cb">${inp}</span></div>`;
  };
  $('clues-a').innerHTML = across.map(row).join(''); $('clues-d').innerHTML = down.map(row).join('');
  updateClueTools(across.concat(down));
  if (document.activeElement !== $('pz-title')) $('pz-title').value = pzMeta.title || session.name || '';
  if (document.activeElement !== $('pz-author')) $('pz-author').value = pzMeta.author || '';
}
// Clue suggestions (Open English WordNet, js/clues_wn.js, loaded the first time the clue list is shown): up to 4 per answer.
// Each clue box with suggestions is an ARIA 1.2 combobox: type your own clue, or open the list (Down arrow, Alt+Down or the ▾ button)
// and pick one with the arrow keys and Enter, or a click.
let CLUE_SUG = null, clueSugLoading = false, lastAutofill = null;   // CLUE_SUG: true once the suggestion files are parsed
function loadClueSuggestions() {
  if (CLUE_SUG || clueSugLoading) return; clueSugLoading = true;
  const parse = async b64 => {
    const m = new Map(), text = await new Response(new Blob([b64bytes(b64)]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    for (const line of text.split('\n')) { if (!line) continue; const i = line.indexOf('\t'); m.set(line.slice(0, i), line.slice(i + 1).split('\t')); }
    return m;
  };
  // published clues (js/clues_pub.js) only exist in the private copy of the app; the open file (WordNet + Wiktionary) always loads
  const load = (src, v) => window[v] ? Promise.resolve(true) : new Promise(res => { const sc = document.createElement('script'); sc.src = src; sc.onload = () => res(true); sc.onerror = () => res(false); document.head.appendChild(sc); });
  Promise.all([load('js/clues_wn.js', 'CLUES_GZ_B64'), load('js/clues_pub.js', 'CLUES_PUB_GZ_B64')]).then(async ([okOpen]) => {
    try {
      CLUE_OPEN = window.CLUES_GZ_B64 ? await parse(window.CLUES_GZ_B64) : new Map();
      CLUE_PUB = window.CLUES_PUB_GZ_B64 ? await parse(window.CLUES_PUB_GZ_B64) : new Map();
      if (!okOpen) log('Could not load clue suggestions (js/clues_wn.js).');
    } catch (err) { CLUE_OPEN = new Map(); CLUE_PUB = new Map(); log('Could not load clue suggestions: ' + err.message); }
    CLUE_SUG = true; renderPuzzle(true);
  });
}
let CLUE_OPEN = new Map(), CLUE_PUB = new Map();
// up to 4, in order of preference (user request): published crossword clues (Berkeley CrosswordQA), then Wiktionary, then Open
// English WordNet (clues_wn.js already lists Wiktionary's before WordNet's); duplicates dropped
const clueSuggestions = w => {
  if (!CLUE_SUG) return [];
  const k = w.toLowerCase(), p = CLUE_PUB.get(k) || [], o = CLUE_OPEN.get(k) || [], out = [], seen = new Set();
  for (const c of [...p, ...o]) {
    const n = c.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    if (!seen.has(n)) { seen.add(n); out.push(c); }
    if (out.length === 4) break;
  }
  return out;
};
function updateClueTools(entries) {
  const st = $('pz-autoinfo'), b = $('pz-autoclue');
  if (!CLUE_SUG) { b.disabled = true; st.textContent = 'Loading clue suggestions…'; loadClueSuggestions(); return; }
  if (!entries) { const F = finishedGrid(); if (!F) return; const { across, down } = numberGrid(F.g); entries = across.concat(down); }
  const withS = entries.filter(e => clueSuggestions(e.w).length), empty = withS.filter(e => !(clues[clueKey(e)] || '').trim());
  b.disabled = !empty.length; $('pz-autoundo').hidden = !lastAutofill;
  st.textContent = `${withS.length} of ${entries.length} answers have suggestions${CLUE_PUB.size ? '' : ' (dictionary suggestions only: this copy has no published clues)'}. ${empty.length ? `${empty.length} of them have an empty clue.` : 'All of those have a clue.'}`;
}
$('pz-autoclue').addEventListener('click', () => {
  const F = finishedGrid(); if (!F || !CLUE_SUG) return;
  const { across, down } = numberGrid(F.g), set = [];
  for (const e of across.concat(down)) { const k = clueKey(e), s = clueSuggestions(e.w); if (s.length && !(clues[k] || '').trim() && !set.some(x => x.k === k)) { clues[k] = s[0]; set.push({ k, v: s[0] }); } }
  lastAutofill = set.length ? set : null;
  renderPuzzle(true); saveSession();
  announce(`${set.length} empty clue${set.length === 1 ? '' : 's'} filled with the first suggestion. Undo clears them again.`);
});
$('pz-autoundo').addEventListener('click', () => {
  if (!lastAutofill) return; let n = 0;
  for (const { k, v } of lastAutofill) if (clues[k] === v) { delete clues[k]; n++; }   // only clues still as filled; edited ones stay
  lastAutofill = null; renderPuzzle(true); saveSession();
  announce(`${n} suggested clue${n === 1 ? '' : 's'} cleared.`);
});
function announce(t) { const a = $('pz-live'); a.textContent = ''; setTimeout(() => { a.textContent = t; }, 30); }
const cluePop = (() => { const u = document.createElement('ul'); u.id = 'clue-pop'; u.setAttribute('role', 'listbox'); u.hidden = true; document.body.appendChild(u); return u; })();
let popFor = null, popIdx = -1;
function openCluePop(inp) {
  const sug = clueSuggestions(inp.dataset.w); if (!sug.length) return;
  if (popFor && popFor !== inp) closeCluePop();
  popFor = inp; popIdx = -1;
  cluePop.setAttribute('aria-label', 'Suggestions for ' + inp.getAttribute('aria-label').split(',')[0].replace(/^Clue for /, ''));
  cluePop.innerHTML = sug.map((t, i) => `<li role="option" id="clue-opt-${i}" aria-selected="false">${esc(t)}</li>`).join('');
  const r = inp.getBoundingClientRect();
  Object.assign(cluePop.style, { left: (r.left + scrollX) + 'px', top: (r.bottom + scrollY + 2) + 'px', minWidth: r.width + 'px' });
  cluePop.hidden = false; inp.setAttribute('aria-expanded', 'true');
}
function closeCluePop() {
  if (popFor) { popFor.setAttribute('aria-expanded', 'false'); popFor.removeAttribute('aria-activedescendant'); }
  cluePop.hidden = true; popFor = null; popIdx = -1;
}
function moveCluePop(d) {
  const opts = [...cluePop.children]; if (!opts.length) return;
  popIdx = popIdx < 0 ? (d > 0 ? 0 : opts.length - 1) : (popIdx + d + opts.length) % opts.length;
  opts.forEach((o, i) => o.setAttribute('aria-selected', i === popIdx ? 'true' : 'false'));
  popFor.setAttribute('aria-activedescendant', opts[popIdx].id); opts[popIdx].scrollIntoView({ block: 'nearest' });
}
function pickClue(i) {
  const inp = popFor, t = cluePop.children[i]; if (!inp || !t) return;
  inp.value = t.textContent; clues[inp.dataset.key] = inp.value; closeCluePop(); inp.focus();
  clearTimeout(clueSave); clueSave = setTimeout(() => saveSession(), 1500); updateClueTools(null);
}
$('puzzle').addEventListener('keydown', e => {
  const inp = e.target; if (inp.getAttribute('role') !== 'combobox') return;
  const open = popFor === inp && !cluePop.hidden;
  if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) openCluePop(inp); if (!e.altKey) moveCluePop(1); }
  else if (e.key === 'ArrowUp' && open) { e.preventDefault(); moveCluePop(-1); }
  else if (e.key === 'Enter' && open && popIdx >= 0) { e.preventDefault(); pickClue(popIdx); }
  else if (e.key === 'Escape' && open) { e.preventDefault(); closeCluePop(); }
  else if (e.key === 'Tab' && open) closeCluePop();
});
$('puzzle').addEventListener('click', e => {
  const b = e.target.closest('.cbtn'); if (!b) return;
  const inp = $(b.dataset.for); if (popFor === inp && !cluePop.hidden) { closeCluePop(); inp.focus(); return; }
  inp.focus(); openCluePop(inp);
});
cluePop.addEventListener('mousedown', e => e.preventDefault());   // keep focus in the clue box
cluePop.addEventListener('click', e => { const li = e.target.closest('li'); if (li) pickClue([...cluePop.children].indexOf(li)); });
document.addEventListener('focusin', e => { if (popFor && e.target !== popFor && !cluePop.contains(e.target)) closeCluePop(); });
document.addEventListener('mousedown', e => { if (popFor && e.target !== popFor && !cluePop.contains(e.target) && !e.target.closest('.cbtn')) closeCluePop(); });
addEventListener('resize', () => closeCluePop());
let clueSave = null;
$('puzzle').addEventListener('input', e => {
  if (e.target.dataset.key) { clues[e.target.dataset.key] = e.target.value; if (popFor === e.target) closeCluePop(); }
  if (e.target.id === 'pz-title') pzMeta.title = e.target.value;
  if (e.target.id === 'pz-author') pzMeta.author = e.target.value;
  clearTimeout(clueSave); clueSave = setTimeout(() => saveSession(), 1500);
});
const meta = () => ({ title: pzMeta.title || session.name || 'Crossword', author: pzMeta.author || '' });
const clueOf = e => clues[clueKey(e)] || '';
const fileBase = () => (meta().title || 'crossword').replace(/[^A-Za-z0-9 _.-]+/g, '').trim().replace(/\s+/g, ' ') || 'crossword';
$('ex-puz').addEventListener('click', () => { const F = finishedGrid(); if (F) saveBytes(fileBase() + '.puz', buildPuz(F.g, meta(), clueOf), 'application/x-crossword'); });
$('ex-ipuz').addEventListener('click', () => { const F = finishedGrid(); if (F) saveBytes(fileBase() + '.ipuz', new TextEncoder().encode(JSON.stringify(buildIpuz(F.g, meta(), clueOf, curShade(F)), null, 1)), 'application/json'); });
$('ex-print').addEventListener('click', () => { const F = finishedGrid(); if (F) saveBytes(fileBase() + ' puzzle.html', new TextEncoder().encode(buildPrintable(F.g, meta(), clueOf, false, curShade(F))), 'text/html'); });
$('ex-key').addEventListener('click', () => { const F = finishedGrid(); if (F) saveBytes(fileBase() + ' answers.html', new TextEncoder().encode(buildPrintable(F.g, meta(), clueOf, true, curShade(F))), 'text/html'); });
// ---------------------------------------------------------------- finished puzzle: paste a grid you filled yourself
// Rows of single-character squares (space-separated or packed); # or . = black square; lines with longer tokens (notes) are skipped.
function parseFilledGrid(text) {
  const rows = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const toks = line.split(/\s+/);
    const row = toks.every(t => t.length === 1) ? toks : (toks.length === 1 ? [...line] : null);
    if (row) rows.push(row);
  }
  if (rows.length < 3) throw new Error('paste at least 3 rows of squares');
  const W = rows[0].length;
  if (W < 3) throw new Error('rows need at least 3 squares');
  const bad = rows.findIndex(r => r.length !== W);
  if (bad >= 0) throw new Error(`row ${bad + 1} has ${rows[bad].length} squares, row 1 has ${W}`);
  const out = rows.map((r, i) => r.map((x, j) => {
    if (x === '#' || x === '.') return '#';
    if (/^[A-Za-z]$/.test(x)) return x.toUpperCase();
    throw new Error(`row ${i + 1}, square ${j + 1} is “${x}”: use letters for filled squares and # or . for black squares`);
  }));
  if (!out.some(r => r.some(x => x !== '#'))) throw new Error('the grid has no letters');
  return out;
}
$('pz-usepaste').addEventListener('click', async () => {
  let g; try { g = parseFilledGrid($('pz-pastebox').value); } catch (e) { $('pz-pasteinfo').textContent = 'Not used: ' + e.message + '.'; return; }
  if (!engine) { if (!session.id) startNewSession(); newEngine(config()); }
  pasted = g; delete letters.P; shadeSig = ''; $('pz-pastebox').value = '';
  $('pz-pasteinfo').textContent = `Using your ${g.length}×${g[0].length} grid.`;
  log(`Using a pasted ${g.length}×${g[0].length} filled grid for clues, shading and downloads.`);
  render(); renderPuzzle(true); await saveSession('pasted grid');
});
$('pz-unpaste').addEventListener('click', async () => {
  if (!pasted) return;
  if (!confirm('Stop using the pasted grid? Its clues stay saved (they are kept per answer), and its shading is kept in case you paste it again.')) return;
  pasted = null; delete letters.P; shadeSig = ''; $('pz-pasteinfo').textContent = 'Back to the generator’s fill.'; render(); renderPuzzle(true); await saveSession('pasted grid removed');
});
// ---------------------------------------------------------------- finished puzzle: shading squares with textures
const SHADE_DEFAULTS = [['Blue', '#689ef6'], ['Green', '#a4fecf'], ['Red', '#c3504c'], ['Orange', '#fdc470'], ['Purple', '#a3679f'], ['Grey', '#959897']];   // see js/puzzle.js OLD_PRESETS
const TEX_NAME = { stripes: 'stripes', hexes: 'hexes', squiggles: 'squiggles', topthird: 'top third', solid: 'solid' };
let shadeCur = [0, 0], shadeF = null, painting = false, paintLast = -1, clickMode = 'shade', typeDir = [0, 1];
const shadeKey = F => F.kind === 'pasted' ? 'P' : F.L ? 'L' + F.L.id : 'fb';
function curShade(F) { return (F && shading[shadeKey(F)]) || {}; }
// Two groups of six preset colours, each changeable (kept in this browser) and keeping their names: light background colours (black
// text 4.5:1 or better) and texture colours (defaults 1.25:1 or better against white and every background preset; picks used as chosen).
// The colour bar shows the texture group for stripes / hexes / squiggles / top third and the background group for Solid background.
const TEX_DEFAULTS = [['Blue', '#2c4efe'], ['Green', '#0b7701'], ['Red', '#ce020e'], ['Orange', '#ad4600'], ['Purple', '#9803ef'], ['Grey', '#666666']];
// earlier texture sets (3:1 near-black, then 2:1) move to these
const OLD_TEX = { '#07019d': '#2c4efe', '#0f3225': '#0b7701', '#350405': '#ce020e', '#3c2703': '#ad4600', '#2a0334': '#9803ef', '#1a1b20': '#666666',
  '#283f91': '#2c4efe', '#024c2f': '#0b7701', '#791b27': '#ce020e', '#673d01': '#ad4600', '#73126a': '#9803ef', '#424141': '#666666' };
const PRESETS_KEY = 'xwgen-shade-presets', TPRESETS_KEY = 'xwgen-texture-presets';
const loadPresets = (key, defs, fix) => { try { const a = JSON.parse(localStorage.getItem(key) || 'null'); if (Array.isArray(a) && a.length === defs.length && a.every(h => /^#[0-9a-f]{6}$/i.test(h))) return a.map(h => fix(h.toLowerCase())); } catch (e) {} return defs.map(x => x[1]); };
let shadePresets = loadPresets(PRESETS_KEY, SHADE_DEFAULTS, h => OLD_PRESETS[h] || h);   // old default colours move to the new defaults
setShadeBackgrounds(shadePresets);
let texPresets = loadPresets(TPRESETS_KEY, TEX_DEFAULTS, h => OLD_TEX[h] || h);
// presetsAt = when the colours were last changed; a session stores it too, so loading a session never brings back older colours
let presetsAt = (() => { try { return localStorage.getItem(TPRESETS_KEY) || localStorage.getItem(PRESETS_KEY) ? Number(localStorage.getItem('xwgen-presets-at')) || 1 : 0; } catch (e) { return 0; } })();
const savePresets = (at) => { presetsAt = at || Date.now(); try { localStorage.setItem(PRESETS_KEY, JSON.stringify(shadePresets)); localStorage.setItem(TPRESETS_KEY, JSON.stringify(texPresets)); localStorage.setItem('xwgen-presets-at', String(presetsAt)); } catch (e) {} };
const presetName = i => SHADE_DEFAULTS[i][0];   // presets keep their names even when changed (user request)
const shadeTex = () => (document.querySelector('input[name=shtex]:checked') || {}).value || 'stripes';
let colGroup = 'tx';   // which group the colour bar shows ('bg' or 'tx'); the eraser keeps the last one
const groupOf = t => t === 'solid' ? 'bg' : t === 'clear' ? colGroup : 'tx';
const presetsOf = g => g === 'bg' ? shadePresets : texPresets;
const defaultsOf = g => g === 'bg' ? SHADE_DEFAULTS : TEX_DEFAULTS;
const fitColour = (g, hex) => g === 'bg' ? tintHex(hex) : hex;   // a background is lightened for black text; a texture colour is used as picked
let customCol = (() => { try { const c = JSON.parse(localStorage.getItem('xwgen-custom-colours') || 'null'); if (c && /^#[0-9a-f]{6}$/i.test(c.bg) && /^#[0-9a-f]{6}$/i.test(c.tx)) return c; } catch (e) {} return { bg: '#9fd8e0', tx: '#0e4a52' }; })();
const saveCustom = () => { try { localStorage.setItem('xwgen-custom-colours', JSON.stringify(customCol)); } catch (e) {} };
const shadeCol = () => { const r = document.querySelector('input[name=shcol]:checked'), v = r ? r.value : 'p0'; return v === 'custom' ? customCol[colGroup] : presetsOf(colGroup)[+v.slice(1)] || presetsOf(colGroup)[0]; };
const colourName = hex => { hex = String(hex).toLowerCase(); let i = texPresets.indexOf(hex); if (i >= 0) return 'dark ' + presetName(i).toLowerCase(); i = shadePresets.indexOf(hex); return i >= 0 ? presetName(i).toLowerCase() : `colour ${hex}`; };
function updateTexSwatches() {
  const tc = colGroup === 'tx' ? shadeCol() : texPresets[0], bc = colGroup === 'bg' ? shadeCol() : shadePresets[0];
  for (const i of document.querySelectorAll('#shade-tex .sw[data-t]')) i.setAttribute('style', i.dataset.t === 'solid' ? textureCSS('solid', bc) : textureCSS(i.dataset.t, tc) + 'background-size:auto;');
}
function renderColourBar() {
  const sel = (document.querySelector('input[name=shcol]:checked') || {}).value || 'p0', g = colGroup, P = presetsOf(g), what = g === 'bg' ? 'background' : 'texture';
  $('shade-col-legend').textContent = g === 'bg' ? 'Background colour' : 'Texture colour';
  $('shade-col').innerHTML = P.map((h, i) => `<span class="pre"><label><input type="radio" name="shcol" value="p${i}"${sel === 'p' + i ? ' checked' : ''}>${presetName(i)}</label><input type="color" class="swin" data-i="${i}" value="${h}" aria-label="Change the ${presetName(i)} ${what} colour" title="Change this colour"></span>`).join('')
    + `<span class="pre"><label><input type="radio" name="shcol" value="custom"${sel === 'custom' ? ' checked' : ''}>Custom</label><input type="color" id="shade-custom" class="swin" value="${customCol[g]}" aria-label="Custom ${what} colour"></span>`
    + `<button class="sm" id="shade-resetcol"${shadePresets.every((h, i) => h === SHADE_DEFAULTS[i][1]) && texPresets.every((h, i) => h === TEX_DEFAULTS[i][1]) ? ' disabled' : ''}>Reset colours</button>`;
  updateTexSwatches();
}
// colours saved with a session (the session is kept in IndexedDB, so they survive even where this browser's localStorage does not)
function restorePresets(p) {
  if (presetsAt && !(p.at > presetsAt)) return;   // this browser's colours are as new or newer
  const ok = a => Array.isArray(a) && a.length === 6 && a.every(h => /^#[0-9a-f]{6}$/i.test(h));
  if (ok(p.bg)) { shadePresets = p.bg.map(h => OLD_PRESETS[h.toLowerCase()] || h.toLowerCase()); setShadeBackgrounds(shadePresets); }
  if (ok(p.tx)) texPresets = p.tx.map(h => OLD_TEX[h.toLowerCase()] || h.toLowerCase());
  savePresets(p.at || 1); if ($('shade-col')) renderColourBar();
}
// texture colours saved before there were two groups were light (a background preset): they move to the texture preset of the same
// name (only for sessions saved before the two sets; a texture colour picked since then is kept as picked); colours of the earlier
// texture default sets move to the current defaults
function migrateShading(oldSession) {
  const light = new Map(); SHADE_DEFAULTS.forEach(([, h], i) => light.set(h, i)); shadePresets.forEach((h, i) => light.set(h, i));
  for (const [o, n] of Object.entries(OLD_PRESETS)) if (light.has(n)) light.set(o, light.get(n));
  for (const k of Object.keys(shading)) for (const id of Object.keys(shading[k])) {
    const v = shadeNorm(shading[k][id]); if (!v) continue;
    if (oldSession && v.c && light.has(v.c.toLowerCase())) v.c = texPresets[light.get(v.c.toLowerCase())];
    else if (v.c && OLD_TEX[v.c.toLowerCase()]) v.c = OLD_TEX[v.c.toLowerCase()];
    shading[k][id] = v;
  }
}
// ---- undo: each paint stroke, keyboard change, clear-all or preset change is one step (whole shading + presets are saved)
var undoStack = [];
const shadeSnap = () => JSON.stringify({ s: shading, l: letters, p: shadePresets, q: texPresets });
function updateUndo() { const b = $('shade-undo'); b.disabled = !undoStack.length; b.textContent = undoStack.length ? `Undo (${undoStack.length})` : 'Undo'; }
function endAction(before, what) { if (before === shadeSnap()) return; undoStack.push({ snap: before, what }); if (undoStack.length > 200) undoStack.shift(); updateUndo(); }
function undoShade() {
  const u = undoStack.pop(); if (!u) return; const o = JSON.parse(u.snap);
  const lettersChanged = JSON.stringify(o.l || {}) !== JSON.stringify(letters);
  shading = o.s || {}; letters = o.l || {};
  const presetsChanged = JSON.stringify([o.p, o.q]) !== JSON.stringify([shadePresets, texPresets]);
  shadePresets = o.p; texPresets = o.q || texPresets; setShadeBackgrounds(shadePresets); savePresets();
  if (presetsChanged) renderColourBar();
  if (lettersChanged) { shadeSig = ''; renderPuzzle(true); saveSoon(); } else if (shadeF) shadeChanged();
  updateUndo();
  $('shadeinfo').textContent = `Undone: ${u.what}.`;
}
function resetUndo() { undoStack = []; if ($('shade-undo')) updateUndo(); }
// change preset i of group g to a new colour (a background is lightened for black text; a texture colour is kept): squares painted with the old colour take the new
// one. A changed background preset can make texture presets need darkening; they are refitted (and their squares follow).
function setPreset(g, i, hex) {
  const P = presetsOf(g); hex = fitColour(g, hex.toLowerCase()); const old = P[i]; if (hex === old) return false;
  P[i] = hex;
  const recolour = (field, from, to) => { for (const k of Object.keys(shading)) for (const id of Object.keys(shading[k])) {
    const v = shadeNorm(shading[k][id]); if (v && v[field] && v[field].toLowerCase() === from) { v[field] = to; shading[k][id] = v; } } };
  recolour(g === 'bg' ? 'b' : 'c', old, hex);
  if (g === 'bg') setShadeBackgrounds(shadePresets);
  savePresets(); return true;
}
(function buildShadeBar() {
  colGroup = groupOf(shadeTex()) === 'bg' ? 'bg' : 'tx'; renderColourBar();
  $('shade-col').addEventListener('change', e => {
    const t = e.target;
    if (t.classList.contains('swin') && t.dataset.i !== undefined) {
      const i = +t.dataset.i, before = shadeSnap(), was = presetName(i), g = colGroup, what = g === 'bg' ? 'background' : 'texture';
      if (setPreset(g, i, t.value)) {
        const now = presetsOf(g)[i];
        renderColourBar(); document.querySelector(`input[name=shcol][value=p${i}]`).checked = true; updateTexSwatches();
        endAction(before, `changing the ${was.toLowerCase()} ${what} colour`); if (shadeF) shadeChanged(); else saveSoon();
        $('shadeinfo').textContent = `${was} ${what} colour is now ${now}${now !== t.value.toLowerCase() ? ` (lightened so black letters stay readable)` : ''}; squares painted with it changed too.`;
      } else { t.value = presetsOf(g)[i]; $('shadeinfo').textContent = `${was} ${what} colour: ${t.value} is what that choice comes out as after ${g === 'bg' ? 'lightening' : 'darkening'}, so nothing changed.`; }
      return;
    }
    if (t.id === 'shade-custom') {
      const picked = t.value.toLowerCase(), fit = fitColour(colGroup, picked); customCol[colGroup] = fit; t.value = fit; saveCustom();
      document.querySelector('input[name=shcol][value=custom]').checked = true;
      if (fit !== picked) $('shadeinfo').textContent = `Custom colour lightened so black letters stay readable: ${fit}.`;
    }
    updateTexSwatches();
  });
  $('shade-col').addEventListener('input', e => { if (e.target.id === 'shade-custom') { document.querySelector('input[name=shcol][value=custom]').checked = true; } });
  // the colour bar follows the texture choice: Solid background -> background colours, a texture -> texture colours
  $('shade-tex').addEventListener('change', () => { const g = groupOf(shadeTex()); if (g !== colGroup) { colGroup = g; renderColourBar(); } else updateTexSwatches(); });
  $('shade-col').addEventListener('click', e => {
    if (e.target.id !== 'shade-resetcol') return;
    const before = shadeSnap(); SHADE_DEFAULTS.forEach(([, h], i) => setPreset('bg', i, h)); TEX_DEFAULTS.forEach(([, h], i) => setPreset('tx', i, h)); renderColourBar();
    endAction(before, 'resetting the colours'); if (shadeF) shadeChanged(); else saveSoon(); $('shadeinfo').textContent = 'Colours reset to the defaults; squares painted with them changed too.';
  });
  $('shade-undo').addEventListener('click', undoShade);
  updateUndo();
})();
function shadeCellText(F, r, c) {
  const where = `Row ${r + 1}, column ${c + 1}`;
  if (!F.g[r][c]) return `${where}: black square.`;
  const sh = shadeNorm(curShade(F)[r + ',' + c]), words = cellWords(F, r, c);
  if (!sh) return `${where}, ${F.g[r][c]}: no shading.${words}`;
  const parts = [sh.t ? `${TEX_NAME[sh.t]} in ${colourName(sh.c)}` : '', sh.b ? `${sh.t ? 'on ' : ''}solid ${colourName(sh.b)} background` : ''].filter(Boolean);
  return `${where}, ${F.g[r][c]}: ${parts.join(' ')}.${words}`;
}
// the across and down entries through a square, and whether each is in the word list (shown after typing a letter)
function cellWords(F, r, c) {
  if (!cellWords.on) return '';
  const run = (dr, dc) => { let r0 = r, c0 = c; while (F.g[r0 - dr] && F.g[r0 - dr][c0 - dc]) { r0 -= dr; c0 -= dc; } let w = ''; for (let rr = r0, cc = c0; F.g[rr] && F.g[rr][cc]; rr += dr, cc += dc) w += F.g[rr][cc]; return w; };
  const say = (w, d) => w.length < 3 ? '' : ` ${d} ${w}${WORDS.has(w.toLowerCase()) ? '' : ' (not in the word list)'}.`;
  return say(run(0, 1), 'Across:') + say(run(1, 0), 'Down:');
}
function renderShade(F, force) {
  const el = $('shadegrid'); shadeF = F;
  const sh = curShade(F), R = F.g.length, W = F.g[0].length, lm = letters[shadeKey(F)] || {};
  const sig = clickMode + '|' + shadeKey(F) + '|' + F.g.map(r => r.map(x => x || '#').join('')).join('') + '|' + JSON.stringify(sh) + '|' + shadeCur + '|' + (document.activeElement === el);
  if (!force && sig === shadeSig) return; shadeSig = sig;
  const { nums } = numberGrid(F.g); el.style.gridTemplateColumns = `repeat(${W},minmax(0,1fr))`; el.style.setProperty('--w', W);
  let h = '';
  for (let r = 0; r < R; r++) for (let c = 0; c < W; c++) {
    const cur = document.activeElement === el && shadeCur[0] === r && shadeCur[1] === c ? ' cur' : '';
    if (!F.g[r][c]) { h += `<div class="b${cur}" data-k="${r * W + c}"></div>`; continue; }
    const s = sh[r + ',' + c], nv = shadeNorm(s), cls = [cur ? 'cur' : '', nv && nv.t ? 'tx' : '', lm[r + ',' + c] ? 'ed' : ''].filter(Boolean).join(' ');
    h += `<div data-k="${r * W + c}"${cls ? ` class="${cls}"` : ''}${s ? ` style="${esc(shadeCSS(s))}"` : ''}>${nums[r][c] ? `<small>${nums[r][c]}</small>` : ''}${esc(F.g[r][c] || '')}</div>`;
  }
  el.innerHTML = h;
  const n = Object.keys(sh).length;
  el.setAttribute('aria-label', `Shading grid, ${R} rows by ${W} columns, ${n} square${n === 1 ? '' : 's'} shaded`);
}
function paintCell(k, erase) {
  const F = shadeF; if (!F) return false; const W = F.g[0].length, r = Math.floor(k / W), c = k % W;
  if (!F.g[r] || !F.g[r][c]) return false;
  const key = shadeKey(F), t = erase ? 'clear' : shadeTex(), m = shading[key] || (shading[key] = {}), id = r + ',' + c;
  if (t === 'clear') { if (!m[id]) return false; delete m[id]; }
  else {   // two layers: solid sets the background colour, a texture is drawn on top; each keeps the other layer
    const was = shadeNorm(m[id]) || {}, v = Object.assign({}, was), col = shadeCol();
    if (t === 'solid') v.b = col; else { v.t = t; v.c = col; }
    if (JSON.stringify(v) === JSON.stringify(m[id])) return false;
    m[id] = v;
  }
  if (!Object.keys(m).length) delete shading[key];
  return true;
}
let shadeSave = null;
const shadeChanged = () => { renderShade(shadeF, true); saveSoon(); };
const cellUnder = e => { const d = document.elementFromPoint(e.clientX, e.clientY); const x = d && d.closest('#shadegrid [data-k]'); return x ? +x.dataset.k : -1; };
$('shadegrid').addEventListener('pointerdown', e => {
  if (e.button !== 0 || !shadeF) return; e.preventDefault();
  const hit = e.target.closest && e.target.closest('#shadegrid [data-k]'), k0 = hit ? +hit.dataset.k : -1;   // read before focus redraws the grid
  $('shadegrid').focus({ preventScroll: true });
  $('shadegrid').setPointerCapture(e.pointerId); painting = true; paintLast = -1; strokeBefore = shadeSnap();
  const k = k0 >= 0 ? k0 : cellUnder(e); if (k < 0) return; const W = shadeF.g[0].length; shadeCur = [Math.floor(k / W), k % W]; paintLast = k;
  if (clickMode === 'type') { painting = false; strokeBefore = null; renderShade(shadeF, true); $('shadeinfo').textContent = shadeCellText(shadeF, ...shadeCur); return; }
  if (paintCell(k)) shadeChanged(); else renderShade(shadeF, true);
  $('shadeinfo').textContent = shadeCellText(shadeF, ...shadeCur);
});
$('shadegrid').addEventListener('pointermove', e => {
  if (!painting) return; const k = cellUnder(e); if (k < 0 || k === paintLast) return; paintLast = k;
  const W = shadeF.g[0].length; shadeCur = [Math.floor(k / W), k % W]; if (paintCell(k)) shadeChanged();
});
let strokeBefore = null;
const endPaint = () => { if (painting) { painting = false; if (strokeBefore) endAction(strokeBefore, shadeTex() === 'clear' ? 'erasing' : 'painting'); strokeBefore = null; if (shadeF) $('shadeinfo').textContent = shadeCellText(shadeF, ...shadeCur); } };
$('shadegrid').addEventListener('pointerup', endPaint); $('shadegrid').addEventListener('pointercancel', endPaint);
$('shadegrid').addEventListener('keydown', e => {
  if (!shadeF) return; const R = shadeF.g.length, W = shadeF.g[0].length, mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (mv) { e.preventDefault(); typeDir = mv[0] ? [1, 0] : [0, 1]; shadeCur = [Math.max(0, Math.min(R - 1, shadeCur[0] + mv[0])), Math.max(0, Math.min(W - 1, shadeCur[1] + mv[1]))]; renderShade(shadeF); }
  else if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); typeLetter(e.key.toUpperCase()); return; }
  else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); const b = shadeSnap(); if (paintCell(shadeCur[0] * W + shadeCur[1])) { shadeChanged(); endAction(b, shadeTex() === 'clear' ? 'erasing' : 'painting'); } }
  else if (e.key === 'Backspace' && clickMode === 'type') { e.preventDefault(); stepCur(-1); renderShade(shadeF); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const b = shadeSnap(); if (paintCell(shadeCur[0] * W + shadeCur[1], true)) { shadeChanged(); endAction(b, 'erasing'); } }
  else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undoShade(); return; }
  else return;
  $('shadeinfo').textContent = shadeCellText(shadeF, ...shadeCur);
});
// ---- typing letters into the grid: a typed letter replaces the square's letter and moves on (across, or down after Up/Down)
function stepCur(d) {   // next (d=1) or previous (d=-1) white square in the typing direction
  const F = shadeF, R = F.g.length, W = F.g[0].length; let [r, c] = shadeCur;
  for (;;) { r += typeDir[0] * d; c += typeDir[1] * d; if (r < 0 || c < 0 || r >= R || c >= W) return; if (F.g[r][c]) { shadeCur = [r, c]; return; } }
}
const saveSoon = () => { clearTimeout(shadeSave); shadeSave = setTimeout(() => saveSession(), 1500); };
function typeLetter(ch) {
  const F = shadeF, [r, c] = shadeCur; if (!F || !F.g[r][c]) return;
  const key = shadeKey(F), id = r + ',' + c, before = shadeSnap(), base = finishedGridBase(r, c);
  const m = letters[key] || (letters[key] = {});
  if (ch === base) delete m[id]; else m[id] = ch;   // typing the fill's own letter back removes the edit
  if (!Object.keys(m).length) delete letters[key];
  endAction(before, 'typing a letter');
  stepCur(1); shadeSig = ''; renderPuzzle(true); saveSoon();
  cellWords.on = true; $('shadeinfo').textContent = `Row ${r + 1}, column ${c + 1} is now ${ch}.` + cellWords(shadeF, r, c); cellWords.on = false;
}
function finishedGridBase(r, c) {   // the square's letter without hand edits
  const keep = letters; letters = {}; const F = finishedGrid(); letters = keep; return F && F.g[r][c];
}
$('shade-mode').addEventListener('change', e => { clickMode = e.target.value; shadeSig = ''; if (shadeF) renderShade(shadeF, true); $('shadegrid').style.cursor = clickMode === 'type' ? 'text' : ''; });
$('shadegrid').addEventListener('focus', () => { if (shadeF) { renderShade(shadeF); $('shadeinfo').textContent = shadeCellText(shadeF, ...shadeCur); } });
$('shadegrid').addEventListener('blur', () => { if (shadeF) renderShade(shadeF); });
$('shade-clear').addEventListener('click', () => {
  if (!shadeF) return; const key = shadeKey(shadeF), n = Object.keys(shading[key] || {}).length; if (!n) return;
  if (!confirm(`Clear the shading of all ${n} squares?`)) return;
  const b = shadeSnap(); delete shading[key]; shadeChanged(); endAction(b, 'clearing all shading'); $('shadeinfo').textContent = 'All shading cleared. Undo brings it back.';
});
const missingClues = () => { const F = finishedGrid(); if (!F) return 0; const { across, down } = numberGrid(F.g); return [...across, ...down].filter(e => !clueOf(e).trim()).length; };
async function saveBytes(name, bytes, type) {
  const m = missingClues(); if (m) log(`Note: ${m} entries have no clue yet; they are saved with empty clues.`);
  const blob = new Blob([bytes], { type });
  const d = await Promise.race([dlNS, new Promise(r => setTimeout(() => r(null), 3000))]);
  if (d) { try { await d.save({ filename: name, data: blob }); log(`Saved ${name}.`); return; } catch (e) { if (e && e.code === 'declined') { log('Save cancelled.'); return; } } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); log(`Downloaded ${name}.`);
}

const pick = tr => { if (!tr) return; selected = +tr.dataset.id; selFill = tr.dataset.fill !== undefined ? { id: selected, k: +tr.dataset.fill } : null; render();
  const again = $('rows').querySelector(selFill ? `tr[data-id="${selected}"][data-fill="${selFill.k}"]` : `tr[data-id="${selected}"]:not([data-fill])`); if (again) again.focus(); };
$('rows').addEventListener('click', e => pick(e.target.closest('tr')));
$('rows').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e.target.closest('tr')); } });

// ---------------------------------------------------------------- copy (downloads are blocked inside the hosted page)
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); log(`Copied ${what} to the clipboard.`); }
  catch (e) { openPanel('sessions'); const d = $('sessbox').closest('details'); if (d) d.open = true; $('sessbox').value = text; $('sessbox').focus(); $('sessbox').select();
    notify(`The browser blocked the clipboard, so ${what} is in the text box under Sessions, selected: press Ctrl+C (⌘C on a Mac) to copy it.`, 'info', 'sessbox'); }
}
function gridAsText(L, sol) {   // sol: true = the layout's first complete fill (engine.solution for its own layout)
  const f = sol ? fillFor(L) : null;
  const N = engine.N, P = f ? f.grid : (L.best ? L.best.pattern : null);
  const rows = P ? P.trim().split('\n').map(r => r.split(' ')) : null;
  return Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) => {
    const p = rows ? rows[r][c] : null; if (p === '.' || p === '#') return '#';
    return L.g[r][c] ? L.g[r][c].toUpperCase() : (sol && p ? p : '_');
  }).join(' ')).join('\n');
}
$('copygrid').addEventListener('click', () => { const L = currentLayout(); if (L) copy(gridAsText(L, engine.fillsOf(L.id).length > 0) + '\n', 'the grid'); });
$('copysol').addEventListener('click', () => {
  const pf = puzzleFill(); if (!pf) return; const txt = gridAsText(pf.L, true);
  const runs = runsOf(txt.split('\n').map(r => r.split(' ').map(c => c === '#' ? null : c.toLowerCase())), engine.N);
  const list = d => runs.filter(e => e.d === d).map(e => `  r${e.r + 1} c${e.c + 1}: ${e.w.toUpperCase()}`).join('\n');
  copy(`${txt}\n\nAcross:\n${list(0)}\n\nDown:\n${list(1)}\n`, 'the filled crossword');
});
$('run').addEventListener('click', run);
$('stop').addEventListener('click', () => { userStopped = true; if (engine) engine.stop(); if (pool) pool.stop(); log('Stopping…'); });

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
  const all = (await DB.meta()).sort((a, b) => b.savedAt - a.savedAt);
  let loaded = false;
  for (const m of all.slice(0, 1)) {
    const r = await DB.get(m.id); if (!r) continue;
    try { loaded = await loadSession(r, { noSave: true }); }
    catch (e) { log(`Could not load the saved session “${String(r.name || '').slice(0, 80)}”: ${e.message}. It is still in Sessions, where you can delete it.`); notify(`Your last session (“${String(r.name || '').slice(0, 80)}”) could not be loaded: ${e.message}. Starting a new session; the old one is still listed in Sessions.`, 'error'); }
  }
  if (!loaded) startNewSession();
  if (!(await DB.persistent())) log('This browser blocks storage here: sessions last until the page closes. Use Copy to keep one.');
  renderSessions(); render(); ui();
}).catch(e => { $('status').textContent = 'Could not start the search engine'; notify('The search engine could not start: ' + e.message + '. Reload the page to try again.', 'error'); log('Startup error: ' + e.message); });
// ---------------------------------------------------------------- light / dark theme (follows the system until chosen)
function currentTheme() { const t = document.documentElement.dataset.theme; return t === 'light' || t === 'dark' ? t : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
function showTheme() { const dark = currentTheme() === 'dark'; $('themebtn').setAttribute('aria-pressed', dark ? 'true' : 'false'); $('themebtn').textContent = dark ? 'Dark mode: on' : 'Dark mode: off'; }
$('themebtn').addEventListener('click', () => { const t = currentTheme() === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('xwgen-theme', t); } catch (e) {} showTheme(); drawTrack(); drawChart(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', showTheme);
showTheme();

// ---------------------------------------------------------------- collapsible panels (state kept in this browser)
const PANELS_KEY = 'xwgen-panels';
const panelState = (() => { try { return JSON.parse(localStorage.getItem(PANELS_KEY) || '{}'); } catch (e) { return {}; } })();
function setPanel(btn, open, save = true) {
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  const body = document.getElementById(btn.getAttribute('aria-controls')); if (body) body.hidden = !open;
  if (save) { panelState[btn.dataset.panel] = open ? 1 : 0; try { localStorage.setItem(PANELS_KEY, JSON.stringify(panelState)); } catch (e) {} }
  if (open && btn.dataset.panel && btn.dataset.panel.startsWith('stn-')) drawTrack();
}
for (const btn of document.querySelectorAll('[data-panel]')) {
  const key = btn.dataset.panel, def = btn.dataset.default === undefined ? 0 : +btn.dataset.default;
  setPanel(btn, key in panelState ? !!panelState[key] : !!def, false);
  btn.addEventListener('click', () => setPanel(btn, btn.getAttribute('aria-expanded') !== 'true'));
}
// open a panel when something inside it needs attention (e.g. a finished puzzle, an imported layout)
const PANEL_SCREEN = { sessions: 'sessions', puzzle: 'puzzle', layouts: 'results', fams: 'theme', grid: 'generate', progress: 'generate' };
function openPanel(key) {
  if (key === 'log') { openDialog('activity'); return; }
  if (key === 'own') { showScreen('generate', { focus: false }); openDialog('dlg-own'); return; }
  const sc = PANEL_SCREEN[key]; if (sc && sc !== currentScreen) showScreen(sc, { focus: false });
}
// ---------------------------------------------------------------- screens (hash routes #theme, #generate, #results, #puzzle, #sessions)
const SCREENS = ['theme', 'generate', 'results', 'puzzle', 'sessions'];
const SCREEN_NAMES = { theme: 'Theme', generate: 'Generate', results: 'Results', puzzle: 'Puzzle', sessions: 'Sessions' };
let currentScreen = null;
function showScreen(name, opts = {}) {
  if (!SCREENS.includes(name)) return;
  for (const sc of SCREENS) $('screen-' + sc).hidden = sc !== name;
  for (const a of document.querySelectorAll('a[data-screen]')) { if (a.dataset.screen === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  $('screen-name').textContent = SCREEN_NAMES[name]; document.title = `${SCREEN_NAMES[name]} · Crossword generator`;
  currentScreen = name; buildRail();
  try { localStorage.setItem('xwgen-screen', name); } catch (e) {}
  if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  if (opts.focus !== false) { const h = $('h-' + name); h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); window.scrollTo(0, 0); }
  if (name === 'generate') drawTrack();
  if (engine && (name === 'results' || name === 'puzzle')) render();
}
function buildRail() {
  const box = $('railnav'); if (!box) return;
  const hs = [...$('screen-' + currentScreen).querySelectorAll('h2[id], h3[id]')].filter(h => h.offsetParent !== null || h.closest('details'));
  box.innerHTML = hs.map(h => `<li><a href="#${esc(h.id)}">${esc(h.textContent)}</a></li>`).join('');
}
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (SCREENS.includes(h)) showScreen(h); });
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (!a) return; const h = a.getAttribute('href').slice(1);
  if (SCREENS.includes(h)) { e.preventDefault(); if ($('navdlg').open) $('navdlg').close(); showScreen(h); }
  else if (h && $(h) && !SCREENS.includes(h) && $('railnav').contains(a)) { e.preventDefault(); $(h).scrollIntoView({ block: 'start' }); } });
// ---------------------------------------------------------------- drawers: settings open on demand; Cancel (or Escape) puts the values back
let dlgSnap = null;
function openDialog(id, opener) {
  const d = $(id); if (!d || d.open) return;
  dlgSnap = { id, settings: getSettings(), opener: opener || document.activeElement };
  d.showModal(); const f = d.querySelector('.dbody input, .dbody select, .dbody textarea, .dbody button'); if (f) f.focus();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-dialog]'); if (b) openDialog(b.dataset.dialog, b); });
for (const d of document.querySelectorAll('dialog.drawer[id^="dlg-"]')) {
  d.querySelector('[data-done]').addEventListener('click', () => d.close('done'));
  d.querySelector('[data-cancel]').addEventListener('click', () => d.close('cancel'));
  d.addEventListener('close', () => {
    if (dlgSnap && dlgSnap.id === d.id) {
      if (d.returnValue !== 'done') { applySettings(dlgSnap.settings); saveSettings(); groupInfo(); autoLabels && autoLabels(); }
      stationSummaries(); settingsSummaries(); drawTrack();
      const o = dlgSnap.opener; dlgSnap = null; if (o && o.focus) o.focus();
    }
  });
}
for (const id of ['activity', 'navdlg']) $(id).addEventListener('close', () => { const b = id === 'activity' ? $('activitybtn') : $('menubtn'); b.setAttribute('aria-expanded', 'false'); b.focus(); });
$('activitybtn').addEventListener('click', () => { $('activity').showModal(); $('activitybtn').setAttribute('aria-expanded', 'true'); });
$('menubtn').addEventListener('click', () => { $('navdlg').showModal(); $('menubtn').setAttribute('aria-expanded', 'true'); const a = $('navdlg').querySelector('a[aria-current]') || $('navdlg').querySelector('a'); if (a) a.focus(); });
$('openpuzzle').addEventListener('click', () => showScreen('puzzle'));
$('dlmenu').addEventListener('click', e => { if (e.target.closest('.menulist button')) $('dlmenu').open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('dlmenu').open) { $('dlmenu').open = false; $('dlmenu').querySelector('summary').focus(); } });
showScreen((() => { const h = location.hash.slice(1); if (SCREENS.includes(h)) return h; try { const s = localStorage.getItem('xwgen-screen'); if (SCREENS.includes(s)) return s; } catch (e) {} return 'generate'; })(), { focus: false });
// one-line summaries next to each station's Settings button
function stationSummaries() {
  const restart = id => val(id) === 'auto' ? 'auto restarts' : `${val(id)} s restarts`;
  const stop = st => val('stop-' + st) ? (+val('stopw-' + st) ? `stop at ≤ ${val('stopw-' + st)} failing` : 'stop at a fill') : 'no early stop';
  const set = (id, t) => { const e = $(id); if (e) e.textContent = t; };
  set('sum-layout', `${val('min-layout')} min · ${restart('layout-run')} · ${stop('layout')}`);
  set('sum-elite', `${val('min-elite')} min · top ${val('elite-k')} families · ${stop('elite')}`);
  set('sum-full', `${+val('workers') || 1} layouts (one per worker)`);
  const rp = [val('st-repair') && 'window', val('st-flip') && 'flipping', val('st-swap') && 'swaps', val('st-relocate') && 'moves'].filter(Boolean).join(', ') || 'no repair';
  set('sum-fill', `${val('min-fill')} min · ${restart('fill-run')} · ${val('fill-k')} layouts · ${+val('fill-xb') ? `up to ${val('fill-xb')} extra black` : 'hard black limit'}${val('fill-ta') === 'on' ? ' · theme alternates' : val('fill-ta') === 'ab' ? ' · theme alternates A/B test' : ''} · ${rp}`);
}
function settingsSummaries() {
  const set = (id, t) => { const e = $(id); if (e) e.textContent = t; };
  set('sum-grid', `${val('size')} × ${val('size')} · at least ${val('fill')} % white · ${+val('longmax') ? `fill words up to ${val('longmax')} letters` : 'no fill-word length limit'}`);
  set('sum-words', `score ${val('minscore')}+ · ${+val('weakmax') ? `up to ${val('weakmax')} weaker entries at ${val('weakfloor')}+` : 'no weaker entries'} · extra lists ${val('xwextra') ? 'on' : 'off'}`);
  set('sum-speed', `${val('workers')} parallel worker${+val('workers') === 1 ? '' : 's'} · ${[val('al-notify') && 'notification', val('al-sound') && 'sound'].filter(Boolean).join(' and ') || 'no alerts'}`);
}
document.addEventListener('input', () => { stationSummaries(); settingsSummaries(); }); document.addEventListener('change', () => { stationSummaries(); settingsSummaries(); drawTrack(); });
stationSummaries(); settingsSummaries();
// test hook (browser tests): the current engine and session helpers
window.__xw = { get engine() { return engine; }, saveSession, loadSession, renderSessions, DB, shading: () => shading };
}
