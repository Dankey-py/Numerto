// Every sound is synthesised with Web Audio: no files to load, nothing to license.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = (() => {
  try {
    return localStorage.getItem('numerto.muted') === '1';
  } catch {
    return false;
  }
})();

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) {
      const C = window.AudioContext || (window as any).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('numerto.muted', m ? '1' : '0');
  } catch {
    /* private mode */
  }
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; at?: number; to?: number; attack?: number } = {}) {
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + (opts.at ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  const peak = opts.gain ?? 0.2;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + (opts.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, opts: { gain?: number; at?: number; freq?: number; q?: number; to?: number; type?: BiquadFilterType } = {}) {
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + (opts.at ?? 0);
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = opts.type ?? 'bandpass';
  f.frequency.setValueAtTime(opts.freq ?? 2000, t);
  if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  f.Q.value = opts.q ?? 1;
  const g = c.createGain();
  g.gain.setValueAtTime(opts.gain ?? 0.2, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.02);
}

const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];

export const sfx = {
  key: () => {
    noise(0.03, { freq: 3800, q: 6, gain: 0.16 });
    tone(1900, 0.03, { type: 'square', gain: 0.025 });
  },
  erase: () => tone(420, 0.06, { type: 'triangle', gain: 0.09, to: 300 }),
  roll: () => noise(0.018, { freq: 5200, q: 9, gain: 0.08 }),
  ui: () => tone(880, 0.05, { type: 'triangle', gain: 0.06 }),
  lock: (i = 0) => {
    noise(0.05, { freq: 900 + i * 150, q: 3, gain: 0.22, type: 'lowpass' });
    tone(150 + i * 18, 0.08, { type: 'square', gain: 0.05 });
  },
  hit: (i = 0) => {
    tone(PENTA[Math.min(i, PENTA.length - 1)], 0.32, { type: 'triangle', gain: 0.17 });
    tone(PENTA[Math.min(i, PENTA.length - 1)] * 2, 0.18, { gain: 0.04, at: 0.01 });
  },
  dud: () => {
    tone(130, 0.3, { type: 'sawtooth', gain: 0.07, to: 70 });
    noise(0.12, { freq: 300, q: 2, gain: 0.1, type: 'lowpass' });
  },
  turn: () => {
    tone(660, 0.09, { type: 'triangle', gain: 0.07 });
    tone(990, 0.12, { type: 'triangle', gain: 0.06, at: 0.08 });
  },
  tick: (urgent = false) => tone(urgent ? 1500 : 1100, 0.04, { type: 'square', gain: urgent ? 0.06 : 0.03 }),
  hex: () => {
    noise(0.7, { freq: 300, to: 5000, q: 2, gain: 0.22 });
    tone(220, 0.6, { type: 'sawtooth', gain: 0.05, to: 880 });
  },
  heart: () => {
    tone(90, 0.45, { type: 'sine', gain: 0.4, to: 40 });
    noise(0.25, { freq: 200, gain: 0.25, type: 'lowpass' });
    tone(70, 0.4, { type: 'sine', gain: 0.3, to: 35, at: 0.22 });
  },
  crack: () => {
    [0, 2, 4, 6].forEach((n, i) => tone(PENTA[n] / 2, 0.5, { type: 'triangle', gain: 0.14, at: i * 0.07 }));
    noise(0.4, { freq: 6000, q: 0.7, gain: 0.08, at: 0.05 });
  },
  out: () => {
    tone(392, 0.25, { type: 'square', gain: 0.06 });
    tone(311, 0.25, { type: 'square', gain: 0.06, at: 0.18 });
    tone(196, 0.5, { type: 'square', gain: 0.06, at: 0.36 });
  },
  win: () => {
    [0, 2, 4, 5, 6].forEach((n, i) => tone(PENTA[n], 0.5, { type: 'triangle', gain: 0.15, at: i * 0.09 }));
    tone(PENTA[0] / 2, 1.2, { type: 'sine', gain: 0.2, at: 0.45 });
  },
  lose: () => {
    [6, 4, 2, 0].forEach((n, i) => tone(PENTA[n] / 2, 0.4, { type: 'triangle', gain: 0.12, at: i * 0.12 }));
  }
};
