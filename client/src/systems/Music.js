import { Random } from '@vida/shared';
import { settings } from './Settings.js';

/**
 * Música original de Vida Extraña, compuesta en tiempo real con Web Audio
 * (sin archivos ni recursos de terceros). Cada ambiente tiene su progresión de
 * acordes, bajo, batería y una melodía que se genera por frases (A A B A).
 *
 * Ambientes: 'menu', 'day', 'night', 'rain' y 'chase' (persecución policial).
 * Volumen y silencio en Configuración → Sonido, con la tecla N o el botón del HUD.
 */

const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
/** 'F#3' → número MIDI */
const m = (name) => {
  const [, n, o] = name.match(/^([A-G][#b]?)(-?\d)$/);
  return NOTE[n] + (Number(o) + 1) * 12;
};
const chord = (s) => s.split(' ').map(m);
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const pat = (s) => [...s].map((c) => (c === 'x' ? 1 : c === 'o' ? 0.55 : c === '.' ? 0 : 0.3));

const MOODS = {
  menu: {
    bpm: 76,
    swing: 0.1,
    chords: [chord('D3 F#3 A3 C#4 E4'), chord('B2 D3 F#3 A3 C#4'), chord('G3 B3 D4 F#4'), chord('A2 C#3 E3 F#3 B3')],
    roots: chord('D2 B1 G2 A2'),
    scale: chord('D4 E4 F#4 A4 B4 D5 E5 F#5 A5'),
    keys: 'arp8',
    bassSteps: [0, 8],
    drums: { kick: pat('x.......o.......'), snare: pat('................'), hat: pat('..-...-...-...-.'), rim: pat('........x.......') },
    melody: 0.32,
    lead: 'bell',
    pad: 0.05,
  },
  day: {
    bpm: 84,
    swing: 0.16,
    chords: [chord('F3 A3 C4 E4'), chord('E3 G3 B3 D4'), chord('D3 F3 A3 C4'), chord('E3 G3 B3 C4')],
    roots: chord('F2 E2 D2 C2'),
    scale: chord('C4 D4 E4 G4 A4 C5 D5 E5 G5'),
    keys: 'stabs',
    bassSteps: [0, 6, 8, 11],
    drums: { kick: pat('x.....o...x.....'), snare: pat('....x.......x...'), hat: pat('x-o-x-o-x-o-x-ox'), rim: pat('................') },
    melody: 0.3,
    lead: 'soft',
    pad: 0.035,
  },
  night: {
    bpm: 68,
    swing: 0.12,
    chords: [chord('A3 C4 E4 G4 B4'), chord('F3 A3 C4 E4 G4'), chord('G3 B3 C4 E4'), chord('G3 B3 D4 E4')],
    roots: chord('A1 F2 C2 E2'),
    scale: chord('A4 C5 D5 E5 G5 A5'),
    keys: 'held',
    bassSteps: [0],
    drums: { kick: pat('x...............'), snare: pat('................'), hat: pat('....-.......-...'), rim: pat('............o...') },
    melody: 0.18,
    lead: 'bell',
    pad: 0.06,
  },
  rain: {
    bpm: 64,
    swing: 0,
    chords: [chord('D3 F3 A3 C4 E4'), chord('Bb2 D3 F3 A3'), chord('A3 C4 E4 F4'), chord('G3 A3 C4 E4')],
    roots: chord('D2 Bb1 F2 C2'),
    scale: chord('D4 F4 G4 A4 C5 D5 F5'),
    keys: 'arp8',
    bassSteps: [0, 8],
    drums: null,
    melody: 0.16,
    lead: 'bell',
    pad: 0.06,
  },
  chase: {
    bpm: 120,
    swing: 0,
    chords: [chord('D3 F3 A3'), chord('D3 F3 Bb3'), chord('C3 E3 G3'), chord('C#3 E3 A3')],
    roots: chord('D2 Bb1 C2 A1'),
    scale: chord('D4 F4 G4 A4 C5 D5'),
    keys: 'arp16',
    bassSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    drums: { kick: pat('x...x...x...x...'), snare: pat('....x.......x...'), hat: pat('xxxxxxxxxxxxxxox'), rim: pat('..............x.') },
    melody: 0,
    lead: 'soft',
    pad: 0.03,
  },
};

const LOOKAHEAD = 0.25; // segundos que se programan por adelantado
const TICK_MS = 30;

class MusicEngine {
  constructor() {
    this.ctx = null;
    this.mood = 'menu';
    this.pending = null;
    this.started = false;
    this.listeners = new Set();
    settings.onChange((k) => {
      if (k === 'musicVolume' || k === 'musicMuted') this.applyVolume();
    });
    // los navegadores sólo permiten sonido tras un gesto del usuario
    const unlock = () => {
      this.start();
      if (this.ctx?.state === 'running') ['pointerdown', 'keydown', 'touchend'].forEach((e) => window.removeEventListener(e, unlock, true));
    };
    ['pointerdown', 'keydown', 'touchend'].forEach((e) => window.addEventListener(e, unlock, true));
    document.addEventListener('visibilitychange', () => this.applyVolume());
  }

  get volume() {
    const v = settings.get('musicVolume');
    return typeof v === 'number' ? v : 0.5;
  }

  get muted() {
    return !!settings.get('musicMuted');
  }

  /** Silencia o reactiva la música (botón del HUD y tecla N). */
  toggleMute() {
    settings.set('musicMuted', !this.muted);
    return !this.muted;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  start() {
    if (this.started) {
      if (this.ctx?.state === 'suspended' && this.shouldPlay()) this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.started = true;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    // tono «lo-fi»: un paso bajo suave en la mezcla
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 7000;
    this.bus = ctx.createGain();
    this.bus.gain.value = 1;
    this.bus.connect(this.tone).connect(comp).connect(this.master).connect(ctx.destination);
    // reverberación (respuesta al impulso generada)
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.6);
    this.revSend = ctx.createGain();
    this.revSend.gain.value = 0.35;
    this.revSend.connect(this.reverb).connect(this.bus);
    // eco para la melodía
    this.delay = ctx.createDelay(2);
    this.delayFb = ctx.createGain();
    this.delayFb.gain.value = 0.32;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass';
    dl.frequency.value = 2200;
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 0.28;
    this.delaySend.connect(this.delay);
    this.delay.connect(dl).connect(this.delayFb).connect(this.delay);
    dl.connect(this.bus);
    this.noise = this.noiseBuffer();
    this.step = 0;
    this.bar = 0;
    this.nextTime = ctx.currentTime + 0.1;
    this.setupMood(this.mood);
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.applyVolume();
  }

  shouldPlay() {
    return !this.muted && this.volume > 0 && document.visibilityState !== 'hidden';
  }

  applyVolume() {
    this.listeners.forEach((fn) => fn(this.muted));
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // curva perceptual: el deslizador se siente lineal
    const target = this.muted ? 0 : Math.pow(this.volume, 1.6) * 1.25;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(target, t, 0.15);
    if (this.shouldPlay()) {
      if (this.ctx.state === 'suspended') {
        this.nextTime = Math.max(this.nextTime, this.ctx.currentTime + 0.05);
        this.ctx.resume().catch(() => {});
      }
    } else if (this.ctx.state === 'running') {
      // sin sonido: suspender para no gastar batería
      setTimeout(() => {
        if (!this.shouldPlay() && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
      }, 600);
    }
  }

  /** Cambia de ambiente con un fundido (se aplica al empezar el siguiente compás). */
  setMood(mood) {
    if (!MOODS[mood] || mood === (this.pending || this.mood)) return;
    if (!this.ctx) {
      // aún no suena nada: empezar directamente con este ambiente
      this.mood = mood;
      return;
    }
    this.pending = mood;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.bus.gain.cancelScheduledValues(t);
      this.bus.gain.setTargetAtTime(0.0001, t, 0.35);
    }
  }

  setupMood(mood) {
    this.mood = mood;
    const M = MOODS[mood];
    this.M = M;
    this.stepDur = 60 / M.bpm / 4;
    this.seed = (this.seed || 7) + 1;
    this.phrases = [this.makePhrase(this.seed * 13), this.makePhrase(this.seed * 13 + 5)];
  }

  /** Frase melódica de 2 compases: paseo por la escala con notas del acorde en los tiempos fuertes. */
  makePhrase(seed) {
    const M = MOODS[this.mood];
    const r = new Random(seed);
    const notes = [];
    if (!M.melody) return notes;
    let idx = r.int(1, M.scale.length - 3);
    for (let s = 0; s < 32; ) {
      const strong = s % 4 === 0;
      if (r.next() < M.melody * (strong ? 1.6 : 0.8)) {
        idx = Math.max(0, Math.min(M.scale.length - 1, idx + r.pick([-2, -1, -1, 0, 1, 1, 2])));
        const len = r.pick([2, 2, 3, 4, 4, 6]);
        notes.push({ s, note: M.scale[idx], len, vel: strong ? 1 : 0.75 });
        s += len;
      } else s += r.pick([1, 2, 2]);
    }
    return notes;
  }

  schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    // si el navegador estuvo en pausa, no intentar recuperar el tiempo perdido
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + LOOKAHEAD) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += this.stepDur;
      this.step++;
      if (this.step >= 16) {
        this.step = 0;
        this.bar++;
        if (this.pending && this.bus.gain.value < 0.05) {
          this.setupMood(this.pending);
          this.pending = null;
          this.bar = 0;
          this.bus.gain.cancelScheduledValues(this.nextTime);
          this.bus.gain.setTargetAtTime(1, this.nextTime, 0.6);
        }
        // nuevas frases cada 16 compases para que no se repita siempre igual
        if (this.bar % 16 === 0 && this.bar > 0) {
          this.seed++;
          this.phrases = [this.makePhrase(this.seed * 13), this.makePhrase(this.seed * 13 + 5)];
        }
      }
    }
  }

  playStep(step, t) {
    const M = this.M;
    const swing = step % 2 === 1 ? M.swing * this.stepDur : 0;
    t += swing;
    const ci = this.bar % M.chords.length;
    const ch = M.chords[ci];
    const barDur = this.stepDur * 16;
    // pad: acorde sostenido durante todo el compás
    if (step === 0 && M.pad) for (const n of ch.slice(0, 4)) this.pad(n, t, barDur * 1.05, M.pad);
    // teclado
    if (M.keys === 'stabs' && [2, 7, 10, 14].includes(step)) ch.forEach((n) => this.keys(n + 12, t, this.stepDur * 2.2, 0.045));
    else if (M.keys === 'held' && (step === 0 || step === 8)) ch.forEach((n, i) => this.keys(n + 12, t + i * 0.03, barDur * 0.5, 0.035));
    else if (M.keys === 'arp8' && step % 2 === 0) this.keys(ch[(step / 2) % ch.length] + 12, t, this.stepDur * 3, 0.05);
    else if (M.keys === 'arp16') this.keys(ch[step % ch.length] + 12 + (step >= 8 ? 12 : 0), t, this.stepDur * 0.9, 0.04, 'square');
    // bajo
    const bi = M.bassSteps.indexOf(step);
    if (bi >= 0) {
      const root = M.roots[ci];
      const n = this.mood === 'chase' ? root + (step === 14 ? 12 : 0) : bi === 2 ? root + 7 : bi === 3 ? root + 12 : root;
      this.bass(n, t, this.mood === 'chase' ? this.stepDur * 1.6 : this.stepDur * (bi === 0 ? 5 : 2.5));
    }
    // batería
    const D = M.drums;
    if (D) {
      if (D.kick[step]) this.kick(t, D.kick[step]);
      if (D.snare[step]) this.snare(t, D.snare[step]);
      if (D.hat[step]) this.hat(t, D.hat[step] * (0.75 + Math.random() * 0.25), this.mood === 'chase' && step === 14);
      if (D.rim[step]) this.rim(t, D.rim[step]);
    }
    // melodía (A A B A en 8 compases)
    if (M.melody) {
      const phrase = this.phrases[[0, 0, 1, 0][Math.floor(this.bar / 2) % 4]];
      const s = (this.bar % 2) * 16 + step;
      for (const n of phrase) if (n.s === s) this.lead(n.note, t, n.len * this.stepDur, n.vel, M.lead);
    }
  }

  // ───────────── instrumentos ─────────────

  env(g, t, peak, attack, dur, release) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0.0001, t + Math.max(attack, dur), release / 4);
  }

  osc(type, freq, t, stop, dest, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(stop);
    return o;
  }

  pad(note, t, dur, vol) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = this.mood === 'chase' ? 900 : 1400;
    const g = ctx.createGain();
    this.env(g, t, vol, dur * 0.25, dur * 0.7, dur * 0.5);
    f.connect(g);
    g.connect(this.bus);
    g.connect(this.revSend);
    const stop = t + dur * 1.4;
    this.osc(this.mood === 'chase' ? 'sawtooth' : 'triangle', hz(note), t, stop, f, -7);
    this.osc('sine', hz(note), t, stop, f, 6);
  }

  keys(note, t, dur, vol, type = 'triangle') {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(vol * 0.35, t + Math.min(0.25, dur));
    g.gain.setTargetAtTime(0.0001, t + dur, 0.12);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = type === 'square' ? 1600 : 2600;
    f.connect(g);
    g.connect(this.bus);
    g.connect(this.revSend);
    const stop = t + dur + 0.8;
    this.osc(type, hz(note), t, stop, f);
    // armónico suave tipo piano eléctrico
    const h = ctx.createGain();
    h.gain.value = 0.25;
    h.connect(f);
    this.osc('sine', hz(note) * 2, t, stop, h);
  }

  bass(note, t, dur) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const vol = this.mood === 'chase' ? 0.16 : 0.2;
    this.env(g, t, vol, 0.012, dur, 0.18);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = this.mood === 'chase' ? 700 : 420;
    f.connect(g).connect(this.bus);
    const stop = t + dur + 0.6;
    this.osc('sine', hz(note), t, stop, f);
    this.osc(this.mood === 'chase' ? 'sawtooth' : 'triangle', hz(note), t, stop, f, 4);
  }

  lead(note, t, dur, vel, kind) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const vol = (kind === 'bell' ? 0.05 : 0.04) * vel;
    if (kind === 'bell') {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.9);
    } else this.env(g, t, vol, 0.04, dur, 0.3);
    g.connect(this.bus);
    g.connect(this.revSend);
    g.connect(this.delaySend);
    const stop = t + dur + 1.2;
    const o = this.osc(kind === 'bell' ? 'sine' : 'triangle', hz(note), t, stop, g);
    // vibrato ligero
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 5;
    lg.gain.value = 6;
    lfo.connect(lg).connect(o.detune);
    lfo.start(t);
    lfo.stop(stop);
    if (kind === 'bell') {
      const b = ctx.createGain();
      b.gain.value = 0.18;
      b.connect(g);
      this.osc('sine', hz(note) * 3, t, stop, b);
    }
  }

  kick(t, vel) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.55 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    g.connect(this.bus);
    const o = this.osc('sine', 130, t, t + 0.35, g);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  }

  noiseHit(t, vol, dur, type, freq, q = 0.8, rev = 0) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g);
    g.connect(this.bus);
    if (rev) g.connect(this.revSend);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  snare(t, vel) {
    this.noiseHit(t, 0.16 * vel, 0.18, 'bandpass', 1900, 0.7, 1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    g.connect(this.bus);
    this.osc('triangle', 190, t, t + 0.1, g);
  }

  hat(t, vel, open) {
    this.noiseHit(t, 0.045 * vel, open ? 0.22 : 0.045, 'highpass', 7500, 0.6);
  }

  rim(t, vel) {
    this.noiseHit(t, 0.07 * vel, 0.03, 'bandpass', 3200, 2.5, 1);
  }

  // ───────────── utilidades ─────────────

  noiseBuffer() {
    const len = this.ctx.sampleRate * 2;
    const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  impulse(seconds) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const b = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return b;
  }
}

export const music = new MusicEngine();
export { MOODS as MUSIC_MOODS };
