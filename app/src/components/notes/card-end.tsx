import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { theme } from '@/constants/theme';

const FADE = 120;
/** Of the card's foot, which the text must end above. */
export const CARD_END = 56;

/**
 * The foot of a card whose note is longer than it: the text fades out, over
 * how much more there is. Pressing that goes to the note.
 */
export function CardEnd({
  lines,
  onPress,
}: {
  lines: number;
  onPress: () => void;
}) {
  return (
    <View style={styles.end}>
      <Svg width="100%" height={FADE} style={styles.fade}>
        <Defs>
          <LinearGradient id="card-end" x1="0" y1="0" x2="0" y2="1">
            <Stop
              offset="0"
              stopColor={theme.backgroundElement}
              stopOpacity="0"
            />
            <Stop
              offset="1"
              stopColor={theme.backgroundElement}
              stopOpacity="1"
            />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height={FADE} fill="url(#card-end)" />
      </Svg>
      <Tap
        hover={false}
        focusable={false}
        tabIndex={-1}
        onPress={onPress}
        style={styles.label}
      >
        <ThemedText themeColor="textSecondary" style={styles.words}>
          {lines} more {lines === 1 ? 'line' : 'lines'}
        </ThemedText>
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  end: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'box-none',
  },
  fade: {
    pointerEvents: 'none',
  },
  label: {
    height: CARD_END,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.backgroundElement,
  },
  words: {
    fontSize: 22,
    lineHeight: 30,
  },
});
