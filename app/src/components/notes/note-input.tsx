import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { Platform, TextInput } from 'react-native';

import {
  assistChange,
  assistKey,
  outsideBox,
  readBoxes,
  showBoxes,
} from '@/notes/text-edit';

import { applyEdit } from './apply-edit';
import { useEditorHub } from './editor-hub';
import { caretOf, setCaret } from './field-caret';
import { NativeNote } from './native-note';

import type { LeafUndo } from '@/notes/leaf-undo';
import type { Selection } from '@/notes/text-edit';
import type { Ref } from 'react';
import type { TextInputProps } from 'react-native';

/**
 * The text field every note is typed in, in the notes and on a card. It adds
 * what typing a note needs on top of a plain field: lists that continue on
 * Enter, `[]` + Space for a task box, and the keyboard shortcuts. `value` is
 * the note's Markdown; in the field its task boxes are blank, for TaskBoxes
 * to draw over, and every position is the same in both.
 */
export function NoteInput({
  native,
  undo: _undo,
  noteId: _noteId,
  ...props
}: Parameters<typeof PlainInput>[0] & {
  /** In Android's own field, with the Markdown drawn (see NativeNote). */
  native?: boolean;
  /** For the web's editor (note-input.web.tsx). */
  undo?: LeafUndo;
  noteId?: string | null;
}) {
  return native ? <NativeNote {...props} /> : <PlainInput {...props} />;
}

function PlainInput({
  ref,
  value,
  onChangeText,
  onKeyPress,
  onCaret,
  plain: _plain,
  margin: _margin,
  onContentHeight: _onContentHeight,
  onFocus,
  onBlur,
  ...props
}: Omit<TextInputProps, 'value' | 'onChangeText' | 'onSelectionChange'> & {
  ref?: Ref<TextInput>;
  value: string;
  onChangeText: (text: string, base?: string) => void;
  /** Where the caret is now; on web along with the text typed there. */
  onCaret: (caret: Selection) => void;
  /** For the web's editor (note-input.web.tsx): no Markdown in it. */
  plain?: boolean;
  /** There: room left of the text for a quote's bar. */
  margin?: boolean;
  /** There: how high its text is, whenever that changes. */
  onContentHeight?: (height: number) => void;
}) {
  const hub = useEditorHub();
  const field = useRef<TextInput>(null);
  useImperativeHandle(ref, () => field.current as TextInput, []);
  // Native has no DOM caret to read, so it is tracked from selection events.
  const caret = useRef<Selection | null>(null);
  const live = useRef({ value, onChangeText });
  useEffect(() => {
    live.current = { value, onChangeText };
  });

  useEffect(() => {
    const input = field.current;
    if (!input) return;
    const unregister = hub.register(input, {
      text: () => live.current.value,
      selection: () => {
        const end = live.current.value.length;
        return caretOf(field.current) ?? caret.current ?? { start: end, end };
      },
      change: (text) => live.current.onChangeText(text),
    });
    // autoFocus lands before this effect, so its focus event was missed.
    if (input.isFocused()) hub.focused(input);
    return unregister;
  }, [hub]);

  const settled = useRef(0);
  const keepOutOfBoxes = () => {
    const at = caretOf(field.current) ?? caret.current;
    if (!field.current || !at) return;
    // On web the field is ahead of what has been rendered.
    const { value: typed } = field.current as unknown as { value?: string };
    const text =
      typed === undefined
        ? live.current.value
        : readBoxes(live.current.value, typed);
    if (at.start !== at.end) {
      // The browser's undo selects what it brought back, in a box if that was
      // a tick; any other selection is yours.
      const after = outsideBox(text, -1, at.end);
      if (after > at.end && after === outsideBox(text, -1, at.start))
        setCaret(field.current, after);
      return;
    }
    const to = outsideBox(text, settled.current, at.start);
    settled.current = to;
    if (to !== at.start) setCaret(field.current, to);
  };

  const shown = showBoxes(value);
  // Where the caret goes once the field's text has been replaced, which loses
  // it: before anything more can be typed.
  const lost = useRef<Selection | null>(null);
  useLayoutEffect(() => {
    if (lost.current && field.current)
      setCaret(field.current, lost.current.start, lost.current.end);
    lost.current = null;
  });
  const onChange = (typed: string) => {
    const next = readBoxes(value, typed);
    const assisted =
      Platform.OS === 'web'
        ? null
        : assistChange(value, next, caret.current?.start ?? null);
    if (assisted && field.current)
      applyEdit(field.current, next, assisted, onChangeText);
    else {
      // On web, a box pasted as Markdown goes blank.
      if (showBoxes(next) !== typed) lost.current = caretOf(field.current);
      onChangeText(next);
    }
    const now = caretOf(field.current);
    if (!now) return;
    onCaret(now);
    // On web, once drawn: undo leaves what it brought back selected, untold.
    requestAnimationFrame(keepOutOfBoxes);
  };

  return (
    <TextInput
      {...props}
      ref={field}
      value={shown}
      onChangeText={onChange}
      onKeyPress={(e) => {
        onKeyPress?.(e);
        // Only web can stop a key before it types; native goes by onChange.
        const key = e.nativeEvent as unknown as Partial<KeyboardEvent>;
        const at = caretOf(field.current);
        if (
          Platform.OS !== 'web' ||
          !field.current ||
          !key.key ||
          !at ||
          at.start !== at.end ||
          key.isComposing ||
          key.shiftKey ||
          key.metaKey ||
          key.ctrlKey ||
          key.altKey
        )
          return;
        const next = assistKey(key.key, value, at.start);
        if (!next) return;
        e.preventDefault();
        applyEdit(field.current, value, next, onChangeText);
      }}
      onSelectionChange={(e) => {
        caret.current = e.nativeEvent.selection;
        onCaret(caretOf(field.current) ?? e.nativeEvent.selection);
        // Android tells before the text the caret is in has come through.
        if (Platform.OS === 'web') keepOutOfBoxes();
        else requestAnimationFrame(keepOutOfBoxes);
      }}
      onFocus={(e) => {
        if (field.current) hub.focused(field.current);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        if (field.current) hub.blurred(field.current);
        onBlur?.(e);
      }}
    />
  );
}
