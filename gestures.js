// Brány Skeldalu - touch gestures on the 3D view
//
// While exploring (and in battle) touches that start in the 3D view are
// handled here instead of being passed to the game as a mouse:
//   swipe up            step forward (keep the finger down = keep walking)
//   swipe down          step back (hold = keep going)
//   swipe left / right  turn left / right
//   two-finger swipe    side step left / right (hold = keep going)
//   tap                 normal click
//   long press          right click
// Touches on the top menu bar, the bottom panel and all other screens
// (inventory, map, dialogs, menus) go to the game unchanged.

'use strict';

const Gestures = (() => {
  const KEY = { fwd: 26, back: 22, turnL: 20, turnR: 8, left: 4, right: 7 };
  const VIEW_TOP = 24, VIEW_BOTTOM = 377;     // 3D view in 640x480 game coordinates
  const SWIPE_PX = 26;                         // finger travel that counts as a swipe
  const TAP_PX = 12;
  const LONG_MS = 550;
  const REPEAT_DELAY = 350, REPEAT_EVERY = 280;

  let active = null;   // current gesture

  function gameMode() {
    try { return (window.Module && Module._web_get_gesture_mode) ? Module._web_get_gesture_mode() : 0; }
    catch (e) { return 0; }
  }
  function toGame(t) {
    const r = document.getElementById('canvas').getBoundingClientRect();
    return {
      x: Math.round((t.clientX - r.left) / r.width * 640),
      y: Math.round((t.clientY - r.top) / r.height * 480),
    };
  }
  function key(code) { pushKey(code, false); }

  function stopRepeat() {
    if (!active) return;
    clearTimeout(active.delay); clearInterval(active.repeat);
    active.delay = active.repeat = null;
  }
  function finish() {
    if (!active) return;
    stopRepeat();
    clearTimeout(active.longTimer);
    active = null;
  }

  function fire(dir, twoFingers) {
    let code, repeat = false;
    if (dir === 'up') { code = KEY.fwd; repeat = true; }
    else if (dir === 'down') { code = KEY.back; repeat = true; }
    else if (twoFingers) { code = dir === 'left' ? KEY.left : KEY.right; repeat = true; }
    else { code = dir === 'left' ? KEY.turnL : KEY.turnR; }
    key(code);
    if (repeat && active) {
      const g = active;
      g.delay = setTimeout(() => {
        g.repeat = setInterval(() => {
          if (active !== g || Date.now() - g.start > 20000) { stopRepeat(); return; }
          key(code);
        }, REPEAT_EVERY);
      }, REPEAT_DELAY);
    }
  }

  function onStart(ev) {
    if (ev.target.id !== 'canvas') return;
    if (active) {                    // second finger joined the gesture
      active.twoFingers = true;
      ev.preventDefault(); ev.stopPropagation();
      return;
    }
    if (ev.touches.length > 2) return;
    const mode = gameMode();
    if (!mode) return;
    const t = ev.touches[0];
    const p = toGame(t);
    if (p.y < VIEW_TOP || p.y > VIEW_BOTTOM || p.x < 0 || p.x > 639) return;
    ev.preventDefault(); ev.stopPropagation();
    active = {
      id: t.identifier, x0: t.clientX, y0: t.clientY, game: p, start: Date.now(),
      fired: false, twoFingers: ev.touches.length === 2, delay: null, repeat: null, longTimer: null,
    };
    const g = active;
    g.longTimer = setTimeout(() => {
      if (active === g && !g.fired) {
        g.fired = true;
        Module._web_tap(g.game.x, g.game.y, 3);       // long press = right click
      }
    }, LONG_MS);
  }

  function onMove(ev) {
    if (!active) return;
    ev.preventDefault(); ev.stopPropagation();
    if (active.fired) return;
    let t = null;
    for (const x of ev.touches) if (x.identifier === active.id) t = x;
    if (!t) return;
    const dx = t.clientX - active.x0, dy = t.clientY - active.y0;
    if (Math.hypot(dx, dy) > TAP_PX) clearTimeout(active.longTimer);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    active.fired = true;
    if (Math.abs(dx) > Math.abs(dy)) fire(dx < 0 ? 'left' : 'right', active.twoFingers || ev.touches.length > 1);
    else fire(dy < 0 ? 'up' : 'down', false);
  }

  function onEnd(ev) {
    if (!active) return;
    ev.preventDefault(); ev.stopPropagation();
    // wait until all fingers of the gesture are up
    if (ev.touches.length > 0) {
      let stillDown = false;
      for (const x of ev.touches) if (x.identifier === active.id) stillDown = true;
      if (stillDown) return;
      stopRepeat();
      return;
    }
    const g = active;
    if (!g.fired && Date.now() - g.start < LONG_MS) Module._web_tap(g.game.x, g.game.y, 1);
    finish();
  }

  function onCancel(ev) {
    if (!active) return;
    ev.preventDefault(); ev.stopPropagation();
    finish();
  }

  function init() {
    const opt = { capture: true, passive: false };
    document.addEventListener('touchstart', onStart, opt);
    document.addEventListener('touchmove', onMove, opt);
    document.addEventListener('touchend', onEnd, opt);
    document.addEventListener('touchcancel', onCancel, opt);
    document.addEventListener('visibilitychange', finish);
  }

  function showHintOnce() {
    try {
      if (localStorage.getItem('skeldal.gestureHint')) return;
      localStorage.setItem('skeldal.gestureHint', '1');
    } catch (e) { return; }
    setTimeout(() => toast('Gestá na obraze: potiahni hore = krok (podrž = choď ďalej), dole = späť, ' +
                           'do strán = otočenie, 2 prsty do strán = úkrok, podrž prst = pravý klik', 9000), 3000);
  }

  return { init, showHintOnce };
})();
