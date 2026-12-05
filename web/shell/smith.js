'use strict';

// Blacksmith (kováč) in Caredbar: upgrading items +1 .. +9 for gold and
// materials. The engine does the work on its own thread (web_smith), this
// screen shows its answer (JSON in windows-1250 + copies of item icons).

const Smith = (() => {
  const STAT_NAMES = {
    0: 'Sila', 1: 'Sila mágie', 2: 'Pohyblivosť', 3: 'Obratnosť', 4: 'Život', 5: 'Kondícia',
    6: 'Mana', 11: 'Odolnosť: oheň', 12: 'Odolnosť: voda', 13: 'Odolnosť: zem',
    14: 'Odolnosť: vzduch', 15: 'Odolnosť: myseľ', 16: 'Obnova života', 17: 'Obnova many',
    18: 'Obnova kondície',
  };
  const PAIRS = [[9, 10, 'Útok'], [19, 20, 'Mag. útok'], [7, 8, 'Obrana']];
  const WORN = ['', 'trup', 'telo', 'hlava', 'nohy', 'plášť', 'krk', 'ľavá ruka', 'pravá ruka'];

  let state = null;
  let tab = null;                 // index of the hero shown, or 'x' for the exchange
  let xGive = -1, xWant = -1;     // exchange: materials chosen
  let iconsPtr = 0;
  let waitSeq = -1, waitTimer = null, busy = false;

  function decode(ptr) {
    const heap = Module.HEAPU8;
    let end = ptr;
    while (heap[end] !== 0 && end - ptr < 2000000) end++;
    const bytes = heap.slice(ptr, end);
    try { return new TextDecoder('windows-1250').decode(bytes); }
    catch (e) { return new TextDecoder().decode(bytes); }
  }

  // icon of the game: 45x55, 256 colours RGB555, index 0 transparent
  function iconCanvas(idx, w = 45, h = 55) {
    const c = document.createElement('canvas');
    c.width = 45; c.height = 55;
    if (idx < 0 || !state || !state.iconData) return c;
    const data = state.iconData;
    const base = idx * 2993;
    const pal = new DataView(data.buffer, data.byteOffset + base + 6, 512);
    const px = data.subarray(base + 518, base + 518 + 45 * 55);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(45, 55);
    for (let i = 0; i < px.length; i++) {
      const v = px[i];
      if (!v) continue;
      const col = pal.getUint16(v * 2, true);
      img.data[i * 4] = ((col >> 10) & 31) * 255 / 31;
      img.data[i * 4 + 1] = ((col >> 5) & 31) * 255 / 31;
      img.data[i * 4 + 2] = (col & 31) * 255 / 31;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    c.style.width = w + 'px'; c.style.height = h + 'px';
    return c;
  }

  function request(cmd, h = 0, w = 0, s = 0) {
    if (!window.Module || !Module._web_smith) return;
    waitSeq = Module._web_smith_seq();
    Module._web_smith(cmd, h, w, s);
    clearInterval(waitTimer);
    let tries = 0;
    waitTimer = setInterval(() => {
      tries++;
      if (Module._web_smith_seq() !== waitSeq) {
        clearInterval(waitTimer);
        receive();
      } else if (tries > 100) {
        clearInterval(waitTimer);
        busy = false;
        toast('Kováč neodpovedá – skús to znova');
      }
    }, 60);
  }

  function receive() {
    try { state = JSON.parse(decode(Module._web_smith_text())); }
    catch (e) { busy = false; return; }
    const ptr = Module._web_smith_icon_data();
    state.iconData = ptr ? Module.HEAPU8.slice(ptr, ptr + state.icons * 2993) : null;
    busy = false;
    const r = state.result;
    if (r === 'ok') toast('🔨 Hotovo! Predmet je vylepšený.', 2500);
    else if (r === 'gold') toast('Nemáš dosť zlata.');
    else if (r === 'mats') toast('Chýbajú ti materiály.');
    else if (r === 'away') toast('Musíš stáť pred dverami kováča.');
    else if (r === 'max') toast('Tento predmet už je na maxime (+9).');
    else if (r === 'full') toast('Kováč teraz nemôže pracovať – skús to znova.');
    else if (r === 'xok') toast('⚖️ Výmena hotová.', 2000);
    else if (r === 'xmats') toast('Nemáš dosť materiálu na túto výmenu.');
    else if (r === 'xbad') toast('Tieto materiály kováč nevymieňa.');
    render();
  }

  function statLines(st, next) {
    const out = [];
    for (const [l, h, name] of PAIRS) {
      if (!st[l] && !st[h] && !(next && (next[l] || next[h]))) continue;
      let t = `${name} ${st[l]}–${st[h]}`;
      if (next && (next[l] !== st[l] || next[h] !== st[h])) t += ` → <b>${next[l]}–${next[h]}</b>`;
      out.push(t);
    }
    for (const k of Object.keys(STAT_NAMES)) {
      const v = st[k];
      if (!v && !(next && next[k])) continue;
      let t = `${STAT_NAMES[k]} ${v > 0 ? '+' : ''}${v}`;
      if (next && next[k] !== v) t += ` → <b>${next[k] > 0 ? '+' : ''}${next[k]}</b>`;
      out.push(t);
    }
    return out.join(' · ');
  }

  function matChip(k, text, miss) {
    const m = state.mats[k];
    const chip = document.createElement('span');
    chip.className = 'smat';
    chip.appendChild(iconCanvas(m ? m[2] : -1, 22, 27));
    const t = document.createElement('span');
    t.textContent = text;
    if (miss) t.className = 'miss';
    chip.appendChild(t);
    chip.title = m ? m[1] : '';
    return chip;
  }

  function render() {
    if (!state) return;
    document.getElementById('smith-money').textContent = `💰 ${state.money}`;
    const mats = document.getElementById('smith-mats');
    mats.innerHTML = '';
    state.mats.forEach((m, k) => {
      if (!m[0]) return;
      const chip = matChip(k, `${m[1]} ${m[0]}`, false);
      mats.appendChild(chip);
    });
    if (!mats.children.length) {
      mats.innerHTML = '<div class="opt-note">Nemáš žiadne materiály. Padajú z príšer – skreti, duchovia, dryády…</div>';
    }
    const list = document.getElementById('smith-list');
    list.innerHTML = '';
    if (!state.here) {
      list.innerHTML = '<div class="best-empty">Kováč pracuje iba vtedy, keď stojíš pred jeho dverami v Caredbare.</div>';
      return;
    }
    // tabs: one for every hero, and the exchange
    const tabs = document.getElementById('smith-tabs');
    tabs.innerHTML = '';
    const ids = state.heroes.map(([i]) => i);
    if (tab !== 'x' && !ids.includes(tab)) {
      const withItems = ids.find((i) => state.items.some((it) => it.h === i));
      tab = withItems !== undefined ? withItems : ids[0];
    }
    const addTab = (key, label) => {
      const b = document.createElement('div');
      b.className = 'stab' + (tab === key ? ' on' : '');
      b.textContent = label;
      b.addEventListener('click', () => { tab = key; render(); });
      tabs.appendChild(b);
    };
    for (const [i, n] of state.heroes) addTab(i, n);
    addTab('x', '⚖️ Výmena');
    if (tab === 'x') { renderExchange(list); return; }

    const mine = state.items.filter((it) => it.h === tab);
    const worn = mine.filter((it) => it.w !== 0), pack = mine.filter((it) => it.w === 0);
    for (const [title, group] of [['Na sebe', worn], ['V batohu', pack]]) {
      if (!group.length) continue;
      const hh = document.createElement('div');
      hh.className = 'shero';
      hh.textContent = title;
      list.appendChild(hh);
      for (const it of group) list.appendChild(itemRow(it));
    }
    if (!mine.length) {
      list.innerHTML += '<div class="best-empty">Tento hrdina nemá nič, čo by sa dalo vylepšiť.</div>';
    }
  }

  function itemRow(it) {
      const row = document.createElement('div');
      row.className = 'sitem';
      row.appendChild(iconCanvas(it.icon));
      const body = document.createElement('div');
      body.className = 'sbody';
      const nm = document.createElement('div');
      nm.className = 'sname';
      nm.textContent = it.name;
      if (it.w === 1 || it.w === 2) {
        const wr = document.createElement('span');
        wr.className = 'swear';
        wr.textContent = it.w === 2 ? 'prsteň' : (WORN[it.s] || '');
        nm.appendChild(wr);
      }
      body.appendChild(nm);
      const st = document.createElement('div');
      st.className = 'sstats';
      st.innerHTML = statLines(it.st, it.next) || '<span class="opt-note">bez vlastností</span>';
      body.appendChild(st);
      if (it.next) {
        const cost = document.createElement('div');
        cost.className = 'scost';
        let can = state.money >= it.gold;
        const g = document.createElement('span');
        g.textContent = `💰 ${it.gold}`;
        if (state.money < it.gold) g.className = 'miss';
        cost.appendChild(g);
        for (const [k, need, have] of it.cost) {
          if (have < need) can = false;
          cost.appendChild(matChip(k, `${state.mats[k] ? state.mats[k][1] : ''} ${have}/${need}`, have < need));
        }
        body.appendChild(cost);
        const go = document.createElement('div');
        go.className = 'ebtn sgo' + (can ? '' : ' off');
        go.textContent = `Vylepšiť na +${it.lvl + 1}`;
        go.addEventListener('click', () => {
          if (busy) return;
          if (!can) { toast('Na toto vylepšenie ti ešte niečo chýba.'); return; }
          busy = true;
          request(1, it.h, it.w, it.s);
        });
        body.appendChild(go);
      } else {
        const mx = document.createElement('div');
        mx.className = 'smax';
        mx.textContent = '★ Maximálne vylepšenie';
        body.appendChild(mx);
      }
      row.appendChild(body);
      return row;
  }

  // exchange of materials by their worth (the engine checks it again)
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const dots = (w) => '●'.repeat(w);

  function renderExchange(list) {
    const worth = (k) => (state.mats[k] && state.mats[k][3]) || 0;
    const tradable = state.mats.map((m, k) => k).filter((k) => worth(k) > 0);
    if (xGive >= 0 && !(state.mats[xGive][0] > 0)) xGive = -1;
    const note = document.createElement('div');
    note.className = 'opt-note';
    note.textContent = 'Kováč mení materiály podľa hodnoty: ● najbežnejšie … ●●●●● najvzácnejšie. ' +
      'Materiály veľkých bossov (golem, draci, Strážce hlubin) nevymieňa.';
    list.appendChild(note);

    const section = (title, keys, sel, pick, showHave) => {
      const hh = document.createElement('div');
      hh.className = 'shero';
      hh.textContent = title;
      list.appendChild(hh);
      const box = document.createElement('div');
      box.className = 'xmats';
      for (const w of [1, 2, 3, 4, 5]) for (const k of keys.filter((k) => worth(k) === w)) {
        const m = state.mats[k];
        const chip = matChip(k, `${m[1]}${showHave ? ' ' + m[0] : ''} ${dots(w)}`, false);
        if (k === sel) chip.classList.add('sel');
        chip.addEventListener('click', () => { pick(k); render(); });
        box.appendChild(chip);
      }
      if (!box.children.length) box.innerHTML = '<div class="opt-note">Nemáš žiadny materiál, ktorý by kováč vymenil.</div>';
      list.appendChild(box);
    };
    section('Dám', tradable.filter((k) => state.mats[k][0] > 0), xGive, (k) => { xGive = k; if (xWant === k) xWant = -1; }, true);
    section('Chcem', tradable.filter((k) => k !== xGive), xWant, (k) => { xWant = k; }, false);

    if (xGive < 0 || xWant < 0) return;
    const wg = worth(xGive), ww = worth(xWant), g = gcd(wg, ww);
    const pay = ww / g, get = wg / g, have = state.mats[xGive][0];
    const maxTimes = Math.floor(have / pay);
    const rate = document.createElement('div');
    rate.className = 'xrate';
    rate.textContent = `${pay}× ${state.mats[xGive][1]} → ${get}× ${state.mats[xWant][1]}`;
    list.appendChild(rate);
    const btns = document.createElement('div');
    btns.className = 'xbtns';
    const opts = [1, 5, 10].filter((t) => t < maxTimes);
    for (const t of opts.concat(maxTimes > 0 ? [maxTimes] : [])) {
      const b = document.createElement('div');
      b.className = 'ebtn sgo';
      b.textContent = t === maxTimes && t !== 1 ? `Všetko (${t * pay} → ${t * get})` : `${t * pay} → ${t * get}`;
      b.addEventListener('click', () => {
        if (busy) return;
        busy = true;
        request(2, xGive, xWant, t);
      });
      btns.appendChild(b);
    }
    if (!maxTimes) btns.innerHTML = `<div class="opt-note">Na výmenu potrebuješ aspoň ${pay}× ${state.mats[xGive][1]}.</div>`;
    list.appendChild(btns);
  }

  function open() {
    document.getElementById('smith').classList.remove('hidden');
    document.getElementById('smith-list').innerHTML = '<div class="best-empty">Kováč si prezerá tvoje veci…</div>';
    request(0);
  }
  function close() { document.getElementById('smith').classList.add('hidden'); }

  // walking into the blacksmith's door opens his screen
  let bumps = -1;
  function watch() {
    if (window.Module && Module._web_smith_bumps) {
      const b = Module._web_smith_bumps();
      if (bumps >= 0 && b !== bumps && document.getElementById('smith').classList.contains('hidden')) open();
      bumps = b;
    }
  }

  function init() {
    document.getElementById('smith-close').addEventListener('click', close);
    setInterval(watch, 250);
  }
  return { init, open, close };
})();
