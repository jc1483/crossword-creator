// Crossword generator UI: settings, stage runner, live grid, ranking table, sessions.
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

const FIELDS = ['groups', 'size', 'fill', 'minscore', 'workers', 'st-layout', 'min-layout', 'layout-run', 'st-elite', 'min-elite', 'elite-k',
  'st-full', 'full-k', 'st-fill', 'min-fill', 'fill-run', 'fill-k', 'st-repair'];
const val = id => { const e = $(id); return e.type === 'checkbox' ? e.checked : e.value; };
const setVal = (id, v) => { const e = $(id); if (!e || v === undefined) return; if (e.type === 'checkbox') e.checked = !!v; else e.value = v; };
const getSettings = () => Object.fromEntries(FIELDS.map(id => [id, val(id)]));
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } } };

// ---- setup fields
for (let n = 13; n <= 25; n++) $('size').insertAdjacentHTML('beforeend', `<option value="${n}"${n === 23 ? ' selected' : ''}>${n} × ${n}</option>`);
$('workers').value = Math.max(1, Math.min(64, navigator.hardwareConcurrency || 4));
$('groups').value = DEFAULT_GROUPS;
const saved = store.get('xwgen-settings'); if (saved) for (const id of FIELDS) setVal(id, saved[id]);
const hot = window.claude && window.claude.hot;
if (hot) { hot.snapshot(() => ({ settings: getSettings() })); hot.ready(d => { if (d && d.settings) for (const id of FIELDS) setVal(id, d.settings[id]); groupInfo(); drawTrack(); }); }
document.addEventListener('input', () => { store.set('xwgen-settings', getSettings()); groupInfo(); });
document.addEventListener('change', () => { store.set('xwgen-settings', getSettings()); groupInfo(); drawTrack(); });

function groupInfo() {
  const gs = parseGroups($('groups').value), req = gs.filter(g => g.required).length;
  const longest = gs.length ? Math.max(...gs.map(g => Math.min(...g.words.map(w => w.length)))) : 0;
  const N = +val('size');
  $('groupinfo').textContent = `${gs.length} groups (${req} required, ${gs.length - req} optional), ${gs.reduce((a, g) => a + g.words.length, 0)} words in total.` +
    (longest > N ? ` Warning: a group has no word short enough for ${N}×${N}.` : '');
}

// ---- metro track: one segment per station, in that station's colour, with a 45° jog
function drawTrack() {
  const metro = $('metro'), svg = metro.querySelector('svg'), st = [...metro.querySelectorAll('.stn')];
  svg.querySelectorAll('path').forEach(p => p.remove());
  const ys = st.map(s => s.offsetTop + 16);
  for (let i = 0; i < st.length; i++) {
    const y0 = ys[i], y1 = i + 1 < st.length ? ys[i + 1] : st[i].offsetTop + st[i].offsetHeight - 8, x = 19, j = i % 2 ? -10 : 10, m = (y0 + y1) / 2;
    const d = i + 1 < st.length ? `M${x} ${y0}V${m - 10}l${j} 10v0l${-j} 10V${y1}` : `M${x} ${y0}V${y1}`;
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke-width', '10'); p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke', getComputedStyle(st[i]).getPropertyValue('--c').trim() || '#888');
    p.style.opacity = st[i].querySelector('input[type=checkbox]').checked ? 1 : .25;
    svg.appendChild(p);
    st[i].classList.toggle('on', st[i].querySelector('input[type=checkbox]').checked);
  }
}
new ResizeObserver(drawTrack).observe($('metro'));

// ---- log
const logLines = [];
function log(msg) { const t = new Date(); logLines.push(`${t.toTimeString().slice(0, 8)}  ${msg}`); if (logLines.length > 400) logLines.shift(); $('log').textContent = logLines.slice().reverse().join('\n'); }

// ---- load engine assets
let MODULES = null, WORDS = null, workerURL = null;
const lsCache = new Map();
async function b64bytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
async function loadAssets() {
  const t0 = performance.now();
  MODULES = {};
  for (const [k, b] of Object.entries(window.WASM_B64)) MODULES[k] = await WebAssembly.compile(await b64bytes(b));
  workerURL = URL.createObjectURL(new Blob(['(' + CROSSWORD_WORKER.toString() + ')()'], { type: 'text/javascript' }));
  const gz = await b64bytes(window.WORDLIST_GZ_B64);
  const text = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  WORDS = parseWordlist(text);
  $('wlinfo').textContent = `Word list: Crossword Nexus collaborative list (MIT licence), ${WORDS.size.toLocaleString()} entries scored 30+.`;
  log(`Engine ready in ${((performance.now() - t0) / 1000).toFixed(1)}s: 7 WebAssembly tools, ${WORDS.size.toLocaleString()} words.`);
}
$('wlfile').addEventListener('change', async () => {
  const f = $('wlfile').files[0]; if (!f) return;
  WORDS = parseWordlist(await f.text()); lsCache.clear();
  $('wlinfo').textContent = `Word list: ${f.name}, ${WORDS.size.toLocaleString()} entries (lines "word;score", or one word per line = score 50).`;
  log(`Loaded word list ${f.name} (${WORDS.size} entries).`);
});

// ---- session
let engine = null, pool = null, running = false, selected = null, sessKey = null;
function config() {
  const N = +val('size'), fill = +val('fill') / 100;
  return { N, fill, TB: Math.floor(N * N * (1 - fill) + 1e-9), minWhite: Math.ceil(N * N * fill - 1e-9), minScore: +val('minscore'),
    groups: parseGroups(val('groups')), workers: Math.max(1, +val('workers') || 1) };
}
const keyOf = c => JSON.stringify([c.N, c.fill, c.minScore, c.groups]);
function wordsFor(minScore) {
  if (!lsCache.has(minScore)) {
    const words = [...WORDS].filter(([w, s]) => s >= minScore).map(([w]) => w).sort();
    lsCache.set(minScore, { words, set: new Set(words), layscore: new LayScore(words), bytes: new TextEncoder().encode(words.join('\n') + '\n') });
  }
  return lsCache.get(minScore);
}
function newEngine(c) {
  const W = wordsFor(c.minScore);
  engine = new Engine({ pool: null, N: c.N, TB: c.TB, minWhite: c.minWhite, groups: c.groups, wordSet: W.set, layscore: W.layscore, log, onUpdate: scheduleRender });
  sessKey = keyOf(c); selected = null;
  return engine;
}
function saveSession() {
  if (!engine) return;
  const ok = store.set('xwgen-session', { key: sessKey, settings: getSettings(), engine: engine.toJSON() });
  if (!ok) log('Could not save the session in this browser (storage full or blocked). Use Copy session.');
}
function restoreSession(s) {
  for (const id of FIELDS) setVal(id, s.settings[id]);
  const c = config(); newEngine(c); engine.loadJSON(s.engine); groupInfo(); drawTrack(); scheduleRender();
  log(`Restored session: ${engine.layouts.length} layouts${engine.solution ? ', with a filled grid' : ''}.`);
}

// ---- run
const STAGES = ['layout', 'elite', 'full', 'fill'];
function stationState(name, text, active) {
  $('s-' + name).textContent = text || ''; $('stn-' + name).classList.toggle('run', !!active);
}
async function run() {
  const c = config();
  if (!c.groups.length) { log('Add some theme word groups first.'); return; }
  if (!engine || keyOf(c) !== sessKey) { if (engine && engine.layouts.length) log('Grid, fill, word-quality or theme settings changed: starting a new session.'); newEngine(c); }
  const W = wordsFor(c.minScore);
  pool = new Pool(c.workers, () => new Worker(workerURL), MODULES, { 'xw.txt': W.bytes, 'groups.txt': new TextEncoder().encode(groupsFileText(c.groups)) });
  engine.pool = pool; engine.stopFlag = !!engine.solution; running = true; ui();
  log(`Run started: ${c.N}×${c.N}, at most ${c.TB} black squares (${c.minWhite}+ white), ${c.workers} workers.`);
  const t0 = Date.now(); const saver = setInterval(saveSession, 15000);
  const ticker = setInterval(() => { $('status').innerHTML = statusText(); }, 1000);
  try {
    for (const s of STAGES) {
      if (engine.stopFlag) break;
      if (!val('st-' + s)) continue;
      const start = Date.now(); currentStage = s;
      const mins = s === 'full' ? 0 : +val('min-' + s);
      stageEnd = mins ? start + mins * 60000 : 0;
      stationState(s, 'Running…', true);
      if (s === 'layout') await engine.layoutStage({ minutes: mins, runSecs: +val('layout-run') });
      if (s === 'elite') await engine.eliteStage({ minutes: mins, topK: +val('elite-k'), runSecs: +val('layout-run') });
      if (s === 'full') await engine.fullAttempt({ topK: +val('full-k') });
      if (s === 'fill') await engine.fillStage({ minutes: mins, restartSecs: +val('fill-run'), topK: +val('fill-k'), repair: val('st-repair') });
      stationState(s, `Done in ${fmt((Date.now() - start) / 1000)}. ` + stageSummary(s), false);
    }
  } catch (e) { log('Error: ' + e.message); console.error(e); }
  clearInterval(saver); clearInterval(ticker); pool.stop(); pool = null; running = false; currentStage = null;
  log(engine.solution ? 'Finished: the crossword is filled.' : `Run finished after ${fmt((Date.now() - t0) / 1000)}.`);
  saveSession(); render();
}
let currentStage = null, stageEnd = 0;
const fmt = s => s >= 60 ? `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s` : `${Math.round(s)}s`;
function stageSummary(s) {
  const st = engine.stats, best = engine.ranked()[0];
  if (s === 'layout' || s === 'elite') return `${st.layoutRuns} generator runs, ${st.passing} layouts kept, ${st.withStart} with a starting pattern.`;
  if (s === 'full') return best && best.best ? `Best: ${best.best.dead} dead, ${best.best.wipe} failing slots.` : 'No pattern found yet.';
  return engine.solution ? 'Filled!' : best && best.best ? `Best: ${best.best.dead} dead, ${best.best.wipe} failing slots.` : '';
}
function statusText() {
  if (!engine) return 'Ready';
  const busy = pool ? pool.busy : 0, n = pool ? pool.n : +val('workers');
  const best = engine.ranked()[0];
  const b = engine.solution ? '<b>Filled!</b>' : best && best.best ? `best <b>${best.best.dead} dead / ${best.best.wipe} failing</b>` : best ? `best probe <b>${best.probe ? best.probe.cost : '–'}</b>` : 'no layout yet';
  const left = running && stageEnd ? ` · ${fmt(Math.max(0, (stageEnd - Date.now()) / 1000))} left in stage` : '';
  return `${running ? `Running <b>${currentStage || ''}</b> · ${busy}/${n} workers busy${left} · ` : ''}${engine.layouts.length} layouts · ${b}`;
}
function ui() {
  $('run').disabled = running || !MODULES; $('stop').disabled = !running; $('reset').disabled = running;
  $('copysol').disabled = !(engine && engine.solution);
}

// ---- render
let renderTimer = null;
function scheduleRender() { if (!renderTimer) renderTimer = setTimeout(() => { renderTimer = null; render(); }, 400); }
function render() {
  $('status').innerHTML = statusText(); ui();
  if (!engine) return;
  const ranked = engine.ranked();
  if (running) for (const s of STAGES) if (s === currentStage) $('s-' + s).textContent = 'Running… ' + stageSummary(s);
  $('rows').innerHTML = ranked.slice(0, 20).map(L => {
    const best = L.best ? `${L.best.dead} dead, ${L.best.wipe} failing` : '–';
    const sol = engine.solution && engine.solution.layout === L.id ? ' (filled)' : '';
    return `<tr data-id="${L.id}"${selected === L.id ? ' class="sel"' : ''}><td>${L.id}</td><td>${esc(L.family)}</td><td>${best}${sol}</td><td>${L.probe ? (L.probe.cost >= 999 ? 'no start' : L.probe.cost) : '–'}</td><td>${L.score.toFixed(1)}</td><td>${L.feat ? Math.round(L.feat.density * 100) : '–'}%</td></tr>`;
  }).join('');
  const L = (selected && engine.layouts.find(x => x.id === selected)) || (engine.solution && engine.layouts.find(x => x.id === engine.solution.layout)) || ranked[0];
  drawGrid(L);
}
function drawGrid(L) {
  const N = engine ? engine.N : +val('size'), el = $('grid');
  el.style.gridTemplateColumns = `repeat(${N},minmax(0,1fr))`;
  if (!L) { el.innerHTML = Array(N * N).fill('<div></div>').join(''); return; }
  const solved = engine.solution && engine.solution.layout === L.id;
  const P = solved ? engine.solution.grid : (L.best ? L.best.pattern : null);
  const rows = P ? P.trim().split('\n').map(r => r.split(' ')) : null;
  const bad = new Set();
  if (!solved && L.best) for (const [r, c, d, len] of L.best.wipes) for (let i = 0; i < len; i++) bad.add(d ? (r + i) * N + c : r * N + c + i);
  let h = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const t = L.g[r][c], p = rows ? rows[r][c] : null;
    if (p === '.' || p === '#') { h += '<div class="b"></div>'; continue; }
    const cls = [t ? 't' : (solved ? 'f' : ''), bad.has(r * N + c) ? 'x' : ''].filter(Boolean).join(' ');
    const ch = t ? t.toUpperCase() : (solved && p && p !== '_' ? p : '');
    h += `<div${cls ? ` class="${cls}"` : ''}>${ch}</div>`;
  }
  el.innerHTML = h;
  const res = solved ? 'Filled crossword' : L.best ? `${L.best.dead} dead squares, ${L.best.wipe} failing slot${L.best.wipe === 1 ? '' : 's'}` : (L.probe && L.probe.cost >= 999 ? 'Layout only (no starting pattern found)' : 'Layout only (no pattern yet)');
  const white = L.best ? ` · ${L.best.white} white (${(100 * L.best.white / (N * N)).toFixed(1)}%)` : '';
  $('gridcap').innerHTML = `${esc(res)}<small>Layout #${L.id} · ${esc(L.family)} · ${L.placed ? L.placed.length : ''} theme words${white}</small>`;
}
$('rows').addEventListener('click', e => { const tr = e.target.closest('tr'); if (!tr) return; selected = +tr.dataset.id; render(); });

// ---- copy helpers (downloads are blocked inside the hosted page, so export = clipboard)
async function copy(text, what) { try { await navigator.clipboard.writeText(text); log(`Copied ${what} to the clipboard.`); } catch (e) { $('sessbox').style.display = 'block'; $('sessbox').value = text; log(`Clipboard blocked: ${what} is in the box under Session; select and copy it.`); } }
function gridAsText(L, sol) {
  const N = engine.N, P = sol ? engine.solution.grid : (L.best ? L.best.pattern : null);
  const rows = P ? P.trim().split('\n').map(r => r.split(' ')) : null;
  return Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) => {
    const p = rows ? rows[r][c] : null; if (p === '.' || p === '#') return '#';
    return L.g[r][c] ? L.g[r][c].toUpperCase() : (sol && p ? p : '_');
  }).join(' ')).join('\n');
}
$('copygrid').addEventListener('click', () => {
  if (!engine) return; const L = (selected && engine.layouts.find(x => x.id === selected)) || engine.ranked()[0]; if (!L) return;
  copy(gridAsText(L, engine.solution && engine.solution.layout === L.id) + '\n', 'the grid');
});
$('copysol').addEventListener('click', () => {
  const L = engine.layouts.find(x => x.id === engine.solution.layout); const txt = gridAsText(L, true);
  const g = txt.split('\n').map(r => r.split(' ').map(c => c === '#' ? null : c.toLowerCase()));
  const runs = runsOf(g, engine.N);
  copy(txt + '\n\nAcross:\n' + runs.filter(e => e.d === 0).map(e => `  r${e.r + 1} c${e.c + 1}: ${e.w.toUpperCase()}`).join('\n') + '\n\nDown:\n' + runs.filter(e => e.d === 1).map(e => `  r${e.r + 1} c${e.c + 1}: ${e.w.toUpperCase()}`).join('\n') + '\n', 'the filled crossword');
});
$('copysess').addEventListener('click', () => { if (engine) copy(JSON.stringify({ key: sessKey, settings: getSettings(), engine: engine.toJSON() }), 'the session'); });
$('loadsess').addEventListener('click', () => { $('sessbox').style.display = 'block'; $('loadgo').style.display = ''; $('sessbox').focus(); });
$('loadgo').addEventListener('click', () => {
  try { restoreSession(JSON.parse($('sessbox').value)); $('sessbox').value = ''; $('sessbox').style.display = 'none'; $('loadgo').style.display = 'none'; saveSession(); }
  catch (e) { log('That is not a valid session: ' + e.message); }
});
$('run').addEventListener('click', run);
$('stop').addEventListener('click', () => { if (engine) engine.stop(); if (pool) pool.stop(); log('Stopping…'); });
$('reset').addEventListener('click', () => { engine = null; sessKey = null; selected = null; try { localStorage.removeItem('xwgen-session'); } catch (e) {} for (const s of STAGES) stationState(s, '', false); $('rows').innerHTML = ''; drawGrid(null); $('gridcap').innerHTML = 'No layout yet<small>Run the layout search to see the best grid here.</small>'; $('status').textContent = 'Ready'; log('New session.'); ui(); });

// ---- start
groupInfo(); drawTrack(); drawGrid(null);
loadAssets().then(() => {
  const s = store.get('xwgen-session');
  if (s && s.engine && s.engine.layouts && s.engine.layouts.length) restoreSession(s);
  $('status').textContent = engine ? '' : 'Ready'; if (engine) render(); ui();
}).catch(e => { $('status').textContent = 'Could not start the engine: ' + e.message; log('Startup error: ' + e.message); });
}
