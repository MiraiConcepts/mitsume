import { Image } from 'expo-image';
import { useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { ThemedView } from '@/components/themed-view';
import { Fonts, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { GRID } from '@/notes/canvas-math';
import { isTextItem } from '@/notes/types';
import { useBlobUrl } from '@/notes/use-blob-url';

import { CardMarkdown } from './card-markdown';

import type { Rect } from '@/notes/canvas-math';
import type { CanvasItem as CanvasItemData } from '@/notes/types';
import type { SettleRect } from './settle';
import type { SharedValue } from 'react-native-reanimated';
import type { TextStyle, ViewStyle } from 'react-native';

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
 * Double-click one to focus it; a text card then edits in place (`editing`)
 * until it loses focus or Esc.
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
  onFitHeight,
  onDoubleTap,
  editing = false,
  onEdit,
  onEditEnd,
  onToggle,
}: {
  item: CanvasItemData;
  rect: Rect;
  settling: boolean;
  settle: SettleRect;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  zoom: SharedValue<number>;
  onBegin: (id: string) => void;
  onMoveBy: (changeX: number, changeY: number) => void;
  onEnd: () => void;
  onCancel: () => void;
  /** A text card needs this height for its text (absent mid-gesture). */
  onFitHeight?: (id: string, height: number) => void;
  onDoubleTap: (id: string) => void;
  /** A text card being edited on the canvas. */
  editing?: boolean;
  onEdit: (id: string, text: string) => void;
  onEditEnd: () => void;
  /** A task box on a text card's `line` was tapped. */
  onToggle: (id: string, line: number) => void;
}) {
  const gesture = useMemo(() => {
    // Off while editing, so dragging selects text instead of moving the card.
    const move = Gesture.Pan()
      .enabled(!editing)
      .minDistance(DRAG_MIN_DISTANCE)
      .runOnJS(true)
      .onBegin(() => onBegin(item.id))
      .onChange((e) => onMoveBy(e.changeX, e.changeY))
      .onEnd(onEnd)
      .onFinalize(onCancel);
    const doubleTap = Gesture.Tap()
      .enabled(!editing)
      .numberOfTaps(2)
      .runOnJS(true)
      .onEnd((_e, success) => {
        if (success) onDoubleTap(item.id);
      });
    return Gesture.Simultaneous(move, doubleTap);
  }, [item.id, editing, onBegin, onMoveBy, onEnd, onCancel, onDoubleTap]);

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
    <GestureDetector gesture={gesture}>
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
          <TextCard
            text={item.text}
            width={item.w}
            height={item.h}
            editing={editing}
            onFit={onFitHeight && ((h) => onFitHeight(item.id, h))}
            onEdit={(text) => onEdit(item.id, text)}
            onEditEnd={onEditEnd}
            onToggle={(line) => onToggle(item.id, line)}
          />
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

/** Card text never shrinks: a long note makes its card taller instead. */
const FONT_SIZE = 25;
const LINE_HEIGHT = 1.4;
const CARD_PADDING = Spacing.two + Spacing.one;
const CARD_BORDER = StyleSheet.hairlineWidth;
const DARK_CARD_BORDER = 'rgba(255,255,255,0.08)';

/**
 * The height a text card needs for text `textHeight` tall: never less than
 * square, and on the grid when taller.
 */
const fitHeight = (width: number, textHeight: number): number =>
  Math.max(
    width,
    Math.ceil((textHeight + 2 * (CARD_PADDING + CARD_BORDER)) / GRID) * GRID
  );

/**
 * A text chunk's card: its note formatted as Markdown, all of it. The text
 * is measured as laid out, and `onFit` hears the card height it needs
 * whenever that differs from the card's own (absent mid-gesture). While
 * `editing` it is a text box over the raw note instead, still measured (by
 * an invisible copy) so the card grows as you type.
 */
function TextCard({
  text,
  width,
  height,
  editing,
  onFit,
  onEdit,
  onEditEnd,
  onToggle,
}: {
  text: string;
  width: number;
  height: number;
  editing: boolean;
  onFit?: (height: number) => void;
  onEdit: (text: string) => void;
  onEditEnd: () => void;
  onToggle: (line: number) => void;
}) {
  const theme = useTheme();
  // In dark mode the element surface is black, a hole in the canvas; cards
  // sit a step above it instead, as they do in light mode.
  const dark = useColorScheme() === 'dark';
  const measure = (e: { nativeEvent: { layout: { height: number } } }) => {
    const needed = fitHeight(width, e.nativeEvent.layout.height);
    if (onFit && needed !== height) onFit(needed);
  };
  return (
    <ThemedView
      type={dark ? 'backgroundSelected' : 'backgroundElement'}
      style={[
        styles.textCard,
        { borderColor: dark ? DARK_CARD_BORDER : theme.backgroundSelected },
      ]}
    >
      {editing ? (
        <>
          <Text
            aria-hidden
            style={[styles.text, styles.hidden]}
            onLayout={measure}
          >
            {/* A trailing newline needs something after it to take a line. */}
            {`${text}\u200b`}
          </Text>
          <CardEditor
            text={text}
            color={theme.text}
            onEdit={onEdit}
            onEditEnd={onEditEnd}
          />
        </>
      ) : (
        <View onLayout={measure}>
          <CardMarkdown
            text={text}
            fontSize={FONT_SIZE}
            lineHeight={FONT_SIZE * LINE_HEIGHT}
            onToggle={onToggle}
          />
        </View>
      )}
    </ThemedView>
  );
}

/** The raw note in a text box over the card, caret at the end, Esc leaves. */
function CardEditor({
  text,
  color,
  onEdit,
  onEditEnd,
}: {
  text: string;
  color: string;
  onEdit: (text: string) => void;
  onEditEnd: () => void;
}) {
  const field = useRef<TextInput>(null);
  useEffect(() => {
    const input = field.current;
    if (!input) return;
    input.focus();
    // Web hands back the textarea itself; native has setSelection.
    const end = text.length;
    const target = input as unknown as {
      setSelectionRange?: (start: number, end: number) => void;
    };
    if (target.setSelectionRange) target.setSelectionRange(end, end);
    else input.setSelection(end, end);
    // Only on opening: later renders must leave the caret where you put it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <TextInput
      ref={field}
      value={text}
      onChangeText={onEdit}
      onBlur={onEditEnd}
      onKeyPress={(e) => {
        if (e.nativeEvent.key === 'Escape') field.current?.blur();
      }}
      multiline
      scrollEnabled={false}
      textAlignVertical="top"
      style={[styles.text, styles.editor, { color }]}
    />
  );
}

// RN Web: no text selection while dragging cards; the editor's textarea
// drops its focus ring (the card's selection border already says where).
const noSelect = Platform.select({
  web: { userSelect: 'none' } as unknown as ViewStyle,
});
const editorWeb = Platform.select({
  web: { outlineStyle: 'none', userSelect: 'text' } as unknown as TextStyle,
});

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
    borderWidth: CARD_BORDER,
    padding: CARD_PADDING,
    // Children take taps (task boxes, the editor) but dragging a card never
    // starts a text selection.
    pointerEvents: 'box-none',
    ...noSelect,
  },
  text: {
    fontFamily: Fonts.sans,
    fontSize: FONT_SIZE,
    lineHeight: FONT_SIZE * LINE_HEIGHT,
  },
  hidden: {
    position: 'absolute',
    left: CARD_PADDING,
    right: CARD_PADDING,
    top: CARD_PADDING,
    opacity: 0,
    pointerEvents: 'none',
  },
  editor: {
    position: 'absolute',
    left: CARD_PADDING,
    right: CARD_PADDING,
    top: CARD_PADDING,
    bottom: CARD_PADDING,
    padding: 0,
    ...editorWeb,
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(128,128,128,0.15)',
    pointerEvents: 'none',
  },
});
