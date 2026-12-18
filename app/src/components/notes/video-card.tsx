import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { PlayIcon } from '@/components/icons';
import { Spacing, theme } from '@/constants/theme';
import { LONG_WIDTH } from '@/notes/canvas-math';
import { LINK_SIZE, linkHeight, pictureHeight } from '@/notes/fit-text';
import { thumbnailUrl, useVideoTitle, watchUrl } from '@/notes/youtube';

import { CardWords } from './card-words';
import { PLAYS_HERE, VideoPlayer } from './video-player';

import type { Video } from '@/notes/links';
import type { ViewStyle } from 'react-native';

const PLAY = 40;

/**
 * The card of a note that is only a YouTube link: its picture, with a
 * button that plays it right there, over its title. The player loads on that press and
 * then keeps the clicks on the picture to itself. `onFit` hears the size it
 * needs whenever the card's differs.
 */
export function VideoCard({
  video,
  width,
  height,
  sized,
  onFit,
  onPlay,
  onOpen,
}: {
  video: Video;
  width: number;
  height: number;
  /** You chose its width. */
  sized?: boolean;
  onFit?: (height: number, width?: number) => void;
  /** It starts playing here. */
  onPlay: () => void;
  /** Opens an address outside the app, where it can't play here. */
  onOpen: (url: string) => void;
}) {
  const title = useVideoTitle(video.id);
  const [playing, setPlaying] = useState(false);
  // They came twice as wide once: what you didn't size yourself is as any link.
  const w = !sized && width === LONG_WIDTH ? LINK_SIZE.w : width;
  const h = linkHeight(w);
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
      <View style={[styles.picture, { height: pictureHeight(width) }]}>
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
                <PlayIcon size={22} color={theme.text} />
              </View>
            </GestureDetector>
          </>
        )}
      </View>
      <CardWords
        title={title ?? 'YouTube video'}
        site="YouTube"
        onOpen={() => onOpen(watchUrl(video))}
      />
    </View>
  );
}

const webPointer = Platform.select({
  web: { cursor: 'pointer' } as unknown as ViewStyle,
});

const styles = StyleSheet.create({
  card: {
    width: '100%',
    height: '100%',
    pointerEvents: 'box-none',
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
    // Dark, and see-through: the picture is what you came for.
    backgroundColor: 'rgba(21,20,26,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
