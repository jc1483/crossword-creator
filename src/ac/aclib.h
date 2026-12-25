// The fill engine lives in web/src/aclib.h (the source of the app's WebAssembly). This header forwards to it so the
// research tools here use the same, fixed engine (the old copy had the restart level-reuse bug fixed in CLAUDE.md entry 80).
#include "../../web/src/aclib.h"
