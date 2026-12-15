import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useLinkPreview } from '@/notes/link-preview';
import { videoOf } from '@/notes/links';
import { thumbnailUrl, useVideoTitle } from '@/notes/youtube';

import { SelectedEdge } from './selected-edge';

import type { ReactNode } from 'react';

type Page = { title: string; image: string | null };

/** What a link leads to; null until that's known, or if it can't be. */
function usePage(url: string | null): Page | null {
  const video = useMemo(() => url && videoOf(url), [url]);
  const videoTitle = useVideoTitle(video ? video.id : null);
  const preview = useLinkPreview(video ? null : url);
  if (video)
    return {
      title: videoTitle ?? 'YouTube video',
      image: thumbnailUrl(video.id),
    };
  return preview?.title ? { title: preview.title, image: preview.image } : null;
}

/**
 * A note's field, made part of one card when the note is only a link: the
 * page's picture and title, which open it, over the address, which is the
 * field itself and edits as ever. Any other note is just its field. The field
 * keeps its place in the tree throughout, so turning into a card (or back)
 * while you type never takes the caret away.
 */
export function LinkFrame({
  url,
  selected,
  children,
}: {
  /** The note's link, when it is nothing else. */
  url: string | null;
  /** Selected as a block, by the keyboard or on the canvas. */
  selected: boolean;
  children: (framed: boolean) => ReactNode;
}) {
  const theme = useTheme();
  const page = usePage(url);
  const [broken, setBroken] = useState<string | null>(null);
  const image = page?.image && page.image !== broken ? page.image : null;
  const open = () => {
    if (url) void Linking.openURL(url);
  };
  return (
    <View
      style={
        page && [
          styles.card,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: theme.border,
          },
        ]
      }
    >
      {image ? (
        <Pressable
          onPress={open}
          // Keyboard focus belongs to the note fields.
          focusable={false}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Image
            source={{ uri: image }}
            style={styles.picture}
            contentFit="cover"
            onError={() => setBroken(image)}
          />
        </Pressable>
      ) : null}
      <View style={page && styles.words}>
        {page ? (
          <Pressable
            accessibilityRole="link"
            onPress={open}
            focusable={false}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <ThemedText type="small" numberOfLines={2}>
              {page.title}
            </ThemedText>
          </Pressable>
        ) : null}
        {children(page !== null)}
      </View>
      {url && selected ? <SelectedEdge /> : null}
    </View>
  );
}

const PICTURE_W = 144;
const PICTURE_H = 81;

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: PICTURE_H,
    // Presses beside its parts are for the notes behind it.
    pointerEvents: 'box-none',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  picture: {
    width: PICTURE_W,
    height: PICTURE_H,
  },
  words: {
    flex: 1,
    pointerEvents: 'box-none',
    gap: Spacing.half,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
});
