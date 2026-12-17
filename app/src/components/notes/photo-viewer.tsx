/* eslint-disable react-hooks/immutability, react-hooks/refs --
 * As in use-camera and canvas-view: the gestures' callbacks write shared
 * values and read refs. They run on events, not in render, which the rules
 * can't see.
 */
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  BackIcon,
  CanvasIcon,
  CopyIcon,
  SaveIcon,
  ShareIcon,
  ArchiveIcon,
} from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { ToastHost } from '@/components/toast-host';
import { PlaceholderColor, Spacing, theme } from '@/constants/theme';
import {
  CLOSE,
  WHOLE,
  fitPhoto,
  keepOnScreen,
  swipeTo,
  zoomPhotoAt,
} from '@/notes/photo-zoom';
import { isFileItem, isTextItem } from '@/notes/types';
import { useBlobUrl } from '@/notes/use-blob-url';
import { useYSnapshot } from '@/notes/use-y-snapshot';
import { easeOut } from '@/utils/ease-out';

import type { Size } from '@/notes/canvas-math';
import type { PhotoZoom } from '@/notes/photo-zoom';
import type { NotesStore } from '@/notes/store';
import type { CanvasItems, ImageItem } from '@/notes/types';
import type { SharedValue } from 'react-native-reanimated';

const BAR = 56;
const EASE = { duration: 220, easing: easeOut };
/** A swipe past the first or last photo gives, but less and less far. */
const GIVE = 0.3;

/**
 * A photo of the notes over the whole screen, on a phone: swipe to the others
 * of the leaf, pinch or double tap to zoom, drag to move around. Android's
 * back or the arrow returns to the notes, which are as you left them.
 */
export function PhotoViewer({
  leafId,
  store,
  id,
  onCanvas,
  onCopy,
  onShare,
  onSave,
  onArchive,
  onClose,
}: {
  leafId: string;
  store: NotesStore;
  /** The photo pressed. */
  id: string;
  onCanvas: (id: string) => void;
  onCopy: (photo: ImageItem) => void;
  onShare?: (photo: ImageItem) => void;
  onSave: (photo: ImageItem) => void;
  onArchive: (id: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const screen = useMemo(() => ({ w: width, h: height }), [width, height]);
  const items = useYSnapshot<CanvasItems>(store.itemsMapFor(leafId));
  const photos = useMemo(
    () =>
      store
        .noteOrder(leafId)
        .map((each) => items[each])
        .filter((item) => item !== undefined)
        .filter((item) => !isTextItem(item) && !isFileItem(item))
        .map((item) => item as ImageItem),
    [store, leafId, items]
  );
  const [chosen, setIndex] = useState(() =>
    Math.max(
      0,
      photos.findIndex((photo) => photo.id === id)
    )
  );
  // One can be archived, here or on another device.
  const index = Math.min(chosen, photos.length - 1);
  const photo = photos[index];
  useEffect(() => {
    if (photos.length === 0) onClose();
  }, [photos.length, onClose]);

  // Where the row of photos is, and the zoom of the one in front.
  const slide = useSharedValue(-index * width);
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const zoom = useRef<PhotoZoom>(WHOLE);
  const live = useRef({ index, photos, screen });
  useEffect(() => {
    live.current = { index, photos, screen };
  });
  // Also when the screen is turned, or a photo before it went.
  useEffect(() => {
    slide.value = -index * width;
  }, [index, width, slide]);

  const gesture = useMemo(() => {
    const setZoom = (next: PhotoZoom, ease = false) => {
      zoom.current = next;
      scale.value = ease ? withTiming(next.scale, EASE) : next.scale;
      x.value = ease ? withTiming(next.x, EASE) : next.x;
      y.value = ease ? withTiming(next.y, EASE) : next.y;
    };
    const fitted = (): Size => {
      const { photos: all, index: at, screen: size } = live.current;
      return all[at]
        ? fitPhoto({ w: all[at].displayW, h: all[at].displayH }, size)
        : size;
    };
    const goTo = (next: number) => {
      const { index: at, screen: size } = live.current;
      slide.value = withTiming(-next * size.w, EASE);
      if (next === at) return;
      setZoom(WHOLE);
      live.current.index = next;
      setIndex(next);
    };

    const pan = Gesture.Pan()
      .maxPointers(1)
      .minDistance(8)
      .runOnJS(true)
      .onChange((e) => {
        const { index: at, photos: all, screen: size } = live.current;
        const now = zoom.current;
        if (now.scale > 1) {
          const moved = { ...now, x: now.x + e.changeX, y: now.y + e.changeY };
          return setZoom(keepOnScreen(moved, fitted(), size));
        }
        const past =
          (at === 0 && e.translationX > 0) ||
          (at === all.length - 1 && e.translationX < 0);
        slide.value = -at * size.w + e.translationX * (past ? GIVE : 1);
      })
      .onFinalize((e) => {
        if (zoom.current.scale > 1) return;
        const { index: at, photos: all, screen: size } = live.current;
        goTo(swipeTo(at, all.length, e.translationX, e.velocityX, size.w));
      });
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onChange((e) => {
        const at = { x: e.focalX, y: e.focalY };
        const { screen: size } = live.current;
        setZoom(zoomPhotoAt(zoom.current, e.scaleChange, at, fitted(), size));
      });
    const twice = Gesture.Tap()
      .numberOfTaps(2)
      .maxDistance(16)
      .runOnJS(true)
      .onEnd((e, success) => {
        if (!success) return;
        const { screen: size } = live.current;
        setZoom(
          zoom.current.scale > 1
            ? WHOLE
            : zoomPhotoAt(WHOLE, CLOSE, { x: e.x, y: e.y }, fitted(), size),
          true
        );
      });
    // None waits for another: a drag would only start once it was too late for
    // a double tap.
    return Gesture.Simultaneous(pinch, pan, twice);
  }, [scale, slide, x, y]);

  const row = useAnimatedStyle(() => ({
    transform: [{ translateX: slide.value }],
  }));
  if (!photo) return null;
  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      {/* A modal is a window of its own, for gestures too. */}
      <GestureHandlerRootView style={styles.root}>
        <GestureDetector gesture={gesture}>
          <View style={styles.stage} collapsable={false}>
            <Animated.View style={[styles.row, row]}>
              {photos.map((each, at) =>
                Math.abs(at - index) > 1 ? null : (
                  <Page
                    key={each.id}
                    photo={each}
                    at={at}
                    screen={screen}
                    zoom={at === index ? { scale, x, y } : null}
                  />
                )
              )}
            </Animated.View>
          </View>
        </GestureDetector>
        <View
          style={[
            styles.bar,
            {
              height: BAR + insets.top,
              paddingTop: insets.top,
              paddingLeft: Spacing.two + insets.left,
              paddingRight: Spacing.two + insets.right,
            },
          ]}
        >
          <Button label="Back to notes" Icon={BackIcon} onPress={onClose} />
          <ThemedText style={styles.count}>
            {index + 1} of {photos.length}
          </ThemedText>
          <Button
            label="Show on the canvas"
            Icon={CanvasIcon}
            onPress={() => onCanvas(photo.id)}
          />
          <Button
            label="Copy photo"
            Icon={CopyIcon}
            onPress={() => onCopy(photo)}
          />
          {onShare && (
            <Button
              label="Share photo"
              Icon={ShareIcon}
              onPress={() => onShare(photo)}
            />
          )}
          <Button
            label="Save photo"
            Icon={SaveIcon}
            onPress={() => onSave(photo)}
          />
          <Button
            label="Archive photo"
            Icon={ArchiveIcon}
            onPress={() => {
              zoom.current = WHOLE;
              scale.value = 1;
              x.value = 0;
              y.value = 0;
              onArchive(photo.id);
            }}
          />
        </View>
        {/* The app's own is under this window. */}
        <ToastHost bottom={Spacing.five} right={Spacing.three} />
      </GestureHandlerRootView>
    </Modal>
  );
}

function Button({
  label,
  Icon,
  onPress,
}: {
  label: string;
  Icon: typeof BackIcon;
  onPress: () => void;
}) {
  return (
    <Tap accessibilityLabel={label} onPress={onPress} style={styles.button}>
      <Icon color={theme.text} />
    </Tap>
  );
}

type Zoom = Record<'scale' | 'x' | 'y', SharedValue<number>>;

/** One photo, all of it on screen; with `zoom`, as far in as that says. */
function Page({
  photo,
  at,
  screen,
  zoom,
}: {
  photo: ImageItem;
  at: number;
  screen: Size;
  zoom: Zoom | null;
}) {
  const url = useBlobUrl(photo.displayHash);
  const { w, h } = fitPhoto({ w: photo.displayW, h: photo.displayH }, screen);
  const zoomed = useAnimatedStyle(() => ({
    transform: zoom
      ? [
          { translateX: zoom.x.value },
          { translateY: zoom.y.value },
          { scale: zoom.scale.value },
        ]
      : [],
  }));
  return (
    <View
      style={[
        styles.page,
        { left: at * screen.w, width: screen.w, height: screen.h },
      ]}
    >
      <Animated.View style={[{ width: w, height: h }, zoomed]}>
        <Image
          accessibilityLabel="Photo"
          source={url ? { uri: url } : null}
          style={styles.photo}
          contentFit="contain"
          // As large as it is, or zooming in would show a small one's blur.
          allowDownscaling={false}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  stage: {
    flex: 1,
    overflow: 'hidden',
  },
  row: {
    ...StyleSheet.absoluteFill,
  },
  page: {
    position: 'absolute',
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photo: {
    width: '100%',
    height: '100%',
    backgroundColor: PlaceholderColor,
    // The gestures are the stage's; nor may a browser drag the picture off.
    pointerEvents: 'none',
  },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    // So it can be read over a pale photo.
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  count: {
    flex: 1,
    paddingLeft: Spacing.two,
  },
  button: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
  },
});
