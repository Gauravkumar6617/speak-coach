import { detectPitch, frequency, HIGH, LOW, noteName, pitchWindow, semitonesOff, SONGS, toneWav } from './music';

const sung = (hz: number, rate = 16000) =>
  Int16Array.from({ length: pitchWindow(rate) }, (_, i) => {
    const w = (2 * Math.PI * hz * i) / rate;
    return 4000 * (Math.sin(w) + 0.8 * Math.sin(2 * w) + 0.4 * Math.sin(3 * w)); // voices have strong overtones
  });

it('finds the pitch of low and high voices to within a tenth of a semitone', () => {
  for (const rate of [16000, 48000])
    for (let midi = 41; midi <= 81; midi++) {
      const hz = detectPitch(sung(frequency(midi), rate), rate);
      expect(Math.abs(12 * Math.log2(hz! / frequency(midi)))).toBeLessThan(0.1);
    }
});

it('hears no pitch in silence or noise', () => {
  expect(detectPitch(new Int16Array(2048), 16000)).toBeNull();
  let seed = 1;
  const noise = Int16Array.from({ length: 2048 }, () => ((seed = (seed * 16807) % 2147483647) % 16000) - 8000);
  expect(detectPitch(noise, 16000)).toBeNull();
});

it('says too low or too high in any octave', () => {
  expect(semitonesOff(frequency(48), 60)).toBeCloseTo(0);
  expect(semitonesOff(frequency(47), 60)).toBeCloseTo(-1);
  expect(semitonesOff(frequency(74), 60)).toBeCloseTo(2);
});

it('has only songs that fit the keyboard', () => {
  for (const { notes } of SONGS)
    for (const n of notes) {
      expect(n.midi).toBeGreaterThanOrEqual(LOW);
      expect(n.midi).toBeLessThanOrEqual(HIGH);
      expect(n.beats).toBeGreaterThan(0);
    }
  expect(SONGS[0].notes.slice(0, 4).map((n) => noteName(n.midi)).join('')).toBe('EDCD');
});

it('writes a valid WAV at the right pitch', () => {
  const wav = toneWav(69);
  const v = new DataView(wav.buffer);
  expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
  expect(v.getUint32(40, true)).toBe(wav.length - 44);
  const rate = v.getUint32(24, true);
  expect(detectPitch(new Int16Array(wav.buffer, 44 + 2000, pitchWindow(rate)), rate)).toBeCloseTo(440, -1);
});
