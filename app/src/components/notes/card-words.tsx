import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, theme } from '@/constants/theme';

import type { TextStyle } from 'react-native';

/**
 * Under the picture of a link's card: what it leads to, which opens it, and
 * the site that is on. Beside the words you drag the card, as anywhere.
 */
export function CardWords({
  title,
  site,
  onOpen,
}: {
  title: string;
  site: string;
  onOpen: () => void;
}) {
  return (
    <View style={styles.words}>
      <ThemedText
        numberOfLines={2}
        role="link"
        onPress={onOpen}
        style={styles.title}
      >
        {title}
      </ThemedText>
      <ThemedText
        themeColor="textSecondary"
        numberOfLines={1}
        style={styles.site}
      >
        {site}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  // The rest of the card, which is as high as linkHeight says.
  words: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: Spacing.half,
    paddingHorizontal: Spacing.two + Spacing.one,
    pointerEvents: 'box-none',
  },
  title: {
    color: theme.link,
    fontSize: 17,
    lineHeight: 22,
    ...Platform.select({
      web: { cursor: 'pointer' } as unknown as TextStyle,
    }),
  },
  site: {
    fontSize: 14,
    lineHeight: 20,
    pointerEvents: 'none',
  },
});
