// The app runs js/wasm.js; the Node tests run wasm/*.wasm. They must be the same binaries (audit m7 / M11).
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), crypto = require('crypto');
test('js/wasm.js embeds exactly the binaries in web/wasm', () => {
  const window = {}; new Function('window', fs.readFileSync(path.join(__dirname, '../../js/wasm.js'), 'utf8'))(window);
  const names = fs.readdirSync(path.join(__dirname, '../../wasm')).filter(f => f.endsWith('.wasm')).map(f => f.slice(0, -5));
  assert.deepStrictEqual(Object.keys(window.WASM_B64).sort(), names.sort());
  const h = b => crypto.createHash('sha256').update(b).digest('hex');
  for (const n of names) assert.strictEqual(h(Buffer.from(window.WASM_B64[n], 'base64')), h(fs.readFileSync(path.join(__dirname, '../../wasm', n + '.wasm'))), n);
});
