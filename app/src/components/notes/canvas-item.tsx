import { Image } from 'expo-image';
import { useId, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isTextItem } from '@/notes/types';
import { useBlobUrl } from '@/notes/use-blob-url';

import type { Rect as WorldRect, Size } from '@/notes/canvas-math';
import type { CanvasItem as CanvasItemData } from '@/notes/types';
import type { SettleRect } from './settle';
import type { SharedValue } from 'react-native-reanimated';
import type { ViewStyle } from 'react-native';

const DRAG_MIN_DISTANCE = 2;

const webCursor = (cursor: string): ViewStyle | undefined =>
  Platform.OS === 'web' ? ({ cursor } as unknown as ViewStyle) : undefined;

/**
 * One card on the canvas — an image, or a text chunk of the notes —
 * positioned in SCREEN space by its own animated
 * style (translate = world·zoom + t, scaled about the top-left corner).
 * Screen-space positioning — not a transformed container — is what makes
 * hit-testing work on Android too (children outside a parent's bounds never
 * receive touches there) and lets items ride the camera animations frame by
 * frame. `rect` free-follows the pointer mid-gesture; while `settling`, the
 * shared settle rect eases the item into its committed snapped values.
 * Handlers must be referentially stable (RNGH detaches recreated gestures).
 */
export function CanvasItem({
  item,
  rect,
  settling,
  settle,
  tx,
  ty,
  zoom,
  onBegin,
  onMoveBy,
  onEnd,
  onCancel,
}: {
  item: CanvasItemData;
  rect: WorldRect;
  settling: boolean;
  settle: SettleRect;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
  onBegin: (id: string) => void;
  onMoveBy: (changeX: number, changeY: number) => void;
  onEnd: () => void;
  onCancel: () => void;
}) {
  const move = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(DRAG_MIN_DISTANCE)
        .runOnJS(true)
        .onBegin(() => onBegin(item.id))
        .onChange((e) => onMoveBy(e.changeX, e.changeY))
        .onEnd(onEnd)
        .onFinalize(onCancel),
    [item.id, onBegin, onMoveBy, onEnd, onCancel]
  );

  const animated = useAnimatedStyle(() => {
    const z = zoom.value;
    const x = settling ? settle.x.value : rect.x;
    const y = settling ? settle.y.value : rect.y;
    const w = settling ? settle.w.value : rect.w;
    const h = settling ? settle.h.value : rect.h;
    return {
      width: w,
      height: h,
      transform: [
        { translateX: x * z + tx.value },
        { translateY: y * z + ty.value },
        { scale: z },
      ],
    };
  });

  return (
    <GestureDetector gesture={move}>
      <Animated.View
        style={[
          styles.item,
          webCursor('pointer'),
          { zIndex: item.z },
          animated,
        ]}
        collapsable={false}
      >
        {isTextItem(item) ? (
          <TextCard text={item.text} />
        ) : (
          <ImageCard hash={item.displayHash} />
        )}
      </Animated.View>
    </GestureDetector>
  );
}

function ImageCard({ hash }: { hash: string }) {
  const url = useBlobUrl(hash);
  return url ? (
    <Image source={{ uri: url }} style={styles.image} contentFit="fill" />
  ) : (
    <Animated.View style={styles.placeholder} />
  );
}

/** Card text starts at this size and shrinks, down to FONT_MIN, to fit. */
const FONT_MAX = 14;
const FONT_MIN = 9;
const LINE_HEIGHT = 20 / 14;
/** Each correction when the estimate still overflows. */
const SHRINK_STEP = 0.92;

/**
 * A text chunk's card: its text at the largest size that fits the card.
 * The text is measured once at full size (hidden), which gives a first
 * estimate — wrapped text's height grows with the square of its size — and
 * the shown text steps down from there while it still overflows. Text too
 * long even at FONT_MIN is cut off under a fade, so the card reads as
 * "there's more".
 */
function TextCard({ text }: { text: string }) {
  const theme = useTheme();
  const [box, setBox] = useState<Size | null>(null);
  // Full-size height of the text. While a new text is being measured the
  // last one stands in, so typing never blanks the card.
  const [height, setHeight] = useState<number | null>(null);
  // Corrections on top of the estimate made from this height only.
  const [shrink, setShrink] = useState({ height, by: 1 });
  const [cut, setCut] = useState(false);

  const by = shrink.height === height ? shrink.by : 1;
  const estimate =
    box && height && height > box.h
      ? FONT_MAX * Math.sqrt(box.h / height)
      : FONT_MAX;
  const size = Math.max(FONT_MIN, Math.min(FONT_MAX, estimate * by));
  const font = { fontSize: size, lineHeight: size * LINE_HEIGHT };

  const onShown = (shown: number) => {
    if (!box || height === null) return;
    const over = shown > box.h + 0.5;
    if (over && size > FONT_MIN) setShrink({ height, by: by * SHRINK_STEP });
    setCut(over && size <= FONT_MIN);
  };

  return (
    <ThemedView
      type="backgroundElement"
      style={[styles.textCard, { borderColor: theme.backgroundSelected }]}
    >
      <View
        style={styles.textBox}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          setBox((prev) => (prev?.w === w && prev.h === h ? prev : { w, h }));
        }}
      >
        {box && (
          <ThemedText
            // A measuring copy: invisible, and not read out twice.
            aria-hidden
            style={[styles.text, styles.measure, { width: box.w }]}
            onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
          >
            {text}
          </ThemedText>
        )}
        <ThemedText
          style={[styles.text, font, height === null && styles.hidden]}
          onLayout={(e) => onShown(e.nativeEvent.layout.height)}
        >
          {text}
        </ThemedText>
      </View>
      {cut && <Fade color={theme.backgroundElement} />}
    </ThemedView>
  );
}

/** Fades the card's last lines out into its background. */
function Fade({ color }: { color: string }) {
  // Ids are page-wide on web: one gradient per card, and url(#…) only
  // takes plain id characters.
  const id = `fade${useId().replace(/[^\w-]/g, '')}`;
  return (
    <Svg style={styles.fade} width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0} />
          <Stop offset="1" stopColor={color} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  item: {
    position: 'absolute',
    left: 0,
    top: 0,
    transformOrigin: 'top left',
  },
  image: {
    width: '100%',
    height: '100%',
    // The container owns pointer events — keeps the web <img> from starting
    // a native HTML5 drag mid-gesture.
    pointerEvents: 'none',
  },
  textCard: {
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.two + Spacing.one,
    // Same as the image: the container owns pointer events, so dragging a
    // card never starts a text selection.
    pointerEvents: 'none',
  },
  textBox: {
    flex: 1,
    overflow: 'hidden',
  },
  text: {
    fontSize: FONT_MAX,
    lineHeight: FONT_MAX * LINE_HEIGHT,
  },
  measure: {
    position: 'absolute',
    left: 0,
    top: 0,
    opacity: 0,
  },
  hidden: {
    opacity: 0,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '25%',
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(128,128,128,0.15)',
    pointerEvents: 'none',
  },
});
