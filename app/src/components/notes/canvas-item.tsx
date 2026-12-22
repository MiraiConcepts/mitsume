/* eslint-disable react-hooks/refs --
 * As in canvas-view: the gesture's callbacks note in a ref whether it became
 * a drag. They run on events, not in render, which the rule can't see.
 */
import { Image } from 'expo-image';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import {
  CARD_FONT,
  CARD_LINE,
  CARD_PADDING,
  linkHeight,
} from '@/notes/fit-text';
import { soleLink, videoOf } from '@/notes/links';
import { toggleTask } from '@/notes/markdown';
import { showBoxes } from '@/notes/text-edit';
import { isFileItem, isTextItem } from '@/notes/types';
import { useBlobUrl } from '@/notes/use-blob-url';
import { isComposing } from '@/utils/keys';
import { webCursor } from '@/utils/web-cursor';

import { CardMarkdown } from './card-markdown';
import { RAISED } from './section-box';
import { CARD_END, CardEnd } from './card-end';
import { applyEdit } from './apply-edit';
import { caretOf, setCaret } from './field-caret';
import { FileCard, openOrSay } from './file-card';
import { LinkCard } from './link-card';
import { NoteInput } from './note-input';
import { TaskBoxes } from './task-boxes';
import { Flash } from './flash';
import { cardMark } from './use-photo-menu';
import { VideoCard } from './video-card';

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
  fade = 1,
  raised = false,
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
  stretching = false,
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
  /** As its section's box (see SectionBox). */
  fade?: number;
  /** Its section is in your hand: over the others' cards (see RAISED). */
  raised?: boolean;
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
  /** Its side is being dragged: its text is laid out anew as it goes. */
  stretching?: boolean;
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
        {...cardMark(item.id)}
        style={[
          styles.item,
          // Nothing happens to it by a drag: only its bar moves it.
          webCursor('default'),
          {
            zIndex: raised ? RAISED + 1 + item.z : item.z,
            opacity: hidden ? 0 : fade,
          },
          animated,
        ]}
        collapsable={false}
      >
        {isTextItem(item) ? (
          <TextCard
            clear={fade < 1}
            text={item.text}
            width={stretching ? rect.w : item.w}
            height={stretching ? rect.h : item.h}
            sized={stretching || item.sized}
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
        <Flash id={item.id} />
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

const TASK_SIZE = 26;

/** The height a text card needs for text `textHeight` tall, and at `least`. */
const fitHeight = (least: number, textHeight: number): number =>
  Math.max(least, Math.round(textHeight) + 2 * CARD_PADDING);

/**
 * A text chunk's card: its note formatted as Markdown, all of it (or, when
 * it is only a link, a card for what that leads to). The text
 * is measured as laid out, and `onFit` hears the card height it needs
 * whenever that differs from the card's own (absent mid-gesture). While
 * `editing` it is a text box over the raw note instead, still measured (by
 * an invisible copy) so the card grows as you type.
 */
function TextCard({
  clear = false,
  text,
  width,
  height,
  sized,
  editing,
  onFit,
  onEdit,
  onEditEnd,
  onToggle,
  onPlay,
  onOpen,
  onReadOn,
}: {
  /** No color of its own: its section's card is faded under it. */
  clear?: boolean;
  text: string;
  width: number;
  height: number;
  /** You chose its width. */
  sized?: boolean;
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
  // The text as last laid out, and how wide the card was for that.
  const [laid, setLaid] = useState({ width: 0, height: 0 });
  const measure = (e: {
    nativeEvent: { layout: { width: number; height: number } };
  }) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setLaid({ width: w, height: h });
  };
  // A link's card keeps its shape while you edit it.
  const needed = fitHeight(link ? linkHeight(width) : 0, laid.height);
  // How many lines of it are only in the notes.
  const over = needed - tallest(width);
  const beyond =
    editing || over <= 0 ? 0 : Math.ceil(over / (CARD_FONT * CARD_LINE));
  // Also once it may again after a drag, when the text was laid out before.
  useLayoutEffect(() => {
    // Not by how the text was at another width: that can shove other cards.
    if (!onFit || Math.abs(laid.width - width) > 1) return;
    // Those go by their width alone, unless you write in them.
    if (link && !editing) return;
    // All of it while you write in it, as you can't scroll there.
    const { w, h } = editing
      ? { w: width, h: needed }
      : textCardSize(width, needed, sized);
    // As tall as its words need, made up to the next square: a note's foot
    // is on the grid as its other three sides are.
    const size = { w, h: Math.ceil(h / GRID) * GRID };
    if (size.w !== width) onFit(size.h, size.w);
    else if (size.h !== height) onFit(size.h);
  }, [onFit, laid, needed, width, height, sized, editing, link]);
  return (
    <ThemedView
      type="backgroundElement"
      style={[
        styles.textCard,
        !editing && link && styles.linkCard,
        clear && styles.clear,
      ]}
    >
      {editing ? (
        <>
          {Platform.OS !== 'web' && (
            <Text
              aria-hidden
              style={[styles.text, styles.hidden]}
              onLayout={measure}
            >
              {/* A trailing newline needs something after it to take a line. */}
              {`${showBoxes(text)}\u200b`}
            </Text>
          )}
          <CardEditor
            text={text}
            color={theme.text}
            onHeight={(h) => setLaid({ width, height: h })}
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
          sized={sized}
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
              maxHeight: height - CARD_PADDING - CARD_END,
            },
          ]}
        >
          <View onLayout={measure}>
            <CardMarkdown
              text={text}
              fontSize={CARD_FONT}
              lineHeight={CARD_FONT * CARD_LINE}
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

const ignore = () => {};

/** The raw note in a text box over the card; Esc leaves. */
function CardEditor({
  text,
  color,
  onHeight,
  onEdit,
  onEditEnd,
}: {
  text: string;
  color: string;
  /** On web, where the editor says how high the note is as it shows it. */
  onHeight?: (height: number) => void;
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
        onCaret={ignore}
        onContentHeight={onHeight}
        onKeyPress={(e) => {
          if (e.nativeEvent.key === 'Escape' && !isComposing(e.nativeEvent))
            field.current?.blur();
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
        background={theme.backgroundElement}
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
    // A see-through picture is on a card, not on the canvas's dots.
    backgroundColor: theme.backgroundElement,
    borderRadius: Spacing.one,
    pointerEvents: 'none',
  },
  imageEdge: {
    ...StyleSheet.absoluteFill,
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
  },
  image: {
    width: '100%',
    height: '100%',
    // The container owns pointer events — keeps the web <img> from starting
    // a native HTML5 drag mid-gesture.
    pointerEvents: 'none',
  },
  // Faded with its section's card, whose color is its own: a second coat
  // of it would be seen as a box around the words.
  clear: {
    backgroundColor: 'transparent',
  },
  textCard: {
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    borderRadius: Spacing.one,
    paddingVertical: CARD_PADDING,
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
    paddingVertical: 0,
  },
  text: {
    fontFamily: FontFamily,
    fontSize: CARD_FONT,
    lineHeight: CARD_FONT * CARD_LINE,
  },
  hidden: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: CARD_PADDING,
    opacity: 0,
    pointerEvents: 'none',
  },
  editor: {
    position: 'absolute',
    left: 0,
    right: 0,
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
