/** Start page: current versions of the games, and moving between them with a controller, a TV remote or arrow keys. */
(() => {
  const tv = /MachineShopTV/.test(navigator.userAgent), cards = [...document.querySelectorAll('.card')], KEY = 'machineshop.last';
  document.documentElement.classList.toggle('tv', tv);
  if (tv) for (const s of document.querySelectorAll('[data-tv]')) s.textContent = s.dataset.tv;

  // Every card says which commit is online and when it was published. Links carry the build, so nobody gets an old game out of a cache.
  for (const c of cards) { const s = document.createElement('small'); s.className = 'build'; s.textContent = '\u00a0'; c.querySelector('.plate').append(s); }
  const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  for (const id of new Set(cards.map((c) => c.dataset.game))) {
    fetch(`games/${id}/build.json?t=${Date.now()}`, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((b) => {
      if (!b) return;
      for (const c of cards) if (c.dataset.game === id) { c.href = `${c.getAttribute('href').split('?')[0]}?v=${b.build}`; c.title = `Version ${b.version}`; if (b.commit) c.querySelector('.build').textContent = `${b.commit}, ${when(b.time)}`; }
    }).catch(() => {});
  }

  let at = -1;
  const store = (v) => { try { if (v === undefined) return +(localStorage.getItem(KEY) ?? 0) || 0; localStorage.setItem(KEY, v); } catch { return 0; } };
  function go(i) { at = i; cards.forEach((c, n) => c.classList.toggle('on', n === i)); cards[i].focus({ preventScroll: true }); cards[i].scrollIntoView({ block: 'nearest' }); }
  cards.forEach((c, i) => { c.addEventListener('focus', () => { at = i; }); c.addEventListener('click', () => store(i)); c.addEventListener('pointerenter', () => cards.forEach((o) => o.classList.remove('on'))); });
  function step(dx, dy) {
    if (at < 0) { go(Math.min(store(), cards.length - 1)); return; }
    const mid = (c) => { const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [x, y] = mid(cards[at]);
    let best = -1, near = Infinity;
    cards.forEach((c, i) => { const [cx, cy] = mid(c), along = (cx - x) * dx + (cy - y) * dy, aside = Math.abs((cx - x) * dy) + Math.abs((cy - y) * dx); if (along > 20 && along + aside * 2.5 < near) { near = along + aside * 2.5; best = i; } });
    if (best < 0 && dx) best = at + dx;   // on to the next row, like reading
    if (best >= 0 && best < cards.length) go(best);
  }
  if (tv) go(Math.min(store(), cards.length - 1));

  const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  addEventListener('keydown', (e) => { const d = ARROWS[e.key]; if (d && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); step(...d); } else if (tv && e.key === 'Enter' && !e.repeat && at >= 0) { e.preventDefault(); cards[at].click(); } });

  let held = '', since = 0, a = true;   // a button still held from the last game must not start the next one
  function poll(now) {
    requestAnimationFrame(poll);
    let x = 0, y = 0, press = false;
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p?.connected) continue;
      const b = (i) => p.buttons[i]?.pressed;
      x ||= b(14) || p.axes[0] < -0.55 ? -1 : b(15) || p.axes[0] > 0.55 ? 1 : 0;
      y ||= b(12) || p.axes[1] < -0.55 ? -1 : b(13) || p.axes[1] > 0.55 ? 1 : 0;
      press ||= !!(b(0) || b(9));
    }
    const dir = y ? `0,${y}` : x ? `${x},0` : '';
    if (dir && (dir !== held || now > since)) { since = now + (dir === held ? 160 : 420); step(...dir.split(',').map(Number)); }
    held = dir;
    if (press && !a) { if (at >= 0) cards[at].click(); else step(0, 0); }
    a = press;
  }
  requestAnimationFrame(poll);
  addEventListener('pageshow', () => { a = true; });
})();
