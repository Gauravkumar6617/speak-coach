import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { isBlack, KEYS, noteName } from '@/lib/music';

const WHITE = KEYS.filter((k) => !isBlack(k));
const W = 100 / WHITE.length; // white key width, %

/** One octave, C to C. `lit` is the key to highlight. */
export function PianoKeys({ lit, disabled, onPress }: { lit?: number; disabled?: boolean; onPress: (midi: number) => void }) {
  const theme = useTheme();
  const key = (midi: number) => {
    const black = isBlack(midi);
    const on = midi === lit;
    // A black key straddles the line after the white keys below it.
    const left = WHITE.filter((k) => k < midi).length * W - (black ? W * 0.3 : 0);
    return (
      <Pressable
        key={midi}
        accessibilityRole="button"
        accessibilityLabel={noteName(midi).replace('♯', ' sharp') + (midi === KEYS[KEYS.length - 1] ? ', high' : '')}
        accessibilityState={{ selected: on, disabled }}
        disabled={disabled}
        onPressIn={() => onPress(midi)}
        style={({ pressed }) => [
          styles.key,
          { left: `${left}%`, width: `${black ? W * 0.6 : W}%` },
          black ? styles.black : styles.white,
          on && { backgroundColor: theme.primary },
          pressed && { opacity: 0.6 },
        ]}>
        {!black && <ThemedText type="smallBold" style={{ color: on ? theme.onPrimary : '#5D6178' }}>{noteName(midi)}</ThemedText>}
      </Pressable>
    );
  };
  return (
    <View style={styles.board}>
      {WHITE.map(key)}
      {KEYS.filter(isBlack).map(key)}
    </View>
  );
}

const styles = StyleSheet.create({
  board: { height: 190 },
  key: { position: 'absolute', top: 0, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 10, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  white: { height: '100%', backgroundColor: '#fff', borderWidth: 1, borderColor: '#C9CCDA' },
  black: { height: '60%', backgroundColor: '#14162B' },
});
