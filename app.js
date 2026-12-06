// Brány Skeldalu - web shell
//
// - keeps the page cross-origin isolated (service worker, see coi-sw.js)
// - lets the player pick a ZIP with the original game data, stores it in
//   the browser (IndexedDB) and extracts it into the in-memory file system
// - keeps save games in IndexedDB (IDBFS mounted at /saves)
// - provides touch controls (right click, keys, on-screen keyboard)
//
// The game data is never uploaded anywhere, it stays on the device.

'use strict';

const BUILD = document.getElementById('build').textContent;
const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const actionsEl = $('actions');
const errorEl = $('error');
const progressEl = $('progress');
const overlay = $('overlay');

const logTail = [];
function remember(line) {
  logTail.push(line);
  if (logTail.length > 40) logTail.shift();
}

function setStatus(text) { statusEl.textContent = text; }
function setProgress(fraction) {
  if (fraction == null) { progressEl.classList.add('hidden'); return; }
  progressEl.classList.remove('hidden');
  progressEl.firstElementChild.style.width = Math.round(fraction * 100) + '%';
}
function setActions(buttons) {
  actionsEl.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = 'btn' + (b.secondary ? ' secondary' : '');
    el.textContent = b.label;
    el.addEventListener('click', b.onClick);
    actionsEl.appendChild(el);
  }
}
function showError(text) {
  overlay.classList.remove('hidden');
  $('app').classList.remove('playing');
  $('lockbtn').classList.add('hidden');
  setProgress(null);
  setStatus('Nastala chyba.');
  errorEl.classList.remove('hidden');
  errorEl.textContent = text + (logTail.length ? '\n\n--- log ---\n' + logTail.slice(-15).join('\n') : '');
  setActions([{ label: 'Reštartovať', onClick: () => location.reload() }]);
}

// ---------------------------------------------------------------- isolation

async function ensureCrossOriginIsolated() {
  if (window.crossOriginIsolated) {
    sessionStorage.removeItem('coiReload');
    return true;
  }
  if (!('serviceWorker' in navigator)) return false;
  await navigator.serviceWorker.register('coi-sw.js');
  await navigator.serviceWorker.ready;
  const tries = Number(sessionStorage.getItem('coiReload') || 0);
  if (tries >= 2) return false;
  sessionStorage.setItem('coiReload', String(tries + 1));
  location.reload();
  return new Promise(() => {}); // page is reloading
}

// ---------------------------------------------------------------- storage

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('skeldal-web', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction('files').objectStore('files').get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Zápis do úložiska zlyhal'));
  });
}
async function dbDelete(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------------------------------------------------------------- zip reader

async function readBytes(blob, start, len) {
  return new DataView(await blob.slice(start, start + len).arrayBuffer());
}

function decodeName(bytes, utf8) {
  try {
    return new TextDecoder(utf8 ? 'utf-8' : 'latin1').decode(bytes);
  } catch (e) {
    return String.fromCharCode(...bytes);
  }
}

async function listZip(blob) {
  const tailLen = Math.min(blob.size, 65557);
  const tail = await readBytes(blob, blob.size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Súbor nie je platný ZIP archív.');
  let count = tail.getUint16(eocd + 10, true);
  let cdSize = tail.getUint32(eocd + 12, true);
  let cdOffset = tail.getUint32(eocd + 16, true);

  if (cdOffset === 0xffffffff || count === 0xffff) { // ZIP64
    const locPos = eocd - 20;
    if (locPos < 0 || tail.getUint32(locPos, true) !== 0x07064b50) throw new Error('Nepodporovaný ZIP64 archív.');
    const z64pos = Number(tail.getBigUint64(locPos + 8, true));
    const z64 = await readBytes(blob, z64pos, 56);
    count = Number(z64.getBigUint64(32, true));
    cdSize = Number(z64.getBigUint64(40, true));
    cdOffset = Number(z64.getBigUint64(48, true));
  }

  const cd = await readBytes(blob, cdOffset, cdSize);
  const entries = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (cd.getUint32(p, true) !== 0x02014b50) throw new Error('Poškodený ZIP archív.');
    const flags = cd.getUint16(p + 8, true);
    const method = cd.getUint16(p + 10, true);
    let compSize = cd.getUint32(p + 20, true);
    let size = cd.getUint32(p + 24, true);
    const nameLen = cd.getUint16(p + 28, true);
    const extraLen = cd.getUint16(p + 30, true);
    const commentLen = cd.getUint16(p + 32, true);
    let offset = cd.getUint32(p + 42, true);
    const name = decodeName(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen), flags & 0x800);
    // ZIP64 extra field
    let e = p + 46 + nameLen;
    const eEnd = e + extraLen;
    while (e + 4 <= eEnd) {
      const id = cd.getUint16(e, true);
      const len = cd.getUint16(e + 2, true);
      if (id === 1) {
        let q = e + 4;
        if (size === 0xffffffff) { size = Number(cd.getBigUint64(q, true)); q += 8; }
        if (compSize === 0xffffffff) { compSize = Number(cd.getBigUint64(q, true)); q += 8; }
        if (offset === 0xffffffff) { offset = Number(cd.getBigUint64(q, true)); q += 8; }
      }
      e += 4 + len;
    }
    entries.push({ name: name.replace(/\\/g, '/'), method, compSize, size, offset, flags });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readZipEntry(blob, entry) {
  const lh = await readBytes(blob, entry.offset, 30);
  if (lh.getUint32(0, true) !== 0x04034b50) throw new Error('Poškodený ZIP: ' + entry.name);
  const start = entry.offset + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
  const data = blob.slice(start, start + entry.compSize);
  if (entry.flags & 1) throw new Error('ZIP je zaheslovaný, to nie je podporované.');
  if (entry.method === 0) return new Uint8Array(await data.arrayBuffer());
  if (entry.method === 8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Prehliadač nevie rozbaľovať ZIP (treba iOS 16.4 alebo novší).');
    const stream = data.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error('Nepodporovaná kompresia (' + entry.method + ') v súbore ' + entry.name);
}

// Finds the folder with SKELDAL.DDL inside the archive.
function findGameRoot(entries) {
  for (const e of entries) {
    const lower = e.name.toLowerCase();
    if (lower.startsWith('__macosx/')) continue;
    if (lower === 'skeldal.ddl' || lower.endsWith('/skeldal.ddl')) {
      return e.name.substring(0, e.name.length - 'skeldal.ddl'.length);
    }
  }
  return null;
}

// ---------------------------------------------------------------- game data

async function getStoredData() {
  try { return await dbGet('game.zip'); } catch (e) { console.warn(e); return null; }
}

async function storeData(file) {
  setStatus('Ukladám dáta hry do telefónu…');
  try {
    await dbPut('game.zip', file);
  } catch (e) {
    // some browsers can't store a File directly, store a plain Blob instead
    const buf = await file.arrayBuffer();
    await dbPut('game.zip', new Blob([buf], { type: 'application/zip' }));
  }
}

async function pickData() {
  const input = $('file-input');
  input.value = '';
  input.onchange = async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      setActions([]);
      setStatus('Kontrolujem ZIP…');
      const entries = await listZip(file);
      if (findGameRoot(entries) === null) {
        setStatus('V tomto ZIPe som nenašiel súbor SKELDAL.DDL. Zabaľ celý priečinok s hrou a skús znova.');
        setActions([{ label: 'Vybrať ZIP s hrou', onClick: pickData }]);
        return;
      }
      await storeData(file);
      showReady(await getStoredData());
    } catch (e) {
      showError(String(e && e.message || e));
    }
  };
  input.click();
}

function formatSize(bytes) {
  return (bytes / (1024 * 1024)).toFixed(0) + ' MB';
}

function showNeedData() {
  setStatus('Na hranie potrebuješ pôvodné dáta hry. Celý priečinok s hrou zabaľ do ZIP (napr. na počítači), ' +
            'ulož si ho do Súborov v iPhone a vyber ho tu. Dáta zostanú len v tvojom telefóne.');
  setActions([{ label: 'Vybrať ZIP s hrou', onClick: pickData }]);
}

function showReady(blob) {
  setStatus('Dáta hry sú pripravené (' + formatSize(blob.size) + ').');
  setActions([
    { label: 'Hrať', onClick: () => startGame(blob) },
    { label: 'Možnosti', secondary: true, onClick: () => Options.open() },
    { label: 'Obnoviť zo zálohy', secondary: true, onClick: () => Backup.pickRestore((n) => {
      toast(`Záloha načítaná (${n} súborov) – obnoví sa po ťuknutí na Hrať.`, 5000);
    }) },
    { label: 'Zmeniť dáta hry', secondary: true, onClick: async () => { await dbDelete('game.zip'); showNeedData(); } },
  ]);
}

// ---------------------------------------------------------------- offline

// download the engine into the service worker cache in advance, so the game
// starts offline even if it was never played online with this build
function precacheEngine() {
  if (!navigator.onLine || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
  setTimeout(() => {
    for (const f of ['skeldal.js', 'skeldal.wasm']) {
      fetch(f + '?v=' + encodeURIComponent(BUILD)).then((r) => r.arrayBuffer()).catch(() => {});
    }
  }, 1500);
}

// ---------------------------------------------------------------- runtime

let runtimeReady;
let gameStarted = false;
function loadRuntime() {
  if (runtimeReady) return runtimeReady;
  runtimeReady = new Promise((resolve, reject) => {
    window.Module = {
      canvas: $('canvas'),
      noInitialRun: true,
      print: (t) => { console.log(t); remember(t); },
      printErr: (t) => { console.warn(t); remember(t); },
      locateFile: (path) => path + '?v=' + encodeURIComponent(BUILD),
      onRuntimeInitialized: () => resolve(window.Module),
      onAbort: (what) => showError('Hra spadla: ' + what),
      onGameError: (msg) => showError(msg),
      onWorkerCrash: (stack) => showError('Hra spadla:\n' + stack),
      onGameExit: () => {
        syncSaves();
        overlay.classList.remove('hidden');
        $('app').classList.remove('playing');
  $('lockbtn').classList.add('hidden');
        setStatus('Hra bola ukončená.');
        setActions([{ label: 'Hrať znova', onClick: () => location.reload() }]);
      },
      onRightClickUsed: () => Controls.rightClickUsed(),
      onCtrlClickUsed: () => Controls.ctrlClickUsed(),
      onFramePresented: () => HDFilter.onFrame(),
      onAchievement: (id) => Achievements.unlock(id),
    };
    const s = document.createElement('script');
    s.src = 'skeldal.js?v=' + encodeURIComponent(BUILD);
    s.onerror = () => reject(new Error('Nepodarilo sa načítať skeldal.js'));
    document.body.appendChild(s);
  });
  return runtimeReady;
}

function syncfs(populate) {
  return new Promise((resolve) => {
    Module.FS.syncfs(populate, (err) => {
      if (err) console.warn('syncfs', err);
      resolve();
    });
  });
}

let syncing = false;
async function syncSaves() {
  if (syncing || !window.Module || !Module.FS) return;
  syncing = true;
  try { await syncfs(false); } finally { syncing = false; }
}

const WEB_INI = `
[paths]
root=/game/
savegame=/saves

[video]
fullscreen=off
window_width=640
window_height=480
aspect_ratio=4:3
crt_filter=none
cursor_size=100

[audio]

[controller]
enabled=off
`;

async function extractGame(Module, blob) {
  const FS = Module.FS;
  const entries = await listZip(blob);
  const root = findGameRoot(entries);
  if (root === null) throw new Error('V uložených dátach chýba SKELDAL.DDL.');
  const files = entries.filter((e) => e.name.startsWith(root) && !e.name.endsWith('/') &&
                                       !e.name.toLowerCase().startsWith('__macosx/') && !/(^|\/)\._/.test(e.name));
  const total = files.reduce((a, e) => a + e.size, 0) || 1;
  let done = 0;
  FS.mkdirTree('/game');
  for (const e of files) {
    const rel = e.name.substring(root.length);
    const path = '/game/' + rel;
    const dir = path.substring(0, path.lastIndexOf('/'));
    if (dir) FS.mkdirTree(dir);
    const data = await readZipEntry(blob, e);
    FS.writeFile(path, data);
    done += e.size;
    setProgress(done / total);
  }
  // our own config is used, the one from the PC version may have paths
  // that don't exist here
  FS.writeFile('/skeldal_web.ini', WEB_INI);
}

async function startGame(blob) {
  try {
    setActions([]);
    setStatus('Spúšťam engine…');
    setProgress(0);
    const Module = await loadRuntime();

    setStatus('Načítavam uložené pozície…');
    const FS = Module.FS;
    FS.mkdirTree('/saves');
    const idbfs = (typeof IDBFS !== 'undefined' && IDBFS) || Module.IDBFS || (FS.filesystems && FS.filesystems.IDBFS);
    if (!idbfs) throw new Error('IDBFS nie je dostupný');
    FS.mount(idbfs, {}, '/saves');
    await syncfs(true);
    const restored = await Backup.applyPending(Module);
    if (restored) { await syncfs(false); toast(`Obnovené zo zálohy: ${restored} súborov`, 4000); }

    setStatus('Rozbaľujem dáta hry…');
    await extractGame(Module, blob);
    setProgress(null);

    overlay.classList.add('hidden');
    $('app').classList.add('playing');
    $('lockbtn').classList.remove('hidden');
    setInterval(syncSaves, 4000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) syncSaves(); });
    window.addEventListener('pagehide', syncSaves);

    Options.apply();
    gameStarted = true;
    Gestures.showHintOnce();
    Module.callMain(['-f', '/skeldal_web.ini']);
    whenDisplayReady();
  } catch (e) {
    showError(String(e && e.message || e));
  }
}

// ---------------------------------------------------------------- controls

// SDL scancodes
const SC = { ENTER: 40, ESC: 41, BACKSPACE: 42, TAB: 43, SPACE: 44 };

function pushKey(scancode, shift) {
  if (window.Module && Module._web_push_key) Module._web_push_key(scancode, shift ? 1 : 0, 0);
}

function charToScancode(ch) {
  const lower = ch.toLowerCase();
  if (lower >= 'a' && lower <= 'z') return [4 + lower.charCodeAt(0) - 97, ch !== lower];
  if (ch >= '1' && ch <= '9') return [30 + ch.charCodeAt(0) - 49, false];
  const table = {
    '0': [39, false], ' ': [44, false], '-': [45, false], '_': [45, true], '=': [46, false], '+': [46, true],
    '.': [55, false], ',': [54, false], '/': [56, false], '?': [56, true], ';': [51, false], ':': [51, true],
    "'": [52, false], '"': [52, true], '!': [30, true], '(': [38, true], ')': [39, true],
  };
  return table[ch] || null;
}

// ---------------------------------------------------------------- display

const DISPLAY_MODES = [
  { name: 'ostrý', desc: 'Ostrý obraz v plnom rozlíšení displeja' },
  { name: 'hladký', desc: 'Hladký (vyhladené pixely)' },
  { name: 'CRT', desc: 'Retro CRT – riadky ako na starom monitore' },
  { name: 'HD', desc: 'HD filter – zaostrený a vyhladený obraz' },
];
const DISPLAY_ORDER = [0, 1, 3, 2];  // ostrý → hladký → HD → CRT
const MODE_HD = 3;
let displayMode = Number(localStorage.getItem('skeldal.display') || 0) % DISPLAY_MODES.length;

let toastTimer;
function toast(text, ms) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms || 1600);
}

// render at the real pixel resolution of the screen (in HD mode the game
// renders 1:1 and the HD filter scales it to the screen)
function syncCanvasSize() {
  if (!window.Module || !Module._web_set_canvas_size) return false;
  if (HDFilter.isEnabled()) {
    HDFilter.resize();
    return Module._web_set_canvas_size(HDFilter.size[0], HDFilter.size[1]) === 1;
  }
  const r = $('canvas').getBoundingClientRect();
  if (r.width < 10) return false;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  return Module._web_set_canvas_size(w, h) === 1;
}

function applyDisplayMode() {
  if (!window.Module || !Module._web_set_display_mode) return false;
  const hd = displayMode === MODE_HD && HDFilter.setEnabled(true);
  if (!hd) HDFilter.setEnabled(false);
  if (displayMode === MODE_HD && !hd) displayMode = 0;   // no WebGL: fall back to sharp
  syncCanvasSize();
  return Module._web_set_display_mode(hd ? 0 : displayMode) === 1;
}

// the SDL window is created a moment after the game starts
function whenDisplayReady() {
  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    if ((syncCanvasSize() && applyDisplayMode()) || tries > 60) clearInterval(timer);
  }, 250);
  let resizeTimer;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(syncCanvasSize, 150);
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
}

function cycleDisplayMode() {
  displayMode = DISPLAY_ORDER[(DISPLAY_ORDER.indexOf(displayMode) + 1) % DISPLAY_ORDER.length];
  try { localStorage.setItem('skeldal.display', String(displayMode)); } catch (e) { /* ignore */ }
  applyDisplayMode();
  toast(DISPLAY_MODES[displayMode].desc);
}

function setupControls() {
  Controls.init();
  Gestures.init();
  Options.init();
  Bestiary.init();
  Achievements.init();
  Quests.init();
  Smith.init();
  Elfir.init();

  const input = $('kbd-input');
  const stop = (ev) => ev.stopPropagation();
  input.addEventListener('keyup', stop);
  input.addEventListener('keypress', stop);
  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Backspace') { pushKey(SC.BACKSPACE); ev.preventDefault(); }
    else if (ev.key === 'Enter') { pushKey(SC.ENTER); ev.preventDefault(); }
    else if (ev.key === 'Escape') { pushKey(SC.ESC); ev.preventDefault(); }
  });
  input.addEventListener('input', () => {
    for (const ch of input.value) {
      const sc = charToScancode(ch);
      if (sc) pushKey(sc[0], sc[1]);
    }
    input.value = '';
  });

  // iOS: keep the page from scrolling / zooming
  document.addEventListener('touchmove', (ev) => {
    if (ev.target !== input && !ev.target.closest('#picker-list, .sheet-body')) ev.preventDefault();
  }, { passive: false });
  document.addEventListener('gesturestart', (ev) => ev.preventDefault());

  // iOS: audio may only start after a touch
  const resumeAudio = () => {
    try {
      const ctx = window.Module && Module.SDL2 && Module.SDL2.audioContext;
      if (ctx && ctx.state !== 'running') ctx.resume();
    } catch (e) { /* ignore */ }
  };
  document.addEventListener('touchend', resumeAudio, true);
  document.addEventListener('click', resumeAudio, true);
}

// ---------------------------------------------------------------- start

try {
  new BroadcastChannel('skeldal-crash').onmessage = (ev) => showError('Hra spadla:\n' + ev.data);
} catch (e) { /* ignore */ }

window.addEventListener('error', (e) => {
  if (!gameStarted) return;
  setTimeout(() => {   // a more detailed report from the worker may follow
    if (errorEl.classList.contains('hidden')) showError('Hra spadla: ' + (e.message || e));
  }, 500);
});

(async function main() {
  try {
    if (!(await ensureCrossOriginIsolated())) {
      showError('Prehliadač nepovolil viacvláknový režim (SharedArrayBuffer). ' +
                'Skús stránku otvoriť znova, prípadne aktualizuj iOS.');
      return;
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    setupControls();
    const blob = await getStoredData();
    if (blob) showReady(blob); else showNeedData();
    precacheEngine();
  } catch (e) {
    showError(String(e && e.message || e));
  }
})();
