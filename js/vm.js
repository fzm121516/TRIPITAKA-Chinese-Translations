// Lingo bytecode virtual machine for Director 5/6 (TRIPITAKA). Based on the Cosmology of Kyoto VM (D4):
// resumable (the call stack is our own data, so a script that polls the mouse in a loop yields back to the
// browser and continues on the next animation frame). Differences for D5/D6: variable and literal indexes are
// stored as index * 8, field / member references carry a castLib, tell blocks address windows, parent scripts
// and behaviours are script instances with properties.
'use strict';

class Sym { constructor(name) { this.name = name; } toString() { return '#' + this.name; } }
const SYMS = new Map();
function sym(name) { const k = name.toLowerCase(); if (!SYMS.has(k)) SYMS.set(k, new Sym(name)); return SYMS.get(k); }

class PropList { constructor(keys = [], vals = []) { this.keys = keys; this.vals = vals; } }
class ArgList { constructor(args, noRet) { this.args = args; this.noRet = noRet; } }
class VarRef { constructor(kind, name) { this.kind = kind; this.name = name; } }

class LPoint {
  constructor(h, v) { this.h = h; this.v = v; }
  lingoString() { return 'point(' + lstr(this.h) + ', ' + lstr(this.v) + ')'; }
}
class LRect {
  constructor(l, t, r, b) { this.l = l; this.t = t; this.r = r; this.b = b; }
  get w() { return this.r - this.l; }
  get h() { return this.b - this.t; }
  lingoString() { return 'rect(' + [this.l, this.t, this.r, this.b].map(lstr).join(', ') + ')'; }
}
// member reference: castLib number (1-based) and member number
class MemberRef {
  constructor(lib, num) { this.lib = lib; this.num = num; }
  lingoString() { return '(member ' + this.num + ' of castLib ' + this.lib + ')'; }
}

const truthy = (v) => !(v === undefined || v === null || v === 0 || v === false || v === '');
const isNum = (v) => typeof v === 'number';
function toNum(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') { const n = parseFloat(v); return isNaN(n) ? v : n; }
  if (v === undefined || v === null) return 0;
  return v;
}
function lstr(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0');
  if (v instanceof Sym) return v.name;
  if (Array.isArray(v)) return '[' + v.map(lrepr).join(', ') + ']';
  if (v instanceof PropList) return '[' + (v.keys.length ? v.keys.map((k, i) => lrepr(k) + ': ' + lrepr(v.vals[i])).join(', ') : ':') + ']';
  if (v && v.lingoString) return v.lingoString();
  return String(v);
}
function lrepr(v) { return typeof v === 'string' ? '"' + v + '"' : v instanceof Sym ? '#' + v.name : lstr(v); }
function leq(a, b) {
  if (typeof a === 'string' || typeof b === 'string') {
    if (isNum(a) || isNum(b)) { const x = toNum(a), y = toNum(b); if (isNum(x) && isNum(y)) return x === y; }
    return lstr(a).toLowerCase() === lstr(b).toLowerCase();
  }
  if (a instanceof Sym || b instanceof Sym) return a === b;
  if (a === undefined || a === null) return b === undefined || b === null || b === 0;
  if (b === undefined || b === null) return a === 0;
  if (a instanceof LPoint && b instanceof LPoint) return a.h === b.h && a.v === b.v;
  if (a instanceof LRect && b instanceof LRect) return a.l === b.l && a.t === b.t && a.r === b.r && a.b === b.b;
  if (a instanceof MemberRef && b instanceof MemberRef) return a.lib === b.lib && a.num === b.num;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => leq(x, b[i]));
  return a === b;
}
function lcmp(a, b) {
  if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0;
  const x = toNum(a), y = toNum(b);
  return x < y ? -1 : x > y ? 1 : 0;
}
function arith(op, a, b) {
  // point / rect arithmetic (point(1,2) + point(3,4), rect + rect)
  if (a instanceof LPoint || b instanceof LPoint) {
    const p = (v) => (v instanceof LPoint ? [v.h, v.v] : [toNum(v), toNum(v)]);
    const [x1, y1] = p(a), [x2, y2] = p(b);
    return new LPoint(arith(op, x1, x2), arith(op, y1, y2));
  }
  if (a instanceof LRect || b instanceof LRect) {
    const r = (v) => (v instanceof LRect ? [v.l, v.t, v.r, v.b] : [toNum(v), toNum(v), toNum(v), toNum(v)]);
    const x = r(a), y = r(b);
    return new LRect(...x.map((v, i) => arith(op, v, y[i])));
  }
  a = toNum(a); b = toNum(b);
  if (!isNum(a) || !isNum(b)) return 0;
  switch (op) {
    case 'add': return a + b;
    case 'sub': return a - b;
    case 'mul': return a * b;
    case 'div': if (b === 0) return 0; return Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b;
    case 'mod': if (b === 0) return 0; return Math.trunc(a) % Math.trunc(b);
  }
  return 0;
}

// Chunk expressions: chars, words, items, lines (1-based, 0 = not given)
function chunkOf(str, spec, delim = ',') {
  let s = lstr(str);
  const pick = (parts, a, b) => { if (!a) return null; if (a < 0) a = parts.length; if (!b || b < a) b = a; return parts.slice(a - 1, b); };
  if (spec.firstLine) { const r = pick(s.split(/\r\n|\r|\n/), spec.firstLine, spec.lastLine); s = r ? r.join('\r') : ''; }
  if (spec.firstItem) { const r = pick(s.split(delim), spec.firstItem, spec.lastItem); s = r ? r.join(delim) : ''; }
  if (spec.firstWord) { const r = pick(s.split(/[ \t\r\n]+/).filter((w) => w), spec.firstWord, spec.lastWord); s = r ? r.join(' ') : ''; }
  if (spec.firstChar) { let a = spec.firstChar; if (a < 0) a = s.length; const b = spec.lastChar && spec.lastChar >= a ? spec.lastChar : a; s = s.substring(a - 1, b); }
  return s;
}

// Script instance: parent-script object (new(script "x")) or behaviour on a sprite / the frame script channel
class Instance {
  constructor(script, vm) {
    this.script = script; this.vm = vm; this.props = new Map();
    for (const p of script.properties) if (p) this.props.set(p.toLowerCase(), undefined);
  }
  handler(name) {
    let o = this;
    for (let i = 0; o && i < 20; i++) {
      const h = o.script.handlerMap.get(name);
      if (h) return { obj: o, h };
      o = o.props.get('ancestor');
      if (!(o instanceof Instance)) break;
    }
    return null;
  }
  lingoString() { return '<offspring ' + (this.script.memberName || 'script') + '>'; }
}

class Frame {
  constructor(script, handler, args, me) {
    this.script = script; this.handler = handler; this.ops = handler.ops;
    this.pc = 0; this.stack = []; this.args = args; this.locals = new Map(); this.me = me;
    this.noRet = false; this.tells = [];
  }
}

class VM {
  constructor(player) {
    this.p = player;           // the stage player (globals and movie handlers are shared by all windows)
    this.globals = new Map();
    this.calls = [];
    this.result = undefined;
    this.warned = new Set();
    this.builtins = {};
  }
  warn(msg) { if (!this.warned.has(msg)) { this.warned.add(msg); console.warn('[lingo]', msg); if (this.p.debug) this.p.debug('? ' + msg); } }
  get running() { return this.calls.length > 0; }

  // the player (stage or window) whose movie a frame runs in
  ctx(f) { return (f && f.ctx) || this.p; }

  call(script, handler, args = [], me = null, ctx = null) {
    const f = new Frame(script, handler, args, me);
    f.ctx = ctx;
    this.calls.push(f);
    return f;
  }

  run(budget = 200000) {
    this.yieldRequested = false;
    World.runStart = performance.now();
    while (this.calls.length) {
      if (--budget <= 0 || this.yieldRequested || this.suspended) return false;
      const f = this.calls[this.calls.length - 1];
      if (f.pc >= f.ops.length) { this.finish(f, undefined); continue; }
      const ins = f.ops[f.pc++];
      const isCall = ins.op === 'extcall' || ins.op === 'objcallv4' || ins.op === 'localcall' || ins.op === 'tellcall' || ins.op === 'objcall';
      const snapshot = isCall ? f.stack.slice() : null;
      try { this.exec(f, ins); } catch (e) {
        if (e && e.suspend && snapshot) {
          f.stack.length = 0; f.stack.push(...snapshot); f.pc--;
          this.suspended = true;
          e.suspend.then(() => { this.suspended = false; }, () => { this.suspended = false; });
          return false;
        }
        console.error(e, f, ins);
        if (this.p.debug) this.p.debug('Ошибка Lingo в ' + f.handler.name + ' (' + (f.script.where || '') + ', ' + ins.op + ' ' + ins.arg + ' @' + ins.pos + '): ' + e.message);
        this.calls.length = 0;
        return true;
      }
    }
    return true;
  }

  finish(f, value) {
    this.calls.pop();
    if (f.returnInstance) value = f.me;
    if (value !== undefined || f.returnInstance) this.result = value;
    const caller = this.calls[this.calls.length - 1];
    if (caller && !f.noRet) caller.stack.push(value);
    if (f.onDone) f.onDone(value);
  }

  jumpTo(f, pos) { const i = f.handler.byPos.get(pos); if (i === undefined) throw new Error('bad jump ' + pos); f.pc = i; }

  exec(f, ins) {
    const S = f.stack, pop = () => S.pop(), push = (v) => S.push(v);
    const { op, arg } = ins;
    const P = this.ctx(f);
    switch (op) {
      case 'ret': this.finish(f, undefined); return;
      case 'retfactory': this.finish(f, f.me); return;
      case 'pushzero': push(0); return;
      case 'mul': case 'add': case 'sub': case 'div': case 'mod': { const b = pop(), a = pop(); push(arith(op, a, b)); return; }
      case 'inv': { const a = pop(); if (a instanceof LPoint || a instanceof LRect) push(arith('mul', a, -1)); else { const v = toNum(a); push(isNum(v) ? -v : 0); } return; }
      case 'joinstr': { const b = pop(), a = pop(); push(lstr(a) + lstr(b)); return; }
      case 'joinpadstr': { const b = pop(), a = pop(); push(lstr(a) + ' ' + lstr(b)); return; }
      case 'lt': { const b = pop(), a = pop(); push(lcmp(a, b) < 0 ? 1 : 0); return; }
      case 'lteq': { const b = pop(), a = pop(); push(lcmp(a, b) <= 0 ? 1 : 0); return; }
      case 'gt': { const b = pop(), a = pop(); push(lcmp(a, b) > 0 ? 1 : 0); return; }
      case 'gteq': { const b = pop(), a = pop(); push(lcmp(a, b) >= 0 ? 1 : 0); return; }
      case 'eq': { const b = pop(), a = pop(); push(leq(a, b) ? 1 : 0); return; }
      case 'nteq': { const b = pop(), a = pop(); push(leq(a, b) ? 0 : 1); return; }
      case 'and': { const b = pop(), a = pop(); push(truthy(a) && truthy(b) ? 1 : 0); return; }
      case 'or': { const b = pop(), a = pop(); push(truthy(a) || truthy(b) ? 1 : 0); return; }
      case 'not': push(truthy(pop()) ? 0 : 1); return;
      case 'containsstr': { const b = pop(), a = pop(); push(lstr(a).toLowerCase().includes(lstr(b).toLowerCase()) ? 1 : 0); return; }
      case 'contains0str': { const b = pop(), a = pop(); push(lstr(a).toLowerCase().startsWith(lstr(b).toLowerCase()) ? 1 : 0); return; }
      case 'getchunk': { const str = pop(); const spec = this.popChunkSpec(S); push(chunkOf(str, spec, P.itemDelimiter)); return; }
      case 'hilitechunk': { const lib = pop(), fld = pop(); const spec = this.popChunkSpec(S); P.hiliteChunk(fld, lib, spec); return; }
      case 'ontospr': { const b = pop(), a = pop(); push(P.spritesIntersect(a, b) ? 1 : 0); return; }
      case 'intospr': { const b = pop(), a = pop(); push(P.spriteWithin(a, b) ? 1 : 0); return; }
      case 'getfield': { const lib = pop(), fld = pop(); push(P.fieldText(fld, lib)); return; }
      case 'starttell': { const w = pop(); f.tells.push(w); return; }
      case 'endtell': f.tells.pop(); return;
      case 'pushlist': push(pop().args.slice()); return;
      case 'pushproplist': { const a = pop().args; const pl = new PropList(); for (let i = 0; i + 1 < a.length; i += 2) { pl.keys.push(a[i]); pl.vals.push(a[i + 1]); } push(pl); return; }
      case 'swap': { const b = pop(), a = pop(); push(b); push(a); return; }
      case 'pushint8': case 'pushint16': case 'pushint32': push(arg); return;
      case 'pushfloat32': { const dv = new DataView(new ArrayBuffer(4)); dv.setUint32(0, arg); push(dv.getFloat32(0)); return; }
      case 'pusharglist': case 'pusharglistnoret': { const args = arg ? S.splice(S.length - arg, arg) : []; push(new ArgList(args, op === 'pusharglistnoret')); return; }
      case 'pushcons': push(ins.lk ? Lang.literal(ins.lk, ins.x) : ins.x); return;
      case 'pushsymb': push(sym(ins.x)); return;
      case 'pushvarref': push(new VarRef('name', ins.x)); return;
      case 'getglobal': case 'getglobal2': push(this.globals.get(ins.x.toLowerCase())); return;
      case 'setglobal': case 'setglobal2': this.globals.set(ins.x.toLowerCase(), pop()); return;
      case 'getprop': { const n = ins.x.toLowerCase(); push(f.me ? f.me.props.get(n) : this.globals.get(n)); return; }
      case 'setprop': { const n = ins.x.toLowerCase(); const v = pop(); if (f.me) f.me.props.set(n, v); else this.globals.set(n, v); return; }
      case 'getparam': push(f.args[arg >> 3]); return;
      case 'setparam': f.args[arg >> 3] = pop(); return;
      case 'getlocal': push(f.locals.get(arg >> 3)); return;
      case 'setlocal': f.locals.set(arg >> 3, pop()); return;
      case 'jmp': this.jumpTo(f, ins.pos + arg); return;
      case 'endrepeat': this.jumpTo(f, ins.pos - arg); if (this.p.pollingYield && this.p.pollingYield()) this.yieldRequested = true; return;
      case 'jmpifz': if (!truthy(pop())) this.jumpTo(f, ins.pos + arg); return;
      case 'localcall': { const al = pop(); this.invoke(f, f.script, f.script.handlers[arg], al.args, al.noRet, f.me); return; }
      case 'extcall': { const al = pop(); this.callName(f, ins.x, al.args, al.noRet); return; }
      case 'thebuiltin': { const al = pop(); this.callName(f, ins.x, al.args, false, true); return; }
      case 'tellcall': {
        const al = pop();
        const target = f.tells[f.tells.length - 1];
        const wp = target && target.player ? target.player : P;
        this.callName(f, ins.x, al.args, al.noRet, false, wp);
        return;
      }
      case 'objcall': { const al = pop(); const obj = al.args[0]; this.callMethod(f, obj, ins.x, al.args.slice(1), al.noRet); return; }
      case 'objcallv4': {
        const ref = pop(); const al = pop();
        let obj;
        if (ref instanceof VarRef) obj = arg === 1 ? this.globals.get(ref.name.toLowerCase()) : this.lookupVar(f, ref.name);
        else if (arg === 5) obj = f.locals.get(toNum(ref) >> 3);
        else if (arg === 4) obj = f.args[toNum(ref) >> 3];
        else obj = ref;
        const method = al.args[0];
        this.callMethod(f, obj, method instanceof Sym ? method.name : lstr(method), al.args.slice(1), al.noRet);
        return;
      }
      case 'put': P.put(f, arg, S, this); return;
      case 'putchunk': P.putChunk(f, arg, S, this); return;
      case 'deletechunk': P.deleteChunk(f, arg, S, this); return;
      case 'get': push(P.theGet(arg, S, this, f)); return;
      case 'set': P.theSet(arg, S, this, f); return;
      case 'getmovieprop': push(P.movieProp(ins.x, f)); return;
      case 'setmovieprop': P.setMovieProp(ins.x, pop(), f); return;
      case 'getobjprop': { const o = pop(); push(this.objProp(o, ins.x, f)); return; }
      case 'setobjprop': { const v = pop(), o = pop(); this.setObjProp(o, ins.x, v, f); return; }
      case 'peek': push(S[S.length - 1 - arg]); return;
      case 'pop': for (let i = 0; i < arg; i++) pop(); return;
      case 'pushchunkvarref': push(pop()); return;
      default: this.warn('неизвестная операция ' + op); return;
    }
  }

  popChunkSpec(S) {
    const spec = {};
    spec.lastLine = toNum(S.pop()); spec.firstLine = toNum(S.pop());
    spec.lastItem = toNum(S.pop()); spec.firstItem = toNum(S.pop());
    spec.lastWord = toNum(S.pop()); spec.firstWord = toNum(S.pop());
    spec.lastChar = toNum(S.pop()); spec.firstChar = toNum(S.pop());
    return spec;
  }

  lookupVar(f, name) {
    const k = name.toLowerCase();
    const ai = f.handler.args.findIndex((a) => a && a.toLowerCase() === k);
    if (ai >= 0) return f.args[ai];
    const li = f.handler.locals.findIndex((a) => a && a.toLowerCase() === k);
    if (li >= 0) return f.locals.get(li);
    if (f.me && f.me.props.has(k)) return f.me.props.get(k);
    return this.globals.get(k);
  }

  invoke(f, script, handler, args, noRet, me = null, ctx = null) {
    const nf = new Frame(script, handler, args.slice(), me);
    nf.noRet = noRet;
    nf.ctx = ctx || (f && f.ctx) || null;
    this.calls.push(nf);
    return nf;
  }

  // Call by name: script handler of the current movie (in the given player), builtin, or a method of the object
  // given as first argument (FileIO: openFile(obj, ...)).
  callName(f, name, args, noRet, isThe = false, ctx = null) {
    const lname = name.toLowerCase();
    const P = ctx || this.ctx(f);
    if (lname === 'return' && !isThe) { this.finish(f, args[0]); return; }
    const ov = !isThe && P.overrides && P.overrides[lname];
    if (ov) { const r = ov(args, f); if (!noRet) f.stack.push(r); if (r !== undefined) this.result = r; return; }
    if (!isThe) {
      // a call with "me" (an instance) first is a method call on it: handler of its script or its ancestors
      if (args[0] instanceof Instance) {
        const hit = args[0].handler(lname);
        if (hit) { this.invoke(f, hit.obj.script, hit.h, args, noRet, hit.obj, P); return; }
      }
      if (args[0] && args[0].xtraMethod) {
        const r = args[0].xtraMethod(lname, args.slice(1), this, P);
        if (r !== XTRA_NONE) { if (!noRet) f.stack.push(r); return; }
      }
      const h = P.findMovieHandler(lname);
      if (h) { this.invoke(f, h.script, h.handler, args, noRet, null, P); return; }
    }
    const b = this.builtins[(isThe ? 'the ' : '') + lname] || (isThe ? this.builtins[lname] : null);
    if (b) {
      const r = b.apply(this, [args, f, P]);
      if (!noRet) f.stack.push(r);
      return;
    }
    this.warn('нет обработчика/функции ' + (isThe ? 'the ' : '') + name);
    if (!noRet) f.stack.push(undefined);
  }

  callMethod(f, obj, method, args, noRet) {
    const m = method.toLowerCase();
    if (obj instanceof Instance) {
      const hit = obj.handler(m);
      if (hit) { this.invoke(f, hit.obj.script, hit.h, [obj, ...args], noRet, hit.obj); return; }
    }
    if (obj && obj.xtraMethod) {
      const r = obj.xtraMethod(m, args, this, this.ctx(f));
      if (!noRet) f.stack.push(r === XTRA_NONE ? undefined : r);
      return;
    }
    // list methods called as obj.method / call
    const b = this.builtins[m];
    if (b) { const r = b.apply(this, [[obj, ...args], f, this.ctx(f)]); if (!noRet) f.stack.push(r); return; }
    this.warn('метод ' + method + ' у ' + lstr(obj));
    if (!noRet) f.stack.push(undefined);
  }

  objProp(o, name, f) {
    const k = name.toLowerCase();
    const P = this.ctx(f);
    if (o instanceof Instance) return o.props.get(k);
    if (o instanceof LRect) {
      switch (k) {
        case 'left': return o.l; case 'top': return o.t; case 'right': return o.r; case 'bottom': return o.b;
        case 'width': return o.w; case 'height': return o.h;
      }
    }
    if (o instanceof LPoint) { if (k === 'loch') return o.h; if (k === 'locv') return o.v; }
    if (Array.isArray(o)) { if (k === 'count') return o.length; if (k === 'ilk') return sym('list'); }
    if (o instanceof PropList) { if (k === 'count') return o.keys.length; }
    if (o instanceof MemberRef) return P.memberProp(o, k);
    if (o && o.getProp) return o.getProp(k, this);
    if (typeof o === 'string' && k === 'length') return o.length;
    this.warn('свойство ' + name + ' у ' + lstr(o));
    return undefined;
  }
  setObjProp(o, name, v, f) {
    const k = name.toLowerCase();
    const P = this.ctx(f);
    if (o instanceof Instance) { o.props.set(k, v); return; }
    if (o instanceof MemberRef) { P.setMemberProp(o, k, v); return; }
    if (o && o.setProp) { o.setProp(k, v, this); return; }
    this.warn('установка свойства ' + name + ' у ' + lstr(o));
  }
}

const XTRA_NONE = Symbol('none');
