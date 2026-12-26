// Pure music helpers: notes, songs, tone synthesis and pitch detection. No audio or UI here.
// Notes are MIDI numbers: 60 is middle C, and each step is one piano key.

export const LOW = 60;
export const HIGH = 72;
export const KEYS = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i);

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const noteName = (midi: number) => NAMES[((midi % 12) + 12) % 12];
export const isBlack = (midi: number) => noteName(midi).length > 1;
export const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export type Song = { title: string; notes: { midi: number; beats: number }[] };

const MIDI: Record<string, number> = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, Bb: 70, B: 71, c: 72 };
/** "C D2 E.5" = C for 1 beat, D for 2, E for half. Lowercase c is the high C. */
const song = (title: string, score: string): Song => ({
  title,
  notes: score.split(/\s+/).map((t) => {
    const [, name, beats] = /^([A-Ga-g]b?)([\d.]*)$/.exec(t)!;
    return { midi: MIDI[name], beats: Number(beats || 1) };
  }),
});

/** Easiest first. All are out of copyright. */
export const SONGS: Song[] = [
  song('Mary Had a Little Lamb', 'E D C D E E E2 D D D2 E G G2 E D C D E E E E D D E D C4'),
  song('Twinkle Twinkle', 'C C G G A A G2 F F E E D D C2 G G F F E E D2 G G F F E E D2 C C G G A A G2 F F E E D D C2'),
  song('Ode to Joy', 'E E F G G F E D C C D E E1.5 D.5 D2 E E F G G F E D C C D E D1.5 C.5 C2'),
  song('Happy Birthday', 'C.75 C.25 D C F E2 C.75 C.25 D C G F2 C.75 C.25 c A F E D Bb.75 Bb.25 A F G F2'),
];

const RATE = 22050;
/** A short piano-like note as a 16-bit mono WAV file. */
export function toneWav(midi: number, seconds = 1.2): Uint8Array {
  const n = Math.floor(RATE * seconds);
  const bytes = new Uint8Array(44 + n * 2);
  const v = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, n * 2, true);
  const w = 2 * Math.PI * frequency(midi);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const wave = Math.sin(w * t) + 0.45 * Math.sin(2 * w * t) + 0.2 * Math.sin(3 * w * t);
    const envelope = Math.min(1, t / 0.008) * Math.exp(-3 * t) * Math.min(1, (seconds - t) / 0.05); // no clicks at either end
    v.setInt16(44 + i * 2, wave * envelope * 17000, true);
  }
  return bytes;
}

/** How many samples detectPitch needs at `sampleRate`. */
export const pitchWindow = (sampleRate: number) => Math.round(sampleRate * 0.128);

/** Pitch in Hz of a sung note (80 to 1000 Hz) by normalised autocorrelation, or null for silence and noise. */
// ponytail: fixed loudness gate and clarity threshold; tune them if quiet singers are missed or noise is heard as notes.
export function detectPitch(x: Int16Array, sampleRate: number): number | null {
  const min = Math.floor(sampleRate / 1000);
  const max = Math.ceil(sampleRate / 80);
  const n = x.length - max - 1;
  if (n < max) return null;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += x[i] * x[i];
  if (Math.sqrt(energy / n) < 300) return null;

  const c: number[] = [];
  let shifted = 0;
  for (let i = 0; i < n; i++) shifted += x[i + min - 1] ** 2;
  let best = 0;
  for (let lag = min - 1; lag <= max + 1; lag++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += x[i] * x[i + lag];
    c[lag] = sum / Math.sqrt(energy * shifted || 1);
    shifted += (x[lag + n] ?? 0) ** 2 - x[lag] ** 2;
    if (lag >= min && lag <= max && c[lag] > c[lag - 1]) best = Math.max(best, c[lag]);
  }
  if (best < 0.7) return null;
  // The first strong peak is the true period; later ones are its multiples (lower octaves).
  for (let lag = min; lag <= max; lag++) {
    const [a, b, d] = [c[lag - 1], c[lag], c[lag + 1]];
    if (b < best * 0.9 || b <= a || b < d) continue;
    return sampleRate / (lag + (0.5 * (a - d)) / (a - 2 * b + d || 1)); // parabola through the peak: finer than one sample
  }
  return null;
}

/** Semitones from the nearest octave of `target`, -6 to 6: negative is too low. Any octave counts, so every voice can match. */
export function semitonesOff(hz: number, target: number): number {
  const d = 12 * Math.log2(hz / frequency(target));
  return d - 12 * Math.round(d / 12);
}
