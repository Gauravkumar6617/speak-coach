import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Surface } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { config, whatToSay } from '@/lib/api';

export type Help = { open: boolean; text: string; toggle: () => void };

/**
 * A ready-made answer to `prompt` (see helpPrompt), fetched only while the learner has help showing.
 * It stays showing from question to question until they hide it.
 */
export function useSayHelp(prompt: string): Help {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState({ prompt: '', text: '', failed: false });
  const loading = open && result.prompt !== prompt;

  useEffect(() => {
    if (!loading) return;
    let live = true;
    whatToSay(prompt).then(
      (text) => live && setResult({ prompt, text, failed: false }),
      (e: Error) => live && setResult({ prompt, text: `${e.message} Hide and show this to try again.`, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [loading, prompt]);

  return {
    open,
    text: loading ? 'Writing something you could say…' : result.text,
    toggle: () => {
      if (open && result.failed) setResult({ prompt: '', text: '', failed: false }); // so showing it again retries
      setOpen(!open);
    },
  };
}

export function SayHelp({ help }: { help: Help }) {
  return (
    <View style={{ gap: Spacing.two }}>
      <Button
        compact
        variant="secondary"
        icon={{ ios: 'lightbulb.fill', android: 'lightbulb', web: 'lightbulb' }}
        title={help.open ? 'Hide what to say' : 'What should I say?'}
        onPress={help.toggle}
        disabled={!config.anthropicKey}
      />
      {help.open && (
        <Surface>
          <ThemedText accessibilityLiveRegion="polite">{help.text}</ThemedText>
        </Surface>
      )}
    </View>
  );
}
