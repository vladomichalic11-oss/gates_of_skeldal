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
