// Saves of the page: 20 slots, two automatic ones ("new place", "the place before it") and a quick one (F5 / F9).
// Every save is the game's own text (SHARED.CXT saveproperty / loadproperty): "Tripitaka Data", the movie, the
// frame, gnowplace, gendplace, 48 sprite cursors, the 17 values of gpropertylist, qkeyspritelist, glastmoviepos,
// glastzinepos, the volumes of sound 1 and 2, gtuboreturn. One more line the game does not read (#TRIPMETA: place,
// date, a small picture). They live in localStorage as trip:file:SLOT01.PRF ... SLOT20.PRF, AUTO.PRF, AUTO2.PRF,
// QUICK.PRF, where the game's own FileIO finds them too.
//
// The game can only save on frames where it waits for the player (frame scripts with idle -> checkbtncover); during
// a scene it beeped (bug O5). Here the state is taken from the VM globals at every such frame ("safe point"), so a
// save in the middle of a scene writes the last safe point: the place before the scene, which then starts again.
'use strict';

const UiSaves = (() => {
  const N = 20;
  const PROPS = ['SARUBA', 'KOZOU', 'DOUGAKU', 'KODO', 'GAKUYU', 'KATUKOUJI', 'DOUKAN', 'DOUSHI', 'FUKUJI', 'TUBOYA',
    'KAMIJI', 'SAKABA', 'SAKAOTO', 'RYO', 'RIDAI', 'ZOKU', 'DARA'];
  const AUTOS = [['AUTO', 'saves.auto'], ['AUTO2', 'saves.auto2'], ['QUICK', 'saves.quick']];
  const OURS = new Set(AUTOS.map((a) => a[0] + '.PRF').concat(Array.from({ length: N }, (_, i) => slotName(i + 1) + '.PRF')));
  const T = (...a) => UiText.t(...a);
  const $ = (id) => document.getElementById(id);
  function slotName(i) { return 'SLOT' + String(i).padStart(2, '0'); }
  const fileKey = (name) => 'trip:file:' + (/\.PRF$/i.test(name) ? name : name + '.PRF').toUpperCase();
  const G = () => World.vm.globals;
  const gv = (k) => G().get(k);

  // place names: the game's own place codes (getplacelist, gnowplace) and the movies before the first place
  const PLACES = {
    CHOAN: ['Чанъань', "Chang'an", '長安', '长安'], CHOAN2: ['Чанъань', "Chang'an", '長安', '长安'], CHOAN3: ['Чанъань', "Chang'an", '長安', '长安'],
    RYO: ['Лянчжоу', 'Liangzhou', '涼州', '凉州'], KASHU: ['Гуачжоу', 'Guazhou', '瓜州', '瓜州'], KASHU2: ['Гуачжоу', 'Guazhou', '瓜州', '瓜州'],
    SABAKU: ['Пустыня Мохэянь', 'Moheyan Desert', '莫賀延磧', '莫贺延碛'], KOUSHO: ['Гаочан', 'Gaochang', '高昌国', '高昌'], AGINI: ['Агни', 'Agni', 'アグニ国', '阿耆尼'],
    KUCHA: ['Куча', 'Kucha', 'クチャ国', '屈支'], BADARU: ['Перевал Бедель', 'Bedel Pass', 'バダル峠', '跋禄迦山口'], SUIYABU: ['Суяб', 'Suyab', 'スイヤーブ', '碎叶'],
    SAMARU: ['Самарканд', 'Samarkand', 'サマルカンド国', '飒秣建'], BAMI: ['Бамиан', 'Bamiyan', 'バーミヤーン国', '梵衍那'], RANPAKA: ['Лампака', 'Lampaka', 'ランパカ国', '滥波'],
    GDARA: ['Гандхара', 'Gandhara', 'ガンダーラ国', '犍陀罗'], GDARA2: ['Гандхара', 'Gandhara', 'ガンダーラ国', '犍陀罗'], KMIRU: ['Кашмир', 'Kashmir', 'カシミール国', '迦湿弥罗'],
    KMIRU2: ['Кашмир', 'Kashmir', 'カシミール国', '迦湿弥罗'], TAKKA: ['Такка', 'Takka', 'タッカ国', '磔迦'], CBUKU: ['Чинабхукти', 'Chinabhukti', 'チーナブクティ国', '至那仆底'],
    MATURA: ['Матхура', 'Mathura', 'マトゥラー国', '秣菟罗'], ADIA: ['Айодхья', 'Ayodhya', 'アヨーディア国', '阿逾陀'], GJISU: ['Джетавана', 'Jetavana', '祇園精舎', '祇园精舍'],
    PYAGA: ['Праяга', 'Prayaga', 'プラヤーガ国', '钵逻耶伽'], KBASU: ['Капилавасту', 'Kapilavastu', 'カピラヴァストゥ国', '迦毗罗卫'], KGARA: ['Кушинагара', 'Kushinagara', 'クシナガラ国', '拘尸那揭罗'],
    SARU: ['Сарнатх', 'Sarnath', 'サールナート', '鹿野苑'], PATARI: ['Паталипутра', 'Pataliputra', 'パータリプトラ', '华氏城'], BGAYA: ['Бодх-Гая', 'Bodh Gaya', 'ブッダガヤ', '菩提伽耶'],
    NARAN: ['Наланда', 'Nalanda', 'ナーランダー寺院', '那烂陀寺'], NARAN2: ['Наланда', 'Nalanda', 'ナーランダー寺院', '那烂陀寺'],
  };
  function placeName(meta) {
    const li = { ru: 0, en: 1, ja: 2, zh: 3 }[Lang.current] || 0;
    const mv = String(meta.movie || '').toUpperCase();
    if (/^ZINE/.test(mv)) return T('saves.zine');
    const p = PLACES[String(meta.place || '').toUpperCase()];
    if (p) return p[li];
    if (/^(SHOKO|TANJYO|OPEN)/.test(mv) || !meta.place) return T('saves.prologue');
    return mv.replace(/_W\.DXR$|\.DXR$/, '');
  }

  // ---------- Lingo lists as the game writes them (listtoclist / clisttolist) ----------
  function l2c(v) {
    if (v instanceof PropList) v = v.vals;
    if (!Array.isArray(v)) return lstr(v);
    return v.map(lstr).join(',');
  }
  function val1(x) {
    const s = x.trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    const m = /^\(member (\d+) of castLib (\d+)\)$/.exec(s);
    if (m) return new MemberRef(+m[2], +m[1]);
    if (/^#\w+$/.test(s)) return sym(s.slice(1));
    if (/^".*"$/.test(s)) return s.slice(1, -1);
    return undefined;
  }
  function c2l(s) {
    if (s === '' || s === undefined) return '';
    const items = s.split(',');
    if (items.length <= 1) return val1(s);
    const out = [];
    let istr;
    for (const it of items) { if (it !== '') istr = val1(it); if (istr === undefined) istr = it; out.push(istr); }
    return out;
  }

  // ---------- the state ----------
  const S = { key: '', since: 0, snap: null, autoKey: '', curMovie: '', curLast: null, sel: null, mode: 'save', armed: false, newGame: true };

  function stageReady() { const p = World.stage; return !!(p && p.movie && !p.loading && World.vm); }
  // a frame where the game itself could save: it waits for the player and its menu works
  function isSafe() {
    const p = World.stage;
    if (!stageReady() || p.skipping || World.vm.suspended) return false;
    // a pending go elsewhere (the waiting loop's own "go the frame" is fine)
    const nf = p.nextFrame;
    if (nf && ((nf.movie !== undefined && nf.movie !== null) || nf.frame !== p.frame)) return false;
    if (!G().has('gpropertylist') || !(gv('gpropertylist') instanceof PropList)) return false;
    if (/^(OPEN_W|END_W|START)/i.test(p.movie.name)) return false;
    if (World.windows.some((w) => w.isOpen && /^SQ$/i.test(w.name))) return false;
    return p.frameBehaviors.some((i) => i.script.handlerMap.has('idle'));
  }
  function inJourney() { const p = World.stage; return stageReady() && !/^(OPEN_W|START)/i.test(p.movie.name); }
  function cursorsNow(p) {
    if (truthy(gv('qmode'))) { const l = gv('spritecursorlist'); return Array.from({ length: 48 }, (_, i) => (Array.isArray(l) ? l[i] : 0) || 0); }
    return Array.from({ length: 48 }, (_, i) => { const sp = p.sprites.get(i + 1); return (sp && sp.cursor) || 0; });
  }
  function buildText(p) {
    const name = p.movie.name;
    const frame = /^ZINE/i.test(name) ? p.frame - 2 : p.frame;
    const L = ['Tripitaka Data', 'C:\\TRIPITAKA\\DATA\\' + name, String(frame), lstr(gv('gnowplace')), lstr(gv('gendplace'))];
    for (const c of cursorsNow(p)) L.push(l2c(c));
    const pl = gv('gpropertylist');
    for (const k of PROPS) {
      const i = pl.keys.findIndex((x) => lstr(x).toUpperCase() === k);
      L.push(l2c(i >= 0 ? pl.vals[i] : 0));
    }
    L.push(l2c(gv('qkeyspritelist')), l2c(gv('glastmoviepos')), l2c(gv('glastzinepos')), String(Sound.volume(1)), String(Sound.volume(2)), lstr(gv('gtuboreturn')));
    return L.join('\n') + '\n';
  }
  function thumb() {
    try {
      const src = World.stage.canvas, c = document.createElement('canvas');
      c.width = 160; c.height = 120;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, 160, 120);
      return c.toDataURL('image/jpeg', 0.72);
    } catch (_) { return ''; }
  }
  function snapshot() {
    const p = World.stage;
    return { text: buildText(p), movie: p.movie.name, frame: p.frame, place: lstr(gv('gnowplace')), thumb: '' };
  }

  // ---------- storage ----------
  function read(name) { try { return localStorage.getItem(fileKey(name)); } catch (_) { return null; } }
  function parse(data) {
    if (data === null || data === undefined) return null;
    const L = String(data).replace(/\r\n|\r/g, '\n').split('\n');
    if (L[0] !== 'Tripitaka Data') return null;
    let meta = {};
    const mm = /(?:^|\n)#TRIPMETA (\{[^\n]*\})/.exec(data);
    if (mm) try { meta = JSON.parse(mm[1]) || {}; } catch (_) { meta = {}; }
    const movie = (L[1] || '').replace(/^.*[\\/:]/, '').toUpperCase();
    return { L, meta: Object.assign({ movie, frame: parseInt(L[2], 10) || 1, place: L[3] || '' }, meta) };
  }
  function info(name) { const d = read(name); const p = parse(d); return p ? Object.assign({ name, data: d }, p) : null; }
  function write(name, snap) {
    const meta = { movie: snap.movie, frame: snap.frame, place: snap.place, time: Date.now(), lang: Lang.current, thumb: snap.thumb || '' };
    const text = snap.text + '#TRIPMETA ' + JSON.stringify(meta) + '\n';
    try { localStorage.setItem(fileKey(name), text); return true; } catch (_) {
      // no room: try once more without the picture
      try { meta.thumb = ''; localStorage.setItem(fileKey(name), snap.text + '#TRIPMETA ' + JSON.stringify(meta) + '\n'); return true; } catch (__) { UiMenu.toast(T('saves.full')); return false; }
    }
  }
  function del(name) { try { localStorage.removeItem(fileKey(name)); } catch (_) {} }
  function others() { return FileIOX.list().filter((n) => !OURS.has(n.toUpperCase())); }
  function newest() {
    let best = null;
    for (const n of AUTOS.map((a) => a[0]).concat(Array.from({ length: N }, (_, i) => slotName(i + 1)))) {
      const i = info(n); if (i && (!best || (i.meta.time || 0) > (best.meta.time || 0))) best = i;
    }
    return best;
  }

  // ---------- watching the game (every 250 ms) ----------
  function tick() {
    if (!isSafe()) return;
    const p = World.stage, now = performance.now();
    const key = p.movie.name + ':' + p.frame;
    if (key !== S.key) { S.key = key; S.since = now; S.snap = null; }
    const keepThumb = S.snap && S.snap.thumb;
    S.snap = snapshot();
    if (keepThumb) S.snap.thumb = keepThumb;
    else if (now - S.since > 700 && !p.trans) S.snap.thumb = thumb();
    if (!S.snap.thumb) return;
    // a new place: the automatic saves
    if (p.movie.name !== S.curMovie) {
      if (S.curLast && UiMenu.opt('autosave')) write('AUTO2', S.curLast);
      S.curMovie = p.movie.name;
    }
    S.curLast = S.snap;
    if (key !== S.autoKey && UiMenu.opt('autosave')) {
      // the first place of a new game: the last place of the old one is kept as "the place before"
      if (S.newGame) { S.newGame = false; const old = read('AUTO'); if (old !== null) try { localStorage.setItem(fileKey('AUTO2'), old); } catch (_) {} }
      S.autoKey = key; write('AUTO', S.snap);
      if ($('savewin').style.display === 'flex') render();
    }
  }

  // ---------- save / load ----------
  // what a save now writes: the current frame when the game waits for the player, else the last such frame
  function current() {
    if (isSafe()) { const s = snapshot(); s.thumb = thumb(); return { snap: s, scene: false }; }
    if (S.snap && inJourney()) return { snap: S.snap, scene: true };
    return null;
  }
  function saveTo(name, label) {
    const c = current();
    if (!c) { UiMenu.toast(T('saves.nothing')); return false; }
    if (!write(name, c.snap)) return false;
    UiMenu.toast(T('saves.saved', label || name) + (c.scene ? '\n' + T('saves.cutscene') : ''));
    return true;
  }
  function quickSave() { return saveTo('QUICK', T('saves.quick')); }
  function quickLoad() {
    const i = info('QUICK');
    if (!i) { UiMenu.toast(T('saves.noquick')); return; }
    load(i.data, T('saves.quick'));
  }

  // load: what loadproperty does, then the movie is opened at the saved frame (prepareMovie restores the cursors)
  async function load(data, label) {
    const ps = parse(data);
    if (!ps) { UiMenu.toast(T('saves.bad')); return false; }
    const L = ps.L, movie = ps.meta.movie || (L[1] || '').replace(/^.*[\\/:]/, ''), frame = parseInt(L[2], 10) || 1;
    if (!Data.has(movieFileName(movie))) { UiMenu.toast(T('saves.bad')); return false; }
    const p = World.stage, vm = World.vm, g = G();
    closeWin();
    Sound.stopAll();
    if (typeof Editor !== 'undefined') Editor.blur();
    for (const w of [...World.windows]) if (w.isOpen) w.close();
    vm.calls.length = 0;
    if (!(g.get('gpropertylist') instanceof PropList)) {
      // as initdata, for a page that has not run the game's start yet
      g.set('gquitstandbymode', 0); g.set('gsavestandbymode', 0); g.set('glastmoviepos', ['', 0]); g.set('glastzinepos', ['', 0]);
      g.set('gcliptext', ''); g.set('gjimode', UiMenu.opt('subs') ? 1 : 0); g.set('glastclicktime', 0); g.set('gpreffilename', 'TRIPTAKA.PRF');
    }
    const old = g.get('gpropertylist');
    const keys = old instanceof PropList && old.keys.length === PROPS.length ? old.keys.slice() : PROPS.slice();
    g.set('gpropertylist', new PropList(keys, keys.map((_, i) => c2l(L[53 + i] || ''))));
    g.set('qmode', 0); g.set('gquitstandbymode', 0); g.set('gsavestandbymode', 0);
    if (L[3]) g.set('gnowplace', L[3]);
    if (L[4]) g.set('gendplace', L[4]);
    g.set('spritecursorlist', Array.from({ length: 48 }, (_, i) => c2l(L[5 + i] || '')));
    if (L[70]) { let q = c2l(L[70]); if (!Array.isArray(q)) q = [q]; g.set('qkeyspritelist', q); } else g.set('qkeyspritelist', []);
    if (L[71]) g.set('glastmoviepos', c2l(L[71]));
    if (L[72]) g.set('glastzinepos', c2l(L[72]));
    if (L[73]) Sound.setVolume(1, +L[73] || 0);
    if (L[74]) Sound.setVolume(2, +L[74] || 0);
    g.set('gtuboreturn', L[75] || '');
    g.set('gresetcursormode', 0);
    p.nextFrame = null; p.afterExit = false; p.skipping = null; p.paused = false;
    p.waitClick = false; p.waitUntil = 0; p.waitSound = 0;
    p.loading = true;
    try { await p.open(movie, frame); } catch (e) { UiMenu.toast(T('saves.failed', e.message)); return false; } finally { p.loading = false; }
    Cursor.reset();
    // the loaded place is where the automatic saves continue from
    S.key = p.movie.name + ':' + p.frame; S.autoKey = S.key; S.curMovie = p.movie.name;
    S.curLast = { text: ps.L.slice(0, 76).join('\n') + '\n', movie: p.movie.name, frame, place: L[3] || '', thumb: ps.meta.thumb || '' };
    S.snap = null; S.newGame = false;
    UiMenu.toast(T('saves.loaded', label || placeName(ps.meta)));
    if (UiMenu.onLoaded) UiMenu.onLoaded();
    return true;
  }

  // ---------- files ----------
  function download(name) {
    const d = read(name); if (d === null) return;
    const ps = parse(d);
    const stamp = new Date(ps && ps.meta.time ? ps.meta.time : Date.now()).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    const blob = new Blob([d.replace(/\n/g, '\r\n')], { type: 'application/octet-stream' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'TRIPITAKA-' + name.replace(/\.PRF$/i, '') + '-' + stamp + '.PRF';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function importFile(file) {
    const fr = new FileReader();
    fr.onload = () => {
      const bytes = new Uint8Array(fr.result);
      let text = new TextDecoder('utf-8').decode(bytes);
      if (text.includes('\ufffd')) try { text = new TextDecoder('shift_jis').decode(bytes); } catch (_) {}
      text = text.replace(/^\ufeff/, '').replace(/\r\n|\r/g, '\n');
      const ps = parse(text);
      if (!ps || !Data.has(movieFileName(ps.meta.movie))) { UiMenu.toast(T('saves.bad')); return; }
      let target = S.sel && /^SLOT/.test(S.sel) ? S.sel : null;
      if (!target) for (let i = 1; i <= N; i++) if (read(slotName(i)) === null) { target = slotName(i); break; }
      if (!target) target = slotName(N);
      try { localStorage.setItem(fileKey(target), text); } catch (_) { UiMenu.toast(T('saves.full')); return; }
      S.sel = target;
      UiMenu.toast(T('saves.imported', +target.slice(4)));
      render();
    };
    fr.readAsArrayBuffer(file);
  }

  // ---------- the window ----------
  function when(ms) {
    if (!ms) return T('saves.old');
    const d = new Date(ms), now = new Date(), hm = d.toTimeString().slice(0, 5);
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 864e5);
    if (diff === 0) return T('saves.today') + ' ' + hm;
    if (diff === 1) return T('saves.yesterday') + ' ' + hm;
    return d.toLocaleDateString(Lang.current === 'ja' ? 'ja-JP' : Lang.current === 'zh' ? 'zh-CN' : Lang.current === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short' }) + ' ' + hm;
  }
  function labelOf(name) {
    const a = AUTOS.find((x) => x[0] === name);
    if (a) return T(a[1]);
    if (/^SLOT\d\d$/.test(name)) return T('saves.slot', +name.slice(4));
    return name.replace(/\.PRF$/i, '');
  }
  function slotEl(name, kind) {
    const i = info(name);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'sslot' + (i ? '' : ' empty') + (kind ? ' ' + kind : '') + (S.sel === name ? ' sel' : '');
    b.dataset.name = name;
    const k = document.createElement('span'); k.className = 'k'; k.textContent = labelOf(name);
    if (i) {
      const img = document.createElement('img'); img.alt = '';
      if (i.meta.thumb) img.src = i.meta.thumb; else img.className = 'noimg';
      const t = document.createElement('span'); t.className = 't'; t.textContent = placeName(i.meta);
      const m = document.createElement('span'); m.className = 'm'; m.textContent = when(i.meta.time);
      b.append(img, k, t, m);
    } else {
      const e = document.createElement('span'); e.className = 'e'; e.textContent = T('saves.empty');
      b.append(k, e);
    }
    const usable = S.mode === 'save' ? kind !== 'auto' && kind !== 'other' : !!i;
    if (!usable) b.disabled = true;
    b.onclick = () => { S.sel = name; S.armed = false; render(); };
    b.ondblclick = () => { S.sel = name; act(); };
    return b;
  }
  function render() {
    const w = $('savewin'); if (!w) return;
    const save = S.mode === 'save';
    w.querySelector('h2').textContent = save ? T('saves.save') : T('saves.load');
    for (const t of w.querySelectorAll('.stabs button')) t.classList.toggle('on', t.dataset.mode === S.mode);
    const note = w.querySelector('.snote');
    const c = save ? current() : null;
    note.textContent = save ? (!c ? T('saves.nothing') : c.scene ? T('saves.cutscene') : '') : '';
    note.hidden = !note.textContent;
    const autos = w.querySelector('.sgrid.autos'), slots = w.querySelector('.sgrid.slots'), oth = w.querySelector('.sgrid.others');
    autos.replaceChildren(...AUTOS.map((a) => slotEl(a[0], 'auto')));
    slots.replaceChildren(...Array.from({ length: N }, (_, i) => slotEl(slotName(i + 1), '')));
    const on = others();
    oth.replaceChildren(...on.map((n) => slotEl(n, 'other')));
    w.querySelector('.sec-other').hidden = !on.length;
    w.querySelector('.sec-autos').hidden = save;
    const i = S.sel ? info(S.sel) : null;
    const go = w.querySelector('.s-go'), delb = w.querySelector('.s-del'), exp = w.querySelector('.s-exp');
    w.querySelector('.sname').textContent = S.sel ? labelOf(S.sel) + (i ? ': ' + placeName(i.meta) + ', ' + when(i.meta.time) : '') : T('saves.pick');
    go.textContent = save ? (i ? T('saves.do.over') : T('saves.do.save')) : T('saves.do.load');
    go.disabled = !S.sel || (save ? !c || !/^SLOT/.test(S.sel) : !i);
    delb.textContent = S.armed ? T('saves.do.del2') : T('saves.do.del');
    delb.classList.toggle('armed', S.armed);
    delb.disabled = !i; exp.disabled = !i;
  }
  function act() {
    if (!S.sel) return;
    if (S.mode === 'save') { if (/^SLOT/.test(S.sel) && saveTo(S.sel, labelOf(S.sel))) closeWin(); return; }
    const i = info(S.sel); if (!i) return;
    load(i.data, labelOf(S.sel));
  }
  function open(mode) {
    S.mode = mode === 'load' ? 'load' : 'save';
    S.armed = false;
    if (S.mode === 'load') { const nw = newest(); if (!S.sel || !info(S.sel)) S.sel = nw ? nw.name : null; }
    else if (!S.sel || !/^SLOT/.test(S.sel)) { S.sel = null; for (let i = 1; i <= N; i++) if (read(slotName(i)) === null) { S.sel = slotName(i); break; } }
    UiMenu.showModal('savewin');
    render();
  }
  function closeWin() { UiMenu.hideModal('savewin'); }
  function init() {
    const w = $('savewin');
    w.querySelector('.s-close').onclick = closeWin;
    for (const t of w.querySelectorAll('.stabs button')) t.onclick = () => { S.mode = t.dataset.mode; S.armed = false; if (S.mode === 'load' && S.sel && !info(S.sel)) { const nw = newest(); S.sel = nw ? nw.name : null; } render(); };
    w.querySelector('.s-go').onclick = act;
    w.querySelector('.s-del').onclick = () => { if (!S.sel) return; if (!S.armed) { S.armed = true; render(); return; } del(S.sel); S.armed = false; render(); };
    w.querySelector('.s-exp').onclick = () => { if (S.sel) download(S.sel); };
    const fi = w.querySelector('input[type=file]');
    w.querySelector('.s-imp').onclick = () => fi.click();
    fi.onchange = () => { if (fi.files[0]) importFile(fi.files[0]); fi.value = ''; };
    w.addEventListener('click', (e) => { if (e.target === w) closeWin(); });
    setInterval(() => { try { tick(); } catch (e) { console.warn('saves', e); } }, 250);
    // the game's own save / load buttons (Set window, Ctrl+S, 前の続き) open this window: they work at any time
    Object.assign(World.overrides, {
      standbysaveproperty() { open('save'); return undefined; },
      loadproperty() { open('load'); return undefined; },
    });
  }

  // the main menu: a new game starts; the automatic saves of the old one stay until the new one reaches a place
  function menuReset() { Object.assign(S, { key: '', autoKey: '', snap: null, curMovie: '', curLast: null, newGame: true }); }

  return { init, open, close: closeWin, menuReset, describe: (i) => placeName(i.meta) + (Lang.current === 'ja' ? '、' : ', ') + when(i.meta.time), render, quickSave, quickLoad, load, newest, isSafe, hasAny: () => !!newest() || others().length > 0, placeName, _S: S, _build: () => buildText(World.stage) };
})();
