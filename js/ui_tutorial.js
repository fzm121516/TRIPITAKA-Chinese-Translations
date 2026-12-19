// A short tutorial: five screens (walking, people and things, the game's menu, lines, saving), each with a small
// drawing. Offered once, when the player starts a new game (初めから); later it opens from the settings.
'use strict';

const UiTutorial = (() => {
  const $ = (id) => document.getElementById(id);
  const T = (...a) => UiText.t(...a);
  let page = 0, resolveAsk = null;
  const N = 5;

  // drawings, 320 x 150, in the colours of the page
  const key = (x, y, w, t) => '<g><rect x="' + x + '" y="' + y + '" width="' + w + '" height="26" rx="5" fill="#2a2620" stroke="#8d8676"/><text x="' + (x + w / 2) + '" y="' + (y + 18) + '" text-anchor="middle" font-size="13" fill="#e9e2d0">' + t + '</text></g>';
  const room = '<rect x="20" y="10" width="280" height="130" rx="4" fill="#1a0806" stroke="#4a2a20"/><path d="M20 10l60 35v60l-60 35M300 10l-60 35v60l60 35M80 45h160v60H80z" fill="none" stroke="#5a2a20"/>';
  const PICS = [
    room + '<rect x="128" y="52" width="64" height="53" fill="none" stroke="#f2c14e" stroke-dasharray="6 4" stroke-width="2"/><circle cx="160" cy="78" r="16" fill="#0a0806cc"/><path d="M160 66l10 12h-6v10h-8V78h-6z" fill="#f2c14e"/>'
      + '<rect x="27" y="60" width="40" height="40" fill="none" stroke="#f2c14e" stroke-dasharray="6 4" stroke-width="2"/><path d="M36 80l10-9v5h10v8H46v5z" fill="#f2c14e"/>',
    room + '<g fill="#6fe3ff" opacity=".9"><circle cx="160" cy="62" r="9"/><path d="M146 108c0-22 6-34 14-34s14 12 14 34z"/></g><g fill="none" stroke="#6fe3ff" stroke-width="2" opacity=".55"><circle cx="160" cy="62" r="13"/><path d="M141 112c0-26 8-42 19-42s19 16 19 42z"/></g>'
      + key(232, 112, 46, 'Tab'),
    '<rect x="20" y="10" width="280" height="130" rx="4" fill="#1a0806" stroke="#4a2a20"/><rect x="20" y="10" width="280" height="24" fill="#0b0b0d" stroke="#f2c14e" stroke-dasharray="5 3"/>'
      + '<g font-size="12" fill="#e9e2d0" font-style="italic" text-anchor="middle"><text x="55" y="27">Set</text><text x="105" y="27">i</text><text x="160" y="27">zine</text><text x="215" y="27">?</text><text x="265" y="27">⤶</text></g>'
      + '<path d="M175 34l0 22 6-5 4 9 4-2-4-9 8-1z" fill="#fff" stroke="#000"/>',
    '<rect x="20" y="10" width="280" height="130" rx="4" fill="#1a0806" stroke="#4a2a20"/><rect x="88" y="84" width="144" height="5" rx="2" fill="#f3e7c9"/><rect x="108" y="96" width="104" height="5" rx="2" fill="#f3e7c9"/>'
      + key(40, 112, 70, 'Space') + key(210, 112, 70, 'Esc') + '<rect x="262" y="18" width="30" height="22" rx="4" fill="#2a2620" stroke="#8d8676"/><text x="277" y="34" text-anchor="middle" font-size="12" fill="#e9e2d0">⏭</text>',
    '<g fill="none" stroke="#e9e2d0" stroke-width="2"><rect x="52" y="30" width="64" height="58" rx="6" stroke="#b8323a"/><rect x="128" y="30" width="64" height="58" rx="6"/><rect x="204" y="30" width="64" height="58" rx="6" stroke-dasharray="5 3"/></g>'
      + '<g fill="none" stroke="#e9e2d0" stroke-width="2" transform="translate(72 42) scale(1)"><path d="M3 1h15l5 5v17H3z"/><rect x="7" y="13" width="12" height="9"/></g>'
      + '<g fill="none" stroke="#e9e2d0" stroke-width="2" transform="translate(146 44)"><path d="M1 5h9l3 3h14v14H1z"/></g><text x="236" y="65" text-anchor="middle" font-size="12" fill="#8d8676">AUTO</text>'
      + key(96, 106, 50, 'F5') + key(174, 106, 50, 'F9'),
  ];

  function render() {
    const w = $('tutwin');
    w.querySelector('.tut-ask').hidden = true;
    const box = w.querySelector('.tut-page'); box.hidden = false;
    box.querySelector('h2').textContent = T('tut.' + (page + 1) + '.t');
    box.querySelector('p').textContent = T('tut.' + (page + 1) + '.d');
    box.querySelector('.tut-pic').innerHTML = '<svg viewBox="0 0 320 150" role="img" aria-hidden="true" font-family="system-ui, sans-serif">' + PICS[page] + '</svg>';
    box.querySelector('.tut-dots').innerHTML = Array.from({ length: N }, (_, i) => '<i class="' + (i === page ? 'on' : '') + '"></i>').join('');
    const prev = box.querySelector('.tut-prev'), next = box.querySelector('.tut-next');
    prev.textContent = T('tut.prev'); prev.disabled = page === 0;
    next.textContent = page === N - 1 ? T('tut.done') : T('tut.next');
    next.focus();
  }
  function open() { page = 0; UiMenu.showModal('tutwin'); render(); }
  function close() { UiMenu.hideModal('tutwin'); }
  // asked when a new game starts: resolves when the player goes on playing
  function ask() {
    return new Promise((resolve) => {
      resolveAsk = resolve;
      const w = $('tutwin');
      w.querySelector('.tut-page').hidden = true;
      const a = w.querySelector('.tut-ask'); a.hidden = false;
      UiText.apply(a);
      UiMenu.showModal('tutwin');
      UiMenu.onTutorialClosed = finish;
      a.querySelector('.tut-yes').focus();
    });
  }
  function finish() {
    // asked once: the setting turns off (it can be turned on again in the settings)
    try { localStorage.setItem('trip:tutorial', '0'); } catch (_) {}
    const r = resolveAsk; resolveAsk = null;
    if (r) r();
  }
  function init() {
    const w = $('tutwin');
    w.querySelector('.tut-yes').onclick = () => { page = 0; render(); };
    w.querySelector('.tut-no').onclick = () => close();
    w.querySelector('.tut-x').onclick = () => close();
    w.querySelector('.tut-prev').onclick = () => { if (page > 0) { page--; render(); } };
    w.querySelector('.tut-next').onclick = () => { if (page < N - 1) { page++; render(); } else close(); };
    w.addEventListener('keydown', (e) => {
      if (w.querySelector('.tut-page').hidden) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); w.querySelector('.tut-next').click(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); w.querySelector('.tut-prev').click(); }
    });
  }
  return { init, open, close, ask, render: () => { if (!$('tutwin').querySelector('.tut-page').hidden) render(); else UiText.apply($('tutwin')); } };
})();
