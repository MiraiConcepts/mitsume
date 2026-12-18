import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LinkIcon } from '@/components/icons';
import { ThemedView } from '@/components/themed-view';
import { Spacing, theme } from '@/constants/theme';
import { linkHeight, pictureHeight } from '@/notes/fit-text';
import { useLinkPreview } from '@/notes/link-preview';
import { addressOf, logoOf, siteOf } from '@/notes/links';

import { CardWords } from './card-words';

const GLOW = 30;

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
  const preview = useLinkPreview(url);
  const [broken, setBroken] = useState<string | null>(null);
  const image = preview?.image !== broken ? preview?.image : null;
  const needed = linkHeight(width);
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
          <SiteLogo uri={preview?.icon ?? logoOf(url)} />
        )}
      </ThemedView>
      <CardWords
        title={preview?.title ?? addressOf(url)}
        site={preview?.site ?? siteOf(url)}
        onOpen={() => onOpen(url)}
      />
    </View>
  );
}

/** For a page with no picture: the site's logo, on a blur of its colors. */
function SiteLogo({ uri }: { uri: string | null }) {
  const [state, setState] = useState<{ uri: string; ok: boolean } | null>(null);
  const ok = state !== null && state.uri === uri && state.ok;
  const failed = state !== null && state.uri === uri && !state.ok;
  if (!uri || failed) return <LinkIcon size={40} color={theme.textSecondary} />;
  return (
    <>
      <Image
        source={{ uri }}
        style={[StyleSheet.absoluteFill, styles.glow]}
        contentFit="cover"
        blurRadius={GLOW}
      />
      <Image
        source={{ uri }}
        style={[styles.logo, !ok && styles.loading]}
        contentFit="contain"
        onLoad={() => setState({ uri, ok: true })}
        onError={() => setState({ uri, ok: false })}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    height: '100%',
    pointerEvents: 'box-none',
  },
  glow: {
    opacity: 0.3,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: Spacing.one,
  },
  loading: {
    opacity: 0,
  },
  picture: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
});
