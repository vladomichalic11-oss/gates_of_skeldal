// Brány Skeldalu - options (difficulty, hunger) and the bestiary page

'use strict';

const Options = (() => {
  const KEY = 'skeldal.options';
  const DIFFICULTY = [
    { name: 'Ľahká', desc: 'príšery 75 %, obnovuje sa 15 %, elity 3 %' },
    { name: 'Normálna', desc: 'pôvodná sila, obnovuje sa 25 %, elity 5 %' },
    { name: 'Ťažká', desc: 'príšery 130 %, obnovuje sa 35 %, elity 8 %' },
    { name: 'Hardcore', desc: 'príšery 160 %, obnovuje sa 45 %, elity 12 %' },
  ];
  const HUNGER = [
    { name: 'Pôvodný', desc: 'jedlo a voda ubúdajú ako v pôvodnej hre' },
    { name: 'Polovičný', desc: 'jedlo a voda ubúdajú o polovicu pomalšie' },
    { name: 'Vypnutý', desc: 'hlad ani smäd neexistujú' },
  ];
  let opts = { difficulty: 1, hunger: 0 };
  try { Object.assign(opts, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* ignore */ }

  function apply() {
    if (window.Module && Module._web_set_options) Module._web_set_options(opts.difficulty, opts.hunger);
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch (e) { /* ignore */ }
    apply();
  }

  function segment(container, items, value, onPick) {
    container.innerHTML = '';
    const seg = document.createElement('div');
    seg.className = 'opt-seg';
    const desc = document.createElement('div');
    desc.className = 'opt-desc';
    items.forEach((it, i) => {
      const b = document.createElement('div');
      b.textContent = it.name;
      if (i === value) b.classList.add('active');
      b.addEventListener('click', () => { onPick(i); });
      seg.appendChild(b);
    });
    desc.textContent = items[value].desc;
    container.appendChild(seg);
    container.appendChild(desc);
  }

  function render() {
    segment(document.getElementById('opt-difficulty'), DIFFICULTY, opts.difficulty, (i) => {
      opts.difficulty = i; save(); render();
    });
    segment(document.getElementById('opt-hunger'), HUNGER, opts.hunger, (i) => {
      opts.hunger = i; save(); render();
    });
  }

  function open() {
    render();
    document.getElementById('options').classList.remove('hidden');
  }
  function close() {
    document.getElementById('options').classList.add('hidden');
  }

  function init() {
    document.getElementById('options-close').addEventListener('click', close);
    document.getElementById('opt-backup').addEventListener('click', () => Backup.backup());
    document.getElementById('opt-diag').addEventListener('click', () => { close(); Diag.open(false); });
    document.getElementById('opt-restore').addEventListener('click', () => Backup.pickRestore((n) => {
      toast(`Záloha načítaná (${n} súborov). Pozície sa obnovia po reštarte appky – zavri ju a otvor znova.`, 6000);
    }));
  }

  return { init, open, close, apply, get: () => opts };
})();

const Bestiary = (() => {
  const MILESTONES = [
    { kills: 25, text: '+5 % zranenie' },
    { kills: 100, text: '+10 % zranenie, −5 % utŕžené zranenie' },
    { kills: 250, text: '+15 % zranenie, −10 % utŕžené zranenie' },
  ];

  function readList() {
    if (!window.Module || !Module._web_get_bestiary || !Module.HEAPU8) return [];
    const ptr = Module._web_get_bestiary();
    const heap = Module.HEAPU8;
    let end = ptr;
    while (heap[end] !== 0 && end - ptr < 100000) end++;
    const bytes = heap.slice(ptr, end);
    let text;
    try { text = new TextDecoder('windows-1250').decode(bytes); }
    catch (e) { text = new TextDecoder().decode(bytes); }
    try { return JSON.parse(text); } catch (e) { return []; }
  }

  function render() {
    const list = readList().sort((a, b) => b.k - a.k);
    const box = document.getElementById('bestiary-list');
    box.innerHTML = '';
    if (!list.length) {
      box.innerHTML = '<div class="best-empty">Zatiaľ si nezabil žiadnu príšeru.</div>';
      return;
    }
    for (const m of list) {
      const reached = MILESTONES.filter((x) => m.k >= x.kills);
      const next = MILESTONES.find((x) => m.k < x.kills);
      const row = document.createElement('div');
      row.className = 'best-row';
      const pct = next ? Math.round(m.k / next.kills * 100) : 100;
      row.innerHTML =
        `<div class="best-head"><b></b><span>${m.k}× ${m.e ? `<em>(${m.e}× elita)</em>` : ''}</span></div>` +
        `<div class="best-bar"><div style="width:${pct}%"></div></div>` +
        `<div class="best-info"></div>`;
      row.querySelector('b').textContent = m.n;
      row.querySelector('.best-info').textContent =
        (reached.length ? 'Bonus: ' + reached[reached.length - 1].text : 'Zatiaľ bez bonusu') +
        (next ? ` · ďalší pri ${next.kills} (${next.text})` : ' · maximum');
      box.appendChild(row);
    }
  }

  function open() {
    render();
    document.getElementById('bestiary').classList.remove('hidden');
  }
  function close() {
    document.getElementById('bestiary').classList.add('hidden');
  }
  function init() {
    document.getElementById('bestiary-close').addEventListener('click', close);
  }
  return { init, open, close };
})();

const Achievements = (() => {
  const KEY = 'skeldal.ach';
  const LIST = [
    // from the original game (Steam achievements)
    { id: 'ACH_FIRST_KILL', name: 'Prvá krv', desc: 'Zabi prvú príšeru.' },
    { id: 'ACH_ALL_PARTY', name: 'Plná družina', desc: 'Maj v družine všetkých šesť hrdinov.' },
    { id: 'ACH_ORC_TREASURE', name: 'Skretí poklad', desc: 'Nájdi poklad skretov.' },
    { id: 'ACH_FIRE', name: 'Večný oheň', desc: 'Získaj večný oheň.' },
    { id: 'ACH_HEART', name: 'Srdce zeme', desc: 'Získaj srdce zeme.' },
    { id: 'ACH_FOUNTAIN', name: 'Voda zo studne', desc: 'Získaj vodu z Mitchelovej studne.' },
    { id: 'ACH_HAMMER', name: 'Kladivo vetra', desc: 'Získaj kladivo vetra.' },
    { id: 'ACH_SCROLL', name: 'Zvitok víťazstva', desc: 'Získaj zvitok víťazstva.' },
    { id: 'ACH_END_GAME', name: 'Brány zatvorené', desc: 'Dohraj hru.' },
    // web version
    { id: 'ACH_ELITE_FIRST', name: 'Lovec šampiónov', desc: 'Zabi prvú elitnú príšeru.' },
    { id: 'ACH_ELITE_10', name: 'Postrach elít', desc: 'Zabi 10 elitných príšer.' },
    { id: 'ACH_LV5', name: 'Nezlomný', desc: 'Zabi príšeru úrovne LV5 alebo vyššej.' },
    { id: 'ACH_KILLS_100', name: 'Stovka', desc: 'Zabi spolu 100 príšer.' },
    { id: 'ACH_KILLS_500', name: 'Kat', desc: 'Zabi spolu 500 príšer.' },
    { id: 'ACH_BEST_25', name: 'Znalec', desc: 'Zabi 25 príšer jedného druhu (prvý bonus v bestiári).' },
    { id: 'ACH_BEST_100', name: 'Odborník', desc: 'Zabi 100 príšer jedného druhu.' },
    { id: 'ACH_BEST_250', name: 'Majster lovu', desc: 'Zabi 250 príšer jedného druhu.' },
  ];
  let unlocked = {};
  try { unlocked = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { unlocked = {}; }

  function unlock(id) {
    if (unlocked[id]) return;
    const a = LIST.find((x) => x.id === id);
    unlocked[id] = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(unlocked)); } catch (e) { /* ignore */ }
    if (a) toast('🏆 Úspech: ' + a.name + ' – ' + a.desc, 5000);
  }

  function render() {
    const box = document.getElementById('achievements-list');
    const done = LIST.filter((a) => unlocked[a.id]).length;
    box.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'ach-count';
    head.textContent = `Splnené ${done} z ${LIST.length}`;
    box.appendChild(head);
    for (const a of LIST) {
      const row = document.createElement('div');
      row.className = 'ach-row' + (unlocked[a.id] ? ' done' : '');
      row.innerHTML = '<div class="ach-icon"></div><div><b></b><div class="ach-desc"></div></div>';
      row.querySelector('.ach-icon').textContent = unlocked[a.id] ? '🏆' : '🔒';
      row.querySelector('b').textContent = a.name;
      row.querySelector('.ach-desc').textContent = a.desc +
        (unlocked[a.id] ? ' · ' + new Date(unlocked[a.id]).toLocaleDateString('sk-SK') : '');
      box.appendChild(row);
    }
  }
  function open() { render(); document.getElementById('achievements').classList.remove('hidden'); }
  function close() { document.getElementById('achievements').classList.add('hidden'); }
  function init() { document.getElementById('achievements-close').addEventListener('click', close); }
  return { init, open, close, unlock };
})();

// ---------------------------------------------------------------- backup

const Backup = (() => {
  const PENDING_KEY = 'restore.zip';

  let crcTable = null;
  function crc32(data) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  // simple ZIP writer (stored, no compression)
  function makeZip(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const crc = crc32(f.data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x800, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, f.data.length, true); lh.setUint32(22, f.data.length, true);
      lh.setUint16(26, name.length, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x800, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, f.data.length, true); ch.setUint32(24, f.data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + f.data.length;
    }
    const cdSize = central.reduce((a, p) => a + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  function walk(FS, dir, out) {
    for (const n of FS.readdir(dir)) {
      if (n === '.' || n === '..') continue;
      const p = dir + '/' + n;
      const st = FS.stat(p);
      if (FS.isDir(st.mode)) walk(FS, p, out);
      else out.push({ name: p.substring('/saves/'.length), data: FS.readFile(p) });
    }
  }

  function settingsJson() {
    const o = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('skeldal.')) o[k] = localStorage.getItem(k);
    }
    return new TextEncoder().encode(JSON.stringify(o));
  }

  // must run inside the click handler (iOS allows sharing only there)
  function backup() {
    if (!window.Module || !Module.FS) { toast('Záloha je dostupná počas hry'); return; }
    const files = [];
    try { walk(Module.FS, '/saves', files); } catch (e) { /* no saves yet */ }
    const saves = files.length;
    files.push({ name: '_webdata.json', data: settingsJson() });
    const blob = makeZip(files);
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const file = new File([blob], `skeldal-zaloha-${stamp}.zip`, { type: 'application/zip' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Záloha – Brány Skeldalu' })
        .then(() => toast(`Záloha hotová (${saves} súborov)`))
        .catch(() => {});
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
    }
  }

  // restore: settings now, save files on the next start of the game
  function pickRestore(onDone) {
    const input = document.getElementById('file-input');
    input.value = '';
    input.onchange = async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const entries = await listZip(file);
        const web = entries.find((e) => e.name === '_webdata.json');
        if (!web) { toast('Toto nie je záloha Brány Skeldalu'); return; }
        const settings = JSON.parse(new TextDecoder().decode(await readZipEntry(file, web)));
        for (const [k, v] of Object.entries(settings)) localStorage.setItem(k, v);
        await dbPut(PENDING_KEY, file);
        if (onDone) onDone(entries.length - 1);
      } catch (e) {
        toast('Zálohu sa nepodarilo načítať: ' + (e.message || e), 4000);
      }
    };
    input.click();
  }

  // called while starting the game, after /saves is loaded
  async function applyPending(Module) {
    let blob = null;
    try { blob = await dbGet(PENDING_KEY); } catch (e) { blob = null; }
    if (!blob) return 0;
    const FS = Module.FS;
    let count = 0;
    for (const e of await listZip(blob)) {
      if (e.name.endsWith('/') || e.name === '_webdata.json') continue;
      const path = '/saves/' + e.name;
      FS.mkdirTree(path.substring(0, path.lastIndexOf('/')));
      FS.writeFile(path, await readZipEntry(blob, e));
      count++;
    }
    await dbDelete(PENDING_KEY);
    return count;
  }

  return { backup, pickRestore, applyPending };
})();

// ---------------------------------------------------------------- daily challenges

const Quests = (() => {
  const KEY = 'skeldal.daily.v1';
  const POLL_MS = 1500;
  let state = null;
  let lastSeq = 0;        // kill log of the engine starts from 0 on every start

  function today(offset) {
    const d = new Date();
    if (offset) d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function load() {
    try { state = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { state = null; }
    if (!state || typeof state !== 'object') state = {};
    state.streak = state.streak || 0;
    state.total = state.total || 0;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  // deterministic random numbers for the day
  function rng(seedText) {
    let h = 2166136261;
    for (let i = 0; i < seedText.length; i++) { h ^= seedText.charCodeAt(i); h = Math.imul(h, 16777619); }
    return () => {
      h += 0x6d2b79f5;
      let t = h;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pickInt = (r, a, b) => a + Math.floor(r() * (b - a + 1));

  function readCString(ptr) {
    const heap = Module.HEAPU8;
    let end = ptr;
    while (heap[end] !== 0 && end - ptr < 100000) end++;
    const bytes = heap.slice(ptr, end);
    try { return new TextDecoder('windows-1250').decode(bytes); }
    catch (e) { return new TextDecoder().decode(bytes); }
  }
  function bestiary() {
    if (!Module._web_get_bestiary) return [];
    try { return JSON.parse(readCString(Module._web_get_bestiary())); } catch (e) { return []; }
  }
  function partyLevel() {
    return Module._web_get_party_level ? Module._web_get_party_level() : 0;
  }

  function typeQuest(r) {
    // monsters the party already knows; the more often killed, the likelier
    const known = bestiary().filter((m) => m.n);
    if (!known.length) {
      return { kind: 'any', title: 'Rozcvička', desc: 'Zabi 8 ľubovoľných príšer.', goal: 8, exp: 10, gold: 1 };
    }
    let sum = known.reduce((a, m) => a + Math.sqrt(m.k + 1), 0);
    let x = r() * sum, m = known[0];
    for (const k of known) { x -= Math.sqrt(k.k + 1); if (x <= 0) { m = k; break; } }
    const goal = pickInt(r, 3, 6);
    return { kind: 'type', name: m.n, title: 'Na stope', desc: `Zabi ${goal}× ${m.n}.`, goal, exp: 15, gold: 1.5 };
  }

  function generate() {
    const r = rng('skeldal' + state.date + ':' + (state.rerolled ? 'b' : 'a'));
    const n1 = pickInt(r, 12, 20), n3 = pickInt(r, 3, 5);
    state.quests = [
      { kind: 'any', title: 'Lovec', desc: `Zabi ${n1} ľubovoľných príšer.`, goal: n1, exp: 10, gold: 1 },
      typeQuest(r),
      { kind: 'veteran', title: 'Návrat lovca', desc: `Zabi ${n3} ${n3 < 5 ? 'obnovené príšery' : 'obnovených príšer'} (LV2 a vyššie). Elita sa počíta za 3.`, goal: n3, exp: 20, gold: 2 },
    ].map((q) => Object.assign(q, { progress: 0, done: false }));
    state.allDone = false;
  }

  function ensureDay() {
    const d = today();
    if (state.date === d && Array.isArray(state.quests)) return false;
    state.date = d;
    state.rerolled = false;
    generate();
    save();
    return true;
  }

  function rewardText(q) {
    const lv = Math.max(1, partyLevel());
    return `+${q.exp} % úrovne skúseností, +${Math.round(q.gold * 25 * lv)} zlatých`;
  }
  function grant(expPct, goldPerLevel) {
    const lv = Math.max(1, partyLevel());
    const gold = Math.round(goldPerLevel * 25 * lv);
    if (Module._web_give_reward) Module._web_give_reward(expPct, gold);
    return gold;
  }

  function streakBonus() {
    // completed every day in a row: +10 % per day, at most +50 %
    return Math.max(0, Math.min(state.streak - 1, 5)) * 10;
  }

  // messages one after another (several challenges can end with one kill)
  const queue = [];
  let showing = false;
  function say(text, ms) {
    queue.push([text, ms]);
    if (!showing) next();
  }
  function next() {
    const m = queue.shift();
    if (!m) { showing = false; return; }
    showing = true;
    toast(m[0], m[1]);
    setTimeout(next, m[1] + 300);
  }

  function onKill(name, elite, level) {
    let changed = false;
    for (const q of state.quests) {
      if (q.done) continue;
      let add = 0;
      if (q.kind === 'any') add = 1;
      else if (q.kind === 'type' && name === q.name) add = 1;
      else if (q.kind === 'veteran' && (elite || level >= 2)) add = elite ? 3 : 1;
      if (!add) continue;
      q.progress = Math.min(q.goal, q.progress + add);
      changed = true;
      if (q.progress >= q.goal) {
        q.done = true;
        state.total++;
        const gold = grant(q.exp, q.gold);
        say(`🎯 Výzva splnená: ${q.title}! +${q.exp} % úrovne skúseností, +${gold} zlatých`, 4500);
      }
    }
    if (!state.allDone && state.quests.every((q) => q.done)) {
      state.allDone = true;
      state.streak = state.lastAll === today(-1) ? state.streak + 1 : 1;
      state.lastAll = state.date;
      const bonus = 15 + Math.round(15 * streakBonus() / 100);
      const gold = grant(bonus, 2 * (1 + streakBonus() / 100));
      say(`🏹 Všetky denné výzvy splnené! Bonus +${bonus} % úrovne, +${gold} zlatých · séria ${state.streak} ${state.streak === 1 ? 'deň' : state.streak < 5 ? 'dni' : 'dní'}`, 6000);
    }
    return changed;
  }

  // what happened with the monsters when the party entered a map
  let respawnSeq = -1;
  function pollRespawn() {
    if (!Module._web_get_respawn_report) return;
    const dv = new DataView(Module.HEAPU8.buffer);
    const p = Module._web_get_respawn_report();
    const seq = dv.getInt32(p, true);
    if (respawnSeq < 0 || seq === respawnSeq) { respawnSeq = seq; return; }
    respawnSeq = seq;
    const [back, dead, close, never] = [1, 2, 3, 4].map((i) => dv.getInt32(p + 4 * i, true));
    const pl = (n, a, b, c) => n === 1 ? a : n < 5 ? b : c;
    if (back) {
      const counts = {};
      if (Module._web_get_respawn_names) {
        for (const n of readCString(Module._web_get_respawn_names()).split('\n')) if (n) counts[n] = (counts[n] || 0) + 1;
      }
      const list = Object.entries(counts).map(([n, c]) => c > 1 ? `${n} ×${c}` : n).join(', ');
      toast(`⚔️ Na mapu sa ${pl(back, 'vrátila', 'vrátili', 'vrátilo')} ${back} ${pl(back, 'príšera', 'príšery', 'príšer')}` + (list ? `: ${list}` : ''), 5000);
    }
    else if (dead) toast(`Z ${dead} ${pl(dead, 'zabitej príšery', 'zabitých príšer', 'zabitých príšer')} sa tentoraz žiadna nevrátila` +
      (close ? ` (${close} pri vchode čaká na ďalší návrat)` : '') +
      (never ? ` · ${never} sa nevracia nikdy (bossovia, postavy)` : ''), 4500);
    else if (never) toast('Príšery z tejto mapy sa nevracajú (strážcovia, bossovia, postavy)', 3500);
  }

  function poll() {
    if (!window.Module || !Module._web_get_kills || !Module.HEAPU8) return;
    if (!partyLevel()) return;               // no game running
    pollRespawn();
    const fresh = ensureDay();
    if (fresh && lastSeq > 0) toast('🎯 Nový deň – nové lovecké výzvy (tlačidlo Výzvy)', 4000);
    let data;
    try { data = JSON.parse(readCString(Module._web_get_kills(lastSeq >>> 0))); } catch (e) { return; }
    if (!data || data.seq === lastSeq) return;
    lastSeq = data.seq;
    let changed = false;
    for (const [name, elite, level] of data.k) changed = onKill(name, elite, level) || changed;
    if (changed) {
      save();
      if (!document.getElementById('quests').classList.contains('hidden')) render();
    }
  }

  function render() {
    ensureDay();
    const box = document.getElementById('quests-list');
    box.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'ach-count';
    const done = state.quests.filter((q) => q.done).length;
    head.textContent = `Dnes splnené ${done} z ${state.quests.length} · séria ${state.lastAll === today() || state.lastAll === today(-1) ? state.streak : 0} · spolu ${state.total}`;
    box.appendChild(head);
    for (const q of state.quests) {
      const row = document.createElement('div');
      row.className = 'best-row' + (q.done ? ' quest-done' : '');
      row.innerHTML =
        '<div class="best-head"><b></b><span></span></div>' +
        '<div class="quest-desc"></div>' +
        `<div class="best-bar"><div style="width:${Math.round(q.progress / q.goal * 100)}%"></div></div>` +
        '<div class="best-info"></div>';
      row.querySelector('b').textContent = (q.done ? '✅ ' : '🎯 ') + q.title;
      row.querySelector('span').textContent = `${q.progress} / ${q.goal}`;
      row.querySelector('.quest-desc').textContent = q.desc;
      row.querySelector('.best-info').textContent = q.done ? 'Odmena udelená' : 'Odmena: ' + rewardText(q);
      box.appendChild(row);
    }
    const bonus = document.createElement('div');
    bonus.className = 'opt-note';
    bonus.textContent = `Za splnenie všetkých troch: bonus +15 % úrovne a zlato` +
      (streakBonus() ? `, so sériou ešte +${streakBonus()} %.` : '. Každý ďalší deň v sérii pridá +10 % (max. +50 %).') +
      ' Skúsenosti dostane každý živý hrdina podľa svojej úrovne. Výzvy sa menia o polnoci.';
    box.appendChild(bonus);
    const t = state.quests[1];
    if (!state.rerolled && !t.done && t.progress === 0) {
      const b = document.createElement('div');
      b.className = 'ebtn';
      b.style.cssText = 'margin-top:10px;text-align:center;padding:10px';
      b.textContent = 'Vymeniť výzvu „Na stope“ (1× denne)';
      b.addEventListener('click', () => {
        state.rerolled = true;
        const r = rng('skeldal' + state.date + ':reroll');
        state.quests[1] = Object.assign(typeQuest(r), { progress: 0, done: false });
        save();
        render();
      });
      box.appendChild(b);
    }
  }

  function open() {
    if (!window.Module || !partyLevel()) { toast('Výzvy sú dostupné počas hry'); return; }
    render();
    document.getElementById('quests').classList.remove('hidden');
  }
  function close() { document.getElementById('quests').classList.add('hidden'); }
  function init() {
    load();
    document.getElementById('quests-close').addEventListener('click', close);
    setInterval(poll, POLL_MS);
  }
  return { init, open, close };
})();

// ---------------------------------------------------------------- diagnostics

const Diag = (() => {
  const FREEZE_MS = 12000;
  let lastBeat = -1, lastChange = 0, shown = false;

  function cstr(ptr) {
    const heap = Module.HEAPU8;
    let end = ptr;
    while (heap[end] !== 0 && end - ptr < 200000) end++;
    try { return new TextDecoder('windows-1250').decode(heap.slice(ptr, end)); }
    catch (e) { return new TextDecoder().decode(heap.slice(ptr, end)); }
  }
  function report() {
    let log = '';
    try { if (Module._web_get_log) log = cstr(Module._web_get_log()); } catch (e) { log = String(e); }
    const build = document.getElementById('build').textContent;
    return `Brány Skeldalu ${build}\n${new Date().toISOString()}\n${navigator.userAgent}\n\n${log.replace(/\r/g, '')}`;
  }

  function open(frozen) {
    document.getElementById('diag-title').textContent = frozen ? 'Hra neodpovedá' : 'Diagnostika';
    document.getElementById('diag-text').textContent = frozen
      ? 'Hra už niekoľko sekúnd nereaguje. Pošli prosím záznam (tlačidlo nižšie) – podľa neho chybu nájdem. Potom hru reštartuj.'
      : 'Záznam posledných krokov hry. Ak sa hra správa čudne, pošli ho – pomôže nájsť chybu.';
    document.getElementById('diag-log').textContent = report();
    document.getElementById('diag').classList.remove('hidden');
  }
  function close() { document.getElementById('diag').classList.add('hidden'); }

  function share() {
    const text = report();
    const file = new File([text], 'skeldal-zaznam.txt', { type: 'text/plain' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Záznam – Brány Skeldalu' }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => toast('Záznam skopírovaný – vlož ho do správy')).catch(() => {});
    }
  }

  // the game thread runs its event loop all the time; if its heartbeat
  // stops while the page is visible, the game is stuck
  function watch() {
    if (!window.Module || !Module._web_get_heartbeat || !Module.HEAPU8) return;
    if (document.visibilityState !== 'visible' || !document.getElementById('app').classList.contains('playing')) {
      lastBeat = -1; return;
    }
    const beat = Module._web_get_heartbeat();
    const now = Date.now();
    if (beat !== lastBeat) { lastBeat = beat; lastChange = now; shown = false; return; }
    if (!shown && now - lastChange > FREEZE_MS) { shown = true; open(true); }
  }

  function init() {
    document.getElementById('diag-close').addEventListener('click', close);
    document.getElementById('diag-share').addEventListener('click', share);
    document.getElementById('diag-restart').addEventListener('click', () => location.reload());
    document.addEventListener('visibilitychange', () => { lastBeat = -1; });
    setInterval(watch, 2000);
  }
  return { init, open, close };
})();
