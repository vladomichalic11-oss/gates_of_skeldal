// Brány Skeldalu - configurable touch controls
//
// The buttons live in slot grids next to / below the game. There are two
// layouts for each screen orientation: one for exploring and one for battle
// (switched automatically). The player can unlock the layout (🔒), tap a
// slot and choose which control goes there, then lock it again. Layouts are
// stored in the browser (localStorage).

'use strict';

// SDL scancodes of the keys the controls send
const CONTROLS = {
  // movement
  turnL:   { label: '↶', key: 20, repeat: true, big: true, group: 'Pohyb', name: 'Otočiť doľava' },
  fwd:     { label: '↑', key: 26, repeat: true, big: true, group: 'Pohyb', name: 'Dopredu' },
  turnR:   { label: '↷', key: 8,  repeat: true, big: true, group: 'Pohyb', name: 'Otočiť doprava' },
  left:    { label: '←', key: 4,  repeat: true, big: true, group: 'Pohyb', name: 'Úkrok doľava' },
  back:    { label: '↓', key: 22, repeat: true, big: true, group: 'Pohyb', name: 'Dozadu' },
  right:   { label: '→', key: 7,  repeat: true, big: true, group: 'Pohyb', name: 'Úkrok doprava' },
  // general
  rclick:  { label: 'Pravé', sub: 'klik', special: 'rclick', group: 'Hra', name: 'Pravé kliknutie' },
  action:  { label: 'Akcia', sub: 'medzera', key: 44, group: 'Hra', name: 'Akcia (medzera)' },
  inv:     { label: 'Batoh', key: 12, group: 'Hra', name: 'Batoh / inventár' },
  join:    { label: 'Spojiť', sub: 'družinu', key: 73, group: 'Družina', name: 'Spojiť družinu (Insert)' },
  split:   { label: 'Oddeliť', sub: 'hrdinu', special: 'ctrl', group: 'Družina', name: 'Oddeliť hrdinu – potom ťukni na portrét' },
  map:     { label: 'Mapa', key: 43, group: 'Hra', name: 'Mapa' },
  book:    { label: 'Kniha', key: 63, group: 'Hra', name: 'Kniha' },
  esc:     { label: 'Esc', key: 41, group: 'Hra', name: 'Esc' },
  enter:   { label: 'Enter', key: 40, group: 'Hra', name: 'Enter' },
  save:    { label: 'Uložiť', key: 59, group: 'Hra', name: 'Uložiť hru (F2)' },
  qsave:   { label: 'Rýchle', sub: 'uloženie', key: 62, group: 'Hra', name: 'Rýchle uloženie (F5, pozícia „auto“)', toast: 'Hra uložená (pozícia „auto“)' },
  load:    { label: 'Nahrať', key: 60, group: 'Hra', name: 'Nahrať hru (F3)' },
  setup:   { label: 'Nastav.', key: 58, group: 'Hra', name: 'Nastavenia hry (F1)' },
  kbd:     { label: '⌨', special: 'kbd', group: 'Hra', name: 'Klávesnica' },
  display: { label: 'Obraz', sub: '', special: 'display', group: 'Hra', name: 'Režim obrazu' },
  options: { label: '⚙', sub: 'možnosti', special: 'options', group: 'Hra', name: 'Možnosti (obťažnosť, hlad)' },
  bestiary:{ label: 'Bestiár', special: 'bestiary', group: 'Hra', name: 'Bestiár – zabité príšery a bonusy' },
  achieve: { label: 'Úspechy', special: 'achieve', group: 'Hra', name: 'Úspechy' },
  quests:  { label: 'Výpravy', sub: 'a výzvy', special: 'quests', group: 'Hra', name: 'Výpravy od Elfira a denné výzvy' },
  // battle
  attack:  { label: 'Útok', key: 65, group: 'Boj', name: 'Útok (F8)', battle: true },
  magic:   { label: 'Mágia', key: 64, group: 'Boj', name: 'Mágia (F7)', battle: true },
  defend:  { label: 'Obrana', sub: 'stáť', key: 69, group: 'Boj', name: 'Obrana / stáť (F12)', battle: true },
  flee:    { label: 'Útek', key: 68, group: 'Boj', name: 'Útek (F11)', battle: true },
  bmove:   { label: 'Pohyb', sub: 'v boji', key: 66, group: 'Boj', name: 'Pohyb v boji (F9)', battle: true },
  rearm:   { label: 'Zbrane', sub: 'výmena', key: 67, group: 'Boj', name: 'Prezbrojiť (F10)', battle: true },
  next:    { label: 'Ďalší', sub: 'hrdina', key: 44, group: 'Boj', name: 'Ďalší hrdina (medzera)', battle: true },
  start:   { label: 'Začať', sub: 'kolo', key: 40, group: 'Boj', name: 'Začať kolo (Enter)', battle: true },
  cancel:  { label: 'Zrušiť', sub: 'akciu', key: 42, group: 'Boj', name: 'Zrušiť akciu (Backspace)', battle: true },
};

// slot grids: portrait = one grid below the game, landscape = left + right
const GRIDS = {
  portrait:  [{ id: 'panelA', cols: 5, rows: 6 }],
  landscape: [{ id: 'panelA', cols: 2, rows: 5 }, { id: 'panelB', cols: 3, rows: 5 }],
};

const _ = null;
const DEFAULT_LAYOUTS = {
  portrait: {
    explore: [
      'rclick', 'action', 'inv', 'map', 'esc',
      'enter', 'save', 'load', 'kbd', 'display',
      'join', 'split', 'qsave', 'bestiary', 'options',
      'achieve', 'quests', _, _, _,
      _, 'turnL', 'fwd', 'turnR', _,
      _, 'left', 'back', 'right', _,
    ],
    battle: [
      'attack', 'magic', 'defend', 'flee', 'rearm',
      'bmove', 'next', 'start', 'cancel', 'rclick',
      'map', 'inv', 'esc', 'load', 'display',
      _, _, _, _, _,
      _, 'turnL', _, 'turnR', _,
      _, _, _, _, _,
    ],
  },
  landscape: {
    explore: [
      // left 2x5
      'rclick', 'action',
      'inv', 'map',
      'join', 'split',
      'esc', 'enter',
      'save', 'load',
      // right 3x5 (movement)
      'quests', _, _,
      'turnL', 'fwd', 'turnR',
      'left', 'back', 'right',
      'bestiary', 'achieve', 'options',
      'kbd', 'qsave', 'display',
    ],
    battle: [
      // left 2x5
      'rclick', 'start',
      'next', 'cancel',
      'map', 'inv',
      'esc', 'load',
      'kbd', 'display',
      // right 3x5
      'attack', 'magic', 'defend',
      'flee', 'bmove', 'rearm',
      'turnL', _, 'turnR',
      _, _, _,
      _, _, _,
    ],
  },
};

const LAYOUT_KEY = 'skeldal.layout.v1';

const Controls = {
  layouts: null,
  editing: false,
  editMode: 'explore',     // which layout is being edited
  battle: false,           // live game state
  pickSlot: -1,

  orientation() {
    return window.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape';
  },
  slotCount(o) {
    return GRIDS[o].reduce((a, g) => a + g.cols * g.rows, 0);
  },
  load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null'); } catch (e) { saved = null; }
    this.layouts = JSON.parse(JSON.stringify(DEFAULT_LAYOUTS));
    if (saved) {
      // version 2: landscape panels swapped (movement on the right side)
      if (!saved.lv && saved.landscape) {
        for (const m of ['explore', 'battle']) {
          const arr = saved.landscape[m];
          if (Array.isArray(arr) && arr.length === 25) saved.landscape[m] = arr.slice(15).concat(arr.slice(0, 15));
        }
      }
      for (const o of ['portrait', 'landscape']) for (const m of ['explore', 'battle']) {
        const arr = saved[o] && saved[o][m];
        if (Array.isArray(arr) && arr.length === this.slotCount(o)) {
          this.layouts[o][m] = arr.map((id) => (id && CONTROLS[id]) ? id : null);
        }
      }
      // controls added in newer versions go to the first free slots of
      // custom layouts, so the player doesn't have to look for them
      const known = Array.isArray(saved.known) ? saved.known : [];
      const added = Object.keys(CONTROLS).filter((id) => !known.includes(id));
      for (const o of ['portrait', 'landscape']) for (const m of ['explore', 'battle']) {
        const layout = this.layouts[o][m];
        for (const id of added) {
          if (layout.includes(id) || !DEFAULT_LAYOUTS[o][m].includes(id)) continue;
          const free = layout.indexOf(null);
          if (free >= 0) layout[free] = id;
        }
      }
    }
  },
  save() {
    const data = Object.assign({}, this.layouts, { known: Object.keys(CONTROLS), lv: 2 });
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  },
  currentMode() {
    return this.editing ? this.editMode : (this.battle ? 'battle' : 'explore');
  },

  render() {
    this.stopAllRepeats();
    const o = this.orientation();
    const mode = this.currentMode();
    const layout = this.layouts[o][mode];
    document.getElementById('panelB').style.display = o === 'landscape' ? '' : 'none';
    let idx = 0;
    for (const g of GRIDS[o]) {
      const panel = document.getElementById(g.id);
      panel.innerHTML = '';
      panel.style.gridTemplateColumns = `repeat(${g.cols}, minmax(0, 1fr))`;
      panel.style.gridTemplateRows = `repeat(${g.rows}, minmax(0, 1fr))`;
      for (let i = 0; i < g.cols * g.rows; i++, idx++) {
        panel.appendChild(this.makeSlot(idx, layout[idx]));
      }
    }
    document.getElementById('app').classList.toggle('editing', this.editing);
    document.getElementById('editbar').classList.toggle('hidden', !this.editing);
    document.getElementById('lockbtn').textContent = this.editing ? '🔓' : '🔒';
    for (const b of document.querySelectorAll('#editbar [data-mode]')) {
      b.classList.toggle('active', b.dataset.mode === this.editMode);
    }
  },

  makeSlot(idx, id) {
    const el = document.createElement('div');
    const c = id ? CONTROLS[id] : null;
    el.className = 'slot' + (c ? ' tb' : ' empty') + (c && c.big ? ' mv' : '');
    if (c) {
      el.innerHTML = '';
      el.appendChild(document.createTextNode(c.label));
      let sub = c.sub;
      if (c.special === 'display') sub = DISPLAY_MODES[displayMode].name;
      if (sub) {
        const s = document.createElement('small');
        s.textContent = sub;
        el.appendChild(s);
      }
      if (c.special === 'rclick' && this.rclickOn) el.classList.add('active');
      if (c.special === 'ctrl' && this.ctrlOn) el.classList.add('active');
      el.dataset.ctrl = id;
    }
    if (this.editing) {
      el.addEventListener('pointerdown', (ev) => { ev.preventDefault(); this.openPicker(idx); });
    } else if (c) {
      this.bindControl(el, id, c);
    }
    return el;
  },

  // held movement buttons repeat their key; every running repeat is listed
  // here so it can always be stopped (finger released anywhere, layout
  // re-rendered in the middle of a press, app sent to background...)
  repeats: new Map(),   // pointerId -> stop function

  stopRepeat(pointerId) {
    const stop = this.repeats.get(pointerId);
    if (stop) stop();
  },
  stopAllRepeats() {
    for (const stop of Array.from(this.repeats.values())) stop();
  },

  bindControl(el, id, c) {
    let delay = null, repeat = null, pointer = null;
    const stop = () => {
      clearTimeout(delay); clearInterval(repeat); delay = repeat = null;
      if (pointer !== null) this.repeats.delete(pointer);
      pointer = null;
      el.classList.remove('pressed');
    };
    if (c.special === 'kbd') {
      // focus() must happen in a click handler for iOS to open the keyboard
      el.addEventListener('click', () => {
        const input = document.getElementById('kbd-input');
        if (document.activeElement === input) input.blur(); else input.focus();
      });
      return;
    }
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (c.special === 'ctrl') {
        if (!window.Module || !Module._web_set_ctrl_mode) return;
        this.ctrlOn = !this.ctrlOn;
        Module._web_set_ctrl_mode(this.ctrlOn ? 1 : 0);
        el.classList.toggle('active', this.ctrlOn);
        if (this.ctrlOn) toast('Ťukni na portrét hrdinu, ktorého chceš oddeliť');
        return;
      }
      if (c.special === 'rclick') {
        if (!window.Module || !Module._web_set_rclick_mode) return;
        this.rclickOn = !this.rclickOn;
        Module._web_set_rclick_mode(this.rclickOn ? 1 : 0);
        for (const s of document.querySelectorAll('.slot[data-ctrl="rclick"]')) s.classList.toggle('active', this.rclickOn);
        return;
      }
      if (c.special === 'options') { Options.open(); return; }
      if (c.special === 'bestiary') { Bestiary.open(); return; }
      if (c.special === 'achieve') { Achievements.open(); return; }
      if (c.special === 'quests') { Quests.open(); return; }
      if (c.special === 'display') {
        cycleDisplayMode();
        const small = el.querySelector('small');
        if (small) small.textContent = DISPLAY_MODES[displayMode].name;
        return;
      }
      stop();
      el.classList.add('pressed');
      pushKey(c.key, false);
      if (c.toast && Module._web_get_gesture_mode && Module._web_get_gesture_mode() === 1) toast(c.toast);
      if (c.repeat) {
        pointer = ev.pointerId;
        this.stopRepeat(pointer);
        this.repeats.set(pointer, stop);
        try { el.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        const started = Date.now();
        delay = setTimeout(() => {
          repeat = setInterval(() => {
            // safety: button gone or held unusually long -> stop
            if (!el.isConnected || Date.now() - started > 15000) { stop(); return; }
            pushKey(c.key, false);
          }, 260);
        }, 380);
      }
    });
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
    el.addEventListener('pointerleave', stop);
    el.addEventListener('lostpointercapture', stop);
  },

  updateStatBar() {
    const bar = document.getElementById('statbar');
    const pts = (!this.editing && window.Module && Module._web_get_stat_points) ? Module._web_get_stat_points() : 0;
    if (pts <= 0) { bar.classList.add('hidden'); return; }
    document.getElementById('st-points').textContent = pts;
    const game = document.getElementById('canvas').getBoundingClientRect();
    if (this.orientation() === 'portrait') {
      Object.assign(bar.style, { left: '10px', right: '10px', top: (game.bottom + 10) + 'px', width: '', bottom: '' });
    } else {
      const panel = document.getElementById('panelA').getBoundingClientRect();
      Object.assign(bar.style, { left: (panel.left + 2) + 'px', width: Math.max(120, panel.width - 4) + 'px',
                                 top: '10px', right: '', bottom: '' });
    }
    bar.classList.remove('hidden');
  },

  rightClickUsed() {
    this.rclickOn = false;
    for (const s of document.querySelectorAll('.slot[data-ctrl="rclick"]')) s.classList.remove('active');
  },

  ctrlClickUsed() {
    this.ctrlOn = false;
    for (const s of document.querySelectorAll('.slot[data-ctrl="split"]')) s.classList.remove('active');
  },

  // ------------------------------------------------------------ editor

  toggleEditing() {
    this.editing = !this.editing;
    if (this.editing) {
      this.editMode = this.battle ? 'battle' : 'explore';
      toast('Rozloženie odomknuté – ťukni na miesto a vyber tlačidlo');
    } else {
      this.closePicker();
      this.save();
      toast('Rozloženie uložené a zamknuté');
    }
    this.render();
  },

  openPicker(idx) {
    this.pickSlot = idx;
    const picker = document.getElementById('picker');
    const list = document.getElementById('picker-list');
    const o = this.orientation();
    const current = this.layouts[o][this.editMode][idx];
    list.innerHTML = '';
    const groups = {};
    for (const [id, c] of Object.entries(CONTROLS)) (groups[c.group] = groups[c.group] || []).push(id);
    const addItem = (container, id, text, sub) => {
      const b = document.createElement('div');
      b.className = 'pick' + (id === current ? ' active' : '');
      b.textContent = text;
      if (sub) { const s = document.createElement('small'); s.textContent = sub; b.appendChild(s); }
      b.addEventListener('click', () => this.assign(id));
      container.appendChild(b);
    };
    const order = this.editMode === 'battle' ? ['Boj', 'Pohyb', 'Hra', 'Družina'] : ['Pohyb', 'Hra', 'Družina', 'Boj'];
    for (const g of order) {
      const h = document.createElement('div');
      h.className = 'pick-group';
      h.textContent = g;
      list.appendChild(h);
      const grid = document.createElement('div');
      grid.className = 'pick-grid';
      for (const id of groups[g]) addItem(grid, id, CONTROLS[id].label, CONTROLS[id].name);
      list.appendChild(grid);
    }
    const h = document.createElement('div');
    h.className = 'pick-grid';
    addItem(h, null, 'Prázdne miesto', '');
    list.appendChild(h);
    picker.classList.remove('hidden');
    for (const s of document.querySelectorAll('.slot')) s.classList.remove('picking');
    const slots = document.querySelectorAll('.slot');
    if (slots[idx]) slots[idx].classList.add('picking');
  },

  closePicker() {
    this.pickSlot = -1;
    document.getElementById('picker').classList.add('hidden');
    for (const s of document.querySelectorAll('.slot')) s.classList.remove('picking');
  },

  assign(id) {
    const o = this.orientation();
    const layout = this.layouts[o][this.editMode];
    if (this.pickSlot < 0) return;
    // a control is only once in a layout: moving it leaves its old slot empty
    if (id) for (let i = 0; i < layout.length; i++) if (layout[i] === id) layout[i] = null;
    layout[this.pickSlot] = id;
    this.closePicker();
    this.save();
    this.render();
  },

  resetLayout() {
    const o = this.orientation();
    this.layouts[o][this.editMode] = DEFAULT_LAYOUTS[o][this.editMode].slice();
    this.save();
    this.render();
    toast('Obnovené predvolené rozloženie');
  },

  // ------------------------------------------------------------ setup

  init() {
    this.load();
    this.save();
    document.getElementById('lockbtn').addEventListener('click', () => this.toggleEditing());
    for (const b of document.querySelectorAll('#editbar [data-mode]')) {
      b.addEventListener('click', () => { this.editMode = b.dataset.mode; this.closePicker(); this.render(); });
    }
    document.getElementById('edit-reset').addEventListener('click', () => this.resetLayout());
    document.getElementById('edit-done').addEventListener('click', () => this.toggleEditing());
    document.getElementById('picker-close').addEventListener('click', () => this.closePicker());
    window.matchMedia('(orientation: portrait)').addEventListener('change', () => { this.closePicker(); this.render(); });
    // never let a held key run away
    document.addEventListener('pointerup', (ev) => this.stopRepeat(ev.pointerId), true);
    document.addEventListener('pointercancel', (ev) => this.stopRepeat(ev.pointerId), true);
    document.addEventListener('touchend', (ev) => { if (!ev.touches || ev.touches.length === 0) this.stopAllRepeats(); }, true);
    document.addEventListener('touchcancel', () => this.stopAllRepeats(), true);
    document.addEventListener('visibilitychange', () => this.stopAllRepeats());
    window.addEventListener('blur', () => this.stopAllRepeats());

    // stats sheet: big "+" buttons while there are points to distribute
    for (const b of document.querySelectorAll('.st-btn')) {
      b.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        if (!window.Module || !Module._web_click_stat) return;
        b.classList.add('pressed');
        setTimeout(() => b.classList.remove('pressed'), 150);
        Module._web_click_stat(Number(b.dataset.stat));
      });
    }
    setInterval(() => this.updateStatBar(), 250);
    // follow the game: battle or exploring
    setInterval(() => {
      if (!window.Module || !Module._web_in_battle) return;
      const b = Module._web_in_battle() !== 0;
      if (b !== this.battle) {
        this.battle = b;
        if (!this.editing) this.render();
      }
    }, 300);
    this.render();
  },
};
