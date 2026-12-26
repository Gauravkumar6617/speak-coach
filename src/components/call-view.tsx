import type { CameraView } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import type { RefObject } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CoachAvatar, type Mood } from '@/components/avatar';
import { MicRing } from '@/components/mic-ring';
import type { Help } from '@/components/say-help';
import { SelfView } from '@/components/self-view';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  mood: Mood;
  coachLine: string;
  myLine?: string;
  status: string;
  state: 'idle' | 'recording' | 'busy';
  ready: boolean;
  onMic: () => void;
  onTimeout: () => void;
  cameraRef?: RefObject<CameraView | null>;
  /** Interview mode: several interviewers on top instead of the coach; `speaker` is the one talking. */
  panel?: { name: string; role: string }[];
  speaker?: number;
  help: Help;
};

const STAGE = '#141729';
const DIM = 'rgba(255,255,255,0.7)';

/** Full-screen video-call layout: all the words in a panel on top, so nothing covers the learner's face in the live camera below. */
export function CallView({ visible, onClose, mood, coachLine, myLine, status, state, ready, onMic, onTimeout, cameraRef, panel, speaker = 0, help }: Props) {
  const { height } = useWindowDimensions();

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent>
      <StatusBar style="light" />
      <View style={[styles.root, { backgroundColor: STAGE }]}>
        <SafeAreaView edges={['top']} style={{ maxHeight: height * 0.48 }}>
          <View style={[styles.top, panel && { paddingLeft: 64 }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Exit full screen" hitSlop={4} onPress={onClose} style={styles.close}>
              <Icon name={{ ios: 'xmark', android: 'close', web: 'close' }} size={18} color="#fff" />
            </Pressable>
            {panel ? (
              panel.map((p, i) => (
                <View key={p.name} style={[styles.seat, i === speaker && styles.seatOn]}>
                  <CoachAvatar mood={i === speaker ? mood : 'idle'} size={52} />
                  <ThemedText type="smallBold" style={{ color: '#fff' }}>{p.name}</ThemedText>
                  <ThemedText type="small" numberOfLines={1} style={{ color: DIM }}>{p.role}</ThemedText>
                </View>
              ))
            ) : (
              <CoachAvatar mood={mood} size={72} />
            )}
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={styles.words}>
            <Caption label={panel ? panel[speaker].name : 'Coach'} text={coachLine} />
            {help.open ? <Caption label="You could say" text={help.text} card /> : myLine ? <Caption label="You" text={myLine} card /> : null}
          </ScrollView>
        </SafeAreaView>

        <View style={styles.self}>
          <SelfView active={visible} recording={state === 'recording'} style={styles.camera} cameraRef={cameraRef} />
          <SafeAreaView edges={['bottom']} style={styles.controls}>
            <ThemedText type="small" style={styles.status}>{status}</ThemedText>
            <View style={styles.micRow}>
              <MicRing size={80} state={state} disabled={!ready} onPress={onMic} onTimeout={onTimeout} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={help.open ? 'Hide what to say' : 'What should I say?'}
                disabled={!ready}
                onPress={help.toggle}
                style={[styles.helpButton, !ready && { opacity: 0.4 }]}>
                <Icon name={{ ios: 'lightbulb.fill', android: 'lightbulb', web: 'lightbulb' }} size={18} color="#fff" />
                <ThemedText type="smallBold" style={{ color: '#fff' }}>{help.open ? 'Hide' : 'Help'}</ThemedText>
              </Pressable>
            </View>
          </SafeAreaView>
        </View>
      </View>
    </Modal>
  );
}

function Caption({ label, text, card }: { label: string; text: string; card?: boolean }) {
  return (
    <View style={card && styles.card}>
      <ThemedText type="smallBold" style={{ color: DIM }}>{label}</ThemedText>
      <ThemedText accessibilityLiveRegion="polite" style={{ color: '#fff' }}>{text}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.one, paddingHorizontal: Spacing.three, minHeight: 80 },
  // On the left: Expo Go's floating tools button sits at the top right.
  close: { position: 'absolute', left: Spacing.three, top: 0, zIndex: 1, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  seat: { flex: 1, alignItems: 'center', paddingVertical: Spacing.one, borderRadius: Radius.card, borderWidth: 2, borderColor: 'transparent' },
  seatOn: { borderColor: 'rgba(255,255,255,0.6)', backgroundColor: 'rgba(255,255,255,0.08)' },
  words: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: Spacing.two },
  card: { padding: 12, borderRadius: Radius.card, backgroundColor: 'rgba(255,255,255,0.1)' },
  self: { flex: 1, overflow: 'hidden', borderTopLeftRadius: Radius.hero, borderTopRightRadius: Radius.hero },
  camera: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%', borderRadius: 0, borderWidth: 0 },
  micRow: { alignSelf: 'stretch', justifyContent: 'center' },
  helpButton: {
    position: 'absolute',
    left: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: Spacing.two, paddingBottom: Spacing.two },
  status: { color: '#fff', textAlign: 'center', marginHorizontal: Spacing.three, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 13, overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.55)' },
});
