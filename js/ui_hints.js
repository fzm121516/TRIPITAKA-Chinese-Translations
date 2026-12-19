// "Where can I click" (Tab, the Hint tile, a long press): drawn over the stage in screen resolution.
//   exits: sprites whose cursor is one of the game's direction cursors (setfwdcursor / setbackcursor / ...);
//   people and things: sprites with a script that does something on a click (mouseDown / mouseUp);
//   "?" words: qkeyspritelist (sprites that have a dictionary article in the ? mode).
// The game's own menu strip at the top (Set, Info, ZINE, ?, route) is left out. With the "marks" setting small
// dots stay on the people and things all the time. Reads the game state only.
'use strict';

const UiHints = (() => {
  const T = (...a) => UiText.t(...a);
  let cv = null, until = 0, held = false, raf = 0, marksSig = '';
  const DIRS = [['fwdcursor', 'f'], ['backcursor', 'b'], ['leftcursor', 'l'], ['rightcursor', 'r']];

  function ensure() {
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.id = 'hintcv';
    document.getElementById('wrap').appendChild(cv);
    return cv;
  }

  // does a click on this sprite run anything? (the menu cover has empty mouseDown / mouseUp handlers)
  function acts(P, ch, sp) {
    const scripts = (P.instances.get(ch) || []).map((i) => i.script);
    const m = P.memberJ(sp.lib, sp.num);
    if (m && m.scriptId !== undefined) {
      const lib = P.movie.lib(sp.lib);
      const s = lib && lib.scripts.find((x) => x.number === m.scriptId);
      if (s) scripts.push(s);
    }
    for (const s of scripts) for (const ev of ['mouseup', 'mousedown']) {
      const h = s.handlerMap.get(ev);
      if (h && h.ops && h.ops.length > 1) return true;
    }
    return false;
  }

  function targets() {
    const P = World.stage;
    const out = { exits: [], things: [], words: [], any: false };
    if (!P || !P.movie || P.loading || !World.vm) return out;
    const g = World.vm.globals;
    const dirOf = new Map();
    for (const [k, d] of DIRS) { const c = g.get(k); if (Array.isArray(c) && c[0] instanceof MemberRef) dirOf.set(c[0].lib + ':' + c[0].num, d); }
    const qmode = truthy(g.get('qmode'));
    const saved = g.get('spritecursorlist');
    const qk = g.get('qkeyspritelist');
    const qkeys = new Set(Array.isArray(qk) ? qk.map(toNum) : qk ? [toNum(qk)] : []);
    for (const ch of [...P.sprites.keys()].sort((a, b) => a - b)) {
      const sp = P.sprites.get(ch);
      if (!sp || sp.visible === false || !sp.num) continue;
      const r = P.spriteRect(sp);
      if (!r || r.w < 2 || r.h < 2) continue;
      if (r.t < 34 && r.t + r.h <= 40) continue;                  // the game's menu strip
      const cur = qmode && Array.isArray(saved) ? saved[ch - 1] : sp.cursor;
      const d = Array.isArray(cur) && cur[0] instanceof MemberRef ? dirOf.get(cur[0].lib + ':' + cur[0].num) : null;
      const clickable = acts(P, ch, sp);
      if (qkeys.has(ch)) out.words.push({ ch, r, sp });
      if (d && clickable) out.exits.push({ ch, r, d, sp });
      else if (clickable) {
        if (r.w * r.h > STAGE_W * STAGE_H * 0.55) out.any = true;
        else out.things.push({ ch, r, sp });
      }
    }
    return out;
  }

  // ---------- drawing ----------
  function setup() {
    const c = ensure();
    const wrap = document.getElementById('wrap');
    const dpr = devicePixelRatio || 1, w = wrap.clientWidth, h = wrap.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    const k = c.width / STAGE_W;
    return { g, k, px: dpr };
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function silhouette(P, sp, r, k, color) {
    // the sprite's own shape (matte inks), filled with a colour; null for plain rectangles
    const m = P.memberJ(sp.lib, sp.num);
    if (!m || m.type !== 'bitmap' || ![1, 8, 9, 36].includes(sp.ink)) return null;
    let img = null;
    try { img = P.bitmapImage(sp, m, P.palette(-1)); } catch (_) { img = null; }
    if (!img || !img.width) return null;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(r.w * k)); c.height = Math.max(1, Math.round(r.h * k));
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function arrow(g, cx, cy, d, s) {
    const a = { f: -Math.PI / 2, b: Math.PI / 2, l: Math.PI, r: 0 }[d] || 0;
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.beginPath(); g.moveTo(s * 0.55, 0); g.lineTo(-s * 0.15, -s * 0.45); g.lineTo(-s * 0.15, -s * 0.18); g.lineTo(-s * 0.5, -s * 0.18);
    g.lineTo(-s * 0.5, s * 0.18); g.lineTo(-s * 0.15, s * 0.18); g.lineTo(-s * 0.15, s * 0.45); g.closePath(); g.fill();
    g.restore();
  }
  function label(g, text, x, y, size, align) {
    g.font = '600 ' + size + 'px system-ui, "Yu Gothic", sans-serif';
    const w = g.measureText(text).width, pad = size * 0.4, h = size * 1.45;
    let lx = align === 'center' ? x - w / 2 - pad : x;
    lx = Math.max(2, Math.min(g.canvas.width - w - pad * 2 - 2, lx));
    const ly = Math.max(2, Math.min(g.canvas.height - h - 2, y));
    g.fillStyle = 'rgba(10, 8, 6, 0.78)'; rr(g, lx, ly, w + pad * 2, h, h / 2); g.fill();
    g.fillStyle = '#f3e7c9'; g.textBaseline = 'middle'; g.fillText(text, lx + pad, ly + h / 2 + 0.5);
  }

  function drawFull(alpha) {
    const P = World.stage, t = targets();
    const { g, k, px } = setup();
    g.globalAlpha = alpha;
    const gold = '#f2c14e', cyan = '#6fe3ff';
    const fs = Math.max(11, Math.min(18, 11 * k)) * (px > 1 ? 1 : 1);
    // people and things: glow round their shape
    for (const it of t.things) {
      const r = it.r, x = r.l * k, y = r.t * k, w = r.w * k, h = r.h * k;
      const sil = silhouette(P, it.sp, r, k, cyan);
      g.save();
      g.shadowColor = cyan; g.shadowBlur = 10 * px;
      if (sil) { for (let i = 0; i < 2; i++) g.drawImage(sil, x, y); g.globalAlpha = alpha * 0.45; g.shadowBlur = 0; g.drawImage(sil, x, y); }
      else { g.strokeStyle = cyan; g.lineWidth = 2.5 * px; rr(g, x + 2, y + 2, w - 4, h - 4, 8 * px); g.stroke(); }
      g.restore();
      const cx = x + w / 2, cy = y + Math.min(h / 2, 28 * px);
      g.fillStyle = 'rgba(10, 8, 6, 0.8)'; g.beginPath(); g.arc(cx, cy, 11 * px, 0, Math.PI * 2); g.fill();
      g.strokeStyle = cyan; g.lineWidth = 2 * px; g.beginPath(); g.arc(cx, cy, 8 * px, 0, Math.PI * 2); g.stroke();
      g.fillStyle = cyan; g.beginPath(); g.arc(cx, cy, 3.5 * px, 0, Math.PI * 2); g.fill();
    }
    // exits: a dashed frame and an arrow
    for (const it of t.exits) {
      const r = it.r, x = r.l * k, y = r.t * k, w = r.w * k, h = r.h * k;
      g.save();
      g.strokeStyle = gold; g.lineWidth = 2 * px; g.setLineDash([7 * px, 5 * px]);
      g.fillStyle = 'rgba(242, 193, 78, 0.10)';
      rr(g, x + 2, y + 2, w - 4, h - 4, 10 * px); g.fill(); g.stroke();
      g.restore();
      const cx = x + w / 2, cy = y + h / 2, s = Math.max(22, Math.min(44, Math.min(w, h) * 0.5)) * Math.min(1.6, px);
      g.fillStyle = 'rgba(10, 8, 6, 0.75)'; g.beginPath(); g.arc(cx, cy, s * 0.72, 0, Math.PI * 2); g.fill();
      g.fillStyle = gold; arrow(g, cx, cy, it.d, s);
      label(g, T('hint.' + it.d), cx, cy + s * 0.8, fs * px, 'center');
    }
    // words of the "?" mode
    for (const it of t.words) {
      const r = it.r, x = (r.l + r.w) * k, y = r.t * k;
      g.fillStyle = '#ffde59'; g.beginPath(); g.arc(x - 6 * px, y + 6 * px, 9 * px, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#1a1206'; g.font = '700 ' + (12 * px) + 'px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('?', x - 6 * px, y + 6.5 * px); g.textAlign = 'start';
    }
    // a line at the bottom: what the marks mean, or that there is nothing to click
    const msg = t.exits.length || t.things.length ? T('hint.legend') : t.any ? T('hint.any') : T('hint.none');
    label(g, msg, 8 * px, g.canvas.height - fs * px * 1.45 - 8 * px, fs * px, 'left');
    g.globalAlpha = 1;
  }

  function drawMarks() {
    const t = targets();
    const sig = t.things.map((x) => x.ch + ':' + Math.round(x.r.l) + ':' + Math.round(x.r.t)).join('|') + '/' + (cv ? cv.width : 0);
    if (sig === marksSig) return;
    marksSig = sig;
    const { g, k, px } = setup();
    for (const it of t.things) {
      const r = it.r, cx = (r.l + r.w / 2) * k, cy = (r.t + Math.min(r.h / 2, 24)) * k;
      g.fillStyle = 'rgba(10, 8, 6, 0.6)'; g.beginPath(); g.arc(cx, cy, 6 * px, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#6fe3ff'; g.beginPath(); g.arc(cx, cy, 3.5 * px, 0, Math.PI * 2); g.fill();
    }
  }

  function clear() { marksSig = ''; if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); }

  function frame() {
    raf = 0;
    const now = performance.now();
    if (held || now < until) {
      const left = held ? 1 : Math.min(1, (until - now) / 500);
      drawFull(left);
      raf = requestAnimationFrame(frame);
      return;
    }
    marksSig = '';
    if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    if (UiMenu.opt('marks')) drawMarks();
  }

  return {
    // show for a while (Tab, the tile, a long press)
    flash(ms = 2600) { until = performance.now() + ms; if (!raf) raf = requestAnimationFrame(frame); },
    hold(on) { held = on; if (!on) until = Math.max(until, performance.now() + 500); if (!raf) raf = requestAnimationFrame(frame); },
    get active() { return held || performance.now() < until; },
    tick() { if (!raf && !(held || performance.now() < until)) { if (UiMenu.opt('marks')) drawMarks(); else if (marksSig) clear(); } },
    // the size or the "marks" setting changed: wipe what is drawn, then draw again if the marks are on
    resize() { clear(); this.tick(); },
    targets,
  };
})();
