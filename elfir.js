'use strict';

// Elfir, správce výprav (Caredbar). Gives up to two quests at a time: hunts,
// elite hunts, materials, alchemy, smithing, exploring marked places and
// buried treasure. The state of the quests lives in the saved game (the
// engine keeps it in "elfir.dat"), so it follows saving and loading.
// Texts of Elfir are in Czech, like the game.

const Elfir = (() => {
  const MAX_ACTIVE = 2;
  const OFFERS = 3;
  const RANKS = [
    [0, 'Nováček'], [3, 'Dobrodruh'], [8, 'Průzkumník'], [15, 'Lovec'],
    [25, 'Ochránce Rovenlandu'], [40, 'Legenda Rovenlandu'],
  ];
  const MATS = ['Skřetí ruda', 'Strygí odvar', 'Tětiva dryády', 'Tesák apagha', 'Upíří blána',
    'Esence ducha', 'Černá ocel', 'Rituální pečeť', 'Piraní zub', 'Vodní jádro', 'Pavoučí vlákno',
    'Grifoní dráp', 'Magický krystal', 'Kost golema', 'Dračí šupina', 'Žhavý uhlík', 'Roh tworga',
    'Ohnivá šupina', 'Prokletý kahan', 'Zlobří kel', 'Krystal z hřbetu', 'Srdce hlubin'];
  // order in which the party meets the materials (as at the blacksmith)
  const LADDER = [0, 1, 5, 16, 18, 20, 19, 2, 3, 4, 6, 7, 11, 12, 8, 9, 15, 10];
  const QUOTES = [
    '„Rovenland ukrývá mnohá tajemství. Máte-li odvahu, mám pro vás práci.“',
    '„Staré mapy nelžou. Jen je třeba umět je číst.“',
    '„Zlato je pomíjivé, pověst zůstává. Ale zlato také potěší.“',
    '„Každá stezka někam vede. Některé i zpátky.“',
  ];

  let state = null;          // quests of the loaded game
  let epoch = -1;
  let info = null;           // last answer of "info"
  let killSeq = 0;
  let busy = false;

  // ------------------------------------------------------------ engine

  const ready = () => !!(window.Module && Module._web_elfir && Module.HEAPU8);

  function decode(ptr) {
    const heap = Module.HEAPU8;
    let end = ptr;
    while (heap[end] !== 0 && end - ptr < 4000000) end++;
    try { return new TextDecoder('windows-1250').decode(heap.slice(ptr, end)); }
    catch (e) { return new TextDecoder().decode(heap.slice(ptr, end)); }
  }

  // one command at a time; the answer comes from the game thread
  let chain = Promise.resolve();
  function req(cmd) {
    const run = () => new Promise((resolve) => {
      if (!ready()) { resolve(null); return; }
      const seq = Module._web_elfir_seq();
      let tries = 0;
      const send = () => {
        if (Module.ccall('web_elfir', 'number', ['string'], [cmd])) wait();
        else if (++tries > 50) resolve(null);
        else setTimeout(send, 80);
      };
      const wait = () => {
        let n = 0;
        const t = setInterval(() => {
          if (Module._web_elfir_seq() !== seq) {
            clearInterval(t);
            try { resolve(JSON.parse(decode(Module._web_elfir_text()))); } catch (e) { resolve(null); }
          } else if (++n > 150) { clearInterval(t); resolve(null); }
        }, 50);
      };
      send();
    });
    const p = chain.then(run);
    chain = p.catch(() => null);
    return p;
  }

  // "MAP.MAP sector dir level battle"
  function where() {
    if (!ready()) return null;
    const p = Module.UTF8ToString(Module._web_elfir_pos()).split(' ');
    if (p.length < 5 || p[0] === '-') return null;
    return { map: p[0].toUpperCase(), sector: +p[1], dir: +p[2], level: +p[3], battle: +p[4] };
  }

  function fresh() {
    return { v: 1, rep: 0, n: 0, day: '', active: [], offers: [] };
  }

  // the state of the game that is loaded now
  function sync() {
    if (!ready()) return false;
    const e = Module._web_elfir_state_epoch();
    if (e === epoch && state) return true;
    epoch = e;
    let s = null;
    try { s = JSON.parse(Module.UTF8ToString(Module._web_elfir_state()) || 'null'); } catch (err) { s = null; }
    state = s && s.v === 1 ? s : fresh();
    // older versions gave percent of a level: now points of experience for the whole party
    for (const q of state.active.concat(state.offers)) {
      if (q.reward && !q.reward.pts) {
        q.reward.exp = expPoints(q.units != null ? q.units : q.reward.exp / 10);
        q.reward.pts = 1;
      }
    }
    return true;
  }

  function save() {
    if (!ready() || !state) return;
    Module.ccall('web_elfir_save', null, ['string', 'number'], [JSON.stringify(state), epoch]);
  }

  // ------------------------------------------------------------ helpers

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function weighted(list, w) {
    const sum = list.reduce((a, x) => a + w(x), 0);
    let r = Math.random() * sum;
    for (const x of list) { r -= w(x); if (r <= 0) return x; }
    return list[list.length - 1];
  }
  function rankOf(rep) {
    let i = 0;
    while (i + 1 < RANKS.length && rep >= RANKS[i + 1][0]) i++;
    return i;
  }
  const plural = (n, a, b, c) => n === 1 ? a : n >= 2 && n <= 4 ? b : c;
  function bestiary() {
    if (!Module._web_get_bestiary) return [];
    try { return JSON.parse(decode(Module._web_get_bestiary())); } catch (e) { return []; }
  }
  function partyLevel() {
    const w = where();
    return w ? Math.max(1, w.level) : 1;
  }
  function knownMats() {
    const out = [];
    const mask = info ? info.known : 0;
    for (const k of LADDER) if (mask & (1 << k)) out.push(k);
    return out;
  }

  // experience of a quest: points for the whole party by how hard it is,
  // split evenly among the living heroes (game/enemy.c)
  function expPoints(units) {
    if (units <= 2) return 5000;
    if (units <= 3) return 7500;
    if (units <= 4) return 10000;
    if (units <= 5) return 15000;
    return 20000;
  }

  // gold and experience of a quest: units like the daily challenges
  function money(units) {
    const bonus = 1 + 0.05 * rankOf(state.rep);
    return {
      gold: Math.round(units * 25 * partyLevel() * bonus),
      exp: Math.round(expPoints(units) * bonus / 50) * 50,   // the rank adds 5 % each, like to the gold
    };
  }

  // materials as a reward: the latest kinds the party knows
  function rewardMats(count) {
    const known = knownMats();
    if (!known.length) return [];
    const top = known.slice(-3);
    const out = {};
    for (let i = 0; i < count; i++) {
      const k = pick(top);
      out[k] = (out[k] || 0) + rnd(1, 2);
    }
    return Object.entries(out).map(([k, n]) => [+k, n]);
  }

  async function rareItem(lvl) {
    const lv = partyLevel();
    for (const [lo, hi] of [[lv * 25, lv * 120], [lv * 10, lv * 250], [1, lv * 600 + 500]]) {
      const r = await req(`pick ${lo} ${hi} ${rnd(0, 1e6)} ${lvl}`);
      if (r && r.id) return { id: r.id, lvl, name: r.name + (lvl ? ` +${lvl}` : '') };
    }
    return null;
  }

  // ------------------------------------------------------------ quest kinds

  // people of the towns walk through the party and cannot be killed: no hunts for them
  const NOT_MONSTERS = new Set(['Člověk', 'Gnom']);

  function huntQuest(hard) {
    const used = new Set(state.active.concat(state.offers).filter((q) => q.monster).map((q) => q.monster));
    const list = bestiary().filter((m) => m.n && m.k >= 3 && !used.has(m.n) && !NOT_MONSTERS.has(m.n));
    if (!list.length) {
      // the party knows nothing yet: any monster counts
      if (state.active.concat(state.offers).some((q) => q.type === 'lov' && !q.monster)) return null;
      const goal = hard ? 20 : 10;
      return {
        type: 'lov', goal,
        title: 'Zkouška odvahy',
        desc: `Zabij ${goal} jakýchkoli nepřátel.`,
        units: hard ? 3 : 1.5,
      };
    }
    const m = weighted(list, (x) => Math.sqrt(x.k));
    let goal = Math.max(6, Math.min(14, Math.round(5 + Math.sqrt(m.k) * 0.8)));
    if (hard) goal = Math.min(24, Math.round(goal * 1.7));
    return {
      type: 'lov', monster: m.n, goal,
      title: pick(hard ? ['Vyhlazení', 'Čistka', 'Krvavá stezka'] : ['Lov', 'Na stopě', 'Hrozba z divočiny']),
      desc: `Zabij ${goal}× ${m.n}.`,
      units: hard ? 4 : 2,
    };
  }

  function eliteQuest(hard) {
    const goal = hard ? rnd(3, 4) : rnd(1, 2);
    return {
      type: 'elita', goal,
      title: hard ? 'Lov na šampiony' : 'Elitní lov',
      desc: `Poraz ${goal} ${plural(goal, 'elitního nepřítele', 'elitní nepřátele', 'elitních nepřátel')} (kdekoli, i obnovené příšery).`,
      units: hard ? 6 : 3,
    };
  }

  function gatherQuest(hard) {
    const known = knownMats();
    if (!known.length) return null;
    const used = new Set(state.active.concat(state.offers).filter((q) => q.type === 'zber').map((q) => q.mats[0][0]));
    const free = known.filter((k) => !used.has(k));
    if (!free.length) return null;
    const k = weighted(free, (x) => 1 + LADDER.indexOf(x));
    const pos = LADDER.indexOf(k);
    let n = Math.max(3, 9 - Math.floor(pos / 2));
    if (hard) n = Math.round(n * 1.8);
    return {
      type: 'zber', mats: [[k, n]],
      title: pick(['Zásoby pro mistra', 'Sběratel', 'Objednávka z Caredbaru']),
      desc: `Přines Elfirovi ${n}× ${MATS[k]}.`,
      units: (hard ? 3.5 : 2) + pos * 0.15,
    };
  }

  function alchemyQuest(hard) {
    const known = knownMats();
    if (known.length < 3) return null;
    const pool = known.slice();
    const mats = [];
    for (let i = 0; i < 3; i++) {
      const k = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      const pos = LADDER.indexOf(k);
      mats.push([k, Math.max(2, (hard ? 6 : 4) - Math.floor(pos / 4))]);
    }
    return {
      type: 'alch', mats,
      title: 'Alchymie',
      desc: 'Přines tři různé přísady: ' + mats.map(([k, n]) => `${n}× ${MATS[k]}`).join(', ') + '.',
      units: hard ? 5 : 3,
    };
  }

  function smithQuest() {
    const up = info ? info.up : [0, 0, 0];
    if (state.active.concat(state.offers).some((q) => q.type === 'kovar')) return null;
    const kind = Math.random() < 0.6 ? 1 : 2;
    const lvl = Math.min(9, Math.max(1, up[kind] + 1));
    if (up[kind] >= 9) return null;
    return {
      type: 'kovar', kind, lvl, goal: 1,
      title: 'Mistrovská práce',
      desc: `Nech kováře vylepšit ${kind === 1 ? 'zbraň' : 'zbroj'} na +${lvl} a ukaž ji Elfirovi.`,
      units: 2 + lvl * 0.4,
    };
  }

  function questMaps() {
    if (!info) return [];
    return info.maps.filter(([f, , , places]) => places >= 25 && f.toUpperCase() !== 'CAREDBAR.MAP');
  }

  // places far from each other on a map the party knows
  async function choosePlaces(count) {
    const maps = questMaps();
    if (!maps.length) return null;
    const used = new Set(state.active.concat(state.offers).filter((q) => q.map).map((q) => q.map));
    const free = maps.filter(([f]) => !used.has(f.toUpperCase()));
    const [file, name] = pick(free.length ? free : maps);
    const r = await req(`places ${file}`);
    if (!r || !r.p || r.p.length < count * 3) return null;
    const chosen = [];
    for (let minDist = 8; minDist >= 0 && chosen.length < count; minDist -= 2) {
      for (let tries = 0; tries < 200 && chosen.length < count; tries++) {
        const p = pick(r.p);
        if (chosen.some((c) => c[0] === p[0])) continue;
        if (chosen.some((c) => c[3] === p[3] && Math.max(Math.abs(c[1] - p[1]), Math.abs(c[2] - p[2])) < minDist)) continue;
        chosen.push(p);
      }
    }
    if (chosen.length < count) return null;
    return { map: file.toUpperCase(), mapName: name || file, targets: chosen.map((c) => c[0]), placesChecked: PLACES_VERSION };
  }

  function exploreQuest(hard) {
    return {
      type: 'pruzkum', goal: hard ? 4 : 3, lazy: true,
      title: 'Staré zápisky',
      desc: '',
      units: hard ? 3.5 : 2,
    };
  }

  function treasureQuest(hard) {
    return {
      type: 'poklad', goal: 1, lazy: true, hard,
      title: hard ? 'Poklad starého krále' : 'Zakopaný poklad',
      desc: '',
      units: hard ? 2 : 1,
    };
  }

  // the place on a map is chosen when the quest is offered
  async function finishPlaces(q) {
    const pl = await choosePlaces(q.goal);
    if (!pl) return null;
    Object.assign(q, pl);
    q.hit = q.targets.map(() => false);
    q.desc = q.type === 'poklad'
      ? `Podle staré mapy je v lokalitě „${q.mapName}“ ukrytý poklad. Najdi místo označené křížkem.`
      : `Elfir potřebuje ověřit ${q.goal} ${plural(q.goal, 'místo', 'místa', 'míst')} v lokalitě „${q.mapName}“. Navštiv místa vyznačená na náčrtcích.`;
    delete q.lazy;
    return q;
  }

  async function makeOffer() {
    const rank = rankOf(state.rep);
    const kinds = [['lov', 3], ['zber', 2], ['pruzkum', 2], ['kovar', 1]];
    if (rank >= 1) kinds.push(['alch', 2], ['poklad', 2]);
    if (rank >= 2) kinds.push(['elita', 2]);
    const taken = state.active.concat(state.offers).map((q) => q.type);
    for (let attempt = 0; attempt < 12; attempt++) {
      const choice = weighted(kinds, (k) => k[1] / (1 + 2 * taken.filter((t) => t === k[0]).length));
      const hard = rank >= 1 && Math.random() < (rank >= 2 ? 0.4 : 0.25) && choice[0] !== 'kovar';
      let q = null;
      switch (choice[0]) {
        case 'lov': q = huntQuest(hard); break;
        case 'elita': q = eliteQuest(hard); break;
        case 'zber': q = gatherQuest(hard); break;
        case 'alch': q = alchemyQuest(hard); break;
        case 'kovar': q = smithQuest(); break;
        case 'pruzkum': q = exploreQuest(hard); break;
        case 'poklad': q = treasureQuest(hard); break;
      }
      if (!q) continue;
      if (q.lazy) q = await finishPlaces(q);
      if (!q) continue;
      q.hard = !!hard;
      q.id = ++state.n;
      q.progress = 0;
      q.done = false;
      // the reward is fixed when offered
      const m = money(q.units);
      q.reward = { gold: m.gold, exp: m.exp, pts: 1, mats: [], item: null };
      if (q.type === 'zber' || q.type === 'alch') q.reward.gold = Math.round(q.reward.gold * 1.2);
      if (q.type === 'poklad') {
        // the main part lies in the treasure
        const t = money(hard ? 5 : 3);
        q.treasure = { gold: t.gold, mats: rewardMats(hard ? 4 : 2), item: null };
        if (hard || Math.random() < 0.35) q.treasure.item = await rareItem(hard ? rnd(1, 3) : rnd(0, 1));
      } else {
        if (q.type !== 'zber' && q.type !== 'alch') q.reward.mats = rewardMats(hard ? 3 : 1);
        if (hard && Math.random() < 0.5) q.reward.item = await rareItem(rnd(1, 2) + (rank >= 3 ? 1 : 0));
      }
      return q;
    }
    return null;
  }

  async function fillOffers() {
    if (state.day !== today()) {
      state.day = today();
      state.offers = [];
    }
    // hunts for people of the towns (offered by older versions) are gone
    state.offers = state.offers.filter((q) => !(q.monster && NOT_MONSTERS.has(q.monster)));
    state.active = state.active.filter((q) => !(q.monster && NOT_MONSTERS.has(q.monster)));
    // at most one smithing offer
    state.offers = state.offers.filter((q, i, a) => q.type !== 'kovar' || a.findIndex((x) => x.type === 'kovar') === i);
    while (state.offers.length < OFFERS) {
      const q = await makeOffer();
      if (!q) break;
      state.offers.push(q);
    }
    save();
  }

  // ------------------------------------------------------------ progress

  function complete(q, quiet) {
    if (q.done) return;
    q.done = true;
    q.progress = q.goal;
    if (!quiet) toast(`🧝 Výprava splněna: ${q.title}! Vrať se za Elfirem pro odměnu.`, 4500);
  }

  // variants of one monster are one kind (as in the bestiary of the engine)
  function monsterKind(n) {
    if (!n) return n;
    const f = /^(Skřet|Knecht|Mnich|Zeiger)( |$)/.exec(n);
    if (f) return f[1];
    let s = n, prev;
    do { prev = s; s = s.replace(/ (číhač|čihač|SKELDAL)$/, ''); } while (s !== prev);
    return s;
  }

  function onKill(name, elite) {
    let changed = false;
    for (const q of state.active) {
      if (q.done) continue;
      if ((q.type === 'lov' && (!q.monster || monsterKind(q.monster) === monsterKind(name))) || (q.type === 'elita' && elite)) {
        q.progress++;
        changed = true;
        if (q.progress >= q.goal) complete(q);
      }
    }
    return changed;
  }

  // places chosen by older versions could be sectors nobody can enter (inside
  // rocks or buildings): such places not visited yet get a reachable one instead
  const PLACES_VERSION = 2;
  async function repairPlaces() {
    let changed = false;
    for (const q of state.active.concat(state.offers)) {
      if (!q.targets || q.placesChecked === PLACES_VERSION) continue;
      const r = await req(`places ${q.map}`);
      if (!sync()) return false;
      if (!r || !r.p) continue;
      const ok = new Map(r.p.map((p) => [p[0], p]));
      let fixed = false;
      q.targets.forEach((t, i) => {
        if (ok.has(t) || (q.hit && q.hit[i])) return;
        const others = q.targets.filter((o, j) => j !== i).map((o) => ok.get(o)).filter(Boolean);
        for (let minDist = 8; minDist >= 0; minDist -= 2) {
          const c = r.p.filter((p) => !q.targets.includes(p[0]) &&
            !others.some((o) => o[3] === p[3] && Math.max(Math.abs(o[1] - p[1]), Math.abs(o[2] - p[2])) < minDist));
          if (c.length) { q.targets[i] = pick(c)[0]; fixed = true; break; }
        }
      });
      if (fixed && q.sketch) {
        const sk = await req(`sketch ${q.map} 5 ${q.targets.join(' ')}`);
        if (!sync()) return false;
        if (sk && sk.s) q.sketch = sk.s;
      }
      q.placesChecked = PLACES_VERSION;
      changed = changed || fixed;
    }
    return changed;
  }

  let lastSpot = '';
  async function onPlace(w) {
    const spot = w.map + ':' + w.sector;
    if (spot === lastSpot) return false;
    lastSpot = spot;
    let changed = false;
    for (const q of state.active) {
      if (q.done || !q.targets || q.map !== w.map) continue;
      const i = q.targets.indexOf(w.sector);
      if (i < 0 || q.hit[i]) continue;
      if (q.type === 'poklad') {
        if (w.battle) { lastSpot = ''; continue; }
        const t = q.treasure;
        const mats = t.mats || [];
        const item = t.item ? `${t.item.id} ${t.item.lvl}` : '0 0';
        const r = await req(`treasure ${q.map} ${w.sector} 1 ${t.gold} 0 ${mats.length} ${mats.flat().join(' ')} ${item}`);
        if (!r || r.result !== 'ok') { lastSpot = ''; continue; }
        if (!sync()) return false;
        const q2 = state.active.find((x) => x.id === q.id);
        if (!q2) continue;
        q2.hit[i] = true;
        toast(`💰 Poklad! +${t.gold} zlatých, na zemi leží ${t.item ? t.item.name + (mats.length ? ' a materiály' : '') : mats.length ? 'materiály' : 'kořist'}. Vrať se za Elfirem.`, 6500);
        complete(q2, true);
        changed = true;
      } else {
        q.hit[i] = true;
        q.progress = q.hit.filter(Boolean).length;
        changed = true;
        if (q.progress >= q.goal) complete(q);
        else toast(`📜 Místo ověřeno (${q.progress}/${q.goal}) – ${q.title}`, 3000);
      }
    }
    return changed;
  }

  async function poll() {
    if (!ready() || !Module._web_get_kills || busy) return;
    const w = where();
    if (!w || !w.level) return;
    if (!sync()) return;
    let changed = false;
    let data = null;
    try { data = JSON.parse(decode(Module._web_get_kills(killSeq >>> 0))); } catch (e) { data = null; }
    if (data && data.seq !== killSeq) {
      killSeq = data.seq;
      for (const [name, elite] of data.k) changed = onKill(name, elite) || changed;
    }
    if (state.active.concat(state.offers).some((q) => q.targets && q.placesChecked !== PLACES_VERSION)) {
      busy = true;
      try { changed = (await repairPlaces()) || changed; } finally { busy = false; }
    }
    if (state.active.some((q) => q.targets && !q.done)) {
      busy = true;
      try { changed = (await onPlace(w)) || changed; } finally { busy = false; }
    }
    if (changed) {
      save();
      refreshOpen();
    }
  }

  // ------------------------------------------------------------ actions

  function rewardCmd(r) {
    const mats = r.mats || [];
    const item = r.item ? `${r.item.id} ${r.item.lvl}` : '0 0';
    return `give 0 ${r.gold} ${r.exp} ${mats.length} ${mats.flat().join(' ')} ${item}`;
  }

  function rewardText(q) {
    const r = q.reward;
    const parts = [`${r.gold} zlatých`, `${r.exp.toLocaleString('cs-CZ')} zkušeností pro družinu`];
    for (const [k, n] of r.mats || []) parts.push(`${n}× ${MATS[k]}`);
    if (r.item) parts.push(`⭐ ${r.item.name}`);
    if (q.type === 'poklad' && q.treasure) {
      const t = q.treasure;
      let s = `v pokladu ${t.gold} zlatých`;
      if (t.mats && t.mats.length) s += ' a materiály';
      if (t.item) s += ', možná i vzácný předmět';
      parts.unshift(s);
    }
    return parts.join(' · ');
  }

  async function accept(id) {
    if (!sync()) return;
    const w = where();
    if (!Module._web_elfir_at_door()) { toast('Výpravy se přijímají u Elfira v Caredbaru.'); return; }
    if (state.active.length >= MAX_ACTIVE) { toast(`Najednou můžeš mít jen ${MAX_ACTIVE} výpravy.`); return; }
    const i = state.offers.findIndex((q) => q.id === id);
    if (i < 0) return;
    const q = state.offers.splice(i, 1)[0];
    if (q.targets) {
      const sk = await req(`sketch ${q.map} 5 ${q.targets.join(' ')}`);
      if (!sync()) return;
      q.sketch = sk && sk.s ? sk.s : [];
    }
    if (q.type === 'kovar' && info && info.up[q.kind] >= q.lvl) { q.done = true; q.progress = 1; }
    state.active.push(q);
    if (w) lastSpot = '';
    await fillOffers();
    save();
    toast(`🧝 Přijato: ${q.title}`, 2500);
    render();
  }

  async function turnIn(id) {
    if (!sync()) return;
    if (!Module._web_elfir_at_door()) { toast('Odměnu ti dá Elfir v Caredbaru.'); return; }
    const q = state.active.find((x) => x.id === id);
    if (!q) return;
    busy = true;
    try {
      if (q.type === 'kovar') {
        info = (await req('info')) || info;
        if (!info || info.up[q.kind] < q.lvl) { toast(`Elfir chce vidět ${q.kind === 1 ? 'zbraň' : 'zbroj'} +${q.lvl}.`); return; }
      } else if (q.type === 'zber' || q.type === 'alch') {
        const r = await req('take ' + q.mats.flat().join(' '));
        if (!r || r.result !== 'ok') {
          toast(r && r.result === 'away' ? 'Musíš stát u Elfirových dveří.' : 'Ještě nemáš všechno, co Elfir chce.');
          return;
        }
      } else if (!q.done) return;
      const r = await req(rewardCmd(q.reward));
      if (!r || r.result !== 'ok') { toast('Elfir teď nemůže odměnu vydat – zkus to znovu.'); return; }
      if (!sync()) return;
      const before = rankOf(state.rep);
      state.active = state.active.filter((x) => x.id !== id);
      state.rep++;
      await fillOffers();
      save();
      const after = rankOf(state.rep);
      toast(after > before
        ? `🏅 Nová hodnost u Elfira: ${RANKS[after][1]}!`
        : `🧝 „Dobrá práce.“ +${q.reward.gold} zlatých, ${q.reward.exp.toLocaleString('cs-CZ')} zkušeností pro družinu`, 5000);
      info = (await req('info')) || info;
    } finally { busy = false; }
    render();
  }

  function abandon(id) {
    if (!sync()) return;
    state.active = state.active.filter((x) => x.id !== id);
    save();
    toast('Výprava zrušena.');
    render();
    refreshOpen();
  }

  // ------------------------------------------------------------ drawing

  // sketch of the mapped surroundings of a place, the place in the middle
  function sketchCanvas(cells, mark, done, label) {
    const R = 5, S = 13, N = 2 * R + 1;
    const c = document.createElement('canvas');
    c.width = N * S + 8; c.height = N * S + 8;
    c.className = 'elf-sketch';
    const g = c.getContext('2d');
    g.fillStyle = '#d9c08e'; g.fillRect(0, 0, c.width, c.height);
    g.save();
    g.translate(4, 4);
    for (const [dx, dy] of cells) {
      g.fillStyle = '#b89a62';
      g.fillRect((dx + R) * S, (dy + R) * S, S, S);
    }
    g.strokeStyle = '#3b2a14'; g.lineWidth = 2;
    g.beginPath();
    for (const [dx, dy, w] of cells) {
      const x = (dx + R) * S, y = (dy + R) * S;
      if (w & 1) { g.moveTo(x, y); g.lineTo(x + S, y); }
      if (w & 2) { g.moveTo(x + S, y); g.lineTo(x + S, y + S); }
      if (w & 4) { g.moveTo(x, y + S); g.lineTo(x + S, y + S); }
      if (w & 8) { g.moveTo(x, y); g.lineTo(x, y + S); }
    }
    g.stroke();
    const cx = R * S + S / 2, cy = R * S + S / 2;
    g.strokeStyle = done ? '#2f7a2a' : '#a01d12'; g.lineWidth = 3;
    g.beginPath();
    if (done) { g.moveTo(cx - 5, cy); g.lineTo(cx - 1, cy + 5); g.lineTo(cx + 6, cy - 6); }
    else if (mark === 'x') { g.moveTo(cx - 6, cy - 6); g.lineTo(cx + 6, cy + 6); g.moveTo(cx + 6, cy - 6); g.lineTo(cx - 6, cy + 6); }
    else { g.arc(cx, cy, 6, 0, Math.PI * 2); }
    g.stroke();
    if (label) {
      g.fillStyle = '#3b2a14'; g.font = 'bold 13px serif';
      g.fillText(label, 2, 12);
    }
    g.restore();
    return c;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function questRow(q, mode) {
    const row = el('div', 'best-row elf-q' + (q.done ? ' quest-done' : ''));
    const head = el('div', 'best-head');
    head.appendChild(el('b', '', (q.done ? '✅ ' : q.hard ? '⚔️ ' : '📜 ') + q.title));
    let prog = '';
    if (mode === 'active') {
      if (q.type === 'zber' || q.type === 'alch') prog = q.mats.map(([k, n]) => `${Math.min(n, info ? info.mats[k] : 0)}/${n}`).join(' · ');
      else if (q.type === 'kovar') prog = q.done ? 'hotovo' : `+${info ? info.up[q.kind] : 0}/+${q.lvl}`;
      else prog = `${q.progress} / ${q.goal}`;
    } else prog = q.hard ? 'těžká' : 'běžná';
    head.appendChild(el('span', '', prog));
    row.appendChild(head);
    row.appendChild(el('div', 'quest-desc', q.desc));
    if (mode === 'active' && q.goal && q.type !== 'zber' && q.type !== 'alch' && q.type !== 'kovar') {
      const bar = el('div', 'best-bar');
      const fill = el('div');
      fill.style.width = Math.round(100 * Math.min(1, q.progress / q.goal)) + '%';
      bar.appendChild(fill);
      row.appendChild(bar);
    }
    if (mode === 'active' && q.sketch && q.sketch.length) {
      const box = el('div', 'elf-sketches');
      q.sketch.forEach((cells, i) => box.appendChild(
        sketchCanvas(cells, q.type === 'poklad' ? 'x' : 'o', q.hit && q.hit[i], q.type === 'poklad' ? '' : String(i + 1))));
      row.appendChild(box);
      row.appendChild(el('div', 'opt-note', 'Náčrtek ukazuje okolí místa tak, jak ho znáš z automapy (sever nahoře).'));
    }
    row.appendChild(el('div', 'best-info', 'Odměna: ' + rewardText(q)));
    return row;
  }

  function button(text, cls, fn) {
    const b = el('div', 'ebtn ' + (cls || ''), text);
    b.addEventListener('click', fn);
    return b;
  }

  // active quests, for Elfir's screen and for the challenges screen
  function renderActive(box, atDoor) {
    if (!state.active.length) {
      box.appendChild(el('div', 'best-empty', atDoor ? 'Nemáš žádnou výpravu. Vyber si z nabídky níže.' :
        'Nemáš žádnou výpravu. Elfir je v Caredbaru – nové dveře s kompasem.'));
      return;
    }
    for (const q of state.active) {
      const row = questRow(q, 'active');
      const btns = el('div', 'opt-row');
      btns.style.marginTop = '8px';
      if (atDoor) {
        const can = q.done || q.type === 'zber' || q.type === 'alch' || q.type === 'kovar';
        if (can) btns.appendChild(button(q.type === 'zber' || q.type === 'alch' ? 'Odevzdat' : 'Převzít odměnu', 'primary', () => turnIn(q.id)));
      }
      if (!q.done) {
        const ab = button('Vzdát', '', () => {
          if (ab.dataset.armed) abandon(q.id);
          else { ab.dataset.armed = '1'; ab.textContent = 'Opravdu vzdát?'; }
        });
        btns.appendChild(ab);
      }
      if (btns.children.length) row.appendChild(btns);
      box.appendChild(row);
    }
  }

  function render() {
    const body = document.getElementById('elfir-list');
    if (!body || !state) return;
    const atDoor = ready() && Module._web_elfir_at_door();
    const rank = rankOf(state.rep);
    document.getElementById('elfir-rank').textContent = `${RANKS[rank][1]} · ${state.rep}`;
    body.innerHTML = '';
    body.appendChild(el('div', 'elf-quote', QUOTES[state.rep % QUOTES.length]));
    body.appendChild(el('div', 'opt-title', `Aktivní výpravy ${state.active.length}/${MAX_ACTIVE}`));
    const act = el('div');
    renderActive(act, atDoor);
    body.appendChild(act);
    body.appendChild(el('div', 'opt-title', 'Dostupné výpravy'));
    if (!state.offers.length) body.appendChild(el('div', 'best-empty', 'Elfir pro tebe teď nemá žádnou práci. Zabíjej příšery a poznávej kraj – brzy něco najde.'));
    for (const q of state.offers) {
      const row = questRow(q, 'offer');
      if (atDoor) {
        const b = button('Přijmout', 'primary', () => accept(q.id));
        b.style.marginTop = '8px';
        if (state.active.length >= MAX_ACTIVE) b.classList.add('disabled');
        row.appendChild(b);
      }
      body.appendChild(row);
    }
    body.appendChild(el('div', 'opt-note', 'Nabídky se mění každý den. Za každou splněnou výpravu roste tvá pověst: ' +
      RANKS.map(([n, t]) => `${t} ${n}`).join(' · ') +
      '. Vyšší hodnost odemyká alchymii, poklady, elitní lov a těžké výpravy s vyšší odměnou.'));
    if (!atDoor) body.appendChild(el('div', 'opt-note', 'Výpravy se přijímají a odevzdávají jen přímo u Elfira.'));
  }

  function isOpen() { return !document.getElementById('elfir').classList.contains('hidden'); }
  function refreshOpen() {
    if (isOpen()) render();
    if (typeof Quests !== 'undefined' && Quests.refresh) Quests.refresh();
  }

  async function open() {
    if (!ready() || !where()) { toast('Elfir je dostupný během hry.'); return; }
    sync();
    document.getElementById('elfir').classList.remove('hidden');
    document.getElementById('elfir-list').innerHTML = '<div class="best-empty">Elfir prohlíží své listiny…</div>';
    busy = true;
    try {
      info = (await req('info')) || info;
      sync();
      for (const q of state.active) if (q.type === 'kovar' && !q.done && info && info.up[q.kind] >= q.lvl) q.done = true;
      if (Module._web_elfir_at_door()) await fillOffers();
    } finally { busy = false; }
    render();
  }
  function close() { document.getElementById('elfir').classList.add('hidden'); }

  // for the challenges screen
  function activeBox() {
    const box = el('div');
    if (!ready() || !sync()) return box;
    box.appendChild(el('div', 'opt-title', `Výpravy od Elfira ${state.active.length}/${MAX_ACTIVE} · ${RANKS[rankOf(state.rep)][1]}`));
    renderActive(box, false);
    return box;
  }

  // walking into Elfir's door opens his screen
  let bumps = -1;
  function watch() {
    if (ready() && Module._web_elfir_bumps) {
      const b = Module._web_elfir_bumps();
      if (bumps >= 0 && b !== bumps && !isOpen()) open();
      bumps = b;
    }
  }

  function init() {
    document.getElementById('elfir-close').addEventListener('click', close);
    setInterval(watch, 250);
    setInterval(() => { poll().catch(() => { busy = false; }); }, 1000);
  }

  // for testing from the console of the browser
  function debug(s) {
    if (s && sync()) { state = s; save(); }
    return state;
  }

  return { init, open, close, activeBox, debug };
})();
