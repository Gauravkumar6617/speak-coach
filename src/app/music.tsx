import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MicRing } from '@/components/mic-ring';
import { ThemedText } from '@/components/themed-text';
import { Button, Icon, Note, ScoreBar, Section, Surface } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { canTranscribe, coachSinging, searchSongs, type SungResult } from '@/lib/api';
import { useWavRecorder } from '@/lib/recorder';
import { LANGUAGES, type Song } from '@/lib/songs';

export default function Music() {
  const theme = useTheme();
  const recorder = useWavRecorder(); // no auto-stop: songs have long gaps
  const player = useAudioPlayer(null);
  const playing = useAudioPlayerStatus(player).playing;
  const [language, setLanguage] = useState(LANGUAGES[0]);
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState({ text: LANGUAGES[0].start }); // an object, so searching the same words again retries
  const [found, setFound] = useState<{ for?: object; songs: Song[]; error?: string }>({ songs: [] });
  const [song, setSong] = useState<Song>();
  const [state, setState] = useState<'idle' | 'recording' | 'busy'>('idle');
  const [result, setResult] = useState<SungResult>();
  const [error, setError] = useState('');
  const locked = useRef(false); // guards against double taps while the mic starts or stops
  const searching = found.for !== query;

  useEffect(() => {
    let live = true;
    searchSongs(query.text).then(
      (songs) => live && setFound({ for: query, songs }),
      (e: Error) => live && setFound({ for: query, songs: [], error: e.message }),
    );
    return () => {
      live = false;
    };
  }, [query]);

  // On the way out too: leaving mid-song would keep iOS in a record-only session and mute the coach.
  useEffect(() => {
    const listen = () => void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    listen();
    return listen;
  }, []);

  function choose(next?: Song) {
    player.pause();
    setSong(next);
    setResult(undefined);
    setError('');
    if (!next) return;
    player.replace({ uri: next.preview });
    player.play();
  }

  async function togglePreview() {
    if (playing) return player.pause();
    await player.seekTo(0);
    player.play();
  }

  async function begin() {
    if (locked.current) return;
    locked.current = true;
    player.pause(); // or the mic would score the singer in the preview
    setError('');
    setResult(undefined);
    try {
      await recorder.start();
      setState('recording');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      locked.current = false;
    }
  }

  async function finish() {
    if (locked.current || !song) return;
    locked.current = true;
    setState('busy');
    try {
      setResult(await coachSinging(await recorder.stop(), song, language));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setState('idle');
      locked.current = false;
    }
  }

  if (song)
    return (
      <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
        <ScrollView contentContainerStyle={styles.page}>
          <Button compact variant="secondary" title="All songs" onPress={() => choose()} disabled={state !== 'idle'} />
          <Surface>
            <SongLine song={song} />
            <View style={styles.row}>
              <Button compact title={playing ? 'Pause' : 'Play preview'} onPress={togglePreview} disabled={state !== 'idle'} />
              {song.link ? <Button compact variant="secondary" title="Apple Music" onPress={() => Linking.openURL(song.link)} disabled={state !== 'idle'} /> : null}
            </View>
          </Surface>
          <MicRing size={160} state={state} disabled={!canTranscribe()} onPress={state === 'recording' ? finish : begin} onTimeout={finish} />
          <ThemedText themeColor="textSecondary" style={{ textAlign: 'center' }}>
            {!canTranscribe() ? 'Singing needs the Azure key and region in .env.' :
            state === 'recording' ? 'Sing! Tap when you are done.' :
            state === 'busy' ? 'Listening to your song…' :
            `Listen to the preview, then tap the mic and sing in ${language.title}.`}
          </ThemedText>
          {error ? <Note>{error}</Note> : null}
          {result && (
            <>
              <Section title="Your singing">
                <ScoreBar label="Clear words" value={result.pron.accuracy} max={100} />
                <ScoreBar label="Flow" value={result.pron.fluency} max={100} />
                <ThemedText type="small" themeColor="textSecondary">We heard: {result.pron.transcript}</ThemedText>
              </Section>
              <Section title="Coach">
                <ThemedText accessibilityLiveRegion="polite">{result.coaching}</ThemedText>
              </Section>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.row}>
          {LANGUAGES.map((l) => (
            <Button
              key={l.title}
              compact
              variant={l === language ? 'primary' : 'secondary'}
              title={l.title}
              onPress={() => {
                setLanguage(l);
                setTyped('');
                setQuery({ text: l.start });
              }}
            />
          ))}
        </View>
        <TextInput
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={() => typed.trim() && setQuery({ text: typed.trim() })}
          returnKeyType="search"
          accessibilityLabel="Search songs"
          placeholder={`Search a ${language.title} song or singer`}
          placeholderTextColor={theme.textSecondary}
          style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        />
        {searching ? <ActivityIndicator color={theme.primary} /> :
        found.error ? <Note>{found.error}</Note> :
        !found.songs.length ? <ThemedText themeColor="textSecondary">No songs found. Try another name.</ThemedText> :
        found.songs.map((s) => (
          <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`${s.title} by ${s.artist}`} onPress={() => choose(s)} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <Surface>
              <SongLine song={s} />
            </Surface>
          </Pressable>
        ))}
        <ThemedText type="small" themeColor="textSecondary">Previews provided courtesy of iTunes.</ThemedText>
      </ScrollView>
    </SafeAreaView>
  );
}

function SongLine({ song }: { song: Song }) {
  const theme = useTheme();
  return (
    <View style={styles.song}>
      <Image source={song.art} style={styles.art} />
      <View style={{ flex: 1 }}>
        <ThemedText type="headline" numberOfLines={2}>{song.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{song.artist}</ThemedText>
      </View>
      <Icon name={{ ios: 'music.note', android: 'music_note', web: 'music_note' }} color={theme.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: Spacing.three, gap: Spacing.three },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  input: { borderRadius: Radius.button, padding: 14, fontSize: 16 },
  song: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  art: { width: 56, height: 56, borderRadius: 8 },
});
