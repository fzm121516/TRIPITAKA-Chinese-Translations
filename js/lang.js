// Languages: ja (the original), ru, en. Translations come from game/text/<lang>.js (tp_build_text.py) and
// redrawn pictures from game/img/<lang>/ (index.js lists them). Whatever has no translation stays Japanese.
// The language can be changed at any time: texts are looked up when they are drawn.
'use strict';

const Lang = (() => {
  const NAMES = { zh: '简体中文', ja: '日本語', ru: 'Русский', en: 'English' };
  let current = 'ja';
  const jaFiles = new Map();          // the original data files, kept to switch back
  const imgs = new Map();             // "lang:key" -> canvas | 'loading' | 'missing'

  function tr() { return current !== 'ja' ? TRIP.texts[current] : null; }
  function keyOf(lib, num) { return lib && lib.trKey ? lib.trKey(num) : ''; }

  function applyFiles() {
    if (!jaFiles.size) for (const [k, v] of World.dataFiles) jaFiles.set(k, v);
    for (const [k, v] of jaFiles) World.dataFiles.set(k, v);
    const t = tr();
    if (t && t.files) for (const [k, v] of Object.entries(t.files)) World.dataFiles.set(k, v.replace(/\r(?!\n)/g, '\r\n'));
    // the dictionary texts are read into globals once (loadtextdata): give the game the new ones
    const g = World.vm && World.vm.globals;
    if (g) {
      if (g.has('gtitledata')) g.set('gtitledata', World.dataFiles.get('TITLE_AL.TXT'));
      if (g.has('gtextdata')) g.set('gtextdata', World.dataFiles.get('TEXT_ALL.TXT'));
      if (g.has('gcaptiondata')) g.set('gcaptiondata', World.dataFiles.get('CAPTION.TXT'));
    }
  }

  function redraw() {
    for (const p of World.players ? World.players() : []) { if (!p) continue; p.imageCache.clear(); p.needRender = true; }
  }

  return {
    NAMES,
    get current() { return current; },
    initial(params) {
      let l = params.get('lang');
      if (!l) try { l = localStorage.getItem('trip:lang'); } catch (_) {}
      return NAMES[l] ? l : 'zh';      // ui hook: English by default (start screen)
    },
    async set(l) {
      if (!NAMES[l]) return;
      await Data.lang(l);
      current = l;
      try { localStorage.setItem('trip:lang', l); } catch (_) {}
      applyFiles();
      redraw();
      document.documentElement.lang = l;
      if (this.onChange) this.onChange(l);
    },
    // text of a text member / field in the current language, else the original
    memberText(lib, num, m) {
      const t = tr();
      if (t) {
        const k = keyOf(lib, num);
        if (t.lists && t.lists[k] !== undefined) return t.lists[k];
        if (t.members && t.members[k] !== undefined) return t.members[k];
      }
      return (m && m.text) || '';
    },
    // reading (kana) of a Japanese dictionary title and the sort key of a translated one (TITLE_AL: title \t key)
    jaReading(title) {
      if (!this._jaRead) { this._jaRead = new Map(); for (const ln of lstr(jaFiles.get('TITLE_AL.TXT') || World.dataFiles.get('TITLE_AL.TXT')).split(/\r\n|\r|\n/)) { const [t, k] = ln.split('\t'); if (t) this._jaRead.set(t, k || ''); } }
      return this._jaRead.get(title) || '';
    },
    sortKey(title) {
      const cache = this._sort || (this._sort = {});
      let mp = cache[current];
      if (!mp) { mp = cache[current] = new Map(); for (const ln of lstr(World.dataFiles.get('TITLE_AL.TXT')).split(/\r\n|\r|\n/)) { const [t, k] = ln.split('\t'); if (t) mp.set(t, k || t); } }
      return mp.get(title) || title;
    },
    translated(lib, num) { const t = tr(); if (!t || !t.members) return null; const v = t.members[keyOf(lib, num)]; return v === undefined ? null : v; },
    literal(key, x) { const t = tr(); return t && t.lingo && t.lingo[key] !== undefined ? t.lingo[key] : x; },
    // a redrawn picture (same size as the original), as a canvas; null while loading or when there is none
    // pictures redrawn for the current language, or for every language (game/img/all: the clean logo)
    image(lib, num, onload) {
      const key = keyOf(lib, num);
      const btn = current === 'zh' && TRIP.zhButtons && TRIP.zhButtons[key];
      if (btn) {
        if (imgs.has(key)) return imgs.get(key);
        const [label,w,h,down] = btn;
        const cv = document.createElement('canvas');
        cv.width=w*3; cv.height=h*3;
        const g=cv.getContext('2d'); g.scale(3,3);
        g.fillStyle=down?'#754229':'#eee0be'; g.fillRect(0,0,w,h);
        g.strokeStyle='#815e3c';g.strokeRect(.5,.5,w-1,h-1);
        g.fillStyle=down?'#fff2cb':'#3c2214';
        g.font='bold '+Math.min(h-3,19)+'px "Microsoft YaHei",sans-serif';
        g.textBaseline='middle';g.textAlign='center';g.fillText(label,w/2,h/2+0.5,w-3);
        imgs.set(key,cv);return cv;
      }
      const own = current !== 'ja' && TRIP.imageLists[current] && TRIP.imageLists[current].has(key);
      const all = TRIP.imageLists.all && TRIP.imageLists.all.has(key);
      if (!own && !all) return null;
      const dir = own ? current : 'all';
      const ck = dir + ':' + key;
      const c = imgs.get(ck);
      if (c && c !== 'loading') return c === 'missing' ? null : c;
      if (!c) {
        imgs.set(ck, 'loading');
        const im = new Image();
        im.onload = () => {
          const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
          cv.getContext('2d').drawImage(im, 0, 0);
          imgs.set(ck, cv);
          if (onload) onload();
        };
        im.onerror = () => imgs.set(ck, 'missing');
        const stem = key.replace(/:/g, '_'), pack = TRIP.imgData[dir];
        im.src = pack && pack[stem] ? pack[stem] : 'game/img/' + dir + '/' + stem + '.png';
      }
      return null;
    },
  };
})();

// Kana rows of the index buttons (あ か さ た な は ま や ら わ) and the letter ranges drawn on the translated buttons
const KANA_ROWS = ['あいうえおぁぃぅぇぉゔ', 'かきくけこがぎぐげご', 'さしすせそざじずぜぞ', 'たちつてとだぢづでどっ', 'なにぬねの',
  'はひふへほばびぶべぼぱぴぷぺぽ', 'まみむめも', 'やゆよゃゅょ', 'らりるれろ', 'わをん'];
const LETTER_RANGES = {
  zh: ['ABC','DEF','GHI','JKL','MN','OPQ','RS','TU','VW','XYZ'],
  ru: ['А', 'Б', 'ВГ', 'ДЕЁЖЗ', 'ИЙ', 'КЛ', 'МНО', 'ПР', 'С', 'ТУФХЦЧШЩЪЫЬЭЮЯ'],
  en: ['A', 'B', 'C', 'DEF', 'GHI', 'JKL', 'MNO', 'PQR', 'S', 'TUVWXYZ'],
};
function kanaRow(k) {
  const ch = String.fromCharCode((k || ' ').charCodeAt(0) - (/[\u30a1-\u30f6]/.test(k[0] || '') ? 0x60 : 0));
  const i = KANA_ROWS.findIndex((r) => r.includes(ch));
  return i < 0 ? 0 : i;
}
function letterRow(lang, s) {
  const t = lstr(s).replace(/^[^A-Za-zА-Яа-яЁё0-9]+/, '').toUpperCase();
  const i = (LETTER_RANGES[lang] || []).findIndex((r) => r.includes(t[0]));
  return i < 0 ? 0 : i;
}
World.overrides = {
  setlistscroll(a, f) {
    const P = (f && f.ctx) || World.stage;
    const r = P.resolveMember(a[0], 0);
    if (!r) return;
    const st = P.movie.lib(r.lib).state(r.num);
    const size = P.fieldSize(r);
    let line = toNum(a[1]);
    if (Lang.current !== 'ja' && LETTER_RANGES[Lang.current]) {
      // which kana row the original button means: the reading of the Japanese title at that line
      const m = P.memberJ(r.lib, r.num);
      const jaLines = lstr(m && m.text).split(/\r\n|\r|\n/);
      const jaTitle = jaLines[line] || '';
      const kana = (Lang.jaReading(jaTitle) || jaTitle);
      const row = kanaRow(kana);
      const lines = lstr(P.memberProp(r, 'text')).split(/\r\n|\r|\n/);
      const idx = lines.findIndex((t) => letterRow(Lang.current, Lang.sortKey(t)) >= row && t);
      line = idx < 0 ? lines.length : idx;
    }
    st.scrollTop = Math.max(0, Math.min(Math.max(0, size.text - size.page), P.fieldLineTop(r, line)));
    P.needRender = true;
  },
};

// A translated text drawn where the original Japanese text image was: same box, same colour; centred when the
// original lines were centred; the font shrinks until the text fits.
function renderTranslation(text, orig, col) {
  const w = orig.width, h = orig.height;
  // alignment of the original: compare the empty margins left and right of its letters
  const a = orig.getContext('2d').getImageData(0, 0, w, h).data;
  let minX = w, maxX = -1, minY = h, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] > 40) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  const centred = maxX >= 0 && minX > 12 && Math.abs(minX - (w - 1 - maxX)) < Math.max(14, w * 0.06);
  // drawn in screen resolution (S device pixels per stage pixel): sharp letters at any window size
  const S = World.renderScale || 1;
  const cv = document.createElement('canvas'); cv.width = Math.round(w * S); cv.height = Math.round(h * S);
  cv.lw = w; cv.lh = h;
  const c = cv.getContext('2d');
  c.scale(S, S);
  c.fillStyle = 'rgb(' + col + ')';
  c.textBaseline = 'top';
  const family = Lang.current === 'zh' ? '"Microsoft YaHei", sans-serif' : '"Times New Roman", Georgia, "Noto Serif", serif';
  let size = 17, lines = [];
  for (; size >= 9; size--) {
    c.font = size + 'px ' + family;
    lines = wrapText(c, text, w - 4);
    if (lines.length * Math.round(size * 1.25) <= h + 2) break;
  }
  const lh = Math.round(size * 1.25);
  // keep the text where the original text was (subtitles sit at the bottom of their box)
  const top = maxY >= 0 ? Math.max(0, Math.min(minY, h - lines.length * lh)) : 0;
  lines.forEach((ln, i) => {
    const x = centred ? (w - c.measureText(ln).width) / 2 : (maxX >= 0 ? Math.min(minX, 4) : 2);
    c.fillText(ln, Math.round(x), top + i * lh);
  });
  return cv;
}
