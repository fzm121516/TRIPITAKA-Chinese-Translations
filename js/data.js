// Loader for the converted game (outputs/web/game, made by work/tools/tp_convert.py).
// Files are loaded with <script> tags, so index.html also works opened straight from disk (file://).
//
//   game/index.js      TRIP.index({version, files: {NAME: {kind, z}}, start, build})
//   game/m/<NAME>.js   TRIP.movie(NAME, {...})    one movie (*.DXR, START) or cast file (*.CXT)
//   game/b/<NAME>.js   TRIP.blob(NAME, base64)    deflate block: pixels, sound samples, text images
'use strict';

const TRIP = {
  idx: null,
  movies: new Map(),
  blobs: new Map(),
  waiters: new Map(),
  index(o) { this.idx = o; this.done('index'); },
  movie(id, o) { this.movies.set(id, o); this.done('m:' + id); },
  blob(id, b64) { this.blobs.set(id, b64); this.done('b:' + id); },
  texts: {},              // lang -> {members, lingo, files, lists} (game/text/<lang>.js, made by tp_build_text.py)
  imageLists: {},         // lang -> Set of "FILE:lib:member" with a redrawn picture in game/img/<lang>/
  text(lang, o) { this.texts[lang] = o; this.done('t:' + lang); },
  images(lang, list) { this.imageLists[lang] = new Set(list); this.done('i:' + lang); },
  imgData: {},            // release build: dir -> {FILE_lib_member: data URL}
  imgPack(dir, o) { Object.assign(this.imgData[dir] || (this.imgData[dir] = {}), o); },
  pictData: null,         // release build: PICT name -> data URL
  pict(o) { this.pictData = o; this.done('p'); },
  done(key) { const w = this.waiters.get(key); if (w) { this.waiters.delete(key); w(); } },
};

const Data = (() => {
  let root = 'game/';
  const loading = new Map();
  const files = new Map();      // NAME -> Promise<GameFile>

  function load(key, src) {
    if (loading.has(key)) return loading.get(key);
    const p = new Promise((resolve, reject) => {
      TRIP.waiters.set(key, resolve);
      const s = document.createElement('script');
      s.src = root + src + (key === 'index' ? '?t=' + Date.now() : TRIP.idx && TRIP.idx.build ? '?b=' + TRIP.idx.build : '');
      s.onload = () => { s.remove(); if (TRIP.waiters.get(key) === resolve) { TRIP.waiters.delete(key); reject(new Error('пустой файл ' + src)); } };
      s.onerror = () => { s.remove(); TRIP.waiters.delete(key); loading.delete(key); reject(new Error('не загрузился ' + root + src)); };
      document.head.appendChild(s);
    });
    loading.set(key, p);
    return p;
  }

  function fromBase64(b64) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64);
    const bin = atob(b64), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function inflate(bytes) {
    const ds = new DecompressionStream('deflate');
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function open(opts = {}) {
    if (opts.root) root = opts.root;
    if (!TRIP.idx) await load('index', 'index.js');
    return TRIP.idx;
  }

  function has(name) { return !!(TRIP.idx && TRIP.idx.files[name]); }

  // A file with its blob decoded: {name, j (JSON), bytes(ref) -> Uint8Array}
  function file(name) {
    name = name.toUpperCase();
    if (files.has(name)) return files.get(name);
    const p = (async () => {
      // the release build keeps the movie and its blob in one file (b/)
      await Promise.all(TRIP.idx && TRIP.idx.packed ? [load('b:' + name, 'b/' + name + '.js')]
        : [load('m:' + name, 'm/' + name + '.js'), load('b:' + name, 'b/' + name + '.js')]);
      const j = TRIP.movies.get(name);
      const blob = j.blob.size ? await inflate(fromBase64(TRIP.blobs.get(name))) : new Uint8Array(0);
      TRIP.blobs.delete(name);
      return new GameFile(name, j, blob);
    })();
    files.set(name, p);
    p.catch(() => files.delete(name));
    return p;
  }

  // translation of one language (missing files are fine: the game stays Japanese where nothing is translated)
  async function lang(l) {
    if (!TRIP.imageLists.all) await load('i:all', 'img/all/index.js').catch(() => {});
    if (!l || l === 'ja') return;
    await Promise.all([load('t:' + l, 'text/' + l + '.js').catch(() => {}), load('i:' + l, 'img/' + l + '/index.js').catch(() => {})]);
  }

  return { open, file, has, load, lang };
})();

// One converted file. Members keep their JSON; scripts are prepared for the VM once.
class GameFile {
  constructor(name, j, blob) {
    this.name = name;
    this.j = j;
    this.blob = blob;
    j.castLibs.forEach((lib, i) => prepareScripts(lib, name, i + 1));
  }
  bytes(ref) { return ref && ref[1] ? this.blob.subarray(ref[0], ref[0] + ref[1]) : new Uint8Array(0); }
}

// ops arrive as [op, arg, size, extra]; positions are rebuilt here, extra = resolved name or literal
function prepareScripts(lib, fileName, libNum) {
  for (const s of lib.scripts) {
    s.byMember = s.member;
    for (const h of s.handlers) {
      const ops = [], byPos = new Map();
      let pos = 0;
      for (const o of h.ops) {
        byPos.set(pos, ops.length);
        let arg = o[1];
        if (o[0] === 'pushint8' && o[2] === 2 && arg >= 128) arg -= 256;      // one-byte pushint8 is signed
        const ins = { pos, op: o[0], arg, size: o[2], x: o[3] };
        // key of a string literal for the translations: FILE:lib:s<script>#<literal index>
        if (o[0] === 'pushcons' && typeof o[3] === 'string' && /[\u3040-\u9fff]/.test(o[3])) ins.lk = fileName + ':' + libNum + ':s' + s.number + '#' + (arg >> 3);
        ops.push(ins);
        pos += o[2];
      }
      h.ops = ops;
      h.byPos = byPos;
      h.lname = h.name.toLowerCase();
    }
    s.handlerMap = new Map();
    for (const h of s.handlers) if (!s.handlerMap.has(h.lname)) s.handlerMap.set(h.lname, h);
  }
}
