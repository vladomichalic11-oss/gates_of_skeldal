# Web / iPhone version

WebAssembly build of the engine that runs in a browser (tested target:
Safari on iPhone, added to the home screen).

* `platform/web/` - entry point (game runs in a worker thread, SDL is driven
  from the browser main thread via `requestAnimationFrame`)
* `web/shell/` - HTML page: game data loader (ZIP picked by the player and
  stored in IndexedDB), save games in IDBFS, touch toolbar, service worker
  adding COOP/COEP headers (needed for `SharedArrayBuffer`)
* `.github/workflows/web.yml` - builds with Emscripten and publishes to
  GitHub Pages

The game data are **not** part of the page. The player zips the folder of the
original game (the one containing `SKELDAL.DDL`) and picks the ZIP on the
device.

Local build:

```
g++ -std=c++20 -O2 -o /tmp/file_to_base64 libs/file_to_base64.cpp
emcmake cmake -S . -B build-web -DACHIEVEMENTS_BACKEND=none -DHOST_FILE_TO_BASE64=/tmp/file_to_base64
cmake --build build-web
```
