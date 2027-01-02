/**
 * Runs first in every game on this site. The games themselves know nothing about it.
 * - Holding View (Select) on any controller leads back to the start page.
 * - Games made for a mouse get a pointer that a controller, or a TV remote in the TV app, can move.
 */
(() => {
  const script = document.currentScript, home = new URL('./', script.src).href;
  const tv = /MachineShopTV/.test(navigator.userAgent), pads = navigator.getGamepads?.bind(navigator) ?? (() => []);
  const WASD = ['KeyW', 'KeyS', 'KeyA', 'KeyD'];

  /**
   * pointer: when the controller moves the pointer. Without it the game reads the controller itself.
   * keys: keys that controller buttons press while the pointer is shown. always: the same while the game reads the controller.
   * right: what the right stick does away from lists: 'orbit' drags the picture, WASD pans.
   */
  const GAMES = {
    'one-must-rise': {},
    engines: { pointer: () => true, right: 'orbit', keys: { 4: 'ArrowLeft', 5: 'ArrowRight', 9: 'Escape' }, hint: 'Right stick turns the engine' },
    delvastation: { pointer: () => true, right: WASD, keys: { 2: 'Tab', 3: 'Space', 4: 'KeyQ', 5: 'KeyE', 9: 'Escape' }, hint: 'Right stick looks around' },
    'star-oasis': { pointer: () => true, right: 'orbit', keys: { 2: 'KeyR', 9: 'Escape' }, hint: 'Right stick turns the view' },
    'full-metal-physics': {
      pointer: () => !(document.querySelector('#app.mode-fight') && document.getElementById('overlay')?.hidden),
      keys: { 9: 'Escape' }, always: { 9: 'Escape' },
    },
  };
  const game = GAMES[script.dataset.game] ?? {};

  // ───────────── The pointer as a mouse ─────────────
  const ID = 77;   // our pointer's id; a real mouse has 1
  let x = innerWidth / 2, y = innerHeight / 2, over = null, held = 0, grabbed = null, downOn = null, noMouse = false, lastClick = { at: 0, on: null }, range = null;
  const P = Element.prototype, set = P.setPointerCapture, release = P.releasePointerCapture, has = P.hasPointerCapture;
  P.setPointerCapture = function (id) { if (id === ID) grabbed = this; else set.call(this, id); };
  P.releasePointerCapture = function (id) { if (id !== ID) release.call(this, id); else if (grabbed === this) grabbed = null; };
  P.hasPointerCapture = function (id) { return id === ID ? grabbed === this : has.call(this, id); };

  const fire = (el, type, more = {}) => {
    const pointer = type.startsWith('pointer'), still = /enter$|leave$/.test(type);
    const o = { bubbles: !still, cancelable: !still, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, buttons: held, ...more };
    if (pointer) Object.assign(o, { pointerId: ID, pointerType: 'mouse', isPrimary: true, pressure: held ? 0.5 : 0, button: more.button ?? -1 });
    return el.dispatchEvent(new (type === 'wheel' ? WheelEvent : pointer ? PointerEvent : MouseEvent)(type, o));
  };
  const under = () => document.elementFromPoint(x, y) ?? document.documentElement;
  const chain = (el) => { const all = []; for (; el; el = el.parentElement) all.push(el); return all; };
  function enter(el) {
    if (el === over) return;
    const was = over?.isConnected ? over : null, before = chain(was), after = chain(el);
    over = el;
    if (was) {
      for (const t of ['pointerout', 'mouseout']) fire(was, t, { relatedTarget: el });
      for (const e of before) if (!after.includes(e)) for (const t of ['pointerleave', 'mouseleave']) fire(e, t, { relatedTarget: el });
    }
    for (const t of ['pointerover', 'mouseover']) fire(el, t, { relatedTarget: was });
    for (const e of after.reverse()) if (!before.includes(e)) for (const t of ['pointerenter', 'mouseenter']) fire(e, t, { relatedTarget: was });
  }
  function move(dx, dy) {
    x = Math.min(innerWidth - 1, Math.max(0, x + dx)); y = Math.min(innerHeight - 1, Math.max(0, y + dy));
    if (range) { slide(); return; }
    const el = grabbed ?? under(), more = { movementX: dx, movementY: dy };
    if (!grabbed) enter(el);
    fire(el, 'pointermove', more); if (!noMouse) fire(el, 'mousemove', more);
  }
  const FOCUS = 'a[href],button,input,select,textarea,summary,[tabindex]';
  function down(button) {
    const el = grabbed ?? under(), bit = button === 2 ? 2 : 1, first = !held;
    enter(el); held |= bit; downOn = el;
    const field = el.closest?.('select,input,textarea');
    if (button === 0 && field && !field.disabled && special(field)) { held = 0; downOn = null; return; }
    if (first) noMouse = !fire(el, 'pointerdown', { button });
    if (!noMouse && fire(el, 'mousedown', { button, detail: 1 })) { const f = el.closest?.(FOCUS); if (f) f.focus({ preventScroll: true }); else document.activeElement?.blur?.(); }
  }
  function up(button) {
    if (range) { range.dispatchEvent(new Event('change', { bubbles: true })); range = null; held = 0; return; }
    if (!downOn) return;
    const el = grabbed ?? under(), start = downOn;
    held &= button === 2 ? ~2 : ~1;
    if (!held) { fire(el, 'pointerup', { button }); grabbed = null; }
    if (!noMouse) fire(el, 'mouseup', { button, detail: 1 });
    if (!held) { noMouse = false; downOn = null; }
    const both = chain(el).find((e) => e.contains(start));
    if (both && button === 0) {
      const now = performance.now(), twice = lastClick.on === both && now - lastClick.at < 450;
      fire(both, 'click', { button, detail: twice ? 2 : 1 });
      if (twice) fire(both, 'dblclick', { button, detail: 2 });
      lastClick = twice ? { at: 0, on: null } : { at: now, on: both };
    }
    if (both && button === 2) fire(both, 'contextmenu', { button });
  }
  function letGo() { if (held & 1) up(0); if (held & 2) up(2); held = 0; grabbed = null; range = null; downOn = null; }

  // Fields that need the browser's own popups, which a page may not open by itself
  const write = (el, value) => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  function special(el) {
    if (el instanceof HTMLSelectElement) { list(el); return true; }
    if (el.type === 'range') { range = el; el.focus({ preventScroll: true }); slide(); return true; }
    if (el.readOnly || !(el instanceof HTMLTextAreaElement || /^(text|search|number|email|url)$/.test(el.type))) return false;
    const text = prompt(el.getAttribute('aria-label') || el.placeholder || el.labels?.[0]?.textContent || 'Text', el.value);
    if (text !== null) { write(el, text); el.dispatchEvent(new Event('change', { bubbles: true })); }
    return true;
  }
  function slide() {
    const r = range.getBoundingClientRect(), min = +(range.min || 0), max = +(range.max || 100), step = +range.step || 1;
    const v = min + Math.min(1, Math.max(0, (x - r.left - 6) / (r.width - 12))) * (max - min);
    write(range, String(+(min + Math.round((v - min) / step) * step).toFixed(6)));
  }
  function list(select) {
    const back = document.createElement('div'), box = document.createElement('div');
    back.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:#0008;display:grid;place-items:center';
    box.style.cssText = 'background:#15191b;color:#eef2ee;max-height:82vh;overflow:auto;padding:6px;border-radius:6px;font:600 17px/1.3 system-ui,sans-serif;min-width:min(320px,80vw)';
    for (const o of select.options) {
      if (o.hidden) continue;
      const b = document.createElement('button');
      b.textContent = o.textContent; b.disabled = o.disabled;
      b.style.cssText = `display:block;width:100%;text-align:left;border:0;border-radius:4px;padding:10px 14px;font:inherit;cursor:pointer;color:${o.disabled ? '#7b8580' : 'inherit'};background:${o.selected ? '#35554a' : 'none'}`;
      b.onmouseenter = () => { b.style.outline = '2px solid #f2b632'; }; b.onmouseleave = () => { b.style.outline = ''; };
      b.onclick = () => { write(select, o.value); select.dispatchEvent(new Event('change', { bubbles: true })); };
      box.append(b);
    }
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) back.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'click') back.remove(); });
    back.append(box); document.body.append(back);
  }

  // ───────────── What the player sees of it ─────────────
  let arrow = null, note = null, shown = false, noteT = 0;
  function build() {
    arrow = document.createElement('div'); note = document.createElement('div');
    arrow.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;display:none;will-change:transform';
    arrow.innerHTML = '<svg width="30" height="36" viewBox="0 0 30 36" style="display:block;filter:drop-shadow(0 2px 2px #0007)"><path d="M2 2v25l6.6-5.6 4.6 10.6 5.2-2.3-4.6-10.4h8.9z" fill="#fff" stroke="#15191b" stroke-width="2.4" stroke-linejoin="round"/></svg>';
    note.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483646;pointer-events:none;background:#15191bee;color:#eef2ee;font:600 17px/1.3 system-ui,sans-serif;padding:10px 18px;border-radius:6px;opacity:0;transition:opacity .25s;max-width:90vw;text-align:center';
    document.documentElement.append(arrow, note);
  }
  function show(on) {
    if (on === shown) return;
    if (!arrow) build();
    shown = on; arrow.style.display = on ? '' : 'none';
    if (on) { say(`${remote ? 'OK clicks · Back leaves' : 'A clicks · B right-clicks · Triggers zoom'}${game.hint && !remote ? ` · ${game.hint}` : ''}${remote ? '' : ' · Hold View to leave'}`, 6000); draw(); }
    else letGo();
  }
  const draw = () => { const [ax, ay] = orbiting ? orbitAt : [x, y]; arrow.style.transform = `translate(${ax - 2}px, ${ay - 2}px) scale(${held ? 0.88 : 1})`; };
  function say(text, ms) { if (!note) build(); note.textContent = text; note.style.opacity = 1; clearTimeout(noteT); noteT = setTimeout(() => { note.style.opacity = 0; }, ms); }

  // ───────────── Reading the controllers ─────────────
  let pressed = 0, waiting = false, viewAt = 0, last = 0, orbiting = false, dir = '', remote = false, mouseAt = -1e9;
  const keysDown = new Set();
  const NAMES = { Space: ' ', KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyQ: 'q', KeyE: 'e' };
  function key(code, on) {
    if (on === keysDown.has(code)) return;
    if (on) keysDown.add(code); else keysDown.delete(code);
    const el = document.activeElement && document.activeElement !== document.documentElement ? document.activeElement : document.body;
    el?.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: NAMES[code] ?? code, bubbles: true, cancelable: true, composed: true }));
  }
  const dead = (v) => Math.abs(v) < 0.18 ? 0 : Math.sign(v) * (Math.abs(v) - 0.18) / 0.82;
  const scrollable = (el, dy) => chain(el).find((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY) && (dy < 0 ? e.scrollTop > 0 : e.scrollTop + e.clientHeight < e.scrollHeight - 1));
  function wheel(dy, scroll) {
    const el = under();
    if (fire(el, 'wheel', { deltaY: dy, deltaMode: 0 }) && scroll) scrollable(el, dy)?.scrollBy(0, dy);
  }
  /** The right stick: lists scroll, everything else is up to the game. */
  function right(rx, ry, dt) {
    const el = under(), inList = !orbiting && chain(el).some((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY));
    if (Array.isArray(game.right)) { const free = !inList; [ry < -0.4, ry > 0.4, rx < -0.4, rx > 0.4].forEach((on, i) => key(game.right[i], on && free)); }
    if (inList) { if (ry) wheel(ry * 900 * dt, true); return; }
    if (game.right !== 'orbit') { if (ry && !game.right) wheel(ry * 900 * dt, true); return; }
    const moving = rx || ry;
    if (moving && !orbiting && !held && el instanceof HTMLCanvasElement) { orbiting = true; orbitAt = [x, y]; down(0); }
    if (!orbiting) return;
    if (moving) { const [ox, oy] = [x, y]; x += rx * 620 * dt; y += ry * 420 * dt; fire(grabbed ?? el, 'pointermove', { movementX: x - ox, movementY: y - oy }); }
    else { orbiting = false; const t = grabbed ?? el; held = 0; fire(t, 'pointercancel'); grabbed = null; downOn = null; [x, y] = orbitAt; }   // cancel, so that a short nudge does not count as a click
  }
  let orbitAt = [0, 0];

  navigator.getGamepads = () => game.pointer && (waiting || shown || wants()) ? [] : pads();
  const wants = () => { try { return !!game.pointer?.() && performance.now() - mouseAt > 1500; } catch { return false; } };

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    let mask = 0, lx = 0, ly = 0, rx = 0, ry = 0, zoom = 0, any = false;
    for (const p of pads()) {
      if (!p?.connected) continue;
      any = true;
      p.buttons.forEach((b, i) => { if (b.pressed) mask |= 1 << i; });
      lx += dead(p.axes[0] ?? 0); ly += dead(p.axes[1] ?? 0); rx += dead(p.axes[2] ?? 0); ry += dead(p.axes[3] ?? 0);
      zoom += (p.buttons[6]?.value ?? 0) - (p.buttons[7]?.value ?? 0);
    }
    const was = pressed; pressed = mask;
    const hit = (i) => !!(mask & ~was & (1 << i)), let_ = (i) => !!(was & ~mask & (1 << i)), on = (i) => !!(mask & (1 << i));

    // Back to the start page
    if (hit(8)) viewAt = now;
    if (on(8) && viewAt) { if (now - viewAt > 1100) { viewAt = 0; location.href = home; } else if (now - viewAt > 300) say('Keep holding to leave', 900); }

    if (!game.pointer) return;
    if (dir) { remote = !any; } else if (any) remote = false;
    const wanted = wants(), awake = shown || mask || lx || ly || rx || ry || dir;
    if (!wanted) {
      if (shown) { show(false); for (const c of [...keysDown]) key(c, false); waiting = mask !== 0; }   // a press that belonged to the pointer never reaches the game
      if (waiting && !mask) waiting = false;
      if (!waiting && game.always) for (const i in game.always) { if (hit(i)) key(game.always[i], true); if (let_(i)) key(game.always[i], false); }
      return;
    }
    if (!awake) return;
    if (!shown) { show(true); return; }
    if (on(12)) ly -= 0.45; if (on(13)) ly += 0.45; if (on(14)) lx -= 0.45; if (on(15)) lx += 0.45;
    if (dir) { const k = Math.min(1, 0.25 + (now - dirAt) / 900); lx += (dir.includes('R') - dir.includes('L')) * k; ly += (dir.includes('D') - dir.includes('U')) * k; }
    const len = Math.hypot(lx, ly);
    if (len) { const v = Math.min(1, len) ** 1.7 * Math.max(innerWidth, innerHeight) * 0.85 * dt / len; move(lx * v, ly * v); }
    if (hit(0)) down(0); if (let_(0)) up(0);
    if (hit(1)) down(2); if (let_(1)) up(2);
    if (!on(0) || orbiting) right(rx, ry, dt);
    if (Math.abs(zoom) > 0.08) wheel(zoom * 700 * dt, false);
    for (const i in game.keys) { if (hit(i)) key(game.keys[i], true); if (let_(i)) key(game.keys[i], false); }
    draw();
  }
  let dirAt = 0;
  requestAnimationFrame(frame);

  // A real mouse or finger takes over at once.
  addEventListener('pointermove', (e) => { if (e.isTrusted) mouseAt = performance.now(); }, true);
  addEventListener('pointerdown', (e) => { if (e.isTrusted) mouseAt = performance.now(); }, true);

  // The TV remote: arrows move the pointer, OK clicks. The app sends Back to the start page.
  if (tv && game.pointer) {
    const ARROWS = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R' };
    for (const type of ['keydown', 'keyup']) addEventListener(type, (e) => {
      if (!e.isTrusted || !game.pointer() || pads().some?.((p) => p?.connected)) return;
      const a = ARROWS[e.key];
      if (a) { if (type === 'keyup') dir = dir.replace(a, ''); else if (!dir.includes(a)) { if (!dir) dirAt = performance.now(); dir += a; } }
      else if (e.key === 'Enter') { if (!shown) return; if (type === 'keydown' && !e.repeat) down(0); if (type === 'keyup') up(0); }
      else return;
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
  }
})();
