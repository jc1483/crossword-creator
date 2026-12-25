// Crossword worker: runs one WebAssembly (WASI) tool at a time with an in-memory file system.
// Messages in:  {cmd:'init', modules:{name:WebAssembly.Module}, files:{name:Uint8Array}}
//               {cmd:'put', files:{name:Uint8Array}}
//               {cmd:'run', id, tool, args:[...], env:{...}, files:{name:Uint8Array|string}, dictExtra?:string}
// Messages out: {type:'line', id, fd, text}   (stdout lines streamed while the tool runs)
//               {type:'done', id, code, stdout, stderr, ms}
// The whole worker lives in one function so the page can start it from a blob: URL (works from file:// too).
function CROSSWORD_WORKER() {
const MODULES = {};
const STORE = {};          // persistent files (word list etc.)
const enc = new TextEncoder(), dec = new TextDecoder();

class ExitError { constructor(code) { this.code = code; } }

function runWasi(module, args, env, files, onLine) {
  // files: name -> Uint8Array (read-only view) ; written files go to out
  let mem = null;
  const fds = new Map();   // fd -> {kind:'file'|'dir'|'std', name, data, pos, out?}
  fds.set(0, { kind: 'std' }); fds.set(1, { kind: 'std' }); fds.set(2, { kind: 'std' });
  fds.set(3, { kind: 'dir', name: '/' });
  let nextFd = 4;
  const outBuf = ['', '', ''];
  const stdoutAll = [], stderrTail = [];
  const view = () => new DataView(mem.buffer);
  const u8 = () => new Uint8Array(mem.buffer);
  const argBytes = args.map(a => enc.encode(a + '\0'));
  const envBytes = Object.entries(env).map(([k, v]) => enc.encode(`${k}=${v}\0`));
  const t0 = performance.now();
  function emit(fd, s) {
    outBuf[fd] += s;
    let i;
    while ((i = outBuf[fd].indexOf('\n')) >= 0) {
      const line = outBuf[fd].slice(0, i); outBuf[fd] = outBuf[fd].slice(i + 1);
      if (fd === 1) { stdoutAll.push(line); if (onLine) onLine(line); }
      else { stderrTail.push(line); if (stderrTail.length > 300) stderrTail.shift(); }
    }
  }
  const norm = p => p.replace(/^\.\//, '').replace(/^\/+/, '');
  const imp = {
    args_get(argv, buf) { const v = view(), m = u8(); for (const b of argBytes) { v.setUint32(argv, buf, true); argv += 4; m.set(b, buf); buf += b.length; } return 0; },
    args_sizes_get(c, s) { const v = view(); v.setUint32(c, argBytes.length, true); v.setUint32(s, argBytes.reduce((a, b) => a + b.length, 0), true); return 0; },
    environ_get(ev, buf) { const v = view(), m = u8(); for (const b of envBytes) { v.setUint32(ev, buf, true); ev += 4; m.set(b, buf); buf += b.length; } return 0; },
    environ_sizes_get(c, s) { const v = view(); v.setUint32(c, envBytes.length, true); v.setUint32(s, envBytes.reduce((a, b) => a + b.length, 0), true); return 0; },
    clock_time_get(id, prec, out) {
      const ns = id === 0 ? BigInt(Date.now()) * 1000000n : BigInt(Math.round((performance.now() - t0) * 1e6)) + 1000000000n;
      view().setBigUint64(out, ns, true); return 0;
    },
    random_get(buf, len) { const a = new Uint8Array(len); for (let i = 0; i < len; i++) a[i] = (Math.random() * 256) | 0; u8().set(a, buf); return 0; },
    proc_exit(code) { throw new ExitError(code); },
    fd_fdstat_get(fd, out) {
      const f = fds.get(fd); if (!f) return 8;
      const v = view(); v.setUint8(out, f.kind === 'dir' ? 3 : f.kind === 'std' ? 2 : 4); v.setUint16(out + 2, 0, true);
      v.setBigUint64(out + 8, 0xffffffffffffffffn, true); v.setBigUint64(out + 16, 0xffffffffffffffffn, true); return 0;
    },
    fd_prestat_get(fd, out) { if (fd !== 3) return 8; const v = view(); v.setUint8(out, 0); v.setUint32(out + 4, 1, true); return 0; },
    fd_prestat_dir_name(fd, p, len) { if (fd !== 3) return 8; u8()[p] = 47; return 0; },
    path_open(dirfd, dirflags, p, plen, oflags, rb, ri, fdflags, outFd) {
      const name = norm(dec.decode(u8().slice(p, p + plen)));
      let data = files[name];
      const creat = oflags & 1, trunc = oflags & 8;
      if (data === undefined) {
        if (!creat) return 44;          // ENOENT
        data = new Uint8Array(0);
      }
      const fd = nextFd++;
      fds.set(fd, { kind: 'file', name, data: trunc ? new Uint8Array(0) : data, pos: 0, writable: !!creat });
      view().setUint32(outFd, fd, true); return 0;
    },
    fd_read(fd, iovs, n, nread) {
      const f = fds.get(fd); if (!f) return 8;
      const v = view(), m = u8(); let tot = 0;
      if (f.kind === 'std') { v.setUint32(nread, 0, true); return 0; }
      for (let i = 0; i < n; i++) {
        const ptr = v.getUint32(iovs + 8 * i, true), len = v.getUint32(iovs + 8 * i + 4, true);
        const k = Math.min(len, f.data.length - f.pos); if (k <= 0) break;
        m.set(f.data.subarray(f.pos, f.pos + k), ptr); f.pos += k; tot += k; if (k < len) break;
      }
      v.setUint32(nread, tot, true); return 0;
    },
    fd_write(fd, iovs, n, nw) {
      const v = view(), m = u8(); let tot = 0; const f = fds.get(fd); if (!f) return 8;
      for (let i = 0; i < n; i++) {
        const ptr = v.getUint32(iovs + 8 * i, true), len = v.getUint32(iovs + 8 * i + 4, true);
        const chunk = m.slice(ptr, ptr + len); tot += len;
        if (f.kind === 'std') emit(fd, dec.decode(chunk));
        else { const nd = new Uint8Array(Math.max(f.data.length, f.pos + len)); nd.set(f.data); nd.set(chunk, f.pos); f.data = nd; f.pos += len; files[f.name] = nd; }
      }
      v.setUint32(nw, tot, true); return 0;
    },
    fd_seek(fd, off, whence, out) {
      const f = fds.get(fd); if (!f || f.kind !== 'file') return 8;
      const o = Number(off); f.pos = whence === 0 ? o : whence === 1 ? f.pos + o : f.data.length + o;
      view().setBigUint64(out, BigInt(f.pos), true); return 0;
    },
    fd_close(fd) { fds.delete(fd); return 0; },
  };
  const inst = new WebAssembly.Instance(module, { wasi_snapshot_preview1: imp });
  mem = inst.exports.memory;
  let code = 0;
  try { inst.exports._start(); }
  catch (e) { if (e instanceof ExitError) code = e.code; else { code = -1; stderrTail.push('CRASH: ' + e); } }
  if (outBuf[1]) { stdoutAll.push(outBuf[1]); if (onLine) onLine(outBuf[1]); }
  return { code, stdout: stdoutAll.join('\n'), stderr: stderrTail.join('\n'), memMB: Math.round(mem.buffer.byteLength / 1048576) };
}

function concat(a, b) { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; }

onmessage = (ev) => {
  const m = ev.data;
  if (m.cmd === 'init') { Object.assign(MODULES, m.modules); Object.assign(STORE, m.files || {}); postMessage({ type: 'ready' }); return; }
  if (m.cmd === 'put') { Object.assign(STORE, m.files); return; }
  if (m.cmd === 'run') {
    const t = performance.now();
    const files = Object.assign({}, STORE);
    for (const [k, v] of Object.entries(m.files || {})) files[k] = typeof v === 'string' ? enc.encode(v) : v;
    const stream = !!m.stream;
    let res;
    try {
      if (m.dictExtra !== undefined) {
        if (!STORE['xw.txt']) throw new Error('no word list loaded in this worker');
        files['d.txt'] = concat(m.budget && STORE['xwb.txt'] ? concat(STORE['xw.txt'], STORE['xwb.txt']) : STORE['xw.txt'], enc.encode('\n' + m.dictExtra + '\n'));
      }
      res = runWasi(MODULES[m.tool], [m.tool, ...m.args.map(String)], m.env || {}, files,
        stream ? (line) => postMessage({ type: 'line', id: m.id, text: line }) : null);
    } catch (e) { res = { code: -2, stdout: '', stderr: 'host error: ' + e }; }
    postMessage({ type: 'done', id: m.id, ms: performance.now() - t, ...res });
  }
};
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) CROSSWORD_WORKER();
