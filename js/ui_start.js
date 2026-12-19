// The start screen of the page (as in the Cosmology of Kyoto port): the title, the language (English by default,
// remembered), "Start" (a new game: the opening of OPEN_W), "Continue" (the newest save: an automatic one or a
// slot; hidden when there is none) and a small "Dictionary" link (the game's dictionary-only mode, DICONLY).
// The first tap also wakes the browser's sound (it needs a user gesture) and on phones asks for full screen.
// "Main menu" in the settings comes back here. index.html?movie=... (tests) skips it.
'use strict';

const UiStart = (() => {
  const $ = (id) => document.getElementById(id);
  const T = (...a) => UiText.t(...a);
  let ready = Promise.resolve(), busy = false;

  const shown = () => !$('start').hidden;
  function render() {
    for (const b of $('start').querySelectorAll('[data-lang]')) b.classList.toggle('on', b.dataset.lang === Lang.current);
    UiText.apply($('start'));
    const nw = UiSaves.newest();
    const c = $('st-cont');
    c.hidden = !nw;
    if (nw) c.querySelector('small').textContent = UiSaves.describe(nw);
  }
  function show() {
    document.body.classList.add('startscreen');
    $('start').hidden = false;
    render();
    setTimeout(() => { const b = $('st-play'); if (b && !UiMenu.touch()) b.focus(); }, 50);
  }
  function hide() { $('start').hidden = true; document.body.classList.remove('startscreen'); }
  function wake() {
    try { Sound.audio(); } catch (_) {}
    // phones: full screen and landscape where the browser allows it
    if (UiMenu.isPhone() && !document.fullscreenElement) {
      const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
      try {
        if (req) Promise.resolve(req.call(el, { navigationUI: 'hide' })).then(() => {
          if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
          setTimeout(() => UiMenu.fit && UiMenu.fit(), 300);
        }, () => {});
      } catch (_) {}
    }
  }
  async function go(fn) {
    if (busy) return;
    busy = true;
    wake();
    try { $('start').classList.add('wait'); await ready; await fn(); } finally { busy = false; $('start').classList.remove('wait'); }
  }
  function init(readyPromise) {
    ready = readyPromise || ready;
    ready.then(() => { if (shown()) render(); });
    for (const b of $('start').querySelectorAll('[data-lang]')) b.onclick = () => { b.blur(); ready.then(() => Lang.set(b.dataset.lang)).then(render); };
    $('st-play').onclick = () => go(async () => { hide(); await UiMenu.startNewGame(); });
    $('st-cont').onclick = () => go(async () => { const nw = UiSaves.newest(); if (!nw) return; hide(); if (!await UiSaves.load(nw.data)) show(); });
    $('st-dict').onclick = (e) => { e.preventDefault(); go(async () => { hide(); await UiMenu.openDictionary(); }); };
    $('start').addEventListener('pointerdown', (e) => e.stopPropagation());
    $('start').addEventListener('keydown', (e) => e.stopPropagation());
  }
  return { init, show, hide, render, get shown() { return shown(); } };
})();
