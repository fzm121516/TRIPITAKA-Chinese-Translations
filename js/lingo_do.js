// "do" strings of TRIPITAKA (button scripts passed to pushBtn): go commands, "tell the stage to ...", and
// handler calls with literal arguments ("setListScroll "list7", 104").
'use strict';

const LingoDo = {
  run(src, f, P) {
    let s = lstr(src).trim();
    if (!s) return;
    const vm = World.vm;
    let m = s.match(/^tell\s+the\s+stage\s+to\s+(.*)$/i);
    if (m) { this.run(m[1], f, World.stage); return; }
    m = s.match(/^tell\s+window\s*\(?\s*"([^"]*)"\s*\)?\s+to\s+(.*)$/i);
    if (m) { const w = World.window(m[1]); this.run(m[2], f, (w && w.player) || P); return; }
    const args = this.args.bind(this);
    // set the <prop> of window "<name>" = <value>   /   set the <prop> of sprite <n> = <value>
    m = s.match(/^set\s+the\s+(\w+)\s+of\s+(window|sprite)\s*\(?\s*("[^"]*"|\d+)\s*\)?\s*(=|to)\s*(.+)$/i);
    if (m) {
      let v = m[5].trim();
      v = /^(false)$/i.test(v) ? 0 : /^(true)$/i.test(v) ? 1 : args(v)[0];
      const target = m[3].replace(/"/g, '');
      if (m[2].toLowerCase() === 'window') { const w = World.window(target); if (w && w.setProp) w.setProp(m[1].toLowerCase(), v); }
      else P.setSpriteProp(+target, SPRITE_PROPS[Object.keys(SPRITE_PROPS).find((k) => SPRITE_PROPS[k].toLowerCase() === m[1].toLowerCase())] || m[1], v);
      return;
    }
    m = s.match(/^go\s+(to\s+)?(.*)$/i);
    if (m) {
      let rest = m[2].trim();
      let mv = null, fr = null;
      const mm = rest.match(/^(?:frame\s+)?(.*?)\s*of\s+movie\s+(.*)$/i);
      if (mm) { fr = args(mm[1])[0]; mv = args(mm[2])[0]; } else {
        const m2 = rest.match(/^movie\s+(.*)$/i);
        if (m2) mv = args(m2[1])[0];
        else {
          rest = rest.replace(/^frame\s+/i, '');
          const lw = rest.toLowerCase();
          fr = lw === 'next' ? sym('next') : lw === 'loop' ? sym('loop') : lw === 'previous' ? sym('previous') : args(rest)[0];
        }
      }
      P.goTo(fr === null ? 1 : fr, mv === null ? undefined : mv);
      vm.yieldRequested = true;
      return;
    }
    m = s.match(/^([A-Za-z_][\w]*)\s*(.*)$/);
    if (!m) { vm.warn('do ' + s); return; }
    const name = m[1];
    let a = m[2].trim();
    if (a.startsWith('(') && a.endsWith(')')) a = a.slice(1, -1);
    vm.callName(f, name, args(a), true, false, P);
  },
  // comma-separated literals: "x", 12, #sym, [list]
  args(s) {
    const out = [];
    let i = 0;
    s = s.trim();
    while (i < s.length) {
      while (s[i] === ' ' || s[i] === ',') i++;
      if (i >= s.length) break;
      let j = i;
      if (s[i] === '"') { j = s.indexOf('"', i + 1); if (j < 0) j = s.length; out.push(s.slice(i + 1, j)); i = j + 1; continue; }
      if (s[i] === '[') { let d = 0; for (j = i; j < s.length; j++) { if (s[j] === '[') d++; else if (s[j] === ']' && --d === 0) break; } out.push(parseLingoValue(s.slice(i, j + 1))); i = j + 1; continue; }
      while (j < s.length && s[j] !== ',') j++;
      const t = s.slice(i, j).trim();
      if (/^-?\d+(\.\d+)?$/.test(t)) out.push(parseFloat(t));
      else if (t.startsWith('#')) out.push(sym(t.slice(1)));
      else out.push(World.vm.globals.has(t.toLowerCase()) ? World.vm.globals.get(t.toLowerCase()) : t);
      i = j;
    }
    return out;
  },
};
