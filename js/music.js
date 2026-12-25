// An original piece for the high country: felt piano, wooden flute, slow strings and a valley echo, played live by the browser.
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const BEAT = 60 / 62, BAR = BEAT * 4;
// chord: bass note, then the voices of the strings, low to high
const C = { D: [38, 57, 62, 64, 66], Bm: [35, 54, 59, 62, 69], G: [43, 55, 59, 62, 66], A: [33, 57, 61, 64, 69], As: [33, 57, 62, 64, 69], DF: [42, 57, 62, 66, 69], Em: [40, 55, 59, 62, 66], Gm: [43, 55, 58, 62, 64], O: [38, 50, 57, 62, 69] };
// melody: per bar, [note, beats] (0 rests)
const TA = [[[69, 1], [74, 1], [78, 2]], [[76, 1], [74, 1], [71, 2]], [[71, 1], [74, 1], [78, 1], [76, 1]], [[76, 3], [0, 1]], [[81, 1.5], [78, .5], [76, 1], [74, 1]], [[76, 1], [78, 1], [74, 2]], [[71, 1], [74, 1], [76, 2]], [[74, 1.5], [73, .5], [69, 2]]];
const TB = [[[78, 1.5], [81, .5], [83, 2]], [[81, 1], [78, 1], [74, 2]], [[81, 1.5], [78, .5], [76, 1], [78, 1]], [[76, 3], [0, 1]], [[78, 1.5], [81, .5], [83, 1], [86, 1]], [[83, 2], [81, 1], [78, 1]], [[79, 1], [78, 1], [76, 2]], [[74, 1], [76, 3]]];
const HA = ['D', 'Bm', 'G', 'A', 'DF', 'G', 'Em', 'As'], HB = ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'Em', 'A'];
const LONG = [[[69, 4]], [[66, 4]], [[74, 4]], [[73, 4]], [[69, 4]], [[71, 4]], [[67, 4]], [[69, 4]]]; // quiet answer under the last verse
// section: harmony, melody, who sings, arpeggio density, string level
const FORM = [
  { h: ['O', 'G', 'O', 'As'], arp: 1, str: .55 },
  { h: HA, t: TA, by: 'p', arp: 1, str: .6 },
  { h: HA, t: TA, by: 'f', arp: 2, str: .8 },
  { h: HB, t: TB, by: 'f', arp: 2, str: 1.1, hi: 1 },
  { h: HA, t: TA, by: 'p', arp: 2, str: .8, low: LONG },
  { h: ['G', 'DF', 'Gm', 'D'], t: [[[74, 1], [78, 3]], [[76, 1], [74, 3]], [[70, 1], [74, 3]], [[69, 4]]], by: 'f', arp: 1, str: .7 },
  { h: ['O', 'O', 'O'], str: .4 }];               // the hills alone for a while
export class Music {
  constructor(x, dest, rnd = Math.random) {
    this.x = x; this.R = rnd; const G = this.G = v => { const g = x.createGain(); g.gain.value = v; return g; }; this.level = 1; this.on = true;
    this.master = G(1); this.master.connect(dest); this.tone = x.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 9000; this.tone.Q.value = .3; this.tone.connect(this.master);
    this.dry = G(.8); this.dry.connect(this.tone); this.hall = x.createConvolver(); this.hall.buffer = this.valley(); this.wet = G(.5); this.wet.connect(this.hall); this.hall.connect(this.tone);
    this.keys = [38, 50, 62, 74, 86].map(m => [m, this.felt(m)]); const n = this.noise = x.createBuffer(1, x.sampleRate * 3, x.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = 0; this.s = 0; this.b = 0; this.cycle = 0; this.bars = 0; }
  // hall tail that darkens as it fades, with three late echoes off the far slopes
  valley() { const x = this.x, sr = x.sampleRate, T = 3.5, b = x.createBuffer(2, sr * T | 0, sr); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0, e = 0; for (let i = sr * .028 | 0; i < d.length; i++) { const t = i / sr, k = .55 * Math.exp(-t * .9) + .04; l += (Math.random() * 2 - 1 - l) * k; let a = Math.exp(-t * 1.6) * Math.min(1, t * 22) * Math.min(1, (T - t) * 2); for (const [q, v] of [[.43, .5], [.79, .34], [1.27, .22]]) { const u = t - q - c * .021; if (u > 0) a += v * Math.exp(-u * 16) * Math.min(1, u * 90) * .5; } d[i] = l * a; e += d[i] * d[i]; } e = 1 / Math.sqrt(e); for (let i = 0; i < d.length; i++) d[i] *= e; } return b; }
  // one felted piano string pair, eight partials
  felt(m) { const x = this.x, sr = x.sampleRate, n = sr * 5.5 | 0, b = x.createBuffer(1, n, sr), d = b.getChannelData(0), f = hz(m), dk = .42 * Math.pow(2, (m - 60) / 21); for (let k = 1; k < 9; k++) { const fk = f * k * Math.sqrt(1 + .00032 * k * k); if (fk > 7000) break; for (const [det, v] of [[.9997, .55], [1.0004, .45]]) { const w = 2 * Math.PI * fk * det / sr, c = 2 * Math.cos(w), r = Math.exp(-dk * (.75 + .5 * k) / sr), r2 = r * r; const A = v * Math.pow(k, -1.75) * Math.exp(-fk / 3200) * (k === 1 ? 1 : .85); let y1 = 0, y2 = -Math.sin(w) * A / r; for (let i = 0; i < n; i++) { const y = c * r * y1 - r2 * y2; y2 = y1; y1 = y; d[i] += y; } } }
    let l = 0; for (let i = 0; i < n; i++) { const t = i / sr; l += (Math.random() * 2 - 1 - l) * .06; d[i] = (d[i] + l * .5 * Math.exp(-t * 55)) * Math.min(1, t * 260) * Math.min(1, (5.5 - t) * 2); } return b; }
  out(o, pan, wet, t1) { let n = o; if (this.x.createStereoPanner) { n = this.x.createStereoPanner(); n.pan.value = pan; o.connect(n); } n.connect(this.dry); const w = this.G(wet); n.connect(w); w.connect(this.wet); this.last = Math.max(this.last || 0, t1); return () => { n.disconnect(); w.disconnect(); o.disconnect(); }; }
  piano(m, t, v, len = 5) { const x = this.x, k = this.keys.reduce((a, b) => Math.abs(b[0] - m) < Math.abs(a[0] - m) ? b : a), s = x.createBufferSource(), g = this.G(v), f = x.createBiquadFilter(); s.buffer = k[1]; s.playbackRate.value = Math.pow(2, (m - k[0]) / 12); f.type = 'lowpass'; f.frequency.value = 900 + 5200 * v; f.Q.value = .2; g.gain.setValueAtTime(v, t + len); g.gain.setTargetAtTime(0, t + len, .35); s.connect(f).connect(g); s.onended = this.out(g, (m - 64) / 60, .55, t + len); s.start(t); s.stop(t + Math.min(len + 1.8, 5.2)); }
  flute(m, t, len, v, from) { const x = this.x, f = hz(m), g = this.G(0), e = g.gain, a = Math.min(.16, len * .3); e.setValueAtTime(0, t); e.linearRampToValueAtTime(v * .82, t + a); e.linearRampToValueAtTime(v, t + a + len * .35); e.setValueAtTime(v, t + len * .8); e.linearRampToValueAtTime(0, t + len + .16); const end = t + len + .2;
    const vib = x.createOscillator(), vg = this.G(0); vib.frequency.value = 4.7 + this.R() * .5; vg.gain.setValueAtTime(0, t + Math.min(.3, len * .4)); vg.gain.linearRampToValueAtTime(len > 1 ? 13 : 5, t + Math.min(1.3, len)); vib.connect(vg); vib.start(t); vib.stop(end);
    let done; [[1, 1, 'sine'], [2, .17, 'sine'], [3, .07, 'sine'], [4, .018, 'sine']].forEach(([k, q, w], i) => { const o = x.createOscillator(), og = this.G(q); o.type = w; if (from && !i) o.frequency.setValueAtTime(hz(from), t); o.frequency.setValueAtTime(f * k * (from ? Math.pow(hz(from) / f, .35) : .988), t); o.frequency.exponentialRampToValueAtTime(f * k, t + .07); vg.connect(o.detune); o.connect(og).connect(g); o.start(t); o.stop(end); if (!i) o.onended = () => done(); });
    const n = x.createBufferSource(), nf = x.createBiquadFilter(), ng = this.G(0); n.buffer = this.noise; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = f * 1.5; nf.Q.value = 1.6; ng.gain.setValueAtTime(.16, t); ng.gain.exponentialRampToValueAtTime(.045, t + .25); n.connect(nf).connect(ng).connect(g); n.start(t, this.R() * 2); n.stop(end); done = this.out(g, -.18, .95, end); }
  strings(ns, t, len, v) { const x = this.x, end = t + len + 2.4, f = x.createBiquadFilter(), g = this.G(0), e = g.gain; f.type = 'lowpass'; f.Q.value = .4; f.frequency.setValueAtTime(520, t); f.frequency.linearRampToValueAtTime(1150, t + len * .6); f.frequency.linearRampToValueAtTime(520, end); e.setValueAtTime(0, t); e.linearRampToValueAtTime(v, t + 1.7); e.setValueAtTime(v, t + len - .3); e.linearRampToValueAtTime(0, end); const dn = []; let left = 0;
    ns.forEach((m, i) => [-1, 1].forEach(k => { const o = x.createOscillator(), og = this.G(.5 / Math.sqrt(1 + i * .5)); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = k * (4 + i * 1.3) + (this.R() - .5) * 3; let q = og; if (x.createStereoPanner) { q = x.createStereoPanner(); q.pan.value = k * (.25 + i * .12); og.connect(q); } o.connect(og); q.connect(f); left++; o.start(t); o.stop(end); o.onended = () => { q.disconnect(); if (!--left) dn[0](); }; })); f.connect(g); dn[0] = this.out(g, 0, .7, end); }
  bass(m, t, len, v) { const x = this.x, o = x.createOscillator(), o2 = x.createOscillator(), g2 = this.G(.22), g = this.G(0); o.frequency.value = hz(m); o2.frequency.value = hz(m + 12); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .09); g.gain.exponentialRampToValueAtTime(v * .45, t + len * .8); g.gain.linearRampToValueAtTime(0, t + len + .3); o.connect(g); o2.connect(g2).connect(g); for (const q of [o, o2]) { q.start(t); q.stop(t + len + .35); } o.onended = this.out(g, 0, .15, t + len); }
  // write one bar into the clock
  bar(t0) {
    const S = FORM[this.s], R = this.R, i = this.b, tr = [0, -3, 2][this.cycle % 3], ch = C[S.h[i]], hu = () => (R() - .5) * .022, at = b => Math.max(0, t0 + b * BEAT + hu()), sing = (this.cycle & 1) && S.by ? (S.by === 'p' ? 'f' : 'p') : S.by; const last = i === S.h.length - 1;
    this.strings(ch.slice(1).map(m => m + tr).concat(S.hi ? [ch[3] + 12 + tr] : []), t0, BAR, .135 * S.str);
    if (S.arp) { this.bass(ch[0] + tr + (ch[0] < 36 ? 12 : 0), at(0), BAR * .95, .15); const up = [ch[1], ch[2], ch[3], ch[4], ch[3], ch[2], ch[4], ch[3]]; for (let k = 0; k < 8; k++) { if (S.arp === 1 && k % 2 || S.arp === 2 && k && R() < .12) continue; if (S.arp === 1 && k === 6 && R() < .4) continue; this.piano(up[k] + tr, at(k / 2), (.13 + (k % 4 ? 0 : .05)) * (.85 + R() * .3), 2.2); } }
    else if (R() < .75) this.piano(C.O[3 + (R() * 2 | 0)] + 12 + tr, at((R() * 5 | 0) / 2), .10, 4);
    const voice = (T, who, v, oct = 0) => { let b = 0; for (const [m, l] of T[i]) { if (m) { const n = m + tr + oct; if (who === 'f') { this.flute(n, at(b), l * BEAT * .97, v * (.9 + R() * .2), this.prev && b && R() < .5 ? this.prev : 0); this.prev = n; } else { this.piano(n, at(b), v * 2.5 * (.85 + R() * .3), l * BEAT + 1); if (l >= 2 && R() < .5) this.piano(n + 12, at(b) + .03, v * .7, 3); } } b += l; } };
    if (S.t) voice(S.t, sing, sing === 'f' ? .165 : .135); if (S.low) voice(S.low, 'f', .06); if (last && S.arp) this.piano(ch[3] + 24 + tr, at(3), .06, 3);
    this.bars++; if (++this.b >= S.h.length) { this.b = 0; if (++this.s >= FORM.length) { this.s = 0; this.cycle++; } } }
  // called a few times a second; keeps the next bar in the queue
  pump() { const now = this.x.currentTime; if (this.next < now) this.next = now + (this.bars ? .1 : 1.2); while (this.next < now + 1.4) { if (this.on) this.bar(this.next); this.next += BAR; } }
  set(level, cut, k = 1.2) { const t = this.x.currentTime; this.master.gain.setTargetAtTime(level, t, k); this.tone.frequency.setTargetAtTime(cut, t, k); }
}
