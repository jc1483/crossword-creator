// Node adapter: run js/worker.js inside worker_threads with browser-like globals.
const { parentPort } = require('worker_threads');
const fs = require('fs');
globalThis.postMessage = (m) => parentPort.postMessage(m);
(0, eval)(fs.readFileSync(__dirname + '/../js/worker.js', 'utf8') + '\nCROSSWORD_WORKER();');
parentPort.on('message', (m) => globalThis.onmessage({ data: m }));
