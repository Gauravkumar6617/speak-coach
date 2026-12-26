import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

import { KEYS, toneWav } from './music';

const players = new Map<number, AudioPlayer>();

/** Writes the notes to the cache and gets a player ready for each. */
export async function openPiano() {
  await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  for (const midi of KEYS) {
    if (players.has(midi)) continue;
    const file = new File(Paths.cache, `note-${midi}.wav`);
    await file.write(toneWav(midi));
    players.set(midi, createAudioPlayer({ uri: file.uri }));
  }
}

export function closePiano() {
  players.forEach((p) => p.remove());
  players.clear();
}

export function playNote(midi: number) {
  const p = players.get(midi);
  if (!p) return;
  p.seekTo(0).catch(() => {}); // rejects only if the player was just closed
  p.play();
}
