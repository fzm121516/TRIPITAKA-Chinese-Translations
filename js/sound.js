// Sound channels (Web Audio). Cast sounds are plain PCM from the converter: 8-bit unsigned or 16-bit signed
// big-endian, mono or stereo. Channel volumes 0..255 like Director; the master volume follows the soundLevel.
'use strict';

const Sound = (() => {
  const channels = new Map();     // ch -> {src, gain, playing, fromScore, key}
  const buffers = new Map();      // lib key:num -> AudioBuffer
  const vols = new Map();         // ch -> 0..255
  let ctx = null, master = null;

  function audio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.connect(ctx.destination);
      applyMaster();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function applyMaster() { if (master) master.gain.value = World.muted ? 0 : World.volume * (World.uiVolume === undefined ? 1 : World.uiVolume); }   // ui hook: uiVolume = the page's overall volume

  function bufferFor(lib, num, m) {
    const key = lib.key + ':' + num;
    if (buffers.has(key)) return buffers.get(key);
    const s = m.snd;
    const raw = lib.file.bytes(s.at);
    const chs = s.channels || 1, bits = s.bits || 8;
    const frames = Math.floor(raw.length / (chs * bits / 8));
    const a = audio();
    const buf = a.createBuffer(chs, Math.max(1, frames), s.rate || 22050);
    for (let c = 0; c < chs; c++) {
      const out = buf.getChannelData(c);
      if (bits === 8) for (let i = 0; i < frames; i++) out[i] = (raw[i * chs + c] - 128) / 128;
      else for (let i = 0; i < frames; i++) { const o = (i * chs + c) * 2; const v = (raw[o] << 8 | raw[o + 1]) << 16 >> 16; out[i] = v / 32768; }
    }
    buffers.set(key, buf);
    return buf;
  }

  function stop(ch) {
    const e = channels.get(ch);
    if (e) { try { e.src.stop(); } catch (_) {} e.playing = false; channels.delete(ch); }
  }

  function playMember(P, ch, libRef, num, fromScore = true) {
    const lib = P.movie.lib(libRef) || P.movie.libs.find((l) => l.member(num));
    const m = lib && lib.member(num);
    if (!m || !m.snd) { stop(ch); return; }
    const a = audio();
    stop(ch);
    const src = a.createBufferSource();
    src.buffer = bufferFor(lib, num, m);
    src.loop = !!m.loop;
    const gain = a.createGain();
    gain.gain.value = (vols.has(ch) ? vols.get(ch) : 255) / 255;
    src.connect(gain); gain.connect(master);
    const e = { src, gain, playing: true, fromScore, key: lib.key + ':' + num, loop: src.loop, t0: a.currentTime, dur: src.buffer.duration };
    src.onended = () => { e.playing = false; if (channels.get(ch) === e) channels.delete(ch); };
    channels.set(ch, e);
    src.start();
  }

  return {
    audio, applyMaster, stop, playMember,
    busy(ch) { const e = channels.get(toNum(ch)); return !!(e && e.playing); },
    // for the score's "wait for the end of sound N": a looping sound counts as ended after one round
    waiting(ch) { const e = channels.get(toNum(ch)); return !!(e && e.playing && !(e.loop && ctx && ctx.currentTime - e.t0 >= e.dur)); },
    fromScore(ch) { const e = channels.get(ch); return !!(e && e.fromScore); },
    volume(ch) { return vols.has(ch) ? vols.get(ch) : 255; },
    setVolume(ch, v) { vols.set(ch, v); const e = channels.get(ch); if (e) e.gain.gain.value = v / 255; },
    fade(ch, to, ticks) {
      const e = channels.get(ch); if (!e || !ctx) return;
      const t = ctx.currentTime, g = e.gain.gain;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + Math.max(0.05, ticks / 60));
      if (to === 0) try { e.src.stop(t + Math.max(0.05, ticks / 60)); } catch (_) {}
    },
    stopAll() { for (const ch of [...channels.keys()]) stop(ch); },
  };
})();
