import { StyleSheet, View } from 'react-native';

import { AccentColor, Spacing } from '@/constants/theme';

/** The border around a selected block of the notes, over whatever it's in. */
export function SelectedEdge() {
  return <View style={styles.edge} />;
}

const styles = StyleSheet.create({
  edge: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderColor: AccentColor,
    borderRadius: Spacing.one,
    pointerEvents: 'none',
  },
});
