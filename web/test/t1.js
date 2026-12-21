const { Worker } = require('worker_threads'); const fs = require('fs');
const mods = {}; for (const t of ['layout','exact4','exact_struct','exact_pat2','patac6','pateval','lnsrepair']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname+'/../wasm/'+t+'.wasm'));
const w = new Worker(__dirname + '/nodeworker.js');
const xw = new Uint8Array(fs.readFileSync('/home/claude/cw/xw6.txt'));
const groups = new Uint8Array(fs.readFileSync('/home/claude/cw/ac/groups27.txt'));
let n = 0;
w.on('message', (m) => {
  if (m.type === 'ready') {
    w.postMessage({ cmd: 'run', id: 1, tool: 'layout', args: [5, 1000000000], env: { N: 23, WALL: 6, GROUPSFILE: 'groups.txt', DICT: 'xw.txt' }, stream: true });
    const P='/tmp/lg_lbench_S8a_0g23r_4_1';
    const f = { 'g.txt': fs.readFileSync(P+'g.txt','utf8'), 't.txt': fs.readFileSync(P+'_theme.txt','utf8'), 'p.txt': fs.readFileSync(P+'_R2best.txt','utf8') };
    const extra = fs.readFileSync(P+'_theme.txt','utf8').split('\n').map(l=>l.split(' ')[0]).join('\n');
    w.postMessage({ cmd: 'run', id: 2, tool: 'pateval', args: ['g.txt','t.txt','d.txt','p.txt'], env: { WIPES: 1 }, files: f, dictExtra: extra });
  } else if (m.type === 'line') { if (m.text.startsWith('BEST')) n++; }
  else if (m.type === 'done') { console.log('job', m.id, 'code', m.code, 'ms', Math.round(m.ms), m.id === 1 ? 'snapshots ' + n : m.stdout, m.stderr.slice(-200)); if (m.id === 2) process.exit(0); }
});
w.postMessage({ cmd: 'init', modules: mods, files: { 'xw.txt': xw, 'groups.txt': groups } });
