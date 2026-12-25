# builds every C tool to WebAssembly (needs: pip install ziglang==0.13.0; that version reproduces the committed binaries)
set -e
Z="python3 -m ziglang cc --target=wasm32-wasi -O3 -s -mcpu=generic+simd128+bulk_memory+sign_ext+nontrapping_fptoint -D_WASI_EMULATED_PROCESS_CLOCKS -lwasi-emulated-process-clocks -D_WASI_EMULATED_SIGNAL -lwasi-emulated-signal -Wl,-z,stack-size=16777216 -w"
$Z -o ../wasm/layout.wasm layout.c -lm
$Z -DSTRUCT=1 -o ../wasm/exact_struct.wasm exact_struct.c -lm
$Z -DSTRUCT=2 -o ../wasm/exact4.wasm exact4.c -lm
$Z -DSTRUCT=2 -DPRINTPAT=1 -o ../wasm/exact_pat2.wasm exact_pat2.c -lm
$Z -DPREFLONG=2 -DMAXFILL=12 -o ../wasm/lnsrepair.wasm lnsrepair.c -lm
$Z -DDW=60.0 -DSW=60.0 -o ../wasm/patac6.wasm patac6.c -lm
$Z -o ../wasm/pateval.wasm pateval.c -lm
$Z -o ../wasm/acsolve.wasm acsolve.c -lm
$Z -o ../wasm/jointrep.wasm jointrep.c -lm
