import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { LinkIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useLinkPreview } from '@/notes/link-preview';
import { addressOf, siteOf } from '@/notes/links';

import type { TextStyle } from 'react-native';

/** Title and site: with the picture above, a new card is exactly square. */
const WORDS = 84;

const pictureHeight = (width: number) => Math.round((width * 9) / 16);

/**
 * The card of a note that is only a link: the page's picture, title and site,
 * or just its address while (or where) they can't be had. Clicking the title
 * opens the page. Its height goes by its width alone: were it to follow what
 * was found, two devices that found different things would fight over it.
 */
export function LinkCard({
  url,
  width,
  height,
  onFit,
  onOpen,
}: {
  url: string;
  width: number;
  height: number;
  onFit?: (height: number) => void;
  onOpen: (url: string) => void;
}) {
  const theme = useTheme();
  const preview = useLinkPreview(url);
  const [broken, setBroken] = useState<string | null>(null);
  const image = preview?.image !== broken ? preview?.image : null;
  const needed = pictureHeight(width) + WORDS;
  useEffect(() => {
    if (onFit && needed !== height) onFit(needed);
  }, [onFit, needed, height]);
  return (
    <View style={styles.card}>
      <ThemedView
        type="backgroundSelected"
        style={[styles.picture, { height: pictureHeight(width) }]}
      >
        {image ? (
          <Image
            source={{ uri: image }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            onError={() => setBroken(image)}
          />
        ) : (
          <LinkIcon size={40} color={theme.textSecondary} />
        )}
      </ThemedView>
      <View style={styles.words}>
        <ThemedText
          numberOfLines={2}
          role="link"
          onPress={() => onOpen(url)}
          style={[styles.title, { color: theme.link }]}
        >
          {preview?.title ?? addressOf(url)}
        </ThemedText>
        <ThemedText
          themeColor="textSecondary"
          numberOfLines={1}
          style={styles.site}
        >
          {preview?.site ?? siteOf(url)}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    pointerEvents: 'box-none',
  },
  picture: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  words: {
    height: WORDS,
    justifyContent: 'center',
    gap: Spacing.half,
    paddingHorizontal: Spacing.two + Spacing.one,
    pointerEvents: 'box-none',
  },
  title: {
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
