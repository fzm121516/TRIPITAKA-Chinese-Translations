// Windows (Director "movies in a window"), cursors, and the FileIO Xtra (saves in the browser; the game's text
// files from the disc are read-only data files packed by the converter).
'use strict';

// ---------------- windows ----------------
class Win {
  constructor(name) {
    this.name = name;
    this.fileName = '';
    this.rect = new LRect(0, 0, 100, 100);
    this.windowType = 0;
    this.modal = 0;
    this.visible = 1;
    this.title = name;
    this.isOpen = false;
    this.player = null;
    this.canvas = null;
  }
  lingoString() { return '(window "' + this.name + '")'; }
  getProp(k) {
    switch (k) {
      case 'name': return this.name;
      case 'rect': return new LRect(this.rect.l, this.rect.t, this.rect.r, this.rect.b);
      case 'filename': return this.fileName;
      case 'windowtype': return this.windowType;
      case 'modal': return this.modal;
      case 'visible': return this.visible;
      case 'title': return this.title;
      case 'sourcerect': return new LRect(this.rect.l, this.rect.t, this.rect.r, this.rect.b);
      case 'drawrect': return new LRect(this.rect.l, this.rect.t, this.rect.r, this.rect.b);
      default: World.vm.warn('свойство окна ' + k); return undefined;
    }
  }
  setProp(k, v) {
    switch (k) {
      case 'name': this.name = lstr(v); break;
      case 'rect': if (v instanceof LRect) { this.rect = new LRect(v.l, v.t, v.r, v.b); this.place(); } break;
      case 'filename': this.fileName = lstr(v); break;
      case 'windowtype': this.windowType = toNum(v); break;
      case 'modal': this.modal = toNum(v); break;
      case 'visible': this.visible = truthy(v) ? 1 : 0; this.place(); break;
      case 'title': this.title = lstr(v); break;
      default: World.vm.warn('установка свойства окна ' + k);
    }
  }
  place() {
    if (!this.canvas) return;
    const r = this.rect;
    const S = World.renderScale || 1;
    this.canvas.width = Math.max(1, Math.round(r.w * S)); this.canvas.height = Math.max(1, Math.round(r.h * S));
    Object.assign(this.canvas.style, { left: (r.l / STAGE_W * 100) + '%', top: (r.t / STAGE_H * 100) + '%',
      width: (r.w / STAGE_W * 100) + '%', height: (r.h / STAGE_H * 100) + '%', display: this.isOpen && this.visible ? 'block' : 'none' });
    if (this.player) this.player.needRender = true;
  }
  async open() {
    if (this.isOpen) { this.visible = 1; this.place(); World.toFront(this); return; }
    this.isOpen = true;
    if (!World.windows.includes(this)) World.windows.push(this);
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'miaw';
      World.layer.appendChild(this.canvas);
    }
    this.place();
    World.toFront(this);
    if (!this.player) {
      this.player = new Player(this.canvas, { win: this, debug: World.stage.opts.debug });
      this.player.loading = true;
      try { await this.player.open(this.fileName || this.name); } catch (e) { World.stage.debug('Окно ' + this.name + ': ' + e.message); }
      this.player.loading = false;
    }
    this.player.callMovie('activateWindow');
  }
  close() {
    this.isOpen = false;
    if (this.player) this.player.callMovie('closeWindow');
    this.place();
  }
  forget() {
    this.close();
    if (this.player && this.player.movie) { this.player.sendSpriteEnd(); this.player.callMovie('stopMovie'); }
    if (this.canvas) this.canvas.remove();
    this.canvas = null; this.player = null;
    World.windows = World.windows.filter((w) => w !== this);
    World.winByName.delete(this.name.toLowerCase());
  }
}

class StageWin {
  constructor() { this.name = 'stage'; }
  get player() { return World.stage; }
  lingoString() { return '(the stage)'; }
  getProp(k) {
    if (k === 'rect' || k === 'sourcerect' || k === 'drawrect') return new LRect(0, 0, STAGE_W, STAGE_H);
    if (k === 'name') return 'stage';
    return undefined;
  }
  setProp() {}
}

Object.assign(World, {
  winByName: new Map(),
  layer: null,
  window(name) {
    const k = lstr(name).toLowerCase();
    if (k === 'stage') return World.stageWin;
    let w = this.winByName.get(k);
    if (!w) { w = new Win(lstr(name)); this.winByName.set(k, w); }
    return w;
  },
  toFront(w) {
    this.windows = this.windows.filter((x) => x !== w); this.windows.unshift(w);
    let z = 100;
    for (const x of [...this.windows].reverse()) if (x.canvas) x.canvas.style.zIndex = String(z++);
  },
  toBack(w) {
    this.windows = this.windows.filter((x) => x !== w); this.windows.push(w);
    let z = 100;
    for (const x of [...this.windows].reverse()) if (x.canvas) x.canvas.style.zIndex = String(z++);
    if (w.canvas && this.windows.length > 1) w.canvas.style.zIndex = '99';
  },
  // the player that gets a mouse event at stage point (x, y): front window under it, else the stage
  playerAt(x, y) {
    for (const w of this.windows) {
      if (!w.isOpen || !w.visible || !w.player) continue;
      const r = w.rect;
      if (x >= r.l && y >= r.t && x < r.r && y < r.b) return w.player;
      if (w.modal) return null;
    }
    return this.stage;
  },
  players() {
    const out = [this.stage];
    for (const w of this.windows) if (w.player && w.isOpen) out.push(w.player);
    return out;
  },
});

// ---------------- cursors ----------------
const Cursor = (() => {
  const cache = new Map();
  let last = '';
  // classic Mac pointing hand, black outline, white inside (the game's cursors are 1-bit Mac cursors)
  const HAND = [
    '     ##         ',
    '    #..#        ',
    '    #..#        ',
    '    #..#        ',
    '    #..###      ',
    '    #..#..###   ',
    ' ## #..#..#..#  ',
    '#..##........#  ',
    '#...#........#  ',
    ' #...........#  ',
    '  #..........#  ',
    '  #.........#   ',
    '   #........#   ',
    '    #......#    ',
    '    #......#    ',
    '    ########    '];
  function handURL() {
    const s = Math.max(1, Math.round((World.scale || 1) * 1.1));
    const cv = document.createElement('canvas'); cv.width = 16 * s; cv.height = 16 * s;
    const g = cv.getContext('2d');
    HAND.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === ' ') return;
      g.fillStyle = ch === '#' ? '#000' : '#fff'; g.fillRect(x * s, y * s, s, s);
    }));
    return 'url(' + cv.toDataURL() + ') ' + (5 * s + Math.floor(s / 2)) + ' ' + s + ', pointer';
  }
  function css(P, c) {
    if (c === 'hand') { if (!cache.has('hand')) cache.set('hand', handURL()); return cache.get('hand'); }
    if (c === undefined || c === null || c === 0 || c === -1) return 'default';
    if (typeof c === 'number') return c === 4 ? 'wait' : c === 200 ? 'none' : c === 1 ? 'text' : c === 2 || c === 3 ? 'crosshair' : 'default';
    if (Array.isArray(c) && c[0] instanceof MemberRef) {
      const key = c.map((r) => r.lib + ':' + r.num).join('|');
      if (cache.has(key)) return cache.get(key);
      const url = cursorURL(P, c[0], c[1]);
      const v = url ? url : 'default';
      cache.set(key, v);
      return v;
    }
    return 'default';
  }
  function cursorURL(P, img, mask) {
    const li = P.movie.lib(img.lib), lm = mask ? P.movie.lib(mask.lib) : null;
    const m = li && li.member(img.num), mm = lm && lm.member(mask.num);
    if (!m || m.type !== 'bitmap' || !m.px) return null;
    const px = li.file.bytes(m.px), mpx = mm && mm.px ? lm.file.bytes(mm.px) : null;
    const w = m.width, h = m.height;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), id = g.createImageData(w, h), d = id.data;
    const bit = (buf, mem, x, y) => (mem.depth === 1 ? (buf[y * mem.pitch + (x >> 3)] >> (7 - (x & 7))) & 1 : buf[y * mem.pitch + x] ? 1 : 0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const on = bit(px, m, x, y), mk = mpx && x < mm.width && y < mm.height ? bit(mpx, mm, x, y) : on;
      const i = (y * w + x) * 4;
      if (mk || on) { const v = on ? 0 : 255; d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255; }
    }
    g.putImageData(id, 0, 0);
    // scale with the stage so the cursor keeps its size relative to the picture
    const s = World.scale || 1;
    let url = cv.toDataURL();
    if (s > 1.2) {
      const c2 = document.createElement('canvas'); c2.width = Math.round(w * s); c2.height = Math.round(h * s);
      const g2 = c2.getContext('2d'); g2.imageSmoothingEnabled = false; g2.drawImage(cv, 0, 0, c2.width, c2.height);
      url = c2.toDataURL();
    }
    return 'url(' + url + ') ' + Math.round((m.regX || 0) * Math.max(1, s)) + ' ' + Math.round((m.regY || 0) * Math.max(1, s)) + ', default';
  }
  return {
    set(P, c) {
      const v = css(P, c);
      if (v !== last) { last = v; if (World.cursorEl) World.cursorEl.style.cursor = v; }
    },
    reset() { cache.clear(); last = ''; },
  };
})();

// ---------------- FileIO Xtra ----------------
class XtraRef {
  constructor(name) { this.name = name; }
  lingoString() { return '<Xtra "' + this.name + '">'; }
}

class FileIOX {
  constructor() { this.name = ''; this.data = null; this.pos = 0; this.err = 0; this.mode = 0; this.filter = ''; }
  lingoString() { return '<Xtra child "FileIO">'; }
  static key(p) { return 'trip:file:' + FileIOX.norm(p); }
  static norm(p) { return lstr(p).replace(/^.*[\\/:]/, '').toUpperCase(); }
  static list() {
    let keys = [];
    try { keys = Object.keys(localStorage); } catch (_) {}
    // only saves (*.PRF); the game's text files are read-only and never stored
    for (const k of keys) if (k.startsWith('trip:file:') && World.dataFiles.has(k.slice(10))) try { localStorage.removeItem(k); } catch (_) {}
    return keys.filter((k) => k.startsWith('trip:file:') && /\.PRF$/i.test(k)).map((k) => k.slice(10)).sort();
  }
  static readOnly(p) {
    // DATA\TEXT\*.TXT and other disc files packed by the converter
    const n = FileIOX.norm(p);
    if (World.dataFiles.has(n)) return World.dataFiles.get(n);
    if (TRIP.idx && TRIP.idx.picts && TRIP.idx.picts.includes(n)) return '';     // a dictionary picture
    return undefined;
  }
  xtraMethod(m, a) {
    switch (m) {
      case 'openfile': {
        this.name = lstr(a[0]); this.mode = toNum(a[1]); this.pos = 0; this.err = 0;
        if (this.exporting && FileIOX.norm(this.name) === this.exporting) { this.writable = false; return undefined; }
        let s = null;
        try { s = localStorage.getItem(FileIOX.key(this.name)); } catch (_) {}
        if (s === null) { const ro = FileIOX.readOnly(this.name); if (ro !== undefined) s = ro; }
        if (s === null) { this.data = null; this.err = -37; } else this.data = s;
        this.writable = this.mode !== 1 && !FileIOX.readOnly(this.name);
        return undefined;
      }
      case 'createfile': {
        this.name = lstr(a[0]); this.pos = 0; this.data = ''; this.err = 0; this.writable = true;
        if (this.exporting && FileIOX.norm(this.name) === this.exporting) { this.writable = false; return undefined; }
        try { localStorage.setItem(FileIOX.key(this.name), ''); } catch (_) { this.err = -33; }
        return undefined;
      }
      case 'closefile':
        // a text the player exports (article, magazine, chronology): the browser saves it as a file
        if (this.exporting && FileIOX.norm(this.name) === this.exporting && this.data) {
          const blob = new Blob(['\ufeff' + this.data.replace(/\r(?!\n)/g, '\r\n')], { type: 'text/plain;charset=utf-8' });
          const a2 = document.createElement('a'); a2.href = URL.createObjectURL(blob); a2.download = this.exporting;
          document.body.appendChild(a2); a2.click(); setTimeout(() => { URL.revokeObjectURL(a2.href); a2.remove(); }, 2000);
          this.exporting = null;
        }
        this.flush(); this.data = null; return undefined;
      case 'readfile': { if (this.data === null) { this.err = -37; return ''; } const s = this.data.slice(this.pos); this.pos = this.data.length; return s; }
      case 'readline': { if (this.data === null || this.pos >= this.data.length) return ''; let i = this.data.indexOf('\r', this.pos); if (i < 0) i = this.data.length - 1; const s = this.data.slice(this.pos, i + 1); this.pos = i + 1; return s; }
      case 'readchar': return this.data && this.pos < this.data.length ? this.data[this.pos++] : '';
      case 'readword': { const rest = (this.data || '').slice(this.pos); const mm = rest.match(/^\s*(\S+)/); if (!mm) { this.pos = (this.data || '').length; return ''; } this.pos += mm[0].length; return mm[1]; }
      case 'readtoken': {
        const skip = lstr(a[0]), stop = lstr(a[1]); const d = this.data || '';
        while (this.pos < d.length && skip.includes(d[this.pos])) this.pos++;
        let out = ''; while (this.pos < d.length && !stop.includes(d[this.pos])) out += d[this.pos++];
        return out;
      }
      case 'writestring': if (this.data === null) { this.err = -37; return undefined; } this.data = this.data.slice(0, this.pos) + lstr(a[0]); this.pos = this.data.length; this.flush(); return undefined;
      case 'writechar': if (this.data !== null) { this.data += lstr(a[0]).slice(0, 1); this.pos = this.data.length; this.flush(); } return undefined;
      case 'writereturn': if (this.data !== null) { this.data += '\r'; this.pos = this.data.length; this.flush(); } return undefined;
      case 'getlength': return this.data ? this.data.length : 0;
      case 'getposition': return this.pos;
      case 'setposition': this.pos = toNum(a[0]); return undefined;
      case 'status': return this.err;
      case 'error': return ({ 0: 'OK', '-37': 'Bad file name', '-33': 'File directory full', '-43': 'File not found' })[toNum(a[0])] || 'Unknown error';
      case 'delete': try { localStorage.removeItem(FileIOX.key(this.name)); } catch (_) {} return undefined;
      case 'filename': return this.name;
      case 'setfiltermask': this.filter = lstr(a[0]); return undefined;
      case 'setfinderinfo': case 'getfinderinfo': return undefined;
      case 'getostype': return 'Windows';
      case 'version': return 'FileIO 1.0 (browser)';
      case 'displaysave': case 'displayopen': {
        // our own dialog (the page): returns the chosen name or "" when cancelled; the VM waits for it
        const isExport = m === 'displaysave' && !/\.PRF$/i.test(lstr(a[1]));
        if (World.fileAnswer !== undefined) {
          const ans = World.fileAnswer; World.fileAnswer = undefined;
          if (ans && isExport) this.exporting = FileIOX.norm(ans);
          return ans ? 'C:\\TRIPITAKA\\SAVE\\' + ans : '';
        }
        if (isExport) {
          const ask = World.onFileDialog;
          throw { suspend: ask('export', lstr(a[1]) || 'TEXT.TXT', [], lstr(a[0])).then((ans) => { World.fileAnswer = ans || null; }) };
        }
        const ask = World.onFileDialog || ((kind, def, list) => Promise.resolve(window.prompt(kind === 'save' ? 'Имя сохранения:' : 'Загрузить:\n' + list.join('\n'), kind === 'save' ? def : list[0] || '')));
        throw { suspend: ask(m === 'displaysave' ? 'save' : 'open', lstr(a[1]) || 'TRIPTAKA.PRF', FileIOX.list()).then((ans) => { World.fileAnswer = ans || null; }) };
      }
      default: World.vm.warn('FileIO.' + m); return XTRA_NONE;
    }
  }
  flush() { if (this.data !== null && this.name && this.writable) try { localStorage.setItem(FileIOX.key(this.name), this.data); } catch (_) { this.err = -33; } }
}
World.dataFiles = new Map();

// ---------------- editable fields: a real browser <input> over the field (IME, paste, selection) ----------------
const Editor = (() => {
  let el = null, cur = null;      // cur = {P, ch, ref}
  function ensure() {
    if (el) return el;
    el = document.createElement('input');
    el.type = 'text';
    el.id = 'fieldedit';
    el.autocomplete = 'off';
    el.spellcheck = false;
    Object.assign(el.style, { position: 'absolute', display: 'none', zIndex: '500', border: '0', outline: 'none', padding: '0 1px',
      margin: '0', background: 'transparent', color: '#000', font: '13px "MS Gothic", "Osaka", monospace', boxSizing: 'border-box' });
    document.getElementById('wrap').appendChild(el);
    el.addEventListener('input', () => { if (cur) cur.P.setMemberProp(cur.ref, 'text', el.value); });
    el.addEventListener('keydown', (e) => {
      if (!cur) return;
      Input.shift = e.shiftKey; Input.ctrl = e.ctrlKey || e.metaKey; Input.alt = e.altKey;
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); cur.P.editCh = cur.ch; cur.P.keyDown('\r', 36); return; }
      if (e.ctrlKey && !['v', 'c', 'x', 'a', 'z'].includes(e.key.toLowerCase())) { e.preventDefault(); cur.P.editCh = cur.ch; cur.P.keyDown(e.key.toLowerCase(), 0); return; }
      e.stopPropagation();
    });
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    return el;
  }
  return {
    focus(P, ch, ref) {
      const e = ensure();
      cur = { P, ch, ref };
      const sp = P.sprites.get(ch), r = P.spriteRect(sp);
      const ox = P.win ? P.win.rect.l : 0, oy = P.win ? P.win.rect.t : 0;
      Object.assign(e.style, { left: ((ox + r.l) / STAGE_W * 100) + '%', top: ((oy + r.t) / STAGE_H * 100) + '%',
        width: (r.w / STAGE_W * 100) + '%', height: (r.h / STAGE_H * 100) + '%', display: 'block',
        fontSize: Math.round(12 * (World.scale || 1)) + 'px', fontFamily: fieldFont() });
      const t = P.memberProp(ref, 'text');
      e.value = t === '　' ? '' : t;
      P.setMemberProp(ref, 'text', e.value);
      e.focus();
      P.needRender = true;
    },
    blur() { if (el) { el.style.display = 'none'; el.blur(); } if (cur) cur.P.needRender = true; cur = null; },
    isEditing(P, ref) { return !!(cur && cur.P === P && cur.ref.lib === ref.lib && cur.ref.num === ref.num); },
    get active() { return cur; },
    sync() { if (cur && el) { const t = cur.P.memberProp(cur.ref, 'text'); if (t !== el.value && document.activeElement !== el) el.value = t; } },
  };
})();

// linked pictures (the fileName of a bitmap member set by Lingo): PNG made from the disc's PICT files
World.pict = (() => {
  const imgs = new Map();
  return (fileName, onload) => {
    const n = FileIOX.norm(fileName).replace(/\.PCT$/, '');
    let im = imgs.get(n);
    if (!im) {
      im = new Image(); im.onload = onload; im.onerror = () => { if (imgs.get(n) === im) imgs.delete(n); }; imgs.set(n, im);
      const src = 'game/pict/' + n + '.png';
      if (TRIP.idx && TRIP.idx.packed) Data.load('p', 'pict/pack.js').then(() => { im.src = (TRIP.pictData && TRIP.pictData[n]) || src; }, () => { im.src = src; });
      else im.src = src;
    }
    return im.complete && im.naturalWidth ? im : null;
  };
})();
