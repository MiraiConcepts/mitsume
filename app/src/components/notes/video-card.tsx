import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { PlayIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { AccentColor, OnAccentColor, Spacing } from '@/constants/theme';
import { WIDE } from '@/notes/canvas-math';
import { thumbnailUrl, useVideoTitle, watchUrl } from '@/notes/youtube';

import { PLAYS_HERE, VideoPlayer } from './video-player';

import type { Size } from '@/notes/canvas-math';
import type { Video } from '@/notes/links';
import type { ViewStyle } from 'react-native';

/** The title bar: what you drag the card by once the video plays. */
const BAR = 40;
const PLAY = 64;

const heightFor = (width: number) => Math.round((width * 9) / 16);

/** A video card's size: never narrower than is worth watching. */
export function videoSize(width: number): Size {
  const w = Math.max(width, WIDE);
  return { w, h: heightFor(w) + BAR };
}

/**
 * The card of a note that is only a YouTube link: its title over the picture,
 * and a button that plays it right there. The player loads on that press and
 * then keeps the clicks on the picture to itself. `onFit` hears the size it
 * needs whenever the card's differs (see videoSize).
 */
export function VideoCard({
  video,
  width,
  height,
  onFit,
  onPlay,
  onOpen,
}: {
  video: Video;
  width: number;
  height: number;
  onFit?: (height: number, width?: number) => void;
  /** It starts playing here. */
  onPlay: () => void;
  /** Opens an address outside the app, where it can't play here. */
  onOpen: (url: string) => void;
}) {
  const title = useVideoTitle(video.id);
  const [playing, setPlaying] = useState(false);
  const { w, h } = videoSize(width);
  useEffect(() => {
    if (!onFit || (w === width && h === height)) return;
    if (w === width) onFit(h);
    else onFit(h, w);
  }, [onFit, w, h, width, height]);

  // Its own detector, like a task box's: a drag from here moves the card.
  const tap = useMemo(
    () =>
      Gesture.Tap()
        .runOnJS(true)
        .onEnd((_e, success) => {
          if (!success) return;
          if (!PLAYS_HERE) return onOpen(watchUrl(video));
          setPlaying(true);
          onPlay();
        }),
    [video, onPlay, onOpen]
  );

  return (
    <View style={styles.card}>
      <View style={styles.bar}>
        <ThemedText numberOfLines={1} style={styles.title}>
          {title ?? 'YouTube'}
        </ThemedText>
      </View>
      <View style={[styles.picture, { height: heightFor(width) }]}>
        {playing ? (
          <VideoPlayer video={video} width={width} />
        ) : (
          <>
            <Image
              source={{ uri: thumbnailUrl(video.id) }}
              style={styles.thumbnail}
              contentFit="cover"
            />
            <GestureDetector gesture={tap}>
              <View
                role="button"
                aria-label={title ? `Play ${title}` : 'Play video'}
                style={[styles.play, webPointer]}
              >
                <PlayIcon size={36} color={OnAccentColor} />
              </View>
            </GestureDetector>
          </>
        )}
      </View>
    </View>
  );
}

const webPointer = Platform.select({
  web: { cursor: 'pointer' } as unknown as ViewStyle,
});

const styles = StyleSheet.create({
  card: {
    width: '100%',
    pointerEvents: 'box-none',
  },
  bar: {
    height: BAR,
    justifyContent: 'center',
    paddingHorizontal: Spacing.two + Spacing.one,
    pointerEvents: 'none',
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
  },
  picture: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000000',
    pointerEvents: 'box-none',
  },
  thumbnail: {
    ...StyleSheet.absoluteFill,
    pointerEvents: 'none',
  },
  play: {
    width: PLAY,
    height: PLAY,
    borderRadius: Spacing.one,
    backgroundColor: AccentColor,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
