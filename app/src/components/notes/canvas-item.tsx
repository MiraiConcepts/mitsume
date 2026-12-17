/* eslint-disable react-hooks/refs --
 * As in canvas-view: the gesture's callbacks note in a ref whether it became
 * a drag. They run on events, not in render, which the rule can't see.
 */
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { ThemedView } from '@/components/themed-view';
import {
  FontFamily,
  PlaceholderColor,
  Spacing,
  theme,
} from '@/constants/theme';
import { GRID, tallest, textCardSize } from '@/notes/canvas-math';
import { soleLink, videoOf } from '@/notes/links';
import { toggleTask } from '@/notes/markdown';
import { showBoxes } from '@/notes/text-edit';
import { isFileItem, isTextItem } from '@/notes/types';
import { useBlobUrl } from '@/notes/use-blob-url';
import { webCursor } from '@/utils/web-cursor';

import { CardMarkdown } from './card-markdown';
import { CARD_END, CardEnd } from './card-end';
import { applyEdit } from './apply-edit';
import { caretOf, setCaret } from './field-caret';
import { FileCard, openOrSay } from './file-card';
import { LinkCard } from './link-card';
import { NoteInput } from './note-input';
import { TaskBoxes } from './task-boxes';
import { VideoCard, videoSize } from './video-card';

import type { Rect } from '@/notes/canvas-math';
import type { CanvasItem as CanvasItemData } from '@/notes/types';
import type { SettleRect } from './settle';
import type { SharedValue } from 'react-native-reanimated';
import type { TextInput, TextStyle, ViewStyle } from 'react-native';

const DRAG_MIN_DISTANCE = 2;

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
  hidden,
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
  onPlay,
  onReadOn,
}: {
  item: CanvasItemData;
  /** There to be measured, but not seen yet. */
  hidden: boolean;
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
  /** A card needs this height, and width if given (absent mid-gesture). */
  onFitHeight?: (id: string, height: number, width?: number) => void;
  onDoubleTap: (id: string) => void;
  /** A text card being edited on the canvas. */
  editing?: boolean;
  onEdit: (id: string, text: string) => void;
  onEditEnd: (id: string) => void;
  /** A task box on a text card's `line` was tapped. */
  onToggle: (id: string, line: number) => void;
  /** The video on this card starts playing. */
  onPlay: (id: string) => void;
  /** Go to this one in the notes, for the rest of it. */
  onReadOn: (id: string) => void;
}) {
  // A drag that starts and ends on a link is still a click to the browser.
  const dragged = useRef(false);
  const open = useCallback((url: string) => {
    if (!dragged.current) void Linking.openURL(url);
  }, []);
  const play = useCallback(() => onPlay(item.id), [onPlay, item.id]);
  const fit = useMemo(
    () =>
      onFitHeight && ((h: number, w?: number) => onFitHeight(item.id, h, w)),
    [onFitHeight, item.id]
  );
  const gesture = useMemo(() => {
    // Off while editing, so dragging selects text instead of moving the card.
    const move = Gesture.Pan()
      .enabled(!editing)
      .minDistance(DRAG_MIN_DISTANCE)
      .runOnJS(true)
      .onBegin(() => {
        dragged.current = false;
        onBegin(item.id);
      })
      .onChange((e) => {
        dragged.current = true;
        onMoveBy(e.changeX, e.changeY);
      })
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
          { zIndex: item.z, opacity: hidden ? 0 : 1 },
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
            onFit={fit}
            onEdit={(text) => onEdit(item.id, text)}
            onEditEnd={() => onEditEnd(item.id)}
            onToggle={(line) => onToggle(item.id, line)}
            onPlay={play}
            onOpen={open}
            onReadOn={() => {
              if (!dragged.current) onReadOn(item.id);
            }}
          />
        ) : isFileItem(item) ? (
          <FileCard
            file={item}
            onOpen={() => {
              if (!dragged.current) openOrSay(item);
            }}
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
  return (
    <View style={styles.imageCard}>
      {url ? (
        <Image source={{ uri: url }} style={styles.image} contentFit="fill" />
      ) : (
        <View style={styles.placeholder} />
      )}
      {/* Over the picture, so a pale one still has an edge on a pale canvas. */}
      <View style={[styles.imageEdge, { borderColor: theme.border }]} />
    </View>
  );
}

/** Card text never shrinks: a long note makes its card taller instead. */
const FONT_SIZE = 25;
const LINE_HEIGHT = 1.4;
const TASK_SIZE = 26;
const CARD_PADDING = Spacing.two + Spacing.one;
const CARD_BORDER = StyleSheet.hairlineWidth;

/**
 * The height a text card needs for text `textHeight` tall: never less than
 * `least`, and on the grid when taller.
 */
const fitHeight = (least: number, textHeight: number): number =>
  Math.max(
    least,
    Math.ceil((textHeight + 2 * (CARD_PADDING + CARD_BORDER)) / GRID) * GRID
  );

/**
 * A text chunk's card: its note formatted as Markdown, all of it (or, when
 * it is only a link, a card for what that leads to). The text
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
  onPlay,
  onOpen,
  onReadOn,
}: {
  text: string;
  width: number;
  height: number;
  editing: boolean;
  onFit?: (height: number, width?: number) => void;
  onEdit: (text: string) => void;
  onEditEnd: () => void;
  onToggle: (line: number) => void;
  onPlay: () => void;
  onOpen: (url: string) => void;
  onReadOn: () => void;
}) {
  const link = useMemo(() => soleLink(text), [text]);
  const video = useMemo(() => link && videoOf(link), [link]);
  // How many lines of it are only in the notes.
  const [beyond, setBeyond] = useState(0);
  const measure = (e: { nativeEvent: { layout: { height: number } } }) => {
    // Square at least; a video's card keeps its shape while you edit the link.
    const least = video ? videoSize(width).h : width;
    const needed = fitHeight(least, e.nativeEvent.layout.height);
    // All of it while you write in it, as you can't scroll there.
    const size =
      editing || video ? { w: width, h: needed } : textCardSize(width, needed);
    const over = needed - tallest(width);
    setBeyond(
      editing || over <= 0 ? 0 : Math.ceil(over / (FONT_SIZE * LINE_HEIGHT))
    );
    if (!onFit) return;
    if (size.w !== width) onFit(size.h, size.w);
    else if (size.h !== height) onFit(size.h);
  };
  return (
    <ThemedView
      type="backgroundElement"
      style={[
        styles.textCard,
        !editing && link && styles.linkCard,
        { borderColor: theme.border },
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
            {`${showBoxes(text)}\u200b`}
          </Text>
          <CardEditor
            text={text}
            color={theme.text}
            background={theme.backgroundElement}
            onEdit={onEdit}
            onEditEnd={onEditEnd}
          />
        </>
      ) : video ? (
        <VideoCard
          // Another link is another video: not the old one's player.
          key={video.id}
          video={video}
          width={width}
          height={height}
          onFit={onFit}
          onPlay={onPlay}
          onOpen={onOpen}
        />
      ) : link ? (
        <LinkCard
          url={link}
          width={width}
          height={height}
          onFit={onFit}
          onOpen={onOpen}
        />
      ) : (
        // Cut off above the card's end: only covered, it would show through at
        // some zooms.
        <View
          style={[
            styles.words,
            beyond > 0 && {
              maxHeight: height - CARD_PADDING - CARD_BORDER - CARD_END,
            },
          ]}
        >
          <View onLayout={measure}>
            <CardMarkdown
              text={text}
              fontSize={FONT_SIZE}
              lineHeight={FONT_SIZE * LINE_HEIGHT}
              onToggle={onToggle}
              onOpen={onOpen}
            />
          </View>
        </View>
      )}
      {beyond > 0 && !editing && !link && (
        <CardEnd lines={beyond} onPress={onReadOn} />
      )}
    </ThemedView>
  );
}

/** The raw note in a text box over the card; Esc leaves. */
function CardEditor({
  text,
  color,
  background,
  onEdit,
  onEditEnd,
}: {
  text: string;
  color: string;
  background: string;
  onEdit: (text: string) => void;
  onEditEnd: () => void;
}) {
  const field = useRef<TextInput>(null);
  // As if typed, so the caret stays where it is.
  const toggle = (line: number) => {
    const next = toggleTask(text, line);
    const caret = caretOf(field.current);
    if (field.current && caret)
      applyEdit(field.current, text, { text: next, ...caret }, onEdit);
    else onEdit(next);
  };
  useEffect(() => {
    const input = field.current;
    if (!input) return;
    input.focus();
    setCaret(input, text.length);
    // Only on opening: later renders must leave the caret where you put it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View style={styles.editor}>
      <NoteInput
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
        textBreakStrategy="simple"
        style={[styles.text, styles.field, { color }]}
      />
      <TaskBoxes
        text={text}
        style={styles.text}
        size={TASK_SIZE}
        background={background}
        onToggle={toggle}
      />
    </View>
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
  imageCard: {
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    // A see-through picture is on a card, not on the canvas's lines.
    backgroundColor: theme.backgroundElement,
    borderRadius: Spacing.one,
    pointerEvents: 'none',
  },
  imageEdge: {
    ...StyleSheet.absoluteFill,
    borderRadius: Spacing.one,
    borderWidth: CARD_BORDER,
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
  words: {
    overflow: 'hidden',
    pointerEvents: 'box-none',
  },
  linkCard: {
    padding: 0,
    borderWidth: 0,
  },
  text: {
    fontFamily: FontFamily,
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
  },
  field: {
    flex: 1,
    padding: 0,
    ...editorWeb,
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: PlaceholderColor,
    pointerEvents: 'none',
  },
});
