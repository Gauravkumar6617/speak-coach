import type { CameraView } from 'expo-camera';
import { router, useFocusEffect } from 'expo-router';
import { type ComponentRef, useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CoachAvatar } from '@/components/avatar';
import { CallView } from '@/components/call-view';
import { MicRing } from '@/components/mic-ring';
import { SayHelp, useSayHelp } from '@/components/say-help';
import { SelfView } from '@/components/self-view';
import { ThemedText } from '@/components/themed-text';
import { Button, Icon, Note } from '@/components/ui';
import { Radius, Spacing, useTabInset } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { assess, canTranscribe, chatReply, config, CUT, type ChatMessage } from '@/lib/api';
import { helpPrompt } from '@/lib/claude';
import { SILENCE_SECONDS, useWavRecorder } from '@/lib/recorder';
import { randomScene, randomTopic } from '@/lib/topics';
import { type Accent, ACCENTS, loadVoicePref, saveVoicePref, speak, SPEEDS, stopSpeaking, type VoicePref } from '@/lib/voice';

type Mode = 'chat' | 'approach' | 'interview';
type Seat = { name: string; role: string; accent: Accent };

const ROLES = ['HR manager', 'hiring manager', 'technical lead'];
const shuffle = <T,>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
/** Three interviewers, each speaking a different country's English. */
const newPanel = (): Seat[] => shuffle(ACCENTS).slice(0, ROLES.length).map((accent, i) => ({ name: accent.name, role: ROLES[i], accent }));

const newOpener = (mode: Mode, current: string | undefined, panel: Seat[]) =>
  mode === 'interview'
    ? `Thanks for coming in today. I'm ${panel[0].name}, the ${panel[0].role}, and with me are ${panel[1].name}, our ${panel[1].role}, and ${panel[2].name}, our ${panel[2].role}. To start, tell us which role you're interviewing for and a little about yourself.`
    : mode === 'approach' ? `${randomScene(current?.replace(START, ''))}${START}` : `Let's have a chat. ${randomTopic().text}`;
const START = ' Start the conversation.';

/** Chance that a panelist cuts in on an answer, and when (seconds into it). */
// ponytail: random timer, not content-aware; the interruption itself is content-aware because Claude sees what was said so far.
const CUT_CHANCE = 0.5;
const CUT_AFTER = [12, 25];

/**
 * The spoken back-and-forth screen. 'chat' is a free conversation with the coach; 'approach' is a role-play of talking to a stranger;
 * 'interview' is a full-screen panel of three interviewers who sometimes cut in mid-answer.
 */
export function Conversation({ mode }: { mode: Mode }) {
  const theme = useTheme();
  const tabInset = useTabInset();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [panel, setPanel] = useState(newPanel);
  const [speaker, setSpeaker] = useState(0);
  const [opener, setOpener] = useState(() => newOpener(mode, undefined, panel));
  const cut = useRef<{ timer?: ReturnType<typeof setTimeout>; hit: boolean }>({ hit: false });
  const [turns, setTurns] = useState<ChatMessage[]>([]); // everything after the opener
  const help = useSayHelp(helpPrompt(mode, opener, turns));
  const recorder = useWavRecorder(() => finish(), help.open);
  const [state, setState] = useState<'idle' | 'recording' | 'busy'>('idle');
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState('');
  const [face, setFace] = useState('');
  const [tips, setTips] = useState('');
  const camera = useRef<CameraView>(null);
  const [focused, setFocused] = useState(false);
  const [full, setFull] = useState(mode === 'interview');
  const stopping = useRef(false);
  const spokenOpener = useRef('');
  const ready = canTranscribe() && !!config.anthropicKey;

  // Read through a ref so changing the accent does not re-run the focus effect (which would restart the camera).
  const [pref, setPref] = useState<VoicePref>({ accent: 'us', speed: 1 });
  const prefRef = useRef(pref);
  const accent = ACCENTS.find((a) => a.id === pref.accent) ?? ACCENTS[0];
  const applyPref = (p: VoicePref) => {
    prefRef.current = p;
    setPref(p);
  };
  const choose = (p: VoicePref) => {
    applyPref(p);
    saveVoicePref(p);
  };

  // In an interview, a line starting "Name:" is spoken by that panelist in their own voice; anything else by the first.
  const say = useCallback(
    (text: string) => {
      const p = prefRef.current;
      let voice = ACCENTS.find((a) => a.id === p.accent) ?? ACCENTS[0];
      let line = text;
      if (mode === 'interview') {
        const i = panel.findIndex((s) => text.startsWith(`${s.name}:`));
        setSpeaker(Math.max(0, i));
        voice = panel[Math.max(0, i)].accent;
        if (i >= 0) line = text.slice(panel[i].name.length + 1).trim();
      }
      setSpeaking(true);
      speak(line, voice, SPEEDS[p.speed]?.rate ?? 0, () => setSpeaking(false));
    },
    [mode, panel],
  );

  // Load the accent (the other tab may have changed it), then speak the opener once per opener; stop talking when leaving.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      setFocused(true);
      loadVoicePref().then((p) => {
        if (!live) return;
        applyPref(p);
        if (spokenOpener.current !== opener) {
          spokenOpener.current = opener;
          say(opener);
        }
      });
      return () => {
        live = false;
        setFocused(false);
        stopSpeaking();
      };
    }, [opener, say]),
  );

  async function begin() {
    setError('');
    stopSpeaking(); // let the learner interrupt the coach
    try {
      await recorder.start();
      setState('recording');
      if (mode === 'interview' && Math.random() < CUT_CHANCE) {
        const [lo, hi] = CUT_AFTER;
        cut.current.timer = setTimeout(() => {
          cut.current.hit = true;
          finish();
        }, (lo + Math.random() * (hi - lo)) * 1000);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function finish() {
    if (stopping.current) return;
    stopping.current = true;
    clearTimeout(cut.current.timer);
    const interrupted = cut.current.hit;
    cut.current.hit = false;
    setState('busy');
    try {
      // One still of the learner's face, if the camera is on. A failed photo must not lose the answer.
      const photo = await camera.current
        ?.takePictureAsync({ base64: true, quality: 0.4, shutterSound: false })
        .then((p) => p?.base64)
        .catch(() => undefined);
      const { transcript } = await assess(await recorder.stop());
      if (!transcript.trim()) throw new Error('Nothing was recognized. Hold the phone closer and try again.');
      const next: ChatMessage[] = [...turns, { role: 'user', content: interrupted ? `${transcript} ${CUT}` : transcript }];
      setTurns(next);
      const { reply, face: note, tips: lines } = await chatReply(mode, opener, next, {
        photo,
        style: accent.style,
        panel: panel.map(({ name, role, accent: a }) => ({ name, role, style: a.style })),
      });
      setFace(note ?? '');
      setTips(lines ?? '');
      setTurns([...next, { role: 'assistant', content: reply }]);
      say(reply);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      stopping.current = false;
      setState('idle');
    }
  }

  const status =
    !ready ? 'Talk needs the Azure key, Azure region and Claude key in .env.' :
    state === 'recording' && help.open ? 'Listening. Take your time, then tap when you are done.' :
    state === 'recording' ? `Listening. Pause for ${SILENCE_SECONDS} seconds or tap when you are done.` :
    state === 'busy' ? (mode === 'interview' ? 'The panel is thinking…' : 'Coach is thinking…') :
    speaking ? `${mode === 'interview' ? panel[speaker].name : 'Coach'} is speaking. Tap the mic to reply.` :
    'Tap the mic to reply.';

  const mood = state === 'recording' ? 'listening' : state === 'busy' ? 'thinking' : speaking ? 'speaking' : 'idle';
  const bubbles: ChatMessage[] = [{ role: 'assistant', content: opener }, ...turns];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
      <View style={styles.header}>
        <ThemedText type="title">{{ chat: 'Talk', approach: 'Approach', interview: 'Interview' }[mode]}</ThemedText>
        <Button
          compact
          variant="secondary"
          icon={{ ios: 'plus.bubble', android: 'add_comment', web: 'add_comment' }}
          title={{ chat: 'New chat', approach: 'New scene', interview: 'New panel' }[mode]}
          disabled={state !== 'idle'}
          onPress={() => {
            setTurns([]);
            setError('');
            setFace('');
            setTips('');
            const p = newPanel();
            setPanel(p);
            setSpeaker(0);
            setOpener(newOpener(mode, opener, p));
          }}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.accents} contentContainerStyle={styles.accentRow}>
        <Pill
          label={`Speed: ${SPEEDS[pref.speed]?.label ?? 'Normal'}`}
          hint="Changes how fast the coach speaks"
          onPress={() => choose({ ...pref, speed: (pref.speed + 1) % SPEEDS.length })}
        />
        {ACCENTS.map((a) => (
          <Pill key={a.id} label={a.label} selected={a.id === accent.id} hint="Coach speaks English the way people there do" onPress={() => choose({ ...pref, accent: a.id })} />
        ))}
      </ScrollView>

      <View style={[styles.stage, { backgroundColor: theme.backgroundElement }]}>
        <CoachAvatar mood={mood} size={150} />
        <View style={styles.pip}>
          {!full && <SelfView active={focused} recording={state === 'recording'} cameraRef={camera} />}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Full screen"
          onPress={() => setFull(true)}
          style={[styles.expand, { backgroundColor: theme.backgroundSelected }]}>
          <Icon name={{ ios: 'arrow.up.left.and.arrow.down.right', android: 'open_in_full', web: 'open_in_full' }} size={16} color={theme.primary} />
        </Pressable>
      </View>

      <CallView
        visible={full && focused}
        onClose={() => (mode === 'interview' ? router.back() : setFull(false))}
        mood={mood}
        panel={mode === 'interview' ? panel : undefined}
        speaker={speaker}
        coachLine={[...bubbles].reverse().find((m) => m.role === 'assistant')!.content.replace(mode === 'interview' ? /^[^:\n]{1,30}:\s*/ : /^$/, '')}
        myLine={error || tips || (face && `Expression: ${face}`) || [...bubbles].reverse().find((m) => m.role === 'user')?.content}
        status={(help.open && error) || status} // open help covers the caption that normally shows errors
        state={state}
        ready={ready}
        onMic={state === 'recording' ? finish : begin}
        onTimeout={finish}
        cameraRef={camera}
        help={help}
      />

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={styles.chat}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
        {bubbles.map((m, i) =>
          m.role === 'user' ? (
            <View key={i} style={[styles.bubble, styles.mine, { backgroundColor: theme.primary }]}>
              <ThemedText style={{ color: theme.onPrimary }}>{m.content}</ThemedText>
            </View>
          ) : (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityHint="Plays this message aloud"
              onPress={() => say(m.content)}
              style={[styles.bubble, styles.theirs, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={{ flex: 1 }}>{m.content}</ThemedText>
              <Icon name={{ ios: 'speaker.wave.2.fill', android: 'volume_up', web: 'volume_up' }} size={16} color={theme.primary} />
            </Pressable>
          ),
        )}
        {tips ? <Note color="good">{tips}</Note> : null}
        {face ? <Note color="primary">Expression: {face}</Note> : null}
        {error ? <Note>{error}</Note> : null}
        <SayHelp help={help} />
      </ScrollView>

      <View style={[styles.dock, { borderColor: theme.backgroundSelected, paddingBottom: tabInset + Spacing.two }]}>
        <ThemedText type="small" themeColor={ready ? 'textSecondary' : 'bad'} style={{ textAlign: 'center' }}>{status}</ThemedText>
        <MicRing size={112} state={state} disabled={!ready} onPress={state === 'recording' ? finish : begin} onTimeout={finish} />
      </View>
    </SafeAreaView>
  );
}

function Pill({ label, selected, hint, onPress }: { label: string; selected?: boolean; hint: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityHint={hint}
      onPress={onPress}
      style={[styles.pill, { backgroundColor: selected ? theme.primary : theme.backgroundSelected }]}>
      <ThemedText type="smallBold" style={{ color: selected ? theme.background : theme.text }}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  accents: { flexGrow: 0, marginBottom: Spacing.three },
  accentRow: { paddingHorizontal: Spacing.three, gap: Spacing.two },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.three },
  stage: { marginHorizontal: Spacing.three, marginBottom: Spacing.three, height: 190, borderRadius: Radius.hero, alignItems: 'center', justifyContent: 'center' },
  expand: { position: 'absolute', left: Spacing.two, top: Spacing.two, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  pip: { position: 'absolute', right: Spacing.two, bottom: Spacing.two },
  chat: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three, gap: Spacing.two },
  bubble: { maxWidth: '85%', padding: 14, borderRadius: Radius.card },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 6, flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  dock: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
