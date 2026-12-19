// Page glue: creates the stage, starts the projector's start movie, runs the animation loop, passes input.
'use strict';

TRIP.files = function (o) { for (const [k, b64] of Object.entries(o)) {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  // the disc's text files have Mac line ends (CR); the Windows FileIO Xtra gave the game CR LF, and the dictionary
  // code relies on it (it searches for numToChar(10) & keyword)
  World.dataFiles.set(k.toUpperCase(), new TextDecoder('shift_jis').decode(bytes).replace(/\r(?!\n)/g, '\r\n'));
} TRIP.done('f:files'); };

const App = (() => {
  const params = new URLSearchParams(location.search);
  const dbgEl = document.getElementById('debug');
  function debug(msg) {
    console.log(msg);
    if (!dbgEl || !params.has('debug')) return;
    const d = document.createElement('div'); d.textContent = msg; dbgEl.prepend(d);
    while (dbgEl.childNodes.length > 60) dbgEl.lastChild.remove();
  }

  async function start() {
    const canvas = document.getElementById('stage');
    World.layer = document.getElementById('layer');
    World.cursorEl = document.getElementById('wrap');
    World.muted = params.has('mute');
    World.fast = +params.get('fast') || 1;
    try { World.autoPlay = (localStorage.getItem('trip:autoplay') || '1') === '1'; } catch (_) { World.autoPlay = true; }
    // picture: sharp original pixels by default (the owner's choice, 14 Nov); once for everyone who had the
    // earlier smooth default, then the setting is respected
    try {
      if (localStorage.getItem('trip:picture:v2') !== '1') { localStorage.setItem('trip:picture', 'sharp'); localStorage.setItem('trip:picture:v2', '1'); }
      World.picture = localStorage.getItem('trip:picture') || 'sharp';
    } catch (_) { World.picture = 'sharp'; }
    if (params.get('picture')) World.picture = params.get('picture');     // testing: everything n times faster
    try { const v = localStorage.getItem('trip:volume'); if (v !== null) World.volume = +v; } catch (_) {}
    const vm = new VM({ debug });
    World.vm = vm;
    installBuiltins(vm);
    const P = new Player(canvas, { debug });
    World.stage = P;
    World.stageWin = new StageWin();
    vm.p = P;
    UiMenu.fit = fit;
    UiMenu.init();           // the page's menu, saves, settings, hints (js/ui_*.js)
    addEventListener('resize', fit);
    if (window.visualViewport) visualViewport.addEventListener('resize', fit);
    if (window.ResizeObserver) new ResizeObserver(() => fit()).observe(document.documentElement);
    fit();
    await Data.open();
    for (const df of TRIP.idx.dataFiles || []) await Data.load('f:files', 'f/' + df + '.js');
    let readyDone;
    const ready = new Promise((r) => { readyDone = r; });
    if (!params.get('movie')) { UiStart.init(ready); UiStart.show(); }
    await Lang.set(Lang.initial(params));
    skipButton();
    readyDone();
    P.running = true;
    schedule();
    // tests open a movie straight away; otherwise the start screen starts the game
    if (params.get('movie')) await P.open(params.get('movie'), params.get('frame') ? +params.get('frame') || params.get('frame') : 1);
  }

  function loop(now) {
    const vm = World.vm;
    try {
      vm.run();
      if (!vm.calls.length && !vm.suspended) {
        for (const p of World.players()) if (p.afterExit || p.nextFrame) { p.advance(); if (p.nextFrame && !p.afterExit) p.doGo(); }
        vm.run();
        if (!vm.calls.length) for (const p of World.players()) p.tick(now);
        vm.run();
        for (const p of World.players()) if (p.afterExit && !vm.calls.length) p.advance();
        vm.run();
      }
      for (const p of World.players()) if (p.needRender || p.trans) p.render();
    } catch (e) { console.error(e); debug('Ошибка: ' + e.message); }
    schedule();
  }
  // a timer, not requestAnimationFrame: the game must keep its pace even where frames are throttled
  // (background tabs, embedded views); drawing happens in the same step
  function schedule() { setTimeout(() => loop(performance.now()), 8); }

  // stage coordinates of a pointer event
  function stagePoint(e) {
    const r = document.getElementById('stage').getBoundingClientRect();
    return { x: (e.clientX - r.left) * STAGE_W / r.width, y: (e.clientY - r.top) * STAGE_H / r.height };
  }
  function target(pt) {
    const P = World.playerAt(pt.x, pt.y);
    if (!P) return null;
    if (P.win) return { P, x: pt.x - P.win.rect.l, y: pt.y - P.win.rect.t };
    return { P, x: pt.x, y: pt.y };
  }
  let downTarget = null, lastDown = 0, downActive = false, touchPend = null;
  // elements of the page over the stage that are not the game
  const ownUI = (e) => e.target.closest && e.target.closest('.dlg, #skip, #bar, #langpop, .modal, #fieldedit');
  function press(e) {
    const t = target(stagePoint(e));
    if (!t) return;
    const now = performance.now();
    t.P.doubleClick = now - lastDown < 400; lastDown = now;
    downTarget = t.P; downActive = true;
    t.P.mouseDown(t.x, t.y);
  }
  function release(e) {
    if (!downActive) return;
    downActive = false;
    const pt = stagePoint(e);
    const P = downTarget || World.stage;
    downTarget = null;
    const x = P.win ? pt.x - P.win.rect.l : pt.x, y = P.win ? pt.y - P.win.rect.t : pt.y;
    for (const p of World.players()) p.mouse.down = false;
    P.mouseUp(x, y);
  }
  // ---- a finger ----
  // tap = a click on release; a long press (480 ms) shows where to click and clicks nothing; moving the finger over
  // a scrolling field (the dictionary's lists, articles) scrolls it; moving elsewhere starts a drag (the game's
  // window bars, scroll thumbs) from where the finger came down. A tap that hits nothing near a small button of the
  // game (or an input field) goes to that button: the picture keeps its size, the targets get bigger.
  function stageScale() { const r = document.getElementById('stage').getBoundingClientRect(); return { r, k: r.width / STAGE_W }; }
  function snapTap(cx, cy) {
    const { r, k } = stageScale();
    const pt = { x: (cx - r.left) / k, y: (cy - r.top) / k };
    const t = target(pt);
    if (!t) return { clientX: cx, clientY: cy };
    const P = t.P;
    if (P.spriteAt(t.x, t.y)) return { clientX: cx, clientY: cy };
    const reach = Math.max(4, 18 / k);                  // 18 screen pixels round the finger
    let best = null, bd = reach;
    for (const [ch, sp] of P.sprites) {
      if (!sp || sp.visible === false || !sp.num) continue;
      const m = P.memberJ(sp.lib, sp.num);
      const field = m && m.type === 'field' && (P.libOf(sp.lib).state(sp.num).editable || (sp.colorcode & 0x40));
      if (!field && !P.spriteHasScript(ch, sp)) continue;
      const q = P.spriteRect(sp);
      if (!q || q.w * q.h > STAGE_W * STAGE_H / 8) continue;          // only small targets
      const dx = Math.max(q.l - t.x, 0, t.x - (q.l + q.w)), dy = Math.max(q.t - t.y, 0, t.y - (q.t + q.h));
      const d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = q; }
    }
    if (!best) return { clientX: cx, clientY: cy };
    const ox = P.win ? P.win.rect.l : 0, oy = P.win ? P.win.rect.t : 0;
    const x = Math.max(best.l + 1, Math.min(best.l + best.w - 1, t.x)), y = Math.max(best.t + 1, Math.min(best.t + best.h - 1, t.y));
    return { clientX: r.left + (ox + x) * k, clientY: r.top + (oy + y) * k };
  }
  function onDown(e) {
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    if (ownUI(e) || UiMenu.modalOpen()) return;
    Sound.audio();
    const t0 = target(stagePoint(e));
    if (!t0) return;
    e.preventDefault();
    if (e.pointerType === 'touch') {
      if (touchPend) clearTimeout(touchPend.timer);
      const ev = { clientX: e.clientX, clientY: e.clientY };
      // a scrolling field under the finger? (wheel by 0 only answers that)
      const scrollable = t0.P.wheel(t0.x, t0.y, 0, 3);
      touchPend = { id: e.pointerId, ev, long: false, scrollable, scrolling: false, P: t0.P, at: { x: t0.x, y: t0.y }, lastY: e.clientY,
        timer: setTimeout(() => { if (touchPend && !touchPend.scrolling) { touchPend.long = true; UiHints.hold(true); } }, 480) };
      hover(e);
      return;
    }
    press(e);
  }
  function onUp(e) {
    if (touchPend && e.pointerId === touchPend.id) {
      const tp = touchPend; touchPend = null;
      clearTimeout(tp.timer);
      if (tp.long) { UiHints.hold(false); return; }
      if (tp.scrolling) return;
      const at = snapTap(tp.ev.clientX, tp.ev.clientY);
      hover(at);
      press(at);
      setTimeout(() => release(at), 60);       // the game sees the button down for a moment (pushbtn loops)
      return;
    }
    release(e);
  }
  function onCancel(e) { if (touchPend && e.pointerId === touchPend.id) { clearTimeout(touchPend.timer); if (touchPend.long) UiHints.hold(false); touchPend = null; } release(e); }
  function onMove(e) {
    const tp = touchPend;
    if (tp && e.pointerId === tp.id && !tp.long) {
      if (tp.scrolling) {
        const { k } = stageScale();
        tp.P.wheel(tp.at.x, tp.at.y, -(e.clientY - tp.lastY) / k, 3);
        tp.lastY = e.clientY;
        return;
      }
      const dx = e.clientX - tp.ev.clientX, dy = e.clientY - tp.ev.clientY;
      if (dx * dx + dy * dy > 100) {
        clearTimeout(tp.timer);
        if (tp.scrollable && Math.abs(dy) > Math.abs(dx)) { tp.scrolling = true; tp.lastY = e.clientY; return; }
        touchPend = null; press(tp.ev);
      }
    }
    hover(e);
  }
  function hover(e) {
    const pt = stagePoint(e);
    for (const p of World.players()) {
      const x = p.win ? pt.x - p.win.rect.l : pt.x, y = p.win ? pt.y - p.win.rect.t : pt.y;
      p.mouse.x = x; p.mouse.y = y;
    }
    const t = target(pt);
    if (t) t.P.mouseMove(t.x, t.y);
  }
  function onKey(e) {
    if (e.target && (e.target.id === 'fieldedit' || (e.target.closest && e.target.closest('.dlg, .modal')))) return;
    if (UiMenu.modalOpen()) return;
    if (UiMenu.key(e)) return;         // F5 / F9 / Tab: saves and the hint (js/ui_menu.js)
    Input.shift = e.shiftKey; Input.ctrl = e.ctrlKey || e.metaKey; Input.alt = e.altKey;
    if (e.type !== 'keydown') return;
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
    // Esc skips the opening, Space skips a line (both only when no text field is being typed into)
    if (e.key === 'Escape' && World.stage.skipOpening()) { e.preventDefault(); return; }
    if (e.key === ' ' && !e.ctrlKey) { e.preventDefault(); World.stage.skipLine(); return; }
    const P = (World.windows.find((w) => w.isOpen && w.visible && w.player) || {}).player || World.stage;
    const map = { Enter: '\r', Backspace: '\b', Tab: '\t', Escape: '\x1b', ArrowLeft: '\x1c', ArrowRight: '\x1d', ArrowUp: '\x1e', ArrowDown: '\x1f' };
    const codes = { Enter: 36, Backspace: 51, Tab: 48, Escape: 53, ArrowLeft: 123, ArrowRight: 124, ArrowDown: 125, ArrowUp: 126 };
    const key = map[e.key] !== undefined ? map[e.key] : e.key.length === 1 ? e.key : '';
    if (!key) return;
    if (e.ctrlKey && (e.key === 'r' || e.key === 'R')) return;
    e.preventDefault();
    P.keyDown(key.toLowerCase() === key ? key : key, codes[e.key] || 0);
  }

  function fit() {
    // typing on a phone: the keyboard shrinks the window; the picture stays where it is until the typing ends
    if (UiMenu.typingOn()) return;
    const wrap = document.getElementById('wrap');
    const a = UiMenu.stageArea();
    World.scale = Math.min(a.w / STAGE_W, a.h / STAGE_H);
    const w = Math.round(STAGE_W * World.scale), h = Math.round(STAGE_H * World.scale);
    const x = Math.round(a.x + (a.w - w) / 2), y = Math.round(a.y + (a.h - h) / 2);
    // device pixels per stage pixel: the canvases are drawn in this resolution (text and translations stay sharp)
    const S = Math.max(1, Math.min(4, Math.round(World.scale * (devicePixelRatio || 1) * 4) / 4));
    if (S !== World.renderScale) {
      World.renderScale = S;
      for (const p of World.players ? World.players() : []) { if (!p) continue; p.imageCache.clear(); p.needRender = true; }
      for (const w2 of World.windows || []) w2.place();
    }
    Object.assign(wrap.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    UiMenu.placeBar({ x, y, w, h });
    document.body.classList.toggle('touchui', UiMenu.touch());
    if (window.UiHints) UiHints.resize();
    Cursor.reset();
  }

  // the game's own save / open dialogs (FileIO displaySave / displayOpen): saves live in the browser
  const DLG = {
    ru: { save: 'Сохранить игру', open: 'Загрузить игру', export: 'Сохранить текст в файл', none: 'Сохранений пока нет', cancel: 'Отмена' },
    en: { save: 'Save game', open: 'Load game', export: 'Save text to a file', none: 'No saved games yet', cancel: 'Cancel' },
    zh: {save:'保存游戏',open:'读取游戏',export:'导出文本文件',none:'暂无存档',cancel:'取消'},
    ja: { save: 'ゲームを保存', open: 'ゲームを読み込む', export: 'テキストファイルの書き出し', none: '保存データはありません', cancel: 'キャンセル' },
  };
  World.onFileDialog = (kind, def, list) => new Promise((resolve) => {
    const T = DLG[Lang.current] || DLG.ru;
    const box = document.getElementById('filedlg');
    const title = box.querySelector('.t'), inp = box.querySelector('input'), ul = box.querySelector('ul');
    title.textContent = T[kind] || T.save;
    box.querySelector('.cancel').textContent = T.cancel;
    ul.style.display = kind === 'export' ? 'none' : '';
    if (kind === 'export') kind = 'save';
    inp.style.display = kind === 'save' ? '' : 'none';
    inp.value = def || 'TRIPTAKA.PRF';
    ul.innerHTML = '';
    let picked = list[0] || '';
    for (const n of list) {
      const li = document.createElement('li'); li.textContent = n;
      li.onclick = () => { picked = n; inp.value = n; for (const x of ul.children) x.classList.toggle('on', x === li); };
      li.ondblclick = () => done(n);
      ul.appendChild(li);
    }
    if (!list.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = T.none; ul.appendChild(li); }
    else if (kind !== 'save') ul.firstChild.classList.add('on');
    box.style.display = 'flex';
    if (kind === 'save') { inp.focus(); inp.select(); }
    function done(v) {
      box.style.display = 'none';
      box.querySelector('.ok').onclick = box.querySelector('.cancel').onclick = inp.onkeydown = null;
      let name = (v || '').trim();
      if (name && kind === 'save' && !/\.(PRF|TXT|SYLK)$/i.test(name)) name += /\.(TXT|SYLK)$/i.test(def || '') ? '.TXT' : '.PRF';
      resolve(name || null);
    }
    box.querySelector('.ok').onclick = () => done(kind === 'save' ? inp.value : picked);
    box.querySelector('.cancel').onclick = () => done(null);
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') done(inp.value); if (e.key === 'Escape') done(null); };
  });
  // quit: back to the start of the game (the projector would close; a page goes back to its title)
  World.quit = () => { Sound.stopAll(); const u = new URL(location.href); u.searchParams.delete('movie'); u.searchParams.delete('frame'); location.href = u.toString(); };
  World.onAlert = (msg) => {
    const box = document.getElementById('alertdlg');
    box.querySelector('.m').textContent = msg;
    box.style.display = 'flex';
    box.querySelector('button').onclick = () => { box.style.display = 'none'; };
  };

  // skip button: on the opening it skips it all, in scenes it skips the current line
  function skipButton() {
    const b = document.getElementById('skip');
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.onclick = (e) => { e.stopPropagation(); b.blur(); if (!World.stage.skipOpening()) World.stage.skipLine(); };
    const icon = '<svg viewBox="0 0 20 12" aria-hidden="true"><path d="M1 1l7 5-7 5zM9 1l7 5-7 5z" fill="currentColor"/><rect x="17" y="1" width="2" height="10" fill="currentColor"/></svg>';
    let last = '';
    setInterval(() => {
      const P = World.stage;
      if (!P || !P.movie) return;
      const opening = P.movie.name === 'OPEN_W.DXR' && P.frame >= 9;
      // shown only when there is something to skip: the opening, a subtitle on screen, a wait for voice or time
      const busy = opening || !!P.subtitleKey() || !!P.waitSound || P.waitUntil > performance.now() || !!P.skipping;
      const full = UiText.t(opening ? 'skip.opening' : 'skip.line');
      // in scenes a short word: the subtitles take almost the whole width of the bottom bar
      const SHORT = { zh: '跳过', ru: 'Пропустить', en: 'Skip', ja: 'スキップ' };
      const label = opening ? full.replace(/\s*[(（].*[)）]\s*$/, '') : (SHORT[Lang.current] || SHORT.ru);
      const html = '<span>' + label + '</span>' + icon;
      if (html !== last) { b.innerHTML = html; last = html; }
      b.title = full;
      b.classList.toggle('on', busy);
      // the size follows the picture
      b.style.fontSize = (b.dataset.out ? (UiMenu.touch() ? 15 : 14) : Math.max(11, Math.min(22, Math.round(13 * (World.scale || 1))))) + 'px';
    }, 250);
  }

  addEventListener('DOMContentLoaded', () => {
    const wrap = document.getElementById('wrap');
    wrap.addEventListener('pointerdown', onDown);
    wrap.addEventListener('wheel', (e) => {
      if (ownUI(e) || UiMenu.modalOpen()) return;
      const t = target(stagePoint(e));
      if (t && t.P.wheel(t.x, t.y, e.deltaY, e.deltaMode)) e.preventDefault();
    }, { passive: false });
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onCancel);
    addEventListener('pointermove', onMove);
    addEventListener('keydown', onKey);
    addEventListener('keyup', onKey);
    wrap.addEventListener('contextmenu', (e) => e.preventDefault());
    start().catch((e) => { console.error(e); debug('Не запустилось: ' + e.message); const d = document.getElementById('msg'); if (d) d.textContent = 'Не запустилось: ' + e.message; });
  });
  return { debug };
})();
