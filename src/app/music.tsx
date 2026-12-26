import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioStream } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PianoKeys } from '@/components/piano-keys';
import { ThemedText } from '@/components/themed-text';
import { Button, Note, Surface } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { detectPitch, HIGH, isBlack, KEYS, noteName, pitchWindow, semitonesOff, SONGS } from '@/lib/music';
import { closePiano, openPiano, playNote } from '@/lib/piano';

const BEAT_MS = 550;
const WHITE = KEYS.filter((k) => !isBlack(k));
const pick = (xs: number[], not?: number) => {
  const rest = xs.filter((x) => x !== not);
  return rest[Math.floor(Math.random() * rest.length)];
};

const MODES = [
  { title: 'Songs', View: Songs },
  { title: 'Ear', View: Ear },
  { title: 'Sing', View: Sing },
];

export default function Music() {
  const theme = useTheme();
  const [mode, setMode] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    openPiano().then(
      () => (live ? setReady(true) : closePiano()),
      (e: Error) => live && setError(`The piano could not start. ${e.message}`),
    );
    return () => {
      live = false;
      closePiano();
    };
  }, []);

  const Mode = MODES[mode].View;
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.row}>
          {MODES.map((m, i) => (
            <Button key={m.title} compact variant={i === mode ? 'primary' : 'secondary'} title={m.title} onPress={() => setMode(i)} />
          ))}
        </View>
        {error ? <Note>{error}</Note> : ready ? <Mode /> : <ThemedText themeColor="textSecondary">Tuning the piano…</ThemedText>}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Plays notes one after another; `onNote` gets each index, then -1 at the end. */
function useMelody(onNote: (i: number) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const stop = () => clearTimeout(timer.current);
  const play = (notes: { midi: number; beats: number }[]) => {
    stop();
    const step = (i: number) => {
      if (i === notes.length) return onNote(-1);
      playNote(notes[i].midi);
      onNote(i);
      timer.current = setTimeout(() => step(i + 1), notes[i].beats * BEAT_MS);
    };
    step(0);
  };
  return { play, stop };
}

function Songs() {
  const [song, setSong] = useState(0);
  const [at, setAt] = useState(0); // next note to press
  const [playing, setPlaying] = useState(-1);
  const [wrong, setWrong] = useState(false);
  const melody = useMelody(setPlaying);
  const { notes } = SONGS[song];
  const done = at === notes.length;
  const i = playing >= 0 ? playing : at;

  function reset(next: number) {
    melody.stop();
    setPlaying(-1);
    setSong(next);
    setAt(0);
    setWrong(false);
  }

  function press(midi: number) {
    playNote(midi);
    if (done) return;
    const right = midi === notes[at].midi;
    setWrong(!right);
    if (right) setAt(at + 1);
  }

  return (
    <>
      <ThemedText themeColor="textSecondary">Listen first, then press the purple key each time.</ThemedText>
      <View style={styles.row}>
        {SONGS.map((s, n) => (
          <Button key={s.title} compact variant={n === song ? 'primary' : 'secondary'} title={s.title} onPress={() => reset(n)} />
        ))}
      </View>
      <Surface>
        <ThemedText type="title" accessibilityLiveRegion="polite">
          {playing < 0 && done ? 'You played it! 🎉' : notes.slice(i, i + 6).map((n) => noteName(n.midi)).join('  ')}
        </ThemedText>
        <ThemedText type="small" themeColor={wrong ? 'bad' : 'textSecondary'}>
          {playing >= 0 ? 'Listening…' : wrong ? `Not that one. Find ${noteName(notes[at].midi)}.` : `${at} of ${notes.length} notes`}
        </ThemedText>
      </Surface>
      <PianoKeys lit={notes[i]?.midi} disabled={playing >= 0} onPress={press} />
      <View style={styles.row}>
        <Button
          compact
          variant="secondary"
          title={playing >= 0 ? 'Stop' : 'Listen'}
          onPress={() => {
            if (playing < 0) return melody.play(notes);
            melody.stop();
            setPlaying(-1);
          }}
        />
        <Button compact variant="secondary" title="Start again" onPress={() => reset(song)} />
      </View>
    </>
  );
}

function Ear() {
  const [streak, setStreak] = useState(0);
  const [note, setNote] = useState<number>();
  const [guess, setGuess] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const melody = useMelody((i) => setPlaying(i >= 0));
  // Starts with C, D, E and adds a key for every 3 right in a row. High C is left out: it sounds too like C.
  const pool = WHITE.filter((k) => k < HIGH).slice(0, 3 + Math.floor(streak / 3));
  const right = guess !== undefined && guess === note;

  // C first, so there is something to compare the mystery note with.
  const ask = (midi: number) => melody.play([{ midi: WHITE[0], beats: 1.5 }, { midi, beats: 1 }]);

  function next() {
    const n = pick(pool, note);
    setNote(n);
    setGuess(undefined);
    ask(n);
  }

  function press(midi: number) {
    playNote(midi);
    if (note === undefined || guess !== undefined) return;
    setGuess(midi);
    setStreak(midi === note ? streak + 1 : 0);
  }

  return (
    <>
      <ThemedText themeColor="textSecondary">You hear C, then a mystery note. Which key was it?</ThemedText>
      <Surface>
        <ThemedText type="headline" accessibilityLiveRegion="polite" themeColor={guess === undefined ? 'text' : right ? 'good' : 'bad'}>
          {note === undefined ? 'Tap Play to start.' : guess === undefined ? 'Your guess?' : right ? `Yes, ${noteName(note)}!` : `It was ${noteName(note)}. You pressed ${noteName(guess)}.`}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {streak} in a row · one of {pool.map(noteName).join(', ')}
        </ThemedText>
      </Surface>
      <PianoKeys lit={guess !== undefined ? note : undefined} disabled={playing} onPress={press} />
      <View style={styles.row}>
        {note !== undefined && guess === undefined ? (
          <Button compact variant="secondary" title="Hear again" disabled={playing} onPress={() => ask(note)} />
        ) : (
          <Button compact title={note === undefined ? 'Play' : 'Next note'} disabled={playing} onPress={next} />
        )}
      </View>
    </>
  );
}

const IN_TUNE = 0.5; // semitones
const HOLD = 6; // in-tune readings in a row, about 0.8 s

function Sing() {
  const [target, setTarget] = useState(WHITE[2]);
  const [on, setOn] = useState(false);
  const [off, setOff] = useState<number | null>(null); // semitones from the target; null = nothing heard
  const [won, setWon] = useState(false);
  const [error, setError] = useState('');
  const heard = useRef<{ samples: number[]; held: number }>({ samples: [], held: 0 });
  const busy = useRef(false);

  const { stream } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: 'int16',
    onBuffer: (b) => {
      const h = heard.current;
      if (!on) return;
      for (const s of new Int16Array(b.data, 0, b.data.byteLength >> 1)) h.samples.push(s);
      const size = pitchWindow(b.sampleRate);
      while (h.samples.length >= size) {
        const hz = detectPitch(Int16Array.from(h.samples.splice(0, size)), b.sampleRate);
        const d = hz === null ? null : semitonesOff(hz, target);
        h.held = d !== null && Math.abs(d) <= IN_TUNE ? h.held + 1 : 0;
        setOff(d);
        if (h.held >= HOLD) {
          setWon(true);
          stop();
          return;
        }
      }
    },
  });

  // Leaving mid-note: the hook releases the mic, but iOS would stay in a record-only session and mute the coach.
  useEffect(() => () => void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }), []);

  async function start() {
    if (busy.current) return;
    busy.current = true;
    setError('');
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) throw new Error('Microphone permission is needed to hear you sing. Enable it in system settings.');
      heard.current = { samples: [], held: 0 };
      setOff(null);
      setWon(false);
      await stream.start();
      setOn(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busy.current = false;
    }
  }

  async function stop() {
    setOn(false);
    stream.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  }

  function choose(midi: number) {
    setTarget(midi);
    setWon(false);
    setOff(null);
    playNote(midi);
  }

  const message =
    won ? `You sang ${noteName(target)}! 🎉` :
    !on ? `Your note is ${noteName(target)}` :
    off === null ? 'Sing "laaa" and hold it…' :
    Math.abs(off) <= IN_TUNE ? 'In tune. Hold it!' :
    off < 0 ? 'Go higher ↑' : 'Go lower ↓';

  return (
    <>
      <ThemedText themeColor="textSecondary">Hear the note, then sing it. A higher or lower octave is fine, so use your natural voice.</ThemedText>
      <Surface>
        <ThemedText type="title" accessibilityLiveRegion="polite" themeColor={won || (on && off !== null && Math.abs(off) <= IN_TUNE) ? 'good' : 'text'}>{message}</ThemedText>
      </Surface>
      <PianoKeys lit={target} disabled={on} onPress={choose} />
      <View style={styles.row}>
        <Button compact variant="secondary" title="Hear it" disabled={on} onPress={() => playNote(target)} />
        <Button compact title={on ? 'Stop' : 'Sing'} onPress={on ? stop : start} />
        <Button compact variant="secondary" title="Next note" disabled={on} onPress={() => choose(pick(WHITE, target))} />
      </View>
      {error ? <Note>{error}</Note> : null}
    </>
  );
}

const styles = StyleSheet.create({
  page: { padding: Spacing.three, gap: Spacing.three },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
