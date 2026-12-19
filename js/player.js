// TRIPITAKA player: one Player per stage / window (MIAW). It loads a converted movie with its cast libraries,
// plays the D6 score (tempo, transitions, sounds, sprites with behaviours), draws to a canvas and passes mouse
// and keyboard events to Lingo. All players share one VM (globals, call stack) and one sound mixer.
'use strict';

const STAGE_W = 640, STAGE_H = 480;

function movieFileName(name) {
  // "D:\DATA\OPEN_W", "Macintosh HD:TRIPITAKA:DATA:OPEN_M", "SHOKO.DIR" -> "OPEN_W.DXR", "SHOKO_W.DXR"
  let n = lstr(name).replace(/^.*[\\/:]/, '').toUpperCase();
  n = n.replace(/\.(DIR|DXR|DCR)$/, '');
  if (n === 'CHOAN_W' || n === 'CHOAN') n = 'CHOAN4_W';      // original bug: CDKAN DOUKAN-2 jumps to "CHOAN"
  if (Data.has(n)) return n;
  if (Data.has(n + '_W.DXR')) return n + '_W.DXR';
  if (Data.has(n + '.DXR')) return n + '.DXR';
  if (n.endsWith('_M') && Data.has(n.slice(0, -2) + '_W.DXR')) return n.slice(0, -2) + '_W.DXR';
  return n + '.DXR';
}

// Shared state of all players: VM, sound, mouse, the window list, cast files (one copy each)
const World = {
  vm: null,
  stage: null,
  windows: [],         // Win objects (MIAW), front last
  audio: null,
  master: null,
  volume: 0.7,
  muted: false,
  castFiles: new Map(),   // FILE.CXT -> GameFile (members are shared by every movie that uses the cast)
  memberState: new Map(),  // 'FILE:num' -> runtime changes of a member (text, name, fileName)
  timerStart: performance.now(),
  startTime: performance.now(),
  debugEl: null,
  cursorEl: null,
};

class CastLib {
  constructor(number, j, file, ownerName) {
    this.number = number;
    this.name = j.name;
    this.lname = (j.name || '').toLowerCase().replace(/\.(cst|cxt)$/, '');
    this.j = j;
    this.file = file;      // GameFile holding the members' bytes
    this.key = (j.file || ownerName + '#' + number);
    this.ownerName = ownerName;
    this.members = j.members;
    this.scripts = j.scripts;
    this.byMember = new Map();
    for (const s of this.scripts) { this.byMember.set(s.member, s); s.lib = this; s.where = this.key + ':' + s.member; }
    this.nameIndex = null;
  }
  member(num) { return this.members[String(num)] || null; }
  trKey(num) { return (this.j.file ? this.j.file + ':1' : this.ownerName + ':' + this.number) + ':' + num; }
  find(name) {
    if (!this.nameIndex) {
      this.nameIndex = new Map();
      for (const [k, m] of Object.entries(this.members)) {
        const ln = (this.state(+k).name ?? m.name ?? '').toLowerCase();
        if (ln && !this.nameIndex.has(ln)) this.nameIndex.set(ln, +k);
      }
    }
    return this.nameIndex.get(lstr(name).toLowerCase()) || 0;
  }
  state(num) {
    const k = this.key + ':' + num;
    let s = World.memberState.get(k);
    if (!s) { s = {}; World.memberState.set(k, s); }
    return s;
  }
}

// One frame of the score with every channel resolved (built from the delta encoding once, cached)
function expandScore(score) {
  if (!score) return [];
  const keys = score.keys, out = [];
  let main = null, sprites = new Map();
  for (const e of score.frames) {
    if (e) {
      if (e.m) main = e.m;
      if (e.x) { sprites = new Map(sprites); for (const ch of e.x) sprites.delete(ch); }
      if (e.s) {
        sprites = new Map(sprites);
        for (const row of e.s) {
          const sp = {};
          keys.forEach((k, i) => { sp[k] = row[i]; });
          sprites.set(sp.ch, sp);
        }
      }
    }
    out.push({ main, sprites });
  }
  return out;
}

class Movie {
  constructor(name, file, libs) {
    this.name = name;
    this.file = file;
    this.j = file.j;
    this.libs = libs;
    this.frames = expandScore(file.j.score);
    this.labels = (file.j.labels || []).slice().sort((a, b) => a[0] - b[0]);
    this.labelMap = new Map();
    for (const [f, n] of this.labels) if (!this.labelMap.has(n.toLowerCase())) this.labelMap.set(n.toLowerCase(), f);
    this.stage = file.j.stage;
    this.frameRate = file.j.frameRate || 15;
    this.movieScripts = [];
    for (const lib of libs) for (const s of lib.scripts) {
      const m = lib.member(s.member);
      s.memberName = m ? m.name : '';
      s.kind = m && m.scriptType === 3 ? 'movie' : m && m.scriptType === 7 ? 'parent' : 'score';
      if (s.kind === 'movie') this.movieScripts.push(s);
    }
  }
  lib(ref) {
    if (ref === undefined || ref === null || ref === 0) return null;
    if (typeof ref === 'number') return this.libs[ref - 1] || null;
    const n = lstr(ref).toLowerCase().replace(/\.(cst|cxt)$/, '');
    return this.libs.find((l) => l.lname === n) || null;
  }
  get frameCount() { return this.frames.length; }
}

async function loadMovie(name) {
  const fname = movieFileName(name);
  const file = await Data.file(fname);
  const libs = [];
  for (let i = 0; i < file.j.castLibs.length; i++) {
    const lj = file.j.castLibs[i];
    if (lj.file) {
      let cf = World.castFiles.get(lj.file);
      if (!cf) { cf = await Data.file(lj.file); World.castFiles.set(lj.file, cf); }
      const cj = Object.assign({}, cf.j.castLibs[0], { name: lj.name, file: lj.file });
      if (!cf.libCache) cf.libCache = cj;
      const lib = new CastLib(i + 1, cf.libCache === cj ? cj : Object.assign(cj, { members: cf.libCache.members, scripts: cf.libCache.scripts }), cf, fname);
      libs.push(lib);
    } else libs.push(new CastLib(i + 1, lj, file, fname));
  }
  return new Movie(fname, file, libs);
}

class Player {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx2d = canvas.getContext('2d');
    this.opts = opts;
    this.win = opts.win || null;            // Win object when this player runs a window
    this.isStage = !this.win;
    this.movie = null;
    this.frame = 1;
    this.sprites = new Map();               // channel -> live sprite state
    this.puppets = new Set();
    this.instances = new Map();             // channel -> [Instance] behaviours of the current span
    this.frameBehaviors = [];
    this.spanKey = new Map();
    this.nextFrame = null;                  // pending go
    this.paused = false;
    this.itemDelimiter = ',';
    this.needRender = true;
    this.mouse = { x: 0, y: 0, down: false, clickX: 0, clickY: 0, clickOn: 0 };
    this.key = ''; this.keyCode = 0;
    this.imageCache = new Map();
    this.lastTick = 0;
    this.tempo = 15;
    this.waitClick = false;
    this.waitUntil = 0;
    this.overrides = World.overrides;
    this.buttonStyle = 0;
    this.running = false;
    this.cursor = null;
    this.trans = null;
  }

  debug(msg) { if (this.opts.debug) this.opts.debug(msg); else console.log(msg); }
  get vm() { return World.vm; }

  // ---------------- movies ----------------
  async open(name, frame = 1) {
    const mv = await loadMovie(name);
    await this.switchMovie(mv, frame);
  }

  async switchMovie(mv, frame) {
    const vm = this.vm;
    if (this.movie) { this.sendSpriteEnd(); this.callMovie('stopMovie'); await this.drain(); }
    this.movie = mv;
    this.skipping = null;
    this.waitClick = false; this.waitUntil = 0; this.waitSound = 0;
    this.sprites.clear(); this.puppets.clear(); this.instances.clear(); this.spanKey.clear(); this.frameBehaviors = [];
    this.frameKey = null;      // ui hook (fix): else a first frame with the same frame script as the old one got no frame script at all
    this.imageCache.clear();
    this.tempo = mv.frameRate || 15;
    this.frame = typeof frame === 'number' ? frame : this.frameNumber(frame) || 1;
    this.loadFrameSprites(true);
    this.callMovie('prepareMovie'); await this.drain();
    this.enterFrame(true);
    this.callMovie('startMovie'); await this.drain();
    this.needRender = true;
    vm.yieldRequested = true;
  }

  // run the VM until it is idle (between movie switches)
  async drain() {
    const vm = this.vm;
    for (let i = 0; i < 500 && vm.calls.length; i++) {
      vm.run();
      if (vm.calls.length) await new Promise((r) => setTimeout(r, 0));
    }
  }

  frameNumber(target) {
    if (typeof target === 'number') return Math.max(1, Math.min(target, this.movie.frameCount || 1));
    if (target instanceof Sym) {
      const n = target.name.toLowerCase();
      if (n === 'loop' && this.frame < 3 && /^IMAGE(_W)?\.DXR$/i.test(this.movie.name) && Lang.current==='zh')
        return this.movie.labelMap.get('image') || 3;
      if (n === 'loop') return this.markerFrame(0);
      if (n === 'next') return this.markerFrame(1);
      if (n === 'previous') return this.markerFrame(-1);
    }
    const s = lstr(target);
    if (/^\d+$/.test(s)) return +s;
    const f = this.movie.labelMap.get(s.toLowerCase());
    if (f === undefined) { this.vm.warn('нет метки ' + s + ' в ' + this.movie.name); return 0; }
    return f;
  }
  markerFrame(k) {
    const frames = [...new Set(this.movie.labels.map((l) => l[0]))].sort((a, b) => a - b), cur = this.frame;
    const before = frames.filter((f) => f <= cur);
    if (!k) return before.length ? before[before.length - 1] : 1;
    if (k > 0) return frames.filter((f) => f > cur)[k - 1] || cur;
    return before[before.length - 1 + k] || 1;
  }

  // go frame / movie: takes effect after the running handler
  goTo(frame, movie) {
    this.nextFrame = { frame, movie };
    this.waitClick = false; this.waitUntil = 0; this.waitSound = 0;
  }

  // ---------------- score ----------------
  scoreFrame(n) { return this.movie.frames[(n || this.frame) - 1] || { main: null, sprites: new Map() }; }

  // copy score sprites into the live sprite table (puppets keep what Lingo set)
  loadFrameSprites(first) {
    const fr = this.scoreFrame();
    const seen = new Set();
    for (const [ch, s] of fr.sprites) {
      seen.add(ch);
      if (this.puppets.has(ch) && this.sprites.has(ch)) continue;
      const old = this.sprites.get(ch);
      const sp = Object.assign({}, s, { visible: old ? old.visible : true, fromScore: true });
      if (old && old.visible !== undefined) sp.visible = old.visible;
      if (old && old.cursor) sp.cursor = old.cursor;     // ui hook: the cursor of a sprite belongs to its channel and stays across frames (setfwdcursor... before a waiting frame)
      sp.lib = s.member[0]; sp.num = s.member[1];
      this.sprites.set(ch, sp);
    }
    for (const ch of [...this.sprites.keys()]) if (!seen.has(ch) && !this.puppets.has(ch)) this.sprites.delete(ch);
    this.updateBehaviors(fr);
  }

  // behaviours: one instance list per sprite span (a span = same behaviour list on consecutive frames)
  updateBehaviors(fr) {
    const ended = [], begun = [];
    for (const [ch, s] of fr.sprites) {
      const key = JSON.stringify(s.behaviors || []) + '|' + (s.listIdx || 0);
      if (this.spanKey.get(ch) === key) continue;
      if (this.spanKey.has(ch)) ended.push(ch);
      this.spanKey.set(ch, key);
      this.instances.set(ch, this.makeBehaviors(s.behaviors || [], ch));
      begun.push(ch);
    }
    for (const ch of [...this.spanKey.keys()]) if (!fr.sprites.has(ch)) { ended.push(ch); this.spanKey.delete(ch); }
    const m = fr.main;
    const fkey = m ? JSON.stringify(m.b || []) + '|' + m.script.join(',') : '';
    if (fkey !== this.frameKey) {
      this.frameKey = fkey;
      this.frameBehaviors = m ? this.makeBehaviors(m.b && m.b.length ? m.b : (m.script[1] ? [[m.script[0], m.script[1], '']] : []), 0) : [];
      for (const inst of this.frameBehaviors) this.sendTo(inst, 'beginSprite', []);
    }
    for (const ch of ended) { for (const inst of this.oldInstances || []) void inst; }
    for (const ch of begun) for (const inst of this.instances.get(ch) || []) this.sendTo(inst, 'beginSprite', []);
  }

  makeBehaviors(list, ch) {
    const out = [];
    for (const [lib, num, params] of list) {
      const s = this.scriptOf(lib, num);
      if (!s) continue;
      const inst = new Instance(s, this.vm);
      inst.props.set('spritenum', ch);
      if (params) {
        const v = parseLingoValue(params);
        if (v instanceof PropList) v.keys.forEach((k, i) => inst.props.set(lstr(k).toLowerCase(), v.vals[i]));
      }
      out.push(inst);
    }
    return out;
  }

  scriptOf(lib, num) {
    const l = this.movie.lib(lib);
    return l ? l.byMember.get(num) || null : null;
  }

  sendSpriteEnd() {
    for (const [, list] of this.instances) for (const inst of list) this.sendTo(inst, 'endSprite', []);
    for (const inst of this.frameBehaviors) this.sendTo(inst, 'endSprite', []);
  }

  // ---------------- events ----------------
  sendTo(inst, ev, args) {
    const hit = inst.handler(ev.toLowerCase());
    if (!hit) return false;
    this.vm.invoke(null, hit.obj.script, hit.h, [inst, ...args], true, hit.obj, this);
    return true;
  }
  findMovieHandler(name) {
    for (const s of this.movie.movieScripts) {
      const h = s.handlerMap.get(name);
      if (h) return { script: s, handler: h };
    }
    return null;
  }
  callMovie(ev, args = []) {
    const h = this.findMovieHandler(ev.toLowerCase());
    if (h) { this.vm.invoke(null, h.script, h.handler, args, true, null, this); return true; }
    return false;
  }
  // frame events: frame behaviours (script channel), then movie scripts
  frameEvent(ev) {
    let handled = false;
    for (const [ch, list] of this.instances) for (const inst of list) if (inst.script.handlerMap.has(ev.toLowerCase())) { this.sendTo(inst, ev, []); }
    for (const inst of this.frameBehaviors) if (this.sendTo(inst, ev, [])) handled = true;
    if (!handled) this.callMovie(ev);
  }
  // mouse / key events: sprite behaviours, member script, frame script, movie script
  spriteEvent(ch, ev, args = []) {
    const lev = ev.toLowerCase();
    let handled = false;
    if (ch) {
      for (const inst of this.instances.get(ch) || []) if (this.sendTo(inst, ev, args)) handled = true;
      if (!handled) {
        const sp = this.sprites.get(ch);
        const m = sp && this.memberJ(sp.lib, sp.num);
        if (m && m.scriptId !== undefined) {
          const lib = this.movie.lib(sp.lib);
          const s = lib && lib.scripts.find((x) => x.number === m.scriptId);
          const h = s && s.handlerMap.get(lev);
          if (h) { this.vm.invoke(null, s, h, args, true, null, this); handled = true; }
        }
      }
    }
    if (!handled) for (const inst of this.frameBehaviors) if (this.sendTo(inst, ev, args)) handled = true;
    if (!handled) handled = this.callMovie(ev, args);
    return handled;
  }

  // ---------------- frame cycle ----------------
  enterFrame(first) {
    this.filmTick = (this.filmTick || 0) + 1;
    const fr = this.scoreFrame();
    const m = fr.main;
    if (!first) this.loadFrameSprites();
    if (m) {
      if (m.tempo) this.applyTempo(m.tempo, m.cue);
      if (m.trans && m.trans[1] && !first) this.startTransition(m.trans);
      this.scoreSound(1, m.sound1); this.scoreSound(2, m.sound2);
    }
    this.frameEvent('prepareFrame');
    this.needRender = true;
    this.frameEvent('enterFrame');
  }

  // D6 tempo channel: 1..120 fps; 255/254 wait for sound 1/2; 248 wait for a click; 247 wait <cue> seconds;
  // 246 = <cue> frames per second; other values wait for a digital video channel (none in this game)
  applyTempo(t, cue) {
    if (t > 0 && t <= 120) { this.tempo = t; return; }
    if (t === 255 || t === 254) { this.waitSound = 256 - t; return; }
    if (t === 248) { this.waitClick = true; return; }
    if (t === 247) { this.waitUntil = performance.now() + (cue || 0) * 1000 / (World.fast || 1); return; }
    if (t === 246) { if (cue > 0) this.tempo = cue; return; }
  }

  scoreSound(ch, mem) {
    const key = mem ? mem[0] + ':' + mem[1] : '';
    const st = (this.scoreSounds = this.scoreSounds || {});
    if (st[ch] === key) return;
    st[ch] = key;
    if (!this.isStage) return;
    if (mem && mem[1]) Sound.playMember(this, ch, mem[0], mem[1]);
    else if (Sound.fromScore(ch)) Sound.stop(ch);
  }

  // one tick of the player; called from the animation loop
  tick(now) {
    const vm = this.vm;
    if (!this.movie || this.loading) return;
    if (this.nextFrame) { this.doGo(); return; }
    if (vm.calls.length) return;
    // idle every tick
    if (now - (this.lastIdle || 0) > 16) { this.lastIdle = now; this.frameEvent('idle'); }
    if (this.skipping) this.skipStep();
    const sr = this.scrollRepeat;
    if (sr && !this.mouse.down) this.scrollRepeat = null;
    else if (sr && now > sr.at) { this.scrollBarClick(sr.x, sr.y); if (this.scrollRepeat) this.scrollRepeat.at = now + 70; }
    if (this.isStage) this.autoPlay(now);
    const due = this.skipping || now - this.lastTick >= 1000 / Math.max(1, this.tempo * (World.fast || 1));
    if (!due || this.paused) return;
    if (this.waitClick || (this.waitUntil && now < this.waitUntil) || (this.waitSound && Sound.waiting(this.waitSound))) return;
    this.waitUntil = 0; this.waitSound = 0;
    this.lastTick = now;
    this.frameEvent('exitFrame');
    this.afterExit = true;
  }

  // after exitFrame handlers ran: go to the next (or requested) frame
  advance() {
    if (!this.afterExit) return;
    this.afterExit = false;
    if (this.nextFrame) { this.doGo(); return; }
    if (this.paused) return;
    const n = this.frame + 1;
    if (n > this.movie.frameCount) { this.frame = this.movie.frameCount; return; }   // end of score: stay
    this.frame = n;
    this.enterFrame(false);
  }

  doGo() {
    const g = this.nextFrame; this.nextFrame = null;
    this.afterExit = false;
    if (g.movie !== undefined && g.movie !== null && movieFileName(g.movie) !== this.movie.name) {
      this.loading = true;
      const fnum = g.frame;
      loadMovie(g.movie).then((mv) => {
        const f = fnum === undefined || fnum === null ? 1 : fnum;
        return this.switchMovie(mv, typeof f === 'number' ? f : 1).then(() => {
          if (typeof f !== 'number') { const k = this.frameNumber(f); if (k && k !== this.frame) { this.frame = k; this.enterFrame(false); } }
        });
      }).catch((e) => this.debug('Не загрузился фильм ' + lstr(g.movie) + ': ' + e.message)).finally(() => { this.loading = false; });
      return;
    }
    const k = this.frameNumber(g.frame);
    if (!k) {
      const miss = MISSING_LABELS[this.movie.name + ':' + lstr(g.frame).toLowerCase()];
      if (miss) { this.nextFrame = { frame: miss[1], movie: miss[0] }; this.doGo(); }
      return;
    }
    const same = k === this.frame;
    this.frame = k;
    this.enterFrame(same && false);
  }

  // ---------------- auto-continue of dialogues ----------------
  // After a line the scenes often stop and wait until the player clicks the speaker again. When the voice has
  // ended, the scene has stood still for a moment after a subtitle, and exactly one person or thing (not an exit,
  // not the menu) can be clicked, it is clicked for the player. Each target only once, so no talk repeats in a loop.
  autoPlay(now) {
    const a = this._auto || (this._auto = { frame: -1, since: now, soundAt: now, subAt: 0, done: new Set(), up: null, movie: '' });
    if (a.movie !== this.movie.name) { a.movie = this.movie.name; a.done.clear(); }
    if (a.up) { if (now >= a.up.at) { this.mouseUp(a.up.x, a.up.y); a.up = null; } return; }
    // standing still = no new frames, only a loop of frames shown in the last 3 s (idle animation, go loop)
    const seen = a.seen || (a.seen = new Map());
    const t0 = seen.get(this.frame);
    if (t0 === undefined || now - t0 > 3000) { if (t0 === undefined || now - t0 > 3000) a.since = now; a.lo = this.frame; }
    seen.set(this.frame, now);
    if (seen.size > 400) for (const [f, t] of seen) if (now - t > 3000) seen.delete(f);
    if (Sound.busy(1) || Sound.busy(2)) a.soundAt = now;
    if (this.subtitleKey()) a.subAt = now;
    if (!World.autoPlay || this.skipping || this.mouse.down || this.paused) return;
    if (this.waitUntil > now || this.waitSound || this.waitClick) return;      // the score itself is still waiting
    if (World.windows.some((w) => w.isOpen && w.visible)) return;
    if (now - a.since < 1600 || now - a.soundAt < 1200) return;
    if (!a.subAt || a.since - a.subAt > 6000) return;           // only right after a spoken line
    if (World.vm.globals.get('qmode')) return;
    const cands = [];
    for (const [ch, sp] of this.sprites) {
      if (ch >= 35 || !sp.num || sp.visible === false || !this.spriteHasScript(ch, sp)) continue;
      if (sp.cursor && !(typeof sp.cursor === 'number' && sp.cursor <= 0)) continue;   // exits have arrow cursors
      if (!this.leadsOn(ch, sp)) continue;
      cands.push(ch);
    }
    if (cands.length !== 1) return;
    const ch = cands[0], key = a.lo + ':' + ch;
    if (a.done.has(key)) return;
    a.done.add(key);
    const r = this.spriteRect(this.sprites.get(ch));
    for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.35], [0.5, 0.65], [0.35, 0.5], [0.65, 0.5]]) {
      const x = r.l + r.w * fx, y = r.t + r.h * fy;
      if (this.spriteAt(x, y) === ch) { this.mouseDown(x, y); a.up = { x, y, at: now + 120 }; return; }
    }
  }
  // does a click on this sprite move the scene on (its mouse handler goes somewhere)?
  leadsOn(ch, sp) {
    const hs = [];
    for (const inst of this.instances.get(ch) || []) for (const n of ['mouseup', 'mousedown']) { const h = inst.script.handlerMap.get(n); if (h) hs.push(h); }
    const m = this.memberJ(sp.lib, sp.num);
    if (m && m.scriptId !== undefined) {
      const lib = this.movie.lib(sp.lib);
      const s = lib && lib.scripts.find((x) => x.number === m.scriptId);
      for (const n of ['mouseup', 'mousedown']) { const h = s && s.handlerMap.get(n); if (h) hs.push(h); }
    }
    return hs.some((h) => h.ops.some((o) => o.op === 'extcall' && /^(go|play|jumpmovie)$/i.test(o.x || '')));
  }

  // ---------------- skipping ----------------
  // skip the current line / wait of a scene: voice stops, score waits end, timed waits of the scripts end
  // fast-forwards: frames run without waiting until the subtitle (channel 48) changes, or the scene stops on a
  // frame (go loop: it waits for the player), or 600 frames
  skipLine() {
    Sound.stop(1); Sound.stop(2);
    this.waitUntil = 0; this.waitSound = 0; this.waitClick = false; this.lastTick = 0;
    World.tickBoost = (World.tickBoost || 0) + 60 * 30;
    this.skipping = { sub: this.subtitleKey(), n: 0, same: 0, last: this.frame };
  }
  subtitleKey() { const s = this.sprites.get(48); return s && s.num && s.visible !== false ? s.lib + ':' + s.num : ''; }
  skipStep() {
    const k = this.skipping;
    if (!k) return;
    k.n++;
    if (this.frame === k.last) k.same++; else { k.same = 0; k.last = this.frame; }
    const sub = this.subtitleKey();
    if ((sub && sub !== k.sub) || k.same > 6 || k.n > 600 || this.waitClick) { this.skipping = null; return; }
    if (!sub && k.sub) k.sub = '';
    // keep the waits of the score and the scripts from holding the frames
    Sound.stop(1); Sound.stop(2);
    this.waitUntil = 0; this.waitSound = 0; this.lastTick = 0;
    World.tickBoost = (World.tickBoost || 0) + 60 * 30;
  }
  // the opening (logo and the four text screens) goes straight to the first scene
  skipOpening() {
    if (!this.movie || this.movie.name !== 'OPEN_W.DXR' || this.frame < 9) return false;
    Sound.stop(1); Sound.stop(2);
    this.waitUntil = 0; this.waitSound = 0;
    this.goTo('1F', 'SHOKO');
    return true;
  }

  // ---------------- drawing ----------------
  memberJ(lib, num) {
    const l = this.movie.lib(lib);
    return l ? l.member(num) : null;
  }
  libOf(lib) { return this.movie.lib(lib); }

  palette(id) { return builtinPalette(id === undefined ? -1 : id); }

  render() {
    const c = this.ctx2d;
    const mv = this.movie;
    if (!mv) return;
    const pal = this.palette(-1);
    const sc = mv.j.stageColor;
    const bgi = sc !== undefined ? sc & 0xff : 0;
    const bg = pal[bgi] || [255, 255, 255];
    const S = World.renderScale || 1;
    const lw = this.win ? this.win.rect.w : STAGE_W, lh = this.win ? this.win.rect.h : STAGE_H;
    if (this.canvas.width !== Math.round(lw * S) || this.canvas.height !== Math.round(lh * S)) {
      this.canvas.width = Math.round(lw * S); this.canvas.height = Math.round(lh * S);
    }
    c.save();
    c.setTransform(S, 0, 0, S, 0, 0);
    // pictures: 'sharp' keeps the original pixels, 'smooth' blends them (and the dithering of 8-bit pictures)
    c.imageSmoothingEnabled = World.picture !== 'sharp';
    c.imageSmoothingQuality = 'high';
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = 'rgb(' + bg + ')';
    c.fillRect(0, 0, lw, lh);
    const chans = [...this.sprites.keys()].sort((a, b) => a - b);
    for (const ch of chans) {
      const sp = this.sprites.get(ch);
      if (!sp || sp.visible === false || !sp.num) continue;
      try { this.drawSprite(c, sp, pal); } catch (e) { this.vm.warn('рисование ' + ch + ': ' + e.message); }
    }
    c.restore();
    if (this.trans) this.drawTransition();
    this.needRender = false;
    if (World.cursorEl && (!World.cursorPlayer || World.cursorPlayer === this)) this.updateCursor();
    this.autoFocusField();
  }

  spriteRect(sp) {
    const m = this.memberJ(sp.lib, sp.num);
    if (!m) return null;
    if (m.type === 'filmloop') { const q = filmRect(m); const w = q.r - q.l, h = q.b - q.t; return { l: sp.locH - w / 2, t: sp.locV - h / 2, w, h }; }
    let w = sp.width, h = sp.height, rx = 0, ry = 0;
    if (m.type === 'bitmap') {
      if (!sp.stretch) { w = m.width; h = m.height; }
      rx = m.regX * (w / (m.width || 1)); ry = m.regY * (h / (m.height || 1));
    } else if (m.type === 'text' && m.img && !sp.stretch) {
      return { l: sp.locH, t: sp.locV, w: sp.width || m.img.w, h: sp.height || m.img.h };
    }
    const base = { l: sp.locH - rx, t: sp.locV - ry, w, h };
    // "adjust to fit" fields are as tall as their text (clicks on the lower lines must reach them)
    if (m.type === 'field' && m.field && m.field.textType === 0) base.h = this.fieldMetrics(sp, m, base).text.h;
    return base;
  }

  drawSprite(c, sp, pal) {
    const m = this.memberJ(sp.lib, sp.num);
    if (!m) return;
    const r = this.spriteRect(sp);
    if (!r) return;
    c.globalAlpha = sp.blend !== undefined && sp.blend < 100 && sp.ink === 32 ? sp.blend / 100 : 1;
    if (m.type === 'bitmap') {
      const st = this.libOf(sp.lib).state(sp.num);
      if (st.fileName) {
        const im = World.pict(st.fileName, () => { this.needRender = true; });
        if (im) { const w = im.naturalWidth, h = im.naturalHeight; c.drawImage(Lang.current==='zh' && TRIP.zhPict ? TRIP.zhPict(im,FileIOX.norm(st.fileName)) : im, Math.round(sp.locH - w / 2), Math.round(sp.locV - h / 2), w, h); }
        return;
      }
      const img = this.bitmapImage(sp, m, pal);
      if (img) c.drawImage(img, Math.round(r.l), Math.round(r.t), r.w, r.h);
    } else if (m.type === 'shape') {
      const col = pal[sp.fore] || [0, 0, 0];
      if (sp.ink === 36 && sp.fore === sp.back) return;
      c.fillStyle = 'rgb(' + col + ')';
      if (m.shape && m.shape.filled) c.fillRect(r.l, r.t, r.w, r.h);
      else {
        // outline width = sprite thickness (low 4 bits) - 1: thickness 1 is an invisible click zone
        const lw = ((sp.thickness || 0) & 15) - 1;
        if (lw <= 0) return;
        c.strokeStyle = c.fillStyle; c.lineWidth = lw; c.strokeRect(r.l + lw / 2, r.t + lw / 2, r.w - lw, r.h - lw);
      }
    } else if (m.type === 'text') {
      const img = this.textImage(sp, m, pal);
      if (img) c.drawImage(img, Math.round(r.l), Math.round(r.t), img.lw || img.width, img.lh || img.height);
    } else if (m.type === 'field' || m.type === 'button') {
      this.drawField(c, sp, m, r, pal);
    } else if (m.type === 'filmloop' && m.film) {
      // film loop: its own little score, one frame per frame of the movie; sprites of member castLib -1 are in
      // the film loop's own cast; the loop's rectangle is centred on the sprite
      if (!m._frames) m._frames = expandScore(m.film);
      const frs = m._frames; if (!frs.length) return;
      const fr = frs[(this.filmTick || 0) % frs.length];
      const q = filmRect(m);
      const dx = sp.locH - (q.l + q.r) / 2, dy = sp.locV - (q.t + q.b) / 2;
      const chans = [...fr.sprites.keys()].sort((x, y) => x - y);
      for (const ch of chans) {
        const s2 = fr.sprites.get(ch);
        const lib = s2.member[0] === -1 || s2.member[0] === 0 ? sp.lib : s2.member[0];
        const sub = Object.assign({}, s2, { lib, num: s2.member[1], locH: s2.locH + dx, locV: s2.locV + dy, visible: true });
        this.drawSprite(c, sub, pal);
      }
    }
  }

  bitmapImage(sp, m, pal) {
    const lib = this.libOf(sp.lib);
    const ink = sp.ink || 0;
    const rep = Lang.image(lib, sp.num, () => { this.needRender = true; this.imageCache.clear(); });
    if (rep) {
      const rk = 'rep:' + lib.key + ':' + sp.num + ':' + ink + ':' + sp.back + ':' + Lang.current;
      let rc = this.imageCache.get(rk);
      if (!rc) { rc = inkReplacement(rep, ink, pal[sp.back] || [255, 255, 255]); this.imageCache.set(rk, rc); }
      return rc;
    }
    const key = Lang.current + ':' + lib.key + ':' + sp.num + ':' + ink + ':' + (ink === 36 || ink === 1 ? sp.back : '') + ':' + (m.depth === 1 ? sp.fore + ',' + sp.back : '') + ':' + (World.picture || 'smooth');
    let cv = this.imageCache.get(key);
    if (cv) return cv;
    if (!m.px) return null;
    const px = lib.file.bytes(m.px);
    const w = m.width, h = m.height, pitch = m.pitch;
    cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    const id = g.createImageData(w, h), d = id.data;
    const idx = new Uint8Array(w * h);
    if (m.depth === 8) { for (let y = 0; y < h; y++) idx.set(px.subarray(y * pitch, y * pitch + w), y * w); }
    else if (m.depth === 1) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) idx[y * w + x] = (px[y * pitch + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
    } else if (m.depth === 4 || m.depth === 2) {
      const per = 8 / m.depth, mask = (1 << m.depth) - 1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) idx[y * w + x] = (px[y * pitch + Math.floor(x / per)] >> ((per - 1 - x % per) * m.depth)) & mask;
    }
    const direct = m.depth === 16 || m.depth === 32;
    for (let i = 0; i < w * h; i++) {
      let col;
      if (direct) {
        const y = Math.floor(i / w), x = i % w;
        if (m.depth === 32) col = [px[y * pitch + w + x], px[y * pitch + 2 * w + x], px[y * pitch + 3 * w + x]];
        else { const v = px[y * pitch + 2 * x] << 8 | px[y * pitch + 2 * x + 1]; col = [(v >> 10 & 31) * 8.2, (v >> 5 & 31) * 8.2, (v & 31) * 8.2]; }
      } else if (m.depth === 1) col = idx[i] ? (pal[sp.fore] || [0, 0, 0]) : (pal[sp.back] || [255, 255, 255]);
      else col = pal[idx[i]] || [0, 0, 0];
      d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = 255;
    }
    // inks: 36 background transparent (the sprite's back colour), 8 matte (white around the picture), 1 transparent
    if (!direct) {
      if (ink === 36 || ink === 1) { const bgc = m.depth === 1 ? 0 : sp.back; for (let i = 0; i < w * h; i++) if (idx[i] === bgc || (m.depth !== 1 && bgc === 0 && idx[i] === 0)) d[i * 4 + 3] = 0; }
      else if (ink === 8 || ink === 9) matte(idx, d, w, h, m.depth === 1 ? 0 : 0);
    }
    // smooth picture: the dithering of the 8-bit pictures (maps, walls, skies) is blended away, edges stay
    if (World.picture !== 'sharp' && m.depth === 8 && w * h >= 20000 && w >= 100 && h >= 100) dedither(d, w, h);
    g.putImageData(id, 0, 0);
    if (Lang.current === 'zh' && TRIP.zhPaint) cv = TRIP.zhPaint(lib.trKey(sp.num), cv, d);
    this.imageCache.set(key, cv);
    return cv;
  }

  textImage(sp, m, pal) {
    const lib = this.libOf(sp.lib);
    const st = lib.state(sp.num);
    const tr = st.text === undefined ? Lang.translated(lib, sp.num) : null;
    const key = Lang.current + ':' + lib.key + ':' + sp.num + ':text:' + sp.fore + ':' + (st.text !== undefined ? st.text : '') + ':' + Lang.current + ':' + (World.renderScale || 1);
    let cv = this.imageCache.get(key);
    if (cv) return cv;
    if (tr && m.img) {
      const raw = lib.file.bytes(m.img.at);
      const orig = decodeRTE2(raw, m.img.w, m.img.h, m.img.bpp, textColor(m) || pal[sp.fore] || [0, 0, 0]);
      cv = renderTranslation(tr, orig, textColor(m) || pal[sp.fore] || [0, 0, 0]);
    } else if (st.text !== undefined || !m.img) {
      cv = renderTextBox(st.text !== undefined ? st.text : m.text || '', sp.width || (m.img && m.img.w) || 200, sp.height || (m.img && m.img.h) || 20, textColor(m) || pal[sp.fore] || [0, 0, 0]);
    } else {
      const raw = lib.file.bytes(m.img.at);
      cv = decodeRTE2(raw, m.img.w, m.img.h, m.img.bpp, textColor(m) || pal[sp.fore] || [0, 0, 0]);
    }
    this.imageCache.set(key, cv);
    return cv;
  }

  // field metrics: font size, line height, text area (scrolling fields keep 16 px on the right for the bar)
  fieldMetrics(sp, m, r) {
    const st = this.libOf(sp.lib).state(sp.num);
    const run = m.runs && m.runs[0];
    // D6 fields often store size 0 in the style run: take it from the line height (16 -> 12 px)
    const lineH = st.textHeight || (run && run.height) || 16;
    const size = st.textSize || (run && run.size) || Math.max(9, Math.round(lineH * 0.82));
    const type = m.field ? m.field.textType : 2;
    const scroll = type === 1;
    const M = { st, run, size, lineH, scroll, text: { l: r.l, t: r.t, w: r.w - (scroll ? 16 : 0), h: r.h } };
    // "adjust to fit" fields grow downwards with their text
    if (type === 0) {
      M.text.h = Math.max(r.h, this.fieldTextHeight(sp, m, M));
      // a translation is longer than the Japanese: down to the first sprite below the field (the buttons), the
      // font gets smaller until the text fits
      if (Lang.current !== 'ja') {
        const limit = this.spaceBelow(sp, r);
        while (r.t + M.text.h > limit && M.size > 10) {
          M.size -= 1; M.lineH = Math.max(M.size + 3, Math.round(M.size * 1.3));
          M.text.h = Math.max(r.h, this.fieldTextHeight(sp, m, M));
        }
      }
    }
    return M;
  }

  drawField(c, sp, m, r, pal) {
    const f = m.field || {};
    const M = this.fieldMetrics(sp, m, r);
    const st = M.st;
    if (sp.ink === 0 && f.bg) { c.fillStyle = 'rgb(' + f.bg + ')'; c.fillRect(r.l, r.t, r.w, r.h); }
    if (f.border) { c.strokeStyle = '#000'; c.lineWidth = f.border; c.strokeRect(r.l - f.border / 2, r.t - f.border / 2, r.w + f.border, r.h + f.border); }
    if (M.scroll) drawScrollBar(c, r, st.scrollTop || 0, this.fieldTextHeight(sp, m, M), M.text.h);
    if (Editor.isEditing(this, new MemberRef(sp.lib, sp.num))) return;
    const text = st.text !== undefined ? st.text : Lang.memberText(this.libOf(sp.lib), sp.num, m);
    c.save();
    c.beginPath(); c.rect(M.text.l, M.text.t, M.text.w, M.text.h); c.clip();
    const col = M.run ? M.run.color.map((v) => v >> 8 || v) : [0, 0, 0];
    c.fillStyle = 'rgb(' + (st.foreColor !== undefined ? pal[st.foreColor] : sp.fore && sp.fore !== 255 ? pal[sp.fore] : col) + ')';
    c.font = M.size + 'px ' + fieldFont();
    c.textBaseline = 'top';
    let y = M.text.t + 1 - (st.scrollTop || 0);
    const lines = wrapText(c, text, M.text.w);
    for (let i = 0; i < lines.length; i++) {
      if (st.hiliteLine === i + 1) { c.save(); c.fillStyle = '#000'; c.fillRect(M.text.l, y - 1, M.text.w, M.lineH); c.fillStyle = '#fff'; c.fillText(lines[i], M.text.l + 2, y); c.restore(); }
      else if (y + M.lineH >= M.text.t && y < M.text.t + M.text.h) c.fillText(lines[i], M.text.l + 2, y);
      y += M.lineH;
    }
    c.restore();
  }

  fieldTextHeight(sp, m, M) {
    const c = this.ctx2d;
    c.save(); c.font = M.size + 'px ' + fieldFont();
    const text = M.st.text !== undefined ? M.st.text : Lang.memberText(this.libOf(sp.lib), sp.num, m);
    const n = wrapText(c, text, M.text.w).length;
    c.restore();
    return n * M.lineH + 2;
  }

  // which line (of the text, not of the wrapping), char and word of a field lie under a point
  fieldHit(sp, m, x, y) {
    const r = this.spriteRect(sp);
    const M = this.fieldMetrics(sp, m, r);
    const text = M.st.text !== undefined ? M.st.text : Lang.memberText(this.libOf(sp.lib), sp.num, m);
    const c = this.ctx2d;
    c.save(); c.font = M.size + 'px ' + fieldFont();
    const rows = wrapIndexed(c, text, M.text.w);
    const i = Math.floor((y - M.text.t - 1 + (M.st.scrollTop || 0)) / M.lineH);
    if (i < 0 || i >= rows.length) { c.restore(); return null; }
    const row = rows[i];
    let k = 0, acc = M.text.l + 2;
    const chars = [...row.s];
    for (; k < chars.length; k++) { const w = c.measureText(chars[k]).width; if (x < acc + w) break; acc += w; }
    c.restore();
    const ci = row.start + Math.min(k, Math.max(0, chars.length - 1));
    const before = [...text].slice(0, ci + 1).join('');
    const word = before.split(/[ \t\r\n]+/).filter((w) => w).length || 1;
    return { line: row.para + 1, char: ci + 1, word };
  }

  // the top of the nearest visible sprite under a field (its buttons), or the bottom of the stage / window
  spaceBelow(fsp, r) {
    let lim = this.canvas.height - 4;
    for (const sp of this.sprites.values()) {
      if (sp === fsp || sp.visible === false || !sp.num) continue;
      const m = this.memberJ(sp.lib, sp.num);
      if (!m || m.type === 'field' || m.type === 'shape') continue;
      const q = m.type === 'bitmap' ? { l: sp.locH - m.regX, t: sp.locV - m.regY, w: m.width, h: m.height } : null;
      if (!q || q.w > 400) continue;
      if (q.t > r.t + 40 && q.l < r.l + r.w && q.l + q.w > r.l && q.t - 4 < lim) lim = q.t - 4;
    }
    return lim;
  }

  // y offset (from the top of the text) of the first drawn row of line n (0-based) of a field
  fieldLineTop(r, n) {
    for (const sp of this.sprites.values()) {
      if (sp.lib !== r.lib || sp.num !== r.num) continue;
      const m = this.memberJ(sp.lib, sp.num), M = this.fieldMetrics(sp, m, this.spriteRect(sp));
      const text = M.st.text !== undefined ? M.st.text : Lang.memberText(this.libOf(sp.lib), sp.num, m);
      const c = this.ctx2d; c.save(); c.font = M.size + 'px ' + fieldFont();
      const rows = wrapIndexed(c, text, M.text.w); c.restore();
      const i = rows.findIndex((row) => row.para >= n);
      return (i < 0 ? rows.length : i) * M.lineH;
    }
    return n * 16;
  }

  // full text height and visible height of a field shown by a sprite of this movie
  fieldSize(r) {
    for (const sp of this.sprites.values()) {
      if (sp.lib !== r.lib || sp.num !== r.num) continue;
      const m = this.memberJ(sp.lib, sp.num), rr = this.spriteRect(sp);
      const M = this.fieldMetrics(sp, m, rr);
      return { text: this.fieldTextHeight(sp, m, M), page: M.text.h, lineH: M.lineH };
    }
    return { text: 0, page: 0, lineH: 16 };
  }

  // a click on the scroll bar of a scrolling field: arrows scroll a line, the track a page
  // Director keeps the keyboard in the editable field of the screen (the dictionary's search word): typing goes
  // there without a click first. Not on touch screens (it would pop up the keyboard) and not over the page's own UI.
  autoFocusField() {
    const ed = Editor.active;
    if (ed && ed.P === this) {
      // the field left the screen (another mode of the window): the input goes with it
      const sp = this.sprites.get(ed.ch);
      if (!sp || sp.visible === false || sp.lib !== ed.ref.lib || sp.num !== ed.ref.num) Editor.blur();
    }
    if (Editor.active || this.loading || !this.movie) return;
    if (matchMedia && matchMedia('(pointer: coarse)').matches) return;
    const ae = document.activeElement;
    if (ae && ae !== document.body && ae.id !== 'fieldedit' && !(ae.closest && ae.closest('#wrap'))) return;
    if (window.UiMenu && UiMenu.modalOpen && UiMenu.modalOpen()) return;
    for (const [ch, sp] of this.sprites) {
      if (!sp.num || sp.visible === false) continue;
      const m = this.memberJ(sp.lib, sp.num);
      if (!m || m.type !== 'field') continue;
      if (!(this.libOf(sp.lib).state(sp.num).editable || (sp.colorcode & 0x40))) continue;
      Editor.focus(this, ch, new MemberRef(sp.lib, sp.num));
      this.editCh = ch;
      return;
    }
  }

  // mouse wheel over a scrolling field (the word lists of the dictionary): scrolls it like its arrows do
  wheel(x, y, dy, mode) {
    for (const ch of [...this.sprites.keys()].sort((a, b) => b - a)) {
      const sp = this.sprites.get(ch);
      if (!sp || sp.visible === false || !sp.num) continue;
      const m = this.memberJ(sp.lib, sp.num);
      if (!m || m.type !== 'field' || !m.field || m.field.textType !== 1) continue;
      const r = this.spriteRect(sp);
      if (x < r.l || x >= r.l + r.w || y < r.t || y >= r.t + r.h) continue;
      const M = this.fieldMetrics(sp, m, r);
      const max = Math.max(0, this.fieldTextHeight(sp, m, M) - M.text.h);
      const step = mode === 1 ? dy * M.lineH : mode === 2 ? dy * (M.text.h - M.lineH) : mode === 3 ? dy : dy * M.lineH / 33;   // 100 px = 3 lines; 3 = stage pixels (ui hook: finger drag)
      M.st.scrollTop = Math.max(0, Math.min(max, (M.st.scrollTop || 0) + step));
      this.needRender = true;
      return true;
    }
    return false;
  }

  scrollBarClick(x, y) {
    for (const ch of [...this.sprites.keys()].sort((a, b) => b - a)) {
      const sp = this.sprites.get(ch);
      if (!sp || sp.visible === false || !sp.num) continue;
      const m = this.memberJ(sp.lib, sp.num);
      if (!m || m.type !== 'field' || !m.field || m.field.textType !== 1) continue;
      const r = this.spriteRect(sp);
      if (x < r.l + r.w - 16 || x >= r.l + r.w || y < r.t || y >= r.t + r.h) continue;
      const M = this.fieldMetrics(sp, m, r);
      const max = Math.max(0, this.fieldTextHeight(sp, m, M) - M.text.h);
      let v = M.st.scrollTop || 0;
      // the thumb (drawn by drawScrollBar): dragged with the mouse
      const range = r.h - 48, pos = max > 0 ? Math.round(range * Math.min(1, v / max)) : 0;
      if (max > 0 && y >= r.t + 16 + pos && y < r.t + 32 + pos) {
        this.scrollDrag = { st: M.st, y0: y, top0: v, max, range };
        this.scrollRepeat = null;
        return true;
      }
      if (y < r.t + 16) v -= M.lineH; else if (y >= r.t + r.h - 16) v += M.lineH; else v += (y < r.t + 16 + pos ? -1 : 1) * (M.text.h - M.lineH);
      M.st.scrollTop = Math.max(0, Math.min(max, v));
      this.needRender = true;
      this.scrollRepeat = { x, y, at: performance.now() + 350 };
      return true;
    }
    return false;
  }

  // ---------------- transitions ----------------
  startTransition(trans) {
    const m = this.memberJ(trans[0], trans[1]);
    if (!m || !m.spec) return;
    const b = hexBytes(m.spec);
    const dur = (b[4] << 8 | b[5]) || 1000, type = b[2], chunk = b[3] || 4;
    const old = document.createElement('canvas'); old.width = this.canvas.width; old.height = this.canvas.height;
    old.getContext('2d').drawImage(this.canvas, 0, 0);
    old.lw = this.canvas.width / (World.renderScale || 1); old.lh = this.canvas.height / (World.renderScale || 1);
    this.trans = { old, type, chunk, start: performance.now(), dur: Math.min(dur, 4000) };
  }
  drawTransition() {
    const t = this.trans;
    const p = (performance.now() - t.start) / t.dur;
    if (p >= 1) { this.trans = null; return; }
    // dissolve-like: fade the old picture out
    const c = this.ctx2d;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1 - p; c.drawImage(t.old, 0, 0); c.restore();
    this.needRender = true;
  }

  // ---------------- hit testing ----------------
  spriteAt(x, y, needScript = true) {
    const chans = [...this.sprites.keys()].sort((a, b) => b - a);
    for (const ch of chans) {
      const sp = this.sprites.get(ch);
      if (!sp || sp.visible === false || !sp.num) continue;
      if (needScript && !this.spriteHasScript(ch, sp)) continue;
      if (this.hitSprite(sp, x, y)) return ch;
    }
    return 0;
  }
  spriteHasScript(ch, sp) {
    if ((this.instances.get(ch) || []).length) return true;
    const m = this.memberJ(sp.lib, sp.num);
    return !!(m && m.scriptId !== undefined);
  }
  hitSprite(sp, x, y) {
    const r = this.spriteRect(sp);
    if (!r || x < r.l || y < r.t || x >= r.l + r.w || y >= r.t + r.h) return false;
    const m = this.memberJ(sp.lib, sp.num);
    if (m && m.type === 'bitmap' && sp.ink === 8) {
      const img = this.bitmapImage(sp, m, this.palette(-1));
      if (img) {
        const px = Math.floor((x - r.l) * img.width / r.w), py = Math.floor((y - r.t) * img.height / r.h);
        const a = img.getContext('2d').getImageData(px, py, 1, 1).data[3];
        return a > 0;
      }
    }
    return true;
  }
  spritesIntersect(a, b) {
    const ra = this.spriteRect(this.sprites.get(toNum(a)) || {}), rb = this.spriteRect(this.sprites.get(toNum(b)) || {});
    if (!ra || !rb) return false;
    return ra.l < rb.l + rb.w && rb.l < ra.l + ra.w && ra.t < rb.t + rb.h && rb.t < ra.t + ra.h;
  }
  spriteWithin(a, b) {
    const ra = this.spriteRect(this.sprites.get(toNum(a)) || {}), rb = this.spriteRect(this.sprites.get(toNum(b)) || {});
    if (!ra || !rb) return false;
    return ra.l >= rb.l && ra.t >= rb.t && ra.l + ra.w <= rb.l + rb.w && ra.t + ra.h <= rb.t + rb.h;
  }

  // ---------------- input (called by the page with stage coordinates) ----------------
  mouseDown(x, y) {
    this.mouse.down = true; this.mouse.x = x; this.mouse.y = y; this.mouse.clickX = x; this.mouse.clickY = y;
    if (this.scrollBarClick(x, y)) return;
    this.mouse.lastClick = performance.now();
    if (this.waitClick) { this.waitClick = false; this.lastTick = 0; }
    const ch = this.spriteAt(x, y);
    this.mouse.clickOn = ch;
    this.mouse.downOn = ch;
    // editable field under the mouse: the browser input takes the typing
    const fch = this.spriteAt(x, y, false);
    const fsp = fch && this.sprites.get(fch);
    const fm = fsp && this.memberJ(fsp.lib, fsp.num);
    if (fm && (fm.type === 'field') && (this.libOf(fsp.lib).state(fsp.num).editable || (fsp.colorcode & 0x40))) {
      Editor.focus(this, fch, new MemberRef(fsp.lib, fsp.num));
      this.editCh = fch;
    } else if (Editor.active && Editor.active.P === this) Editor.blur();
    this.spriteEvent(ch, 'mouseDown');
    if (ch && Lang.current !== 'ja' && LETTER_RANGES[Lang.current]) this.lastLetterButton(ch);
  }
  // genre lists with no わ words have a ワ button with an empty script; translated, that button carries the last
  // letters (Т-Я, T-Z), and the list has words on them: scroll to the first of them
  lastLetterButton(ch) {
    const sp = this.sprites.get(ch), m = sp && this.memberJ(sp.lib, sp.num);
    if (!m || !/^WA[-_]0?1$/i.test(m.name || '')) return;
    const hs = [];
    for (const inst of this.instances.get(ch) || []) for (const n of ['mouseup', 'mousedown']) { const h = inst.script.handlerMap.get(n); if (h) hs.push(h); }
    if (m.scriptId !== undefined) {
      const lib = this.movie.lib(sp.lib), s = lib && lib.scripts.find((x) => x.number === m.scriptId);
      for (const n of ['mouseup', 'mousedown']) { const h = s && s.handlerMap.get(n); if (h) hs.push(h); }
    }
    if (hs.some((h) => h.ops.length > 1)) return;          // the original button does something: leave it
    for (const [, lsp] of this.sprites) {
      const lm = this.memberJ(lsp.lib, lsp.num);
      if (!lm || lm.type !== 'field' || !/^list\d$/i.test(lm.name || '') || lsp.visible === false) continue;
      const r = new MemberRef(lsp.lib, lsp.num);
      const lines = lstr(this.memberProp(r, 'text')).split(/\r\n|\r|\n/);
      let idx = lines.findIndex((t) => t && letterRow(Lang.current, Lang.sortKey(t)) >= 9);
      if (idx < 0) idx = lines.length;
      const size = this.fieldSize(r), st = this.libOf(lsp.lib).state(lsp.num);
      st.scrollTop = Math.max(0, Math.min(Math.max(0, size.text - size.page), this.fieldLineTop(r, idx)));
      this.needRender = true;
      return;
    }
  }
  mouseUp(x, y) {
    this.mouse.down = false; this.mouse.x = x; this.mouse.y = y;
    if (this.scrollDrag || this.scrollRepeat) { this.scrollDrag = null; this.scrollRepeat = null; return; }
    const ch = this.mouse.downOn || 0;
    this.spriteEvent(ch, 'mouseUp');
  }
  mouseMove(x, y) {
    this.mouse.x = x; this.mouse.y = y;
    const sd = this.scrollDrag;
    if (sd) {
      if (!this.mouse.down) this.scrollDrag = null;
      else { sd.st.scrollTop = Math.max(0, Math.min(sd.max, sd.top0 + (y - sd.y0) * sd.max / Math.max(1, sd.range))); this.needRender = true; return; }
    }
    const ch = this.spriteAt(x, y, false);
    if (ch !== this.overCh) {
      if (this.overCh) for (const inst of this.instances.get(this.overCh) || []) this.sendTo(inst, 'mouseLeave', []);
      this.overCh = ch;
      if (ch) for (const inst of this.instances.get(ch) || []) this.sendTo(inst, 'mouseEnter', []);
    }
    this.updateCursor();
  }
  keyDown(key, code) {
    this.key = key; this.keyCode = code;
    this.spriteEvent(this.editCh || 0, 'keyDown');
  }

  // cursor of the sprite under the mouse, else the global cursor
  // the sprite's own cursor (the arrows of the exits), a pointing hand over anything else that can be clicked
  // (people, things, buttons: in the original the cursor did not change there), else the game's cursor
  updateCursor() {
    const ch = this.spriteAt(this.mouse.x, this.mouse.y, false);
    const sp = ch && this.sprites.get(ch);
    let c = (sp && sp.cursor) || World.cursor;
    if (!(sp && sp.cursor) && World.cursor !== 4 && this.spriteAt(this.mouse.x, this.mouse.y, true)) c = 'hand';
    Cursor.set(this, c);
  }

  // loops that poll the mouse (repeat while the stillDown) give the browser a frame; long loops yield too
  pollingYield() { if (World.polled) { World.polled = false; return true; } return performance.now() - World.runStart > 12; }
  mouseChunk(unit) {
    const ch = this.spriteAt(this.mouse.x, this.mouse.y, false);
    const sp = ch && this.sprites.get(ch);
    const m = sp && this.memberJ(sp.lib, sp.num);
    if (m && m.type === 'field') {
      const hit = this.fieldHit(sp, m, this.mouse.x, this.mouse.y);
      if (!hit) return -1;
      return unit === 'line' ? hit.line : unit === 'char' ? hit.char : unit === 'word' ? hit.word : -1;
    }
    if (!m || (m.type !== 'field' && m.type !== 'text')) return -1;
    const r = this.spriteRect(sp);
    const lib = this.libOf(sp.lib), st = lib.state(sp.num);
    const lineH = m.type === 'field' ? this.fieldMetrics(sp, m, r).lineH : 15;
    const line = Math.floor((this.mouse.y - r.t - 1 + (st.scrollTop || 0)) / lineH) + 1;
    if (unit === 'line') return line;
    return -1;
  }

  // ---------------- Lingo services: fields and members ----------------
  resolveMember(ref, lib) {
    // ref: MemberRef, number, name; lib: castLib number / name or 0 (search all)
    if (ref instanceof MemberRef) return ref;
    if (typeof ref === 'number' || (typeof ref === 'string' && /^\d+$/.test(ref))) {
      const n = toNum(ref);
      if (lib) { const l = this.movie.lib(lib); return l ? new MemberRef(l.number, n) : null; }
      // castLib 0 = the first library that has this member
      for (const l of this.movie.libs) if (l.member(n)) return new MemberRef(l.number, n);
      return new MemberRef(1, n);
    }
    const name = lstr(ref);
    if (lib) { const l = this.movie.lib(lib); const n = l ? l.find(name) : 0; return n ? new MemberRef(l.number, n) : null; }
    for (const l of this.movie.libs) { const n = l.find(name); if (n) return new MemberRef(l.number, n); }
    return null;
  }
  fieldText(fld, lib) {
    const r = this.resolveMember(fld, lib && toNum(lib) ? lib : 0);
    if (!r) { this.vm.warn('нет поля ' + lstr(fld)); return ''; }
    return this.memberProp(r, 'text');
  }
  setFieldText(r, text) {
    const l = this.movie.lib(r.lib); if (!l) return;
    l.state(r.num).text = text;
    this.needRender = true;
  }
  memberProp(r, k) {
    const l = this.movie.lib(r.lib);
    const m = l && l.member(r.num);
    const st = l ? l.state(r.num) : {};
    switch (k) {
      case 'text': return st.text !== undefined ? st.text : Lang.memberText(l, r.num, m);
      case 'name': return st.name !== undefined ? st.name : (m && m.name) || '';
      case 'number': return m ? (r.lib << 16) + r.num : -1;
      case 'membernum': return r.num;
      case 'castlibnum': return r.lib;
      case 'type': return sym(m ? (m.type === 'field' ? 'field' : m.type === 'text' ? 'text' : m.type) : 'empty');
      case 'filename': return st.fileName || '';
      case 'rect': {
        if (m && m.type === 'bitmap') return new LRect(0, 0, m.width, m.height);
        if (m && m.img) return new LRect(0, 0, m.img.w, m.img.h);
        if (m && m.field && m.field.rect) { const q = m.field.rect; return new LRect(0, 0, q[3] - q[1], q[2] - q[0]); }
        return new LRect(0, 0, 0, 0);
      }
      case 'width': return m && m.type === 'bitmap' ? m.width : m && m.img ? m.img.w : 0;
      case 'height': if (m && m.type === 'field') return this.fieldSize(r).text; return m && m.type === 'bitmap' ? m.height : m && m.img ? m.img.h : 0;
      case 'regpoint': return new LPoint(m ? m.regX || 0 : 0, m ? m.regY || 0 : 0);
      case 'scrolltop': return st.scrollTop || 0;
      case 'pageheight': if (m && m.type === 'field') return this.fieldSize(r).page; return m && m.img ? m.img.h : 0;
      case 'forecolor': return st.foreColor !== undefined ? st.foreColor : 255;
      case 'backcolor': return st.backColor !== undefined ? st.backColor : 0;
      case 'textheight': return st.textHeight || 12;
      case 'textsize': return st.textSize || 12;
      case 'textfont': return 'Osaka';
      case 'textstyle': return 'plain';
      case 'textalign': return 'left';
      case 'hilite': return st.hilite ? 1 : 0;
      case 'editable': return st.editable ? 1 : 0;
      case 'sourcerect': return new LRect(0, 0, m ? m.width || 0 : 0, m ? m.height || 0 : 0);
      case 'duration': return m && m.snd ? Math.round(m.snd.frames / m.snd.rate * 60) : 0;
      case 'loop': return m ? (m.loop ? 1 : 0) : 0;
      case 'picture': return 0;
      case 'size': return 1;
      default: this.vm.warn('свойство участника ' + k); return undefined;
    }
  }
  setMemberProp(r, k, v) {
    const l = this.movie.lib(r.lib);
    if (!l) return;
    const st = l.state(r.num);
    switch (k) {
      case 'text': st.text = lstr(v); break;
      case 'name': st.name = lstr(v); l.nameIndex = null; break;
      case 'filename': st.fileName = lstr(v); break;
      case 'scrolltop': st.scrollTop = toNum(v); break;
      case 'forecolor': st.foreColor = toNum(v); break;
      case 'backcolor': st.backColor = toNum(v); break;
      case 'textheight': st.textHeight = toNum(v); break;
      case 'textsize': st.textSize = toNum(v); break;
      case 'hilite': st.hilite = truthy(v); break;
      case 'editable': st.editable = truthy(v); break;
      case 'textstyle': case 'textfont': case 'textalign': break;
      default: this.vm.warn('установка свойства участника ' + k);
    }
    this.needRender = true;
    this.imageCache.clear();
  }
  // hilite line n of field x: the list fields show the chosen line inverted
  hiliteChunk(fld, lib, spec) {
    const r = this.resolveMember(fld, toNum(lib) ? lib : 0);
    if (!r) return;
    const st = this.movie.lib(r.lib).state(r.num);
    st.hiliteLine = spec.firstLine && !spec.firstChar && !spec.firstWord ? spec.firstLine : 0;
    this.needRender = true;
  }

  // put/putchunk/deletechunk targets (D5/D6 varType 6 = field with castLib)
  popTarget(vt, S, f) {
    if (vt === 6) { const lib = S.pop(), fld = S.pop(); return { kind: 'field', ref: this.resolveMember(fld, toNum(lib) ? lib : 0) }; }
    const id = S.pop();
    if (id instanceof VarRef) return { kind: 'var', name: id.name };
    if (vt === 4) return { kind: 'param', i: toNum(id) >> 3 };
    if (vt === 5) return { kind: 'local', i: toNum(id) >> 3 };
    return { kind: 'global', name: f.script ? lstr(id) : '' };
  }
  readTarget(t, f) {
    if (t.kind === 'field') return t.ref ? this.memberProp(t.ref, 'text') : '';
    if (t.kind === 'param') return f.args[t.i];
    if (t.kind === 'local') return f.locals.get(t.i);
    return this.vm.lookupVar(f, t.name);
  }
  writeTarget(t, f, v) {
    if (t.kind === 'field') { if (t.ref) this.setMemberProp(t.ref, 'text', v); return; }
    if (t.kind === 'param') { f.args[t.i] = v; return; }
    if (t.kind === 'local') { f.locals.set(t.i, v); return; }
    const k = t.name.toLowerCase();
    const li = f.handler.locals.findIndex((a) => a && a.toLowerCase() === k);
    if (li >= 0) { f.locals.set(li, v); return; }
    const ai = f.handler.args.findIndex((a) => a && a.toLowerCase() === k);
    if (ai >= 0) { f.args[ai] = v; return; }
    if (f.me && f.me.props.has(k)) { f.me.props.set(k, v); return; }
    this.vm.globals.set(k, v);
  }
  put(f, arg, S) {
    const kind = arg >> 4, vt = arg & 0xf;
    const t = this.popTarget(vt, S, f);
    const v = S.pop();
    if (kind === 1) this.writeTarget(t, f, vt === 6 ? lstr(v) : v);
    else { const old = lstr(this.readTarget(t, f)); this.writeTarget(t, f, kind === 2 ? old + lstr(v) : lstr(v) + old); }
  }
  putChunk(f, arg, S, vm) {
    const kind = arg >> 4, vt = arg & 0xf;
    const t = this.popTarget(vt, S, f);
    const spec = vm.popChunkSpec(S);
    const v = lstr(S.pop());
    const s = lstr(this.readTarget(t, f));
    this.writeTarget(t, f, replaceChunk(s, spec, v, kind, this.itemDelimiter));
  }
  deleteChunk(f, arg, S, vm) {
    const vt = arg & 0xf;
    const t = this.popTarget(vt, S, f);
    const spec = vm.popChunkSpec(S);
    this.writeTarget(t, f, replaceChunk(lstr(this.readTarget(t, f)), spec, '', 1, this.itemDelimiter, true));
  }

  // ---------------- the ----------------
  theGet(cat, S, vm, f) {
    const pid = toNum(S.pop());
    switch (cat) {
      case 0: {
        if (pid <= 0x0b) {
          const d = new Date();
          switch (pid) {
            case 6: case 7: case 8: return d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
            case 9: case 10: case 11: return d.toLocaleDateString('ja-JP');
          }
          return undefined;
        }
        const s = lstr(S.pop());
        const unit = { 12: 'char', 13: 'word', 14: 'item', 15: 'line' }[pid];
        const parts = splitChunks(s, unit, this.itemDelimiter);
        return parts[parts.length - 1] || '';
      }
      case 1: { const s = lstr(S.pop()); return splitChunks(s, { 1: 'char', 2: 'word', 3: 'item', 4: 'line' }[pid], this.itemDelimiter).length; }
      case 4: { const ch = toNum(S.pop()); return Sound.volume(ch); }
      case 6: { const ch = toNum(S.pop()); return this.spriteProp(ch, SPRITE_PROPS[pid]); }
      case 7: return this.animProp(ANIM_PROPS[pid]);
      case 8: {
        if (pid === 2) { const lib = S.pop(); const l = this.movie.lib(toNum(lib) || 1); return l ? Math.max(0, ...Object.keys(l.members).map(Number)) : 0; }
        if (pid === 4) return this.movie.libs.length;
        return 0;
      }
      default:
        if (cat >= 0x09 && cat <= 0x15) {
          const lib = S.pop(), mem = S.pop();
          const r = this.resolveMember(mem, toNum(lib) ? lib : 0);
          const name = MEMBER_PROPS[pid];
          if (cat === 0x0a || cat === 0x0c) { const spec = vm.popChunkSpec(S); return r ? chunkOf(this.memberProp(r, name), spec, this.itemDelimiter) : ''; }
          if (!r) return name === 'number' ? -1 : undefined;
          return this.memberProp(r, name);
        }
    }
    vm.warn('the ' + cat + ':' + pid);
    return undefined;
  }
  theSet(cat, S, vm, f) {
    const pid = toNum(S.pop());
    const v = S.pop();
    switch (cat) {
      case 4: { const ch = toNum(S.pop()); Sound.setVolume(ch, toNum(v)); return; }
      case 6: { const ch = toNum(S.pop()); this.setSpriteProp(ch, SPRITE_PROPS[pid], v); return; }
      case 7: this.setAnimProp(ANIM_PROPS[pid], v); return;
      default:
        if (cat >= 0x09 && cat <= 0x15) {
          const lib = S.pop(), mem = S.pop();
          const r = this.resolveMember(mem, toNum(lib) ? lib : 0);
          if (cat === 0x0a || cat === 0x0c) {
            const spec = vm.popChunkSpec(S);
            if (r && MEMBER_PROPS[pid] === 'text') this.setMemberProp(r, 'text', replaceChunk(this.memberProp(r, 'text'), spec, lstr(v), 1, this.itemDelimiter));
            return;
          }
          if (r) this.setMemberProp(r, MEMBER_PROPS[pid], v);
          return;
        }
    }
    vm.warn('set the ' + cat + ':' + pid);
  }

  spriteState(ch) {
    let sp = this.sprites.get(ch);
    if (!sp) { sp = { ch, type: 16, ink: 0, fore: 255, back: 0, lib: 0, num: 0, locH: 0, locV: 0, width: 0, height: 0, visible: true, blend: 100 }; this.sprites.set(ch, sp); }
    return sp;
  }
  spriteProp(ch, k) {
    const sp = this.sprites.get(ch) || this.spriteState(ch);
    const r = this.spriteRect(sp) || { l: sp.locH, t: sp.locV, w: sp.width, h: sp.height };
    switch (k) {
      case 'locH': return sp.locH;
      case 'locV': return sp.locV;
      case 'loc': return new LPoint(sp.locH, sp.locV);
      case 'left': return Math.round(r.l);
      case 'top': return Math.round(r.t);
      case 'right': return Math.round(r.l + r.w);
      case 'bottom': return Math.round(r.t + r.h);
      case 'width': return Math.round(r.w);
      case 'height': return Math.round(r.h);
      case 'rect': return new LRect(Math.round(r.l), Math.round(r.t), Math.round(r.l + r.w), Math.round(r.t + r.h));
      case 'visible': return sp.visible === false ? 0 : 1;
      case 'puppet': return this.puppets.has(ch) ? 1 : 0;
      case 'ink': return sp.ink;
      case 'foreColor': return sp.fore;
      case 'backColor': return sp.back;
      case 'blend': return sp.blend === undefined ? 100 : sp.blend;
      case 'member': return sp.num ? new MemberRef(sp.lib || 1, sp.num) : new MemberRef(0, 0);
      case 'memberNum': case 'castNum': return sp.num ? (k === 'castNum' ? ((sp.lib || 1) << 16) + sp.num : sp.num) : 0;
      case 'castLibNum': return sp.lib;
      case 'cursor': return sp.cursor || 0;
      case 'type': return sp.type;
      case 'stretch': return sp.stretch ? 1 : 0;
      case 'trails': return sp.trails ? 1 : 0;
      case 'moveableSprite': return 0;
      case 'editableText': return 0;
      case 'scriptInstanceList': return (this.instances.get(ch) || []).slice();
      case 'volume': return 255;
      default: this.vm.warn('свойство спрайта ' + k); return 0;
    }
  }
  setSpriteProp(ch, k, v) {
    const sp = this.spriteState(ch);
    switch (k) {
      case 'locH': sp.locH = toNum(v); break;
      case 'locV': sp.locV = toNum(v); break;
      case 'loc': if (v instanceof LPoint) { sp.locH = v.h; sp.locV = v.v; } break;
      case 'visible': sp.visible = truthy(v); break;
      case 'puppet': if (truthy(v)) this.puppets.add(ch); else this.puppets.delete(ch); break;
      case 'ink': sp.ink = toNum(v); break;
      case 'foreColor': sp.fore = toNum(v); break;
      case 'backColor': sp.back = toNum(v); break;
      case 'blend': sp.blend = toNum(v); break;
      case 'member': case 'castNum': case 'memberNum': {
        let r = v instanceof MemberRef ? v : this.resolveMember(v, 0);
        if (k === 'castNum' && typeof v === 'number' && v > 65535) r = new MemberRef(v >> 16, v & 0xffff);
        if (r) {
          const m = this.memberJ(r.lib, r.num);
          sp.lib = r.lib; sp.num = r.num; sp.member = [r.lib, r.num];
          if (m && m.type === 'bitmap' && !sp.stretch) { sp.width = m.width; sp.height = m.height; }
        } else { sp.num = 0; }
        break;
      }
      case 'width': sp.width = toNum(v); sp.stretch = true; break;
      case 'height': sp.height = toNum(v); sp.stretch = true; break;
      case 'rect': if (v instanceof LRect) { sp.width = v.w; sp.height = v.h; sp.stretch = true; const m = this.memberJ(sp.lib, sp.num); sp.locH = v.l + (m && m.regX ? m.regX * v.w / (m.width || 1) : 0); sp.locV = v.t + (m && m.regY ? m.regY * v.h / (m.height || 1) : 0); } break;
      case 'left': case 'top': case 'right': case 'bottom': break;
      case 'cursor': sp.cursor = v; break;
      case 'stretch': sp.stretch = truthy(v); break;
      case 'trails': sp.trails = truthy(v); break;
      case 'type': sp.type = toNum(v); break;
      case 'moveableSprite': case 'editableText': case 'scriptNum': break;
      default: this.vm.warn('установка свойства спрайта ' + k);
    }
    this.needRender = true;
  }

  animProp(k) {
    switch (k) {
      case 'key': return this.key;
      case 'keyCode': return this.keyCode;
      case 'lastClick': return Math.round((performance.now() - (this.mouse.lastClick || World.startTime)) * 60 / 1000);
      case 'lastEvent': return Math.round((performance.now() - (this.lastEventTime || World.startTime)) * 60 / 1000);
      case 'lastRoll': return 0;
      case 'timer': return Math.round((performance.now() - World.timerStart) * 60 / 1000);
      case 'soundLevel': return World.muted ? 0 : Math.round(World.volume * 7);
      case 'soundEnabled': return World.muted ? 0 : 1;
      case 'colorDepth': return 8;
      case 'stageColor': return this.movie.j.stageColor || 0;
      case 'doubleClick': return this.doubleClick ? 1 : 0;
      case 'exitLock': return this.exitLock || 0;
      case 'buttonStyle': return this.buttonStyle;
      case 'pauseState': return this.paused ? 1 : 0;
      case 'multiSound': return 1;
      case 'quickTimePresent': case 'videoForWindowsPresent': return 0;
      case 'fullColorPermit': case 'imageDirect': case 'colorQD': return 1;
      default: return 0;
    }
  }
  setAnimProp(k, v) {
    switch (k) {
      case 'soundLevel': World.volume = toNum(v) / 7; Sound.applyMaster(); break;
      case 'exitLock': this.exitLock = toNum(v); break;
      case 'buttonStyle': this.buttonStyle = toNum(v); break;
      case 'colorDepth': case 'stageColor': case 'soundEnabled': case 'checkBoxAccess': case 'checkboxType': break;
      case 'timeoutLength': case 'timeoutKeyDown': case 'timeoutMouse': case 'timeoutPlay': case 'timeoutLapsed': break;
      default: this.vm.warn('установка the ' + k);
    }
  }

  movieProp(name) {
    const k = name.toLowerCase();
    switch (k) {
      case 'moviepath': case 'pathname': return 'C:\\TRIPITAKA\\DATA\\';
      case 'moviename': return this.movie.name.replace(/\.DXR$/, '.DXR');
      case 'stage': return World.stageWin;
      case 'windowlist': return World.windows.filter((w) => w.isOpen);
      case 'platform': return 'Windows,32';
      case 'runmode': return 'Projector';
      case 'itemdelimiter': return this.itemDelimiter;
      case 'frame': return this.frame;
      case 'movie': return this.movie.name;
      case 'machinetype': return 256;
      default: this.vm.warn('the ' + name); return undefined;
    }
  }
  setMovieProp(name, v) {
    const k = name.toLowerCase();
    if (k === 'itemdelimiter') { this.itemDelimiter = lstr(v) || ','; return; }
    this.vm.warn('set the ' + name);
  }
}

const SPRITE_PROPS = { 1: 'type', 2: 'backColor', 3: 'bottom', 4: 'castNum', 5: 'constraint', 6: 'cursor', 7: 'foreColor',
  8: 'height', 9: 'immediate', 10: 'ink', 11: 'left', 12: 'lineSize', 13: 'locH', 14: 'locV', 15: 'movieRate', 16: 'movieTime',
  17: 'pattern', 18: 'puppet', 19: 'right', 20: 'startTime', 21: 'stopTime', 22: 'stretch', 23: 'top', 24: 'trails',
  25: 'visible', 26: 'volume', 27: 'width', 28: 'blend', 29: 'scriptNum', 30: 'moveableSprite', 31: 'editableText',
  32: 'scoreColor', 33: 'loc', 34: 'rect', 35: 'memberNum', 36: 'castLibNum', 37: 'member', 38: 'scriptInstanceList',
  39: 'currentTime', 40: 'mostRecentCuePoint', 41: 'tweened', 42: 'name' };
const ANIM_PROPS = { 1: 'beepOn', 2: 'buttonStyle', 3: 'centerStage', 4: 'checkBoxAccess', 5: 'checkboxType', 6: 'colorDepth',
  7: 'colorQD', 8: 'exitLock', 9: 'fixStageSize', 10: 'fullColorPermit', 11: 'imageDirect', 12: 'doubleClick', 13: 'key',
  14: 'lastClick', 15: 'lastEvent', 16: 'keyCode', 17: 'lastKey', 18: 'lastRoll', 19: 'timeoutLapsed', 20: 'multiSound',
  21: 'pauseState', 22: 'quickTimePresent', 23: 'selEnd', 24: 'selStart', 25: 'soundEnabled', 26: 'soundLevel',
  27: 'stageColor', 29: 'switchColorDepth', 30: 'timeoutKeyDown', 31: 'timeoutLength', 32: 'timeoutMouse', 33: 'timeoutPlay',
  34: 'timer', 35: 'preLoadRAM', 36: 'videoForWindowsPresent', 37: 'netPresent', 38: 'safePlayer', 39: 'soundKeepDevice',
  40: 'soundMixMedia' };
const MEMBER_PROPS = { 1: 'name', 2: 'text', 3: 'textstyle', 4: 'textfont', 5: 'textheight', 6: 'textalign', 7: 'textsize',
  8: 'picture', 9: 'hilite', 10: 'number', 11: 'size', 12: 'loop', 13: 'duration', 14: 'controller', 15: 'directtostage',
  16: 'sound', 17: 'forecolor', 18: 'backcolor', 19: 'type' };

// ---------------- helpers ----------------
// D6 text member: the colour is in the member (spec bytes 25-27 = r, g, b), not in the sprite
function textColor(m) {
  if (m._col === undefined) { const b = hexBytes(m.spec || ''); m._col = b.length >= 28 ? [b[25], b[26], b[27]] : null; }
  return m._col;
}
// Edge-keeping blur against 8-bit dithering: each pixel becomes the weighted mean of its 3x3 neighbours that
// are close to it in colour (dither dots are close, a coastline or a letter is not); two passes.
function dedither(d, w, h) {
  const T = 96;
  const K = [1, 2, 1, 2, 4, 2, 1, 2, 1];
  for (let pass = 0; pass < 2; pass++) {
    const src = d.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (src[i + 3] === 0) continue;
        const r0 = src[i], g0 = src[i + 1], b0 = src[i + 2];
        let sr = 0, sg = 0, sb = 0, sw = 0, k = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          for (let dx = -1; dx <= 1; dx++, k++) {
            const xx = x + dx;
            if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
            const j = (yy * w + xx) * 4;
            if (src[j + 3] === 0) continue;
            const r = src[j], g = src[j + 1], b = src[j + 2];
            if (Math.abs(r - r0) + Math.abs(g - g0) + Math.abs(b - b0) > T) continue;
            const wt = K[k];
            sr += r * wt; sg += g * wt; sb += b * wt; sw += wt;
          }
        }
        d[i] = Math.round(sr / sw); d[i + 1] = Math.round(sg / sw); d[i + 2] = Math.round(sb / sw);
      }
    }
  }
}

function filmRect(m) {
  if (!m._rect) { const b = hexBytes(m.spec || ''); const g = (o) => (b[o] << 8 | b[o + 1]) << 16 >> 16; m._rect = b.length >= 8 ? { t: g(0), l: g(2), b: g(4), r: g(6) } : { t: 0, l: 0, b: 0, r: 0 }; }
  return m._rect;
}
function hexBytes(h) { const out = []; for (let i = 0; i + 1 < h.length; i += 2) out.push(parseInt(h.substr(i, 2), 16)); return out; }

function splitChunks(s, unit, delim) {
  if (!s) return [];
  if (unit === 'char') return [...s];
  if (unit === 'word') return s.split(/[ \t\r\n]+/).filter((w) => w);
  if (unit === 'item') return s.split(delim || ',');
  // lines: CR LF, CR or LF end a line, and the empty rest after a final line end counts as a line too (the
  // dictionary finds its article numbers with "the number of lines in" text that ends with a line end)
  if (unit === 'line') return s.split(/\r\n|\r|\n/);
  return [s];
}

// put x into / after / before chunk of s; del = delete chunk
function replaceChunk(s, spec, v, kind, delim, del) {
  const apply = (str, unit, a, b, inner) => {
    if (!a) return inner(str);
    const sep = unit === 'line' ? '\r' : unit === 'item' ? delim : unit === 'word' ? ' ' : '';
    let parts = unit === 'char' ? [...str] : unit === 'line' ? str.split(/\r\n|\r|\n/) : unit === 'item' ? str.split(delim) : str.split(' ');
    // a negative index ("delete char -30000 of x", an old idiom) means the last chunk
    if (a < 0) a = Math.max(1, parts.length);
    if (!b || b < a) b = a;
    while (parts.length < b && unit !== 'char') parts.push('');
    const mid = parts.slice(a - 1, b).join(sep);
    const nv = inner(mid);
    if (del && nv === '') { parts.splice(a - 1, b - a + 1); return parts.join(sep); }
    parts.splice(a - 1, b - a + 1, nv);
    return parts.join(sep);
  };
  const leaf = (mid) => (kind === 2 ? mid + v : kind === 3 ? v + mid : v);
  return apply(s, 'line', spec.firstLine, spec.lastLine, (l) => apply(l, 'item', spec.firstItem, spec.lastItem,
    (it) => apply(it, 'word', spec.firstWord, spec.lastWord, (w) => apply(w, 'char', spec.firstChar, spec.lastChar, leaf))));
}

// matte ink: white (index 0) connected to the picture's edge becomes transparent
function matte(idx, d, w, h, white) {
  const seen = new Uint8Array(w * h), stack = [];
  const push = (i) => { if (!seen[i] && idx[i] === white) { seen[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(); d[i * 4 + 3] = 0;
    const x = i % w, y = (i - x) / w;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w);
  }
}

// RTE2: anti-aliased text image (alpha map, RLE), coloured with the sprite's fore colour
function decodeRTE2(raw, w, h, bpp, col) {
  const cv = document.createElement('canvas'); cv.width = w || 1; cv.height = h || 1;
  const g = cv.getContext('2d');
  const id = g.createImageData(cv.width, cv.height), d = id.data;
  let p = 0, r = col[0], gg = col[1], b = col[2];
  const max = (1 << bpp) - 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w;) {
      if (p >= raw.length) break;
      const check = raw[p++];
      if (check === 0x1f) { r = raw[p]; gg = raw[p + 1]; b = raw[p + 2]; p += 3; continue; }   // the text's own colour
      const a = Math.round(check * 255 / max);
      if (check === 0 || check === max) {
        const count = raw[p++];
        if (count === 0 && check === 0) { x = w; break; }
        for (let j = 0; j < count && x < w; j++, x++) { const i = (y * w + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = a; }
      } else { const i = (y * w + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = a; x++; }
    }
  }
  g.putImageData(id, 0, 0);
  return cv;
}

// classic Mac scroll bar: arrows at both ends, a thumb when the text is longer than the field
function drawScrollBar(c, r, top, total, view) {
  const x = r.l + r.w - 16, y = r.t, h = r.h;
  c.save();
  c.fillStyle = '#fff'; c.fillRect(x, y, 16, h);
  c.strokeStyle = '#000'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, 15, h - 1);
  c.beginPath(); c.moveTo(x, y + 15.5); c.lineTo(x + 16, y + 15.5); c.moveTo(x, y + h - 15.5); c.lineTo(x + 16, y + h - 15.5); c.stroke();
  const arrow = (cy, up) => { c.beginPath(); c.moveTo(x + 8, cy + (up ? -4 : 4)); c.lineTo(x + 3, cy + (up ? 1 : -1)); c.lineTo(x + 6, cy + (up ? 1 : -1)); c.lineTo(x + 6, cy + (up ? 5 : -5)); c.lineTo(x + 10, cy + (up ? 5 : -5)); c.lineTo(x + 10, cy + (up ? 1 : -1)); c.lineTo(x + 13, cy + (up ? 1 : -1)); c.closePath(); c.stroke(); };
  arrow(y + 8, true); arrow(y + h - 8, false);
  if (total > view + 1) {
    c.fillStyle = '#bbb'; c.fillRect(x + 1, y + 16, 14, h - 32);
    const range = h - 32 - 16, pos = Math.round(range * Math.min(1, top / (total - view)));
    c.fillStyle = '#fff'; c.fillRect(x + 1, y + 16 + pos, 14, 16); c.strokeRect(x + 0.5, y + 16 + pos + 0.5, 15, 15);
  }
  c.restore();
}

// fields: the Japanese original in a Japanese gothic; translations in a proportional font (Cyrillic and Latin
// letters in MS Gothic are full-width and look spaced out)
function fieldFont() {
  if (Lang.current === 'zh') return '"Microsoft YaHei", "PingFang SC", sans-serif';
  return Lang.current === 'ja' ? '"MS Gothic", "Osaka", "Hiragino Kaku Gothic ProN", sans-serif'
    : '"Segoe UI", "Helvetica Neue", Arial, "Noto Sans", sans-serif';
}
const MISSING_LABELS = { 'CHOAN1_W.DXR:4l': ['CHOAN2', '4L'] };   // original bug: CHOAN1 4FL goes to a label of CHOAN2

// lines after wrapping with where each starts in the text (and which line of the text it belongs to)
function wrapIndexed(c, text, width) {
  // Japanese wraps between any two characters; words of Latin / Cyrillic text are kept whole
  const out = [];
  const s = [...lstr(text)];
  let para = 0, line = '', start = 0, i = 0;
  const cjk = (ch) => /[\u3000-\u9fff\uff00-\uffef]/.test(ch);
  for (; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\r' || ch === '\n' || ch === '\x0b') {
      out.push({ s: line, start, para });
      if (ch === '\r' && s[i + 1] === '\n') i++;
      if (ch !== '\x0b') para++;
      line = ''; start = i + 1; continue;
    }
    if (line && c.measureText(line + ch).width > width - 2) {
      let cut = line.length;
      if (Lang.current === 'zh') {
        const joined = line + ch;
        while (cut > 1 && (/[，。、：；！？）》】」』”’％]/.test(joined[cut]) ||
          /[（《【「『“‘]/.test(joined[cut-1]) ||
          (/[0-9.]/.test(joined[cut-1]) && /[0-9.]/.test(joined[cut])))) cut--;
      } else if (!cjk(ch) && ch !== ' ') {
        const sp = line.lastIndexOf(' ');
        if (sp > 0 && !cjk(line[line.length - 1])) cut = sp + 1;
      }
      const head = line.slice(0, cut), tail = line.slice(cut);
      out.push({ s: head.replace(/ +$/, ''), start, para });
      start += [...head].length;
      line = tail;
      if (ch === ' ' && !line) { start++; continue; }
    }
    line += ch;
  }
  out.push({ s: line, start, para });
  return out;
}

const WRAP_CACHE = new Map();
function wrapText(c, text, width) {
  const key = c.font + '|' + width + '|' + text;
  const hit = WRAP_CACHE.get(key);
  if (hit) return hit;
  const res = wrapTextRaw(c, text, width);
  if (WRAP_CACHE.size > 400) WRAP_CACHE.clear();
  WRAP_CACHE.set(key, res);
  return res;
}

// the picture with translated lettering through the sprite's ink: background transparent / transparent hide the
// background colour, matte hides the white around the picture
function inkReplacement(src, ink, bg) {
  const w = src.width, h = src.height;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.drawImage(src, 0, 0);
  if (ink !== 36 && ink !== 1 && ink !== 8 && ink !== 9) return cv;
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return cv;      // a PNG with its own alpha: as it is
  if (ink === 36 || ink === 1) {
    for (let i = 0; i < w * h; i++) if (d[i * 4] === bg[0] && d[i * 4 + 1] === bg[1] && d[i * 4 + 2] === bg[2]) d[i * 4 + 3] = 0;
  } else {
    const idx = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) idx[i] = d[i * 4] === 255 && d[i * 4 + 1] === 255 && d[i * 4 + 2] === 255 ? 0 : 1;
    matte(idx, d, w, h, 0);
  }
  g.putImageData(id, 0, 0);
  return cv;
}

function wrapTextRaw(c, text, width) {
  return wrapIndexed(c, text, width).map((r) => r.s);
}

function renderTextBox(text, w, h, col) {
  const S = World.renderScale || 1;
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * S)); cv.height = Math.max(1, Math.round(h * S));
  cv.lw = w; cv.lh = h;
  const c = cv.getContext('2d');
  c.scale(S, S);
  c.fillStyle = 'rgb(' + col + ')';
  c.font = '14px "MS Gothic", "Osaka", "Hiragino Kaku Gothic ProN", sans-serif';
  c.textBaseline = 'top';
  let y = 2;
  for (const line of wrapText(c, text, w)) { c.fillText(line, 2, y); y += 18; }
  return cv;
}

// "[#a: 1, #b: "x"]" -> PropList; numbers, strings, symbols, lists
function parseLingoValue(s) {
  let i = 0;
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const val = () => {
    ws();
    if (s[i] === '[') {
      i++; ws();
      if (s[i] === ':') { i++; ws(); i++; return new PropList(); }
      const items = [], keys = [];
      let isProp = false;
      while (i < s.length && s[i] !== ']') {
        const v = val(); ws();
        if (s[i] === ':') { i++; isProp = true; keys.push(v); items.push(val()); } else items.push(v);
        ws(); if (s[i] === ',') i++; ws();
      }
      i++;
      return isProp ? new PropList(keys, items) : items;
    }
    if (s[i] === '"') { const j = s.indexOf('"', i + 1); const v = s.slice(i + 1, j < 0 ? s.length : j); i = j < 0 ? s.length : j + 1; return v; }
    if (s[i] === '#') { i++; let j = i; while (j < s.length && /[\w]/.test(s[j])) j++; const v = sym(s.slice(i, j)); i = j; return v; }
    let j = i; while (j < s.length && /[-\d.]/.test(s[j])) j++;
    if (j > i) { const v = parseFloat(s.slice(i, j)); i = j; return v; }
    j = i; while (j < s.length && /\w/.test(s[j])) j++;
    const w = s.slice(i, j); i = j;
    if (w.toLowerCase() === 'void') return undefined;
    return w;
  };
  try { return val(); } catch (e) { return undefined; }
}
