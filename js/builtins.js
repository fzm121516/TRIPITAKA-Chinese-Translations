// Lingo builtin commands and functions used by TRIPITAKA (Director 6).
// Every builtin gets (args, frame, player): the player is the stage or window the calling script runs in.
'use strict';

function installBuiltins(vm) {
  const B = vm.builtins;
  const n = (v) => toNum(v);
  const def = (names, fn) => { for (const k of names.split(' ')) B[k] = fn; };

  // --- system values ---
  // the game's clock; skipping a line moves it forward (timed waits of the scenes end at once)
  def('ticks', () => Math.round((performance.now() - World.startTime) * 60 / 1000) + (World.tickBoost || 0));
  def('the ticks', () => Math.round((performance.now() - World.startTime) * 60 / 1000) + (World.tickBoost || 0));
  def('mouseh', (a, f, P) => Math.round(P.mouse.x));
  def('mousev', (a, f, P) => Math.round(P.mouse.y));
  def('mousedown', (a, f, P) => (P.mouse.down ? 1 : 0));
  def('mouseup', (a, f, P) => (P.mouse.down ? 0 : 1));
  def('stilldown', (a, f, P) => { World.polled = true; return P.mouse.down ? 1 : 0; });
  def('clickon', (a, f, P) => P.mouse.clickOn || 0);
  def('clickloc', (a, f, P) => new LPoint(Math.round(P.mouse.clickX), Math.round(P.mouse.clickY)));
  def('mousecast mousemember', (a, f, P) => { const ch = P.spriteAt(P.mouse.x, P.mouse.y, false); const sp = ch && P.sprites.get(ch); return sp ? sp.num : -1; });
  def('mouseline', (a, f, P) => P.mouseChunk('line'));
  def('mousechar', (a, f, P) => P.mouseChunk('char'));
  def('mouseword mouseitem', () => -1);
  def('rollover', (a, f, P) => { if (!a.length) return P.spriteAt(P.mouse.x, P.mouse.y, false); const sp = P.sprites.get(n(a[0])); return sp && sp.visible !== false && sp.num && P.hitSprite(sp, P.mouse.x, P.mouse.y) ? 1 : 0; });
  def('machinetype', () => 256);
  def('key', (a, f, P) => P.key);
  def('keycode', (a, f, P) => P.keyCode);
  def('commanddown controldown', () => (Input.ctrl ? 1 : 0));
  def('shiftdown', () => (Input.shift ? 1 : 0));
  def('optiondown altdown', () => (Input.alt ? 1 : 0));
  def('doubleclick', (a, f, P) => (P.doubleClick ? 1 : 0));
  def('frame', (a, f, P) => P.frame);
  def('freeblock', () => 32 * 1024 * 1024);
  def('freebytes', () => 64 * 1024 * 1024);
  def('stageleft stagetop', () => 0);
  def('stageright', () => STAGE_W);
  def('stagebottom', () => STAGE_H);
  def('labellist', (a, f, P) => P.movie.labels.map((l) => l[1]).join('\r') + '\r');
  def('pathname moviepath', () => 'C:\\TRIPITAKA\\DATA\\');
  def('time', () => new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }));
  def('date', () => new Date().toLocaleDateString('ja-JP'));

  // --- navigation ---
  def('go', (a, f, P) => {
    if (a.length >= 2) P.goTo(a[0], a[1]);
    else if (a.length === 1) P.goTo(a[0]);
    vm.yieldRequested = true;
  });
  P0.playStack = [];
  def('play', (a, f, P) => {
    if (!a.length || (a[0] instanceof Sym && a[0].name.toLowerCase() === 'done')) {
      const r = P0.playStack.pop(); if (r) P.goTo(r.frame, r.movie === P.movie.name ? undefined : r.movie); vm.yieldRequested = true; return;
    }
    P0.playStack.push({ movie: P.movie.name, frame: P.frame });
    if (a.length >= 2) P.goTo(a[0], a[1]); else P.goTo(a[0]);
    vm.yieldRequested = true;
  });
  def('marker', (a, f, P) => P.markerFrame(n(a[0])));
  def('label', (a, f, P) => P.frameNumber(lstr(a[0])) || 0);
  def('pause', (a, f, P) => { P.paused = true; });
  def('continue', (a, f, P) => { P.paused = false; });
  def('delay', (a, f, P) => { P.waitUntil = performance.now() + n(a[0]) / 60 * 1000; });
  def('quit halt', () => { World.quit && World.quit(); });
  def('restart shutdown', () => location.reload());
  def('nothing', () => undefined);
  def('pass', (a, f) => { f.passed = true; });
  def('dontpassevent stopevent', () => undefined);
  def('clearglobals', () => { vm.globals.clear(); });
  def('showglobals showlocals', () => undefined);
  def('do', (a, f, P) => { LingoDo.run(lstr(a[0]), f, P); });
  def('result', () => vm.result);
  def('put', () => undefined);
  def('alert', (a) => { (World.onAlert || ((s) => window.alert(s)))(lstr(a[0])); });
  def('beep', () => { try { const ac = Sound.audio(); const o = ac.createOscillator(), g = ac.createGain(); g.gain.value = World.muted ? 0 : 0.1 * World.volume; o.frequency.value = 880; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.1); } catch (_) {} });
  def('starttimer', () => { World.timerStart = performance.now(); });
  def('timer', () => Math.round((performance.now() - World.timerStart) * 60 / 1000));
  def('cursor', (a, f, P) => { World.cursor = a[0]; P.updateCursor(); for (const p of World.players()) if (p !== P) p.updateCursor(); });
  def('updatestage', (a, f, P) => { P.needRender = true; P.render(); vm.yieldRequested = true; });
  def('puppetsprite', (a, f, P) => { const ch = n(a[0]); if (truthy(a[1])) { P.puppets.add(ch); P.spriteState(ch); } else P.puppets.delete(ch); });
  def('puppettempo', (a, f, P) => { P.tempo = n(a[0]); });
  def('puppettransition', (a, f, P) => { P.puppetTrans = a.slice(); });
  def('puppetpalette', () => undefined);
  def('puppetsound', (a, f, P) => {
    if (a.length >= 2) { const r = P.resolveMember(a[1], 0); if (r) Sound.playMember(P, n(a[0]), r.lib, r.num, false); else Sound.stop(n(a[0])); }
    else { const r = a[0] ? P.resolveMember(a[0], 0) : null; if (r) Sound.playMember(P, 1, r.lib, r.num, false); else Sound.stop(1); }
  });
  def('sendallsprites', (a, f, P) => { const ev = a[0] instanceof Sym ? a[0].name : lstr(a[0]); for (const [, list] of P.instances) for (const inst of list) P.sendTo(inst, ev, a.slice(1)); });
  def('sendsprite', (a, f, P) => { const ev = a[1] instanceof Sym ? a[1].name : lstr(a[1]); for (const inst of P.instances.get(n(a[0])) || []) P.sendTo(inst, ev, a.slice(2)); });
  def('unload unloadmember unloadcast preload preloadmember preloadcast', () => undefined);
  def('installmenu', () => undefined);
  def('scrollbyline', (a, f, P) => { const r = P.resolveMember(a[0], 0); if (r) { const st = P.movie.lib(r.lib).state(r.num); st.scrollTop = Math.max(0, (st.scrollTop || 0) + n(a[1]) * 16); P.needRender = true; } });
  def('scrollbypage', (a, f, P) => { const r = P.resolveMember(a[0], 0); if (r) { const st = P.movie.lib(r.lib).state(r.num); st.scrollTop = Math.max(0, (st.scrollTop || 0) + n(a[1]) * 200); P.needRender = true; } });
  def('duplicate', (a) => (Array.isArray(a[0]) ? a[0].slice() : a[0] instanceof PropList ? new PropList(a[0].keys.slice(), a[0].vals.slice()) : a[0]));

  // --- sound ---
  B.sound = (a, f, P) => {
    const what = a[0] instanceof Sym ? a[0].name.toLowerCase() : lstr(a[0]).toLowerCase();
    const ch = a.length > 1 ? n(a[1]) : 1;
    if (what === 'stop') Sound.stop(ch);
    else if (what === 'fadeout') Sound.fade(ch, 0, a.length > 2 ? n(a[2]) : 60);
    else if (what === 'fadein') Sound.fade(ch, Sound.volume(ch) / 255, a.length > 2 ? n(a[2]) : 60);
    else if (what === 'playfile') vm.warn('sound playFile ' + lstr(a[2]));
    else if (what === 'close') Sound.stop(ch);
    else vm.warn('sound ' + what);
  };
  def('soundbusy', (a) => (Sound.busy(n(a[0])) ? 1 : 0));

  // --- members and windows ---
  def('member', (a, f, P) => {
    const lib = a.length > 1 ? a[1] : 0;
    const r = P.resolveMember(a[0], lib);
    return r || new MemberRef(0, -1);
  });
  def('cast', (a, f, P) => P.resolveMember(a[0], 0) || new MemberRef(0, -1));
  def('field', (a, f, P) => P.fieldText(a[0], a[1]));
  def('castlib', (a, f, P) => { const l = P.movie.lib(typeof a[0] === 'number' ? a[0] : lstr(a[0])); return l ? l.number : 0; });
  def('window', (a) => World.window(a[0]));
  def('open', (a) => { const w = a[0] instanceof Win ? a[0] : World.window(a[0]); if (w && w.open) w.open(); });
  def('close', (a) => { const w = a[0] instanceof Win ? a[0] : World.window(a[0]); if (w && w.close) w.close(); });
  def('forget', (a) => { const w = a[0] instanceof Win ? a[0] : World.window(a[0]); if (w && w.forget) w.forget(); });
  def('movetofront', (a) => { const w = a[0] instanceof Win ? a[0] : World.window(a[0]); if (w instanceof Win) World.toFront(w); });
  def('movetoback', (a) => { const w = a[0] instanceof Win ? a[0] : World.window(a[0]); if (w instanceof Win) World.toBack(w); });

  // --- Xtras ---
  def('openxlib closexlib openresfile closeresfile showxlib', () => undefined);
  def('xtra', (a) => new XtraRef(lstr(a[0])));
  def('new', (a, f, P) => {
    if (a[0] instanceof XtraRef) { if (a[0].name.toLowerCase() === 'fileio') return new FileIOX(); vm.warn('xtra ' + a[0].name); return undefined; }
    // new(script "name") -> parent-script instance, calls its "new" handler
    if (a[0] instanceof MemberRef) {
      const s = P.scriptOf(a[0].lib, a[0].num);
      if (!s) return undefined;
      const inst = new Instance(s, vm);
      const h = s.handlerMap.get('new');
      if (h) vm.invoke(f, s, h, [inst, ...a.slice(1)], true, inst, P);    // runs right after this call returns
      return inst;
    }
    return undefined;
  });
  def('script', (a, f, P) => P.resolveMember(a[0], 0) || undefined);
  // FileIO as plain functions: openFile(obj, ...) is dispatched to obj in VM.callName; these catch a void object
  def('openfile readfile closefile createfile writestring status error displaysave displayopen setfiltermask setfinderinfo filename readline readword readchar readtoken getlength getposition setposition',
    () => undefined);

  // --- math / types ---
  def('random', (a) => 1 + Math.floor(Math.random() * Math.max(1, n(a[0]))));
  def('abs', (a) => Math.abs(n(a[0])));
  def('integer', (a) => { const v = toNum(a[0]); return isNum(v) ? Math.round(v) : undefined; });
  def('float', (a) => n(a[0]) * 1.0);
  def('sqrt', (a) => Math.sqrt(n(a[0])));
  def('sin', (a) => Math.sin(n(a[0]))); def('cos', (a) => Math.cos(n(a[0]))); def('atan', (a) => Math.atan(n(a[0])));
  def('power', (a) => n(a[0]) ** n(a[1]));
  def('pi', () => Math.PI);
  def('max', (a) => Math.max(...(Array.isArray(a[0]) ? a[0] : a).map(n)));
  def('min', (a) => Math.min(...(Array.isArray(a[0]) ? a[0] : a).map(n)));
  def('string', (a) => lstr(a[0]));
  def('value', (a, f) => {
    const s = lstr(a[0]).trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    if (s.startsWith('[') || s.startsWith('"') || s.startsWith('#')) return parseLingoValue(s);
    if (!s) return undefined;
    return vm.lookupVar(f, s);
  });
  def('objectp', (a) => (a[0] instanceof Instance || (a[0] && a[0].xtraMethod) || Array.isArray(a[0]) || a[0] instanceof PropList || a[0] instanceof Win ? 1 : 0));
  def('stringp', (a) => (typeof a[0] === 'string' ? 1 : 0));
  def('integerp', (a) => (Number.isInteger(a[0]) ? 1 : 0));
  def('floatp', (a) => (typeof a[0] === 'number' && !Number.isInteger(a[0]) ? 1 : 0));
  def('symbolp', (a) => (a[0] instanceof Sym ? 1 : 0));
  def('voidp', (a) => (a[0] === undefined || a[0] === null ? 1 : 0));
  def('listp', (a) => (Array.isArray(a[0]) || a[0] instanceof PropList ? 1 : 0));
  def('ilk', (a) => {
    const v = a[0];
    const k = Array.isArray(v) ? 'list' : v instanceof PropList ? 'propList' : typeof v === 'string' ? 'string' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'float')
      : v instanceof LPoint ? 'point' : v instanceof LRect ? 'rect' : v instanceof Sym ? 'symbol' : v instanceof MemberRef ? 'member' : v instanceof Instance ? 'instance' : v instanceof Win ? 'window' : 'void';
    if (a.length > 1) return lstr(a[1]).toLowerCase() === k.toLowerCase() ? 1 : 0;
    return sym(k);
  });

  // --- strings ---
  def('length', (a) => lstr(a[0]).length);
  def('chars', (a) => lstr(a[0]).substring(n(a[1]) - 1, n(a[2])));
  def('offset', (a) => lstr(a[1]).toLowerCase().indexOf(lstr(a[0]).toLowerCase()) + 1);
  def('chartonum', (a) => { const s = lstr(a[0]); if (!s) return 0; const c = s.charCodeAt(0); return c < 128 ? c : sjisCode(s[0]); });
  def('numtochar', (a) => numToChar(n(a[0])));
  def('return', () => '\r');
  B.empty = () => '';
  def('space', () => ' '); def('tab', () => '\t'); def('quote', () => '"'); def('enter', () => '\x03');
  def('backspace', () => '\b');
  def('true', () => 1); def('false', () => 0); def('void', () => undefined);

  // --- lists ---
  def('list', (a) => a.slice());
  def('count', (a) => (Array.isArray(a[0]) ? a[0].length : a[0] instanceof PropList ? a[0].keys.length : 0));
  def('getat', (a) => (Array.isArray(a[0]) ? a[0][n(a[1]) - 1] : a[0] instanceof PropList ? a[0].vals[n(a[1]) - 1] : undefined));
  def('setat', (a) => { if (Array.isArray(a[0])) { const i = n(a[1]) - 1; while (a[0].length < i) a[0].push(0); a[0][i] = a[2]; } else if (a[0] instanceof PropList) a[0].vals[n(a[1]) - 1] = a[2]; });
  def('append', (a) => { if (Array.isArray(a[0])) a[0].push(a[1]); });
  def('add', (a) => { if (Array.isArray(a[0]) && a.length >= 3) { a[0].splice(Math.max(0, n(a[1]) - 1), 0, a[2]); return; } if (Array.isArray(a[0])) { if (a[0].sorted) { const i = a[0].findIndex((x) => lcmp(x, a[1]) > 0); a[0].splice(i < 0 ? a[0].length : i, 0, a[1]); } else a[0].push(a[1]); } });
  def('addat', (a) => { if (Array.isArray(a[0])) a[0].splice(n(a[1]) - 1, 0, a[2]); });
  def('deleteat', (a) => { if (Array.isArray(a[0])) a[0].splice(n(a[1]) - 1, 1); else if (a[0] instanceof PropList) { a[0].keys.splice(n(a[1]) - 1, 1); a[0].vals.splice(n(a[1]) - 1, 1); } });
  def('deleteone', (a) => { if (Array.isArray(a[0])) { const i = a[0].findIndex((x) => leq(x, a[1])); if (i >= 0) a[0].splice(i, 1); } });
  def('deleteprop', (a) => { const pl = a[0]; if (pl instanceof PropList) { const i = pl.keys.findIndex((k) => leq(k, a[1])); if (i >= 0) { pl.keys.splice(i, 1); pl.vals.splice(i, 1); } } });
  def('getpos', (a) => (Array.isArray(a[0]) ? a[0].findIndex((x) => leq(x, a[1])) + 1 : a[0] instanceof PropList ? a[0].vals.findIndex((x) => leq(x, a[1])) + 1 : 0));
  def('getone', (a) => (Array.isArray(a[0]) ? a[0].findIndex((x) => leq(x, a[1])) + 1 : a[0] instanceof PropList ? (a[0].keys[a[0].vals.findIndex((x) => leq(x, a[1]))] || 0) : 0));
  def('getprop getaprop', (a) => { const pl = a[0]; if (!(pl instanceof PropList)) return undefined; const i = pl.keys.findIndex((k) => leq(k, a[1])); return i >= 0 ? pl.vals[i] : undefined; });
  def('setprop setaprop addprop', (a) => { const pl = a[0]; if (!(pl instanceof PropList)) return; const i = pl.keys.findIndex((k) => leq(k, a[1])); if (i >= 0 && !(B.__adding)) pl.vals[i] = a[2]; else { pl.keys.push(a[1]); pl.vals.push(a[2]); } });
  def('getpropat', (a) => (a[0] instanceof PropList ? a[0].keys[n(a[1]) - 1] : undefined));
  def('findpos', (a) => (a[0] instanceof PropList ? a[0].keys.findIndex((k) => leq(k, a[1])) + 1 || undefined : undefined));
  def('getlast', (a) => (Array.isArray(a[0]) ? a[0][a[0].length - 1] : a[0] instanceof PropList ? a[0].vals[a[0].vals.length - 1] : undefined));
  def('sort', (a) => { if (Array.isArray(a[0])) { a[0].sort((x, y) => lcmp(x, y)); a[0].sorted = true; } });
  def('point', (a) => new LPoint(n(a[0]), n(a[1])));
  def('rect', (a) => (a.length === 2 && a[0] instanceof LPoint ? new LRect(a[0].h, a[0].v, a[1].h, a[1].v) : new LRect(n(a[0]), n(a[1]), n(a[2]), n(a[3]))));
  def('inside', (a) => { const p = a[0], r = a[1]; if (!(p instanceof LPoint) || !(r instanceof LRect)) return 0; return p.h >= r.l && p.v >= r.t && p.h < r.r && p.v < r.b ? 1 : 0; });
  def('intersect', (a) => { const x = a[0], y = a[1]; const r = new LRect(Math.max(x.l, y.l), Math.max(x.t, y.t), Math.min(x.r, y.r), Math.min(x.b, y.b)); return r.r > r.l && r.b > r.t ? r : new LRect(0, 0, 0, 0); });
  def('union', (a) => { const x = a[0], y = a[1]; return new LRect(Math.min(x.l, y.l), Math.min(x.t, y.t), Math.max(x.r, y.r), Math.max(x.b, y.b)); });
  def('offsetrect', (a) => new LRect(a[0].l + n(a[1]), a[0].t + n(a[2]), a[0].r + n(a[1]), a[0].b + n(a[2])));
  def('inflate', (a) => new LRect(a[0].l - n(a[1]), a[0].t - n(a[2]), a[0].r + n(a[1]), a[0].b + n(a[2])));
  def('map', (a) => a[0]);
}

// Shift-JIS code of a character (charToNum of a Japanese character in a Japanese Director)
const SJIS_ENC = (() => { let m = null; return () => m || (m = new Map()); })();
function sjisCode(ch) {
  const map = SJIS_ENC();
  if (map.has(ch)) return map.get(ch);
  const dec = new TextDecoder('shift_jis');
  for (let hi = 0x81; hi <= 0xfc; hi++) {
    if (hi > 0x9f && hi < 0xe0) continue;
    for (let lo = 0x40; lo <= 0xfc; lo++) {
      if (lo === 0x7f) continue;
      const c = dec.decode(new Uint8Array([hi, lo]));
      if (!map.has(c)) map.set(c, hi << 8 | lo);
    }
  }
  return map.get(ch) || 0;
}
function numToChar(v) {
  if (v < 128) return String.fromCharCode(v);
  if (v >= 0xa1 && v <= 0xdf) return new TextDecoder('shift_jis').decode(new Uint8Array([v]));
  if (v > 255) return new TextDecoder('shift_jis').decode(new Uint8Array([v >> 8, v & 0xff]));
  return String.fromCharCode(v);
}

// keyboard modifiers (the page updates them)
const Input = { shift: false, ctrl: false, alt: false };
// first player (for state shared by builtins such as the play stack)
const P0 = {};
