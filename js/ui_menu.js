// The page's own menu around the game: tiles (Save, Load, Main menu, Settings, Hint, Map, Full screen, Language),
// where they go (beside the picture, under it, or folded into a ☰ button in the corner when there is no room),
// the settings window, small messages, the language popup, the start of a new game (tutorial, auto skip) and the
// game settings kept in the browser (subtitles = the game's gjimode, the game's soundLevel, overall volume, picture).
// The game's own menu (the strip at the top of the picture) is never covered: the tiles stay outside the picture,
// and the corner button sits at the bottom right.
'use strict';

const UiMenu = (() => {
  const $ = (id) => document.getElementById(id);
  const T = (...a) => UiText.t(...a);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (_) {} },
  };
  const OPTS = { marks: ['trip:marks', '0'], autosave: ['trip:autosave', '1'], tutorial: ['trip:tutorial', '1'], autoskip: ['trip:autoskip', '0'], subs: ['trip:subs', '1'], autoplay: ['trip:autoplay', '1'] };
  const opt = (n) => store.get(OPTS[n][0], OPTS[n][1]) === '1';
  const setOpt = (n, on) => store.set(OPTS[n][0], on ? '1' : '0');
  // a finger, not a mouse (?touch in the address: test a tablet layout with a mouse)
  const touch = () => /[?&]touch\b/.test(location.search) || (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches);

  const ICONS = {
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3"/><rect x="8" y="13" width="8" height="6"/>',
    load: '<path d="M3 7h6l2 2h10v10H3z"/><path d="M12 17v-6m-3 3 3-3 3 3"/>',
    home: '<path d="M3 11 12 4l9 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
    set: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    hint: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14m6-12v14"/>',
    fs: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    fsout: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
    lang: '<path d="M4 5h9M8.5 3v2m3 0c-1 5-4 8-7.5 9m2.5-6c1 2.5 3 4.5 6 5.5"/><path d="M13 21l4-10 4 10m-6.5-3h5"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    fold: '<path d="M6 6l6 6-6 6M13 6l6 6-6 6"/>',
    rot: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M2 14a8 8 0 0 0 6 7M22 10a8 8 0 0 0-6-7"/><path d="M8 21l-1-3 3-1M16 3l1 3-3 1"/>',
  };
  const icon = (n) => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[n] + '</svg>';
  const TILES = [
    ['save', 'tile.save', () => UiSaves.open('save')],
    ['load', 'tile.load', () => UiSaves.open('load')],
    ['hint', 'tile.hint', () => { closePop(); UiHints.flash(3200); }],
    ['map', 'tile.map', () => openMap()],
    ['fs', 'tile.fs', () => toggleFullscreen()],
    ['set', 'tile.set', () => openSettings()],
  ];
  // six tiles; the language, the main menu and the tutorial are in the settings
  // phones and tablets: these stay in sight next to the ☰ button when the tiles are folded
  const QUICK = [['hint', 'tile.hint', () => UiHints.flash(3200)], ['set', 'tile.set', () => openSettings()]];
  const L = { mode: '', cols: 1, compact: false, area: null, popOpen: false, folded: store.get('trip:barfold', '') === '1', seg: null };

  // ---------- small messages and the modal windows ----------
  let toastTimer = 0;
  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), ms || (msg.length > 60 ? 5200 : 2600));
  }
  const modals = [];
  function showModal(id) { const e = $(id); e.style.display = 'flex'; e.dataset.shown = '1'; if (!modals.includes(id)) modals.push(id); closePop(); }
  function hideModal(id) { const e = $(id); if (e) { e.style.display = 'none'; e.dataset.shown = ''; } const i = modals.indexOf(id); if (i >= 0) modals.splice(i, 1); if (id === 'tutwin' && UiMenu.onTutorialClosed) { const f = UiMenu.onTutorialClosed; UiMenu.onTutorialClosed = null; f(); } }
  const modalOpen = () => modals.length > 0 || (typeof UiStart !== 'undefined' && UiStart.shown) || $('filedlg').style.display === 'flex' || $('alertdlg').style.display === 'flex';
  function confirmBox(text, okText, cancelText) {
    return new Promise((resolve) => {
      $('cf-text').textContent = text;
      const ok = $('cf-ok'), no = $('cf-cancel');
      ok.textContent = okText || T('yes'); no.textContent = cancelText || T('cancel');
      showModal('confirm');
      const done = (v) => { hideModal('confirm'); ok.onclick = no.onclick = null; resolve(v); };
      ok.onclick = () => done(true); no.onclick = () => done(false);
      UiMenu._confirmCancel = () => done(false);
      ok.focus();
    });
  }

  // ---------- the tiles ----------
  function buildBar() {
    const tiles = $('tiles');
    tiles.innerHTML = '';
    for (const [id, key, fn] of TILES) {
      const b = document.createElement('button');
      b.type = 'button'; b.id = 't-' + id; b.className = 'tile';
      b.innerHTML = icon(id) + '<span class="lbl"></span>';
      b.dataset.key = key;
      b.onclick = (e) => { e.stopPropagation(); b.blur(); fn(b); if (L.mode === 'over' && id !== 'lang') closePop(); };
      tiles.appendChild(b);
    }
    const q = $('quick');
    q.innerHTML = '';
    for (const [id, key, fn] of QUICK) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'qbtn'; b.dataset.key = key;
      b.innerHTML = icon(id);
      b.onclick = (e) => { e.stopPropagation(); b.blur(); closePop(); fn(); };
      q.appendChild(b);
    }
    const tg = $('bartoggle');
    tg.innerHTML = icon('menu') + '<span class="lbl"></span>';
    // folded tiles (touch): ☰ unfolds them beside the picture; otherwise it opens them over the corner
    tg.onclick = (e) => { e.stopPropagation(); tg.blur(); if (tg.dataset.kind === 'fold') { setFolded(true); return; } if (L.folded) { setFolded(false); return; } L.popOpen ? closePop() : openPop(); };
    $('rotfs').onclick = () => toggleFullscreen();
    $('rotx').onclick = () => { S.rotDismissed = true; $('rothint').hidden = true; fitNow(); };
    for (const e of [$('bar'), $('langpop')]) e.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    texts();
  }
  function texts() {
    for (const b of $('tiles').children) {
      let key = b.dataset.key;
      if (b.id === 't-fs' && document.fullscreenElement) key = 'tile.fs.out';
      b.querySelector('.lbl').textContent = T(key);
      b.title = T(b.id === 't-map' && b.disabled ? 'tile.map.off' : b.dataset.key + '.tip');
      b.setAttribute('aria-label', T(key));
    }
    const fsb = $('t-fs');
    if (fsb) fsb.querySelector('svg').innerHTML = document.fullscreenElement ? ICONS.fsout : ICONS.fs;
    const tgk = $('bartoggle').dataset.kind === 'fold';
    $('bartoggle').querySelector('.lbl').textContent = T(tgk ? 'tile.fold' : 'bar.menu');
    $('bartoggle').title = T(tgk ? 'tile.fold.tip' : 'bar.menu');
    for (const b of $('quick').children) { b.title = T(b.dataset.key + '.tip'); b.setAttribute('aria-label', T(b.dataset.key)); }
    UiText.apply(document.body);
  }
  function openPop() { L.popOpen = true; $('bar').classList.add('open'); }
  function closePop() { if (L.mode === 'over') { L.popOpen = false; $('bar').classList.remove('open'); } $('langpop').hidden = true; }
  function setFolded(on) { L.folded = on; store.set('trip:barfold', on ? '1' : ''); L.popOpen = false; fitNow(); }
  const fitNow = () => { if (UiMenu.fit) UiMenu.fit(); };

  // ---------- where the picture and the tiles go: phones, tablets, foldables ----------
  // The safe area (notches, rounded corners, the home bar) is left free. A foldable that reports two screen
  // segments gets the picture on the first one and the tiles and windows on the second (never across the hinge).
  // Otherwise every placement of the tiles is tried (a column beside the picture, rows under it) and the one with the
  // biggest picture wins; the tiles may take room from the picture only on touch screens (at most 14 %), a mouse
  // window keeps the full picture and gets the ☰ button in its corner instead.
  function insets() {
    const cs = getComputedStyle($('safeprobe'));
    return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  }
  function segments() {
    try {
      const sg = (window.viewport && window.viewport.segments) || (window.visualViewport && window.visualViewport.segments) ||
        (typeof window.getWindowSegments === 'function' ? window.getWindowSegments() : null);
      return sg && sg.length === 2 ? [...sg] : null;
    } catch (_) { return null; }
  }
  const viewW = () => document.documentElement.clientWidth || innerWidth;
  const viewH = () => document.documentElement.clientHeight || innerHeight;
  function isPhone() { return touch() && Math.min(viewW(), viewH()) <= 600; }
  function stageArea() {
    const vw = viewW(), vh = viewH(), coarse = touch(), phone = isPhone(), ins = insets();
    const TW = coarse ? 92 : 86, TH = coarse ? (phone ? 66 : 76) : 62, CW = coarse ? 54 : 48, MINW = coarse ? 64 : 60, GAP = 6, PAD = 8;
    let R = { x: ins.l, y: ins.t, w: vw - ins.l - ins.r, h: vh - ins.t - ins.b };
    // a phone held upright: a line above the picture asks to turn it (and offers full screen)
    const rot = phone && vh > vw * 1.15 && !S.rotDismissed;
    $('rothint').hidden = !rot;
    if (rot) { const h = $('rothint').offsetHeight + 12; R = { x: R.x, y: R.y + h, w: R.w, h: R.h - h }; }
    const seg = segments();
    L.seg = null;
    if (seg) {
      const [a, b] = seg;
      R = { x: a.left, y: Math.max(a.top, ins.t), w: a.width, h: a.height - Math.max(0, ins.t - a.top) };
      L.seg = { x: b.left, y: b.top, w: b.width, h: b.height };
      Object.assign(L, { mode: 'seg', cols: b.width >= 420 ? 4 : 2, compact: false, area: R, barW: 0, barH: 0, vw, vh, R, ins, shrunk: false });
      return R;
    }
    const s0 = Math.min(R.w / STAGE_W, R.h / STAGE_H);
    const rows = (n, h) => n * (h + 4) + (n - 1) * GAP + PAD * 2;
    const opts = [];
    const side = (cols, compact) => {
      const w = compact ? CW : TW, h = compact ? CW : TH, n = Math.ceil(TILES.length / cols), barW = cols * w + (cols - 1) * GAP + PAD * 2;
      if (rows(n, h) + (coarse ? 50 : 0) > R.h) return;
      opts.push({ mode: 'side', cols, compact, barW, barH: 0, s: Math.min((R.w - barW) / STAGE_W, R.h / STAGE_H) });
    };
    const below = (cols, compact) => {
      const w = compact ? CW : MINW, h = compact ? CW : TH, n = Math.ceil(TILES.length / cols), barH = rows(n, h) + (coarse ? 50 : 0);
      if (cols * w + (cols - 1) * GAP + PAD * 2 > R.w) return;
      opts.push({ mode: 'below', cols, compact, barW: 0, barH, s: Math.min(R.w / STAGE_W, (R.h - barH) / STAGE_H) });
    };
    if (!(coarse && L.folded)) {
      side(1, false); side(2, false); side(1, true); side(2, true);
      below(6, false); below(3, false); below(6, true); below(3, true);
    }
    const need = coarse ? s0 * 0.86 : s0 * 0.999;
    let best = null;
    for (const o of opts) {
      if (o.s < need) continue;
      // equal pictures: labelled tiles, a column on wide screens, two bigger rows under the picture on tall ones
      o.score = o.s * (o.compact ? 0.95 : 1) * (o.mode === 'side' && vw > vh ? 1.001 : 1) * (o.mode === 'below' && o.cols === 3 ? 1.0005 : 1);
      if (!best || o.score > best.score) best = o;
    }
    let mode = 'over', cols = 4, compact = false, barW = 0, barH = 0, area = R;
    if (best) {
      ({ mode, cols, compact, barW, barH } = best);
      if (mode === 'side') {
        // the picture stays centred when the right margin holds the column, else it moves left
        const s = Math.min(R.w / STAGE_W, R.h / STAGE_H);
        if ((R.w - STAGE_W * s) / 2 < barW) area = { x: R.x, y: R.y, w: R.w - barW, h: R.h };
      } else {
        const s = Math.min(R.w / STAGE_W, R.h / STAGE_H);
        if ((R.h - STAGE_H * s) / 2 < barH) area = { x: R.x, y: R.y, w: R.w, h: R.h - barH };
      }
    }
    const shrunk = !!best && best.s < s0 * 0.995;
    Object.assign(L, { mode, cols, compact, area, barW, barH, vw, vh, R, ins, shrunk });
    return area;
  }
  // after main.js placed the stage (st = its rectangle on the page): the tiles, the skip button, the windows
  function placeBar(st) {
    const bar = $('bar'), coarse = touch();
    bar.className = 'm-' + L.mode + (L.compact ? ' compact' : '') + (coarse ? ' touch' : '') + (L.popOpen && L.mode === 'over' ? ' open' : '') + (L.folded && coarse ? ' folded' : '') + (coarse && !isPhone() ? ' tablet' : '');
    bar.style.setProperty('--cols', L.mode === 'over' ? (L.vw < 420 ? 2 : 4) : L.cols);
    const s = bar.style, R = L.R;
    s.left = s.top = s.right = s.bottom = s.width = s.transform = '';
    // touch: where the tiles took room from the picture, a button above them folds them away (☰ brings them back)
    const foldable = coarse && L.shrunk && (L.mode === 'side' || L.mode === 'below');
    bar.classList.toggle('foldable', foldable);
    const tg = $('bartoggle'), folding = foldable;
    if (tg.dataset.kind !== (folding ? 'fold' : 'menu')) {
      tg.dataset.kind = folding ? 'fold' : 'menu';
      tg.querySelector('svg').innerHTML = ICONS[folding ? 'fold' : 'menu'];
      tg.querySelector('.lbl').textContent = T(folding ? 'tile.fold' : 'bar.menu');
      tg.title = T(folding ? 'tile.fold.tip' : 'bar.menu');
    }
    if (L.mode === 'side') {
      s.left = Math.round(R.x + R.w - L.barW) + 'px';
      // beside the picture, centred on it; never above the top of the safe area
      const h = bar.offsetHeight || 0;
      s.top = Math.round(Math.max(R.y, Math.min(R.y + R.h - h, st.y + (st.h - h) / 2))) + 'px';
      s.width = L.barW + 'px';
    } else if (L.mode === 'below') {
      s.width = Math.round(Math.min(R.w, L.cols * (L.compact ? 56 : coarse && !isPhone() ? 150 : 104) + (L.cols - 1) * 6 + 16)) + 'px';
      s.left = Math.round(R.x + (R.w - parseFloat(s.width)) / 2) + 'px';
      const h = bar.offsetHeight || L.barH;
      s.top = Math.round(Math.min(R.y + R.h - h, st.y + st.h + Math.max(0, Math.min(24, (R.y + R.h - st.y - st.h - h) / 2)))) + 'px';
    } else if (L.mode === 'seg') {
      const g = L.seg;
      s.left = Math.round(g.x + 12) + 'px'; s.top = Math.round(g.y + 12) + 'px'; s.width = Math.round(g.w - 24) + 'px';
    } else {
      s.right = Math.round(Math.max(L.ins.r, L.vw - (st.x + st.w)) + 6) + 'px';
      s.bottom = Math.round(Math.max(L.ins.b, L.vh - (st.y + st.h)) + 6) + 'px';
    }
    if (L.mode !== 'over') L.popOpen = false;
    // windows (settings, saves, tutorial): on the second screen of a foldable, else over everything
    for (const m of document.querySelectorAll('.modal')) {
      if (L.mode === 'seg') { const g = L.seg; Object.assign(m.style, { inset: 'auto', left: g.x + 'px', top: g.y + 'px', width: g.w + 'px', height: g.h + 'px' }); }
      else m.removeAttribute('style') || (m.style.display = m.dataset.shown === '1' ? 'flex' : '');
    }
    placeSkip(st);
    if ($('rothint').hidden === false) {
      const rh = $('rothint');
      rh.style.top = Math.round(Math.max(L.ins.t + 6, st.y - rh.offsetHeight - 10 - ($('skip').dataset.out === 't' ? 46 : 0))) + 'px';
    }
  }
  // the skip button: in an empty margin when there is one (never over the picture), else in the picture's upper
  // right corner under the game's menu strip (index.html); the subtitles are at the bottom
  function placeSkip(st) {
    const sk = $('skip'); if (!sk) return;
    const R = L.R, left = st.x - R.x, right = R.x + R.w - (st.x + st.w), top = st.y - R.y;
    sk.style.left = sk.style.right = sk.style.top = sk.style.bottom = sk.style.width = '';
    let out = '';
    if (L.mode === 'side' && left >= 120) { out = 'l'; Object.assign(sk.style, { left: Math.round(-left + 8) + 'px', bottom: '10px', top: 'auto', right: 'auto', width: Math.round(Math.min(left - 16, 170)) + 'px' }); }
    else if (L.mode !== 'side' && top >= 52) { out = 't'; Object.assign(sk.style, { right: '0px', top: '-46px' }); }
    else if (L.mode === 'over' && right >= 140) { out = 'r'; Object.assign(sk.style, { right: Math.round(-right + 8) + 'px', top: '0px' }); }
    sk.dataset.out = out;
  }

  // ---------- settings ----------
  function seg(container, items, cur, onPick) {
    container.innerHTML = '';
    for (const [v, label] of items) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.classList.toggle('on', v === cur);
      b.onclick = () => { onPick(v); };
      container.appendChild(b);
    }
  }
  function renderSettings() {
    const w = $('settings');
    seg(w.querySelector('.st-lang'), Object.entries(Lang.NAMES), Lang.current, (l) => setLang(l));
    seg(w.querySelector('.st-pic'), [['smooth', T('set.pic.smooth')], ['sharp', T('set.pic.sharp')]], World.picture === 'sharp' ? 'sharp' : 'smooth', (v) => { setPicture(v); renderSettings(); });
    const vol = w.querySelector('.st-vol');
    vol.value = Math.round(World.volume * 7);
    w.querySelector('.st-vol-v').textContent = volText(+vol.value);
    for (const n of ['subs', 'autoskip', 'autoplay', 'autosave']) w.querySelector('.st-' + n).checked = n === 'subs' ? subsOn() : opt(n);
    w.querySelector('.st-muted').hidden = !World.muted;
    UiText.apply(w);
  }
  const volText = (n) => (n <= 0 ? T('set.off') : Math.round(n / 7 * 100) + '%');
  function openSettings() { showModal('settings'); renderSettings(); }
  function initSettings() {
    const w = $('settings');
    w.querySelector('.st-close').onclick = () => hideModal('settings');
    w.addEventListener('click', (e) => { if (e.target === w) hideModal('settings'); });
    // one volume: the game's own steps (soundLevel 0..7, as its Set window), 0 = off
    w.querySelector('.st-vol').oninput = (e) => { setSoundLevel(+e.target.value); w.querySelector('.st-vol-v').textContent = volText(+e.target.value); };
    w.querySelector('.st-subs').onchange = (e) => setSubs(e.target.checked);
    for (const n of ['autoskip', 'autoplay', 'autosave']) w.querySelector('.st-' + n).onchange = (e) => { setOpt(n, e.target.checked); if (n === 'autoplay') World.autoPlay = e.target.checked; };
    w.querySelector('.st-tut').onclick = () => { hideModal('settings'); UiTutorial.open(); };
    w.querySelector('.st-home').onclick = () => { hideModal('settings'); goHome(true); };
  }

  // ---------- game settings ----------
  const G = () => World.vm && World.vm.globals;
  function subsOn() { const g = G(); return g && g.has('gjimode') ? truthy(g.get('gjimode')) : opt('subs'); }
  // the game's changejimaku without the toggle: gjimode and the subtitle channel (not in the magazine or the ? mode)
  function setSubs(on) {
    setOpt('subs', on);
    const g = G(); if (!g) return;
    g.set('gjimode', on ? 1 : 0);
    S.gj = on;
    const P = World.stage;
    if (P && P.movie && !/^ZINE/i.test(P.movie.name) && !truthy(g.get('qmode'))) P.setSpriteProp(48, 'visible', on ? 1 : 0);
    const sw = World.windows.find((x) => x.isOpen && /^SET$/i.test(x.name));
    if (sw && sw.player) try { sw.player.setSpriteProp(10, 'member', sw.player.resolveMember('JIMAKU_' + (on ? 1 : 0), 0)); } catch (_) {}
  }
  function setSoundLevel(n) {
    World.volume = Math.max(0, Math.min(7, n)) / 7; Sound.applyMaster(); store.set('trip:volume', World.volume); S.vol = World.volume;
    const sw = World.windows.find((x) => x.isOpen && /^SET$/i.test(x.name));
    if (sw && sw.player) try { sw.player.setSpriteProp(6, 'member', sw.player.resolveMember('SNDLv_0' + n, 0)); } catch (_) {}
  }
  function setPicture(v) {
    World.picture = v; store.set('trip:picture', v);
    for (const p of World.players()) { p.needRender = true; }
  }
  async function setLang(l) {
    closePop();
    await Lang.set(l);
  }
  function langChanged() {
    texts();
    if ($('settings').style.display === 'flex') renderSettings();
    if ($('savewin').style.display === 'flex') UiSaves.render();
    if ($('tutwin').style.display === 'flex') UiTutorial.render();
    renderLangPop();
    UiHints.resize();
    if (typeof UiStart !== 'undefined' && UiStart.shown) UiStart.render();
  }
  function renderLangPop() {
    const p = $('langpop');
    seg(p, Object.entries(Lang.NAMES), Lang.current, (l) => setLang(l));
  }
  function toggleLangPop(btn) {
    const p = $('langpop');
    if (!p.hidden) { p.hidden = true; return; }
    renderLangPop();
    p.hidden = false;
    const r = btn.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
    let x = r.left - pw - 6, y = r.top;
    if (x < 4) { x = Math.min(innerWidth - pw - 4, r.left); y = r.top - ph - 6; if (y < 4) y = r.bottom + 6; }
    p.style.left = Math.round(x) + 'px'; p.style.top = Math.round(Math.max(4, Math.min(innerHeight - ph - 4, y))) + 'px';
  }

  // ---------- full screen ----------
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
      await Promise.resolve(req.call(el, { navigationUI: 'hide' }));
      if (isPhone() && screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape').catch(() => {});
      setTimeout(fitNow, 300);
    } catch (_) {}
  }

  // ---------- the game's map and main menu ----------
  function callStage(name, args) {
    const P = World.stage, vm = World.vm;
    const h = P && P.movie && P.findMovieHandler(name.toLowerCase());
    if (!h) return false;
    const run = (n) => {
      if (vm.calls.length || vm.suspended) { if (n < 40) setTimeout(() => run(n + 1), 50); return; }
      vm.invoke(null, h.script, h.handler, args, true, null, P);
    };
    run(0);
    return true;
  }
  function openMap() {
    if (!UiSaves.isSafe()) { toast(T('tile.map.off')); return; }
    const r = G().get('gmaprect');
    const q = r instanceof LRect ? [r.l, r.t, r.r, r.b] : [50, 72, 434, 404];
    callStage('openpanelwindow', ['MAP', ...q]);
  }
  // reset the game: no windows, no sounds, no globals (prepareMovie runs initdata again)
  async function resetGame() {
    const P = World.stage, vm = World.vm;
    for (const id of [...modals]) hideModal(id);
    Sound.stopAll();
    if (typeof Editor !== 'undefined') Editor.blur();
    for (const w of [...World.windows]) try { w.forget(); } catch (_) {}
    vm.calls.length = 0;
    vm.globals.clear();
    UiSaves.menuReset();
    Object.assign(P, { nextFrame: null, afterExit: false, skipping: null, paused: false, waitClick: false, waitUntil: 0, waitSound: 0 });
    S.plRef = null; S.newGameSeen = false; S.lastOpenFrame = 0;
  }
  // "Start" on the start screen: what 初めから does (OPEN_W: go next from the menu frame to the opening)
  async function startNewGame() {
    const P = World.stage;
    await resetGame();
    S.newGameSeen = true;
    P.loading = true;
    try { await P.open('OPEN_W', 8); } finally { P.loading = false; }
    Cursor.reset();
    newGame();
  }
  async function openDictionary() {
    const P = World.stage;
    await resetGame();
    P.loading = true;
    try { await P.open('DICONLY', 1); } finally { P.loading = false; }
    Cursor.reset();
  }
  async function goHome(ask) {
    closePop();
    const P = World.stage;
    if (ask && P && P.movie && !/^OPEN_W/i.test(P.movie.name)) { if (!await confirmBox(T('confirm.home'))) return; }
    if (typeof UiStart !== 'undefined') {
      await resetGame();
      P.loading = true;
      try { await P.open('OPEN_W', 4); } finally { P.loading = false; }      // quiet behind the start screen
      P.paused = true;
      UiStart.show();
      return;
    }
    for (const id of [...modals]) hideModal(id);
    const vm = World.vm;
    Sound.stopAll();
    if (typeof Editor !== 'undefined') Editor.blur();
    for (const w of [...World.windows]) try { w.forget(); } catch (_) {}
    vm.calls.length = 0;
    vm.globals.clear();
    UiSaves.menuReset();
    Object.assign(P, { nextFrame: null, afterExit: false, skipping: null, paused: false, waitClick: false, waitUntil: 0, waitSound: 0 });
    S.plRef = null; S.newGameSeen = false; S.lastOpenFrame = 0;
    P.loading = true;
    try { await P.open('OPEN_W', 4); } finally { P.loading = false; }
    Cursor.reset();
  }

  // ---------- watching the game: subtitles, volume, auto skip, a new game ----------
  const S = { plRef: null, gj: null, vol: null, lastOpenFrame: 0, newGameSeen: false, titleSkipped: false, held: false };
  function watch() {
    const P = World.stage, g = G();
    if (!P || !P.movie || !g) return;
    // subtitles: a new game / load (new gpropertylist) gets the chosen setting; the game's own 字幕 button changes it
    const pl = g.get('gpropertylist');
    if (pl && pl !== S.plRef) { S.plRef = pl; if (truthy(g.get('gjimode')) !== opt('subs')) setSubs(opt('subs')); S.gj = opt('subs'); }
    else if (g.has('gjimode') && truthy(g.get('gjimode')) !== S.gj) { S.gj = truthy(g.get('gjimode')); setOpt('subs', S.gj); if ($('settings').style.display === 'flex') renderSettings(); }
    // the game's own volume steps (Set window): remembered for the next visit
    if (World.volume !== S.vol) { S.vol = World.volume; store.set('trip:volume', World.volume); if ($('settings').style.display === 'flex') renderSettings(); }
    // the title screens and the start of a new game
    if (/^OPEN_W/i.test(P.movie.name) && !P.loading) {
      const f = P.frame;
      if (f <= 3 && opt('autoskip') && !S.titleSkipped) { S.titleSkipped = true; P.goTo(4); }
      if (f >= 8 && S.lastOpenFrame >= 4 && S.lastOpenFrame <= 7 && !S.newGameSeen) { S.newGameSeen = true; newGame(); }
      S.lastOpenFrame = f;
    } else S.lastOpenFrame = 0;
    // the map tile works where the game's own menu works
    const mb = $('t-map');
    if (mb) { const on = UiSaves.isSafe(); if (mb.classList.contains('off') === on) { mb.classList.toggle('off', !on); mb.title = T(on ? 'tile.map.tip' : 'tile.map.off'); } }
  }
  function newGame() {
    const P = World.stage;
    // the opening can be skipped from its frame 9 on (player.skipOpening): try for a moment
    const skip = (n) => { if (!P.skipOpening() && n < 30 && P.movie && /^OPEN_W/i.test(P.movie.name)) setTimeout(() => skip(n + 1), 100); };
    const go = () => { P.paused = false; if (opt('autoskip')) skip(0); };
    if (!opt('tutorial')) { go(); return; }
    P.paused = true;
    UiTutorial.ask().then(go);
  }

  // ---------- keys ----------
  function onKeyCapture(e) {
    if (!modalOpen()) return;
    if (e.type === 'keydown' && e.key === 'Escape') {
      e.preventDefault();
      if ($('confirm').style.display === 'flex' && UiMenu._confirmCancel) UiMenu._confirmCancel();
      else if (modals.length) { const id = modals[modals.length - 1]; if (id === 'tutwin') UiTutorial.close(); else hideModal(id); }
    }
    if (!(e.target && e.target.closest && e.target.closest('input, textarea'))) e.stopPropagation();
  }
  // keys of the page (main.js asks before giving a key to the game): F5, F9, Tab
  function key(e) {
    if (e.type !== 'keydown') return false;
    if (e.key === 'F5') { e.preventDefault(); if (!e.repeat) UiSaves.quickSave(); return true; }
    if (e.key === 'F9') { e.preventDefault(); if (!e.repeat) UiSaves.quickLoad(); return true; }
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) { e.preventDefault(); UiHints.flash(2600); return true; }
    return false;
  }

  function typingOn() { const a = document.activeElement; return !!(a && a.id === 'fieldedit' && touch()); }
  function bindTyping() {
    const vv = window.visualViewport;
    const place = () => {
      const ed = $('fieldedit'); if (!ed || !ed.classList.contains('typing')) return;
      const top = vv ? vv.offsetTop + vv.height - 56 : innerHeight - 56, left = vv ? vv.offsetLeft : 0;
      document.body.style.setProperty('--ty', Math.round(top) + 'px'); document.body.style.setProperty('--tx', Math.round(left + 8) + 'px');
      document.body.style.setProperty('--tw', Math.round((vv ? vv.width : innerWidth) - 16) + 'px');
    };
    document.addEventListener('focusin', (e) => {
      if (e.target.id !== 'fieldedit' || !touch()) return;
      const ed = e.target;
      ed.classList.add('typing'); ed.setAttribute('enterkeyhint', 'search'); ed.setAttribute('autocapitalize', 'off'); ed.setAttribute('autocorrect', 'off');
      place();
    });
    document.addEventListener('focusout', (e) => { if (e.target.id === 'fieldedit') { e.target.classList.remove('typing'); setTimeout(fitNow, 200); } });
    if (vv) { vv.addEventListener('resize', place); vv.addEventListener('scroll', place); }
  }

  function init() {
    World.uiVolume = 1;
    buildBar();
    initSettings();
    UiSaves.init();
    UiTutorial.init();
    $('cf-cancel').onclick = () => hideModal('confirm');
    addEventListener('keydown', onKeyCapture, true);
    addEventListener('keyup', onKeyCapture, true);
    document.addEventListener('pointerdown', (e) => {
      if (L.popOpen && !e.target.closest('#bar')) closePop();
      if (!$('langpop').hidden && !e.target.closest('#langpop') && !e.target.closest('#t-lang')) $('langpop').hidden = true;
    }, true);
    document.addEventListener('fullscreenchange', () => { texts(); setTimeout(fitNow, 100); });
    addEventListener('orientationchange', () => setTimeout(fitNow, 250));
    if (window.viewport && window.viewport.addEventListener) try { window.viewport.addEventListener('segmentschange', fitNow); } catch (_) {}
    // no page zoom: pinch (iOS gestures) and double tap
    for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    bindTyping();
    if (!document.fullscreenEnabled) $('t-fs').hidden = true;
    for (const id of ['settings', 'savewin', 'tutwin', 'confirm', 'rothint']) $(id).addEventListener('pointerdown', (e) => e.stopPropagation());
    if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) $('rotfs').hidden = true;
    setInterval(() => { try { watch(); } catch (e) { console.warn('ui', e); } }, 120);
    setInterval(() => { try { UiHints.tick(); } catch (_) {} }, 300);
    Lang.onChange = langChanged;
    texts();
  }

  return { init, opt, toast, startNewGame, openDictionary, showModal, hideModal, modalOpen, confirmBox, stageArea, placeBar, key, touch, isPhone, typingOn, goHome, openSettings, setSubs, texts, fit: null, layout: () => L, onTutorialClosed: null, onLoaded: null, _confirmCancel: null };
})();
