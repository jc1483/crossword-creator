const { Worker } = require('worker_threads'); const fs = require('fs');
const mods = {}; for (const t of ['layout','patac6','lnsrepair','exact_pat2']) mods[t] = new WebAssembly.Module(fs.readFileSync(__dirname+'/../wasm/'+t+'.wasm'));
const w = new Worker(__dirname + '/nodeworker.js');
const P='/tmp/lg_lbench_S8a_0g23r_4_1';
const f = { 'g.txt': fs.readFileSync(P+'g.txt','utf8'), 't.txt': fs.readFileSync(P+'_theme.txt','utf8'), 's.txt': fs.readFileSync(P+'_rkbest.txt','utf8') };
const extra = fs.readFileSync(P+'_theme.txt','utf8').split('\n').map(l=>l.split(' ')[0]).join('\n');
let n=0;
w.on('message', (m) => {
  if (m.type === 'ready') {
    w.postMessage({ cmd: 'run', id: 1, tool: 'patac6', args: ['g.txt','t.txt','d.txt',116,1e9,20,7,3.0,'s.txt'], env: { WALL: 20 }, files: f, dictExtra: extra });
    w.postMessage({ cmd: 'run', id: 2, tool: 'layout', args: [3, 1e9], env: { N: 23, WALL: 10, GROUPSFILE: 'groups.txt', DICT: 'xw.txt' } });
    w.postMessage({ cmd: 'run', id: 3, tool: 'exact_pat2', args: ['g.txt','t.txt','d.txt',116,1,300000,100000,1,23], files: f, dictExtra: extra });
  } else if (m.type === 'done') { console.log('job', m.id, 'mem MB', m.memMB, 'ms', Math.round(m.ms), (m.stdout.match(/BESTSTATE.*/)||[''])[0], m.stderr.split('\n').slice(-1)[0]); if (++n === 3) process.exit(0); }
});
w.postMessage({ cmd: 'init', modules: mods, files: { 'xw.txt': new Uint8Array(fs.readFileSync('/home/claude/cw/xw6.txt')), 'groups.txt': new Uint8Array(fs.readFileSync('/home/claude/cw/ac/groups27.txt')) } });
