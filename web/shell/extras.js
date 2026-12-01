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
