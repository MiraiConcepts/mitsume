import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { StyleSheet } from 'react-native';

import { NoteField } from '@/editor/field';
import { createNoteEditor } from '@/editor/note-editor';
import { useSettings } from '@/settings/settings';

import { useEditorHub } from './editor-hub';

import type { Past } from '@/editor/past';
import type { LeafUndo } from '@/notes/leaf-undo';
import type { Selection } from '@/notes/text-edit';
import type { CSSProperties, Ref } from 'react';
import type {
  NativeSyntheticEvent,
  StyleProp,
  TextInput,
  TextInputKeyPressEventData,
  TextStyle,
} from 'react-native';

/**
 * Web twin of note-input.tsx: the field every note is typed in is an editor
 * that formats its Markdown as you write (see editor/). To the notes it is a
 * text field like the native one: `value` is the note, a change is told with
 * all of the text, and its ref is a NoteField, which answers as a field does.
 */
export function NoteInput({
  ref,
  value,
  onChangeText,
  onKeyPress,
  onCaret,
  onFocus,
  onBlur,
  onContentHeight,
  placeholder,
  autoFocus = false,
  plain = false,
  margin = false,
  undo,
  noteId = null,
  style,
}: {
  ref?: Ref<TextInput>;
  value: string;
  onChangeText: (text: string) => void;
  onKeyPress?: (e: NativeSyntheticEvent<TextInputKeyPressEventData>) => void;
  onCaret: (caret: Selection) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onContentHeight?: (height: number) => void;
  placeholder?: string;
  autoFocus?: boolean;
  plain?: boolean;
  margin?: boolean;
  /** Where its undo is kept while the leaf is closed, by the note's id. */
  undo?: LeafUndo;
  noteId?: string | null;
  style?: StyleProp<TextStyle>;
  // What only a native field takes.
  [native: string]: unknown;
}) {
  const hub = useEditorHub();
  const { crossOut } = useSettings();
  const host = useRef<HTMLDivElement>(null);
  const [field] = useState(() => new NoteField());
  useImperativeHandle(ref, () => field as unknown as TextInput, [field]);
  const live = useRef({
    value,
    onChangeText,
    onKeyPress,
    onCaret,
    onFocus,
    onBlur,
    onContentHeight,
    noteId,
  });
  useEffect(() => {
    live.current = {
      value,
      onChangeText,
      onKeyPress,
      onCaret,
      onFocus,
      onBlur,
      onContentHeight,
      noteId,
    };
  });

  useLayoutEffect(() => {
    if (!host.current) return;
    const as = field as unknown as TextInput;
    const { noteId: id } = live.current;
    let untimed = 0;
    const editor = createNoteEditor({
      parent: host.current,
      doc: live.current.value,
      margin,
      past: (id !== null && (undo?.take(id) as Past | undefined)) || null,
      now: undo?.tick ?? (() => (untimed += 1)),
      on: {
        change: (text) => live.current.onChangeText(text),
        caret: (at) => live.current.onCaret(at),
        focus: () => {
          hub.focused(as);
          live.current.onFocus?.();
        },
        blur: () => {
          hub.blurred(as);
          live.current.onBlur?.();
        },
        key: (event) =>
          live.current.onKeyPress?.({
            nativeEvent: event,
            target: field,
            preventDefault: () => event.preventDefault(),
          } as unknown as NativeSyntheticEvent<TextInputKeyPressEventData>),
      },
    });
    field.attach(editor);
    const leave = undo?.register(editor.writing);
    const unregister = hub.register(as, {
      text: () => field.value,
      selection: () => ({
        start: field.selectionStart,
        end: field.selectionEnd,
      }),
      change: (text) => live.current.onChangeText(text),
    });
    const sized = new ResizeObserver(() =>
      live.current.onContentHeight?.(editor.view.contentDOM.offsetHeight)
    );
    sized.observe(editor.view.contentDOM);
    if (autoFocus) editor.view.focus();
    return () => {
      sized.disconnect();
      unregister();
      leave?.();
      // By now it can be another note's than it was made for.
      const { noteId: last } = live.current;
      const past = editor.past();
      if (undo && last !== null && past) undo.put(last, past);
      field.attach(null);
      editor.view.destroy();
    };
    // Made once: what changes later is shown or tuned below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field, hub, margin, undo]);

  useLayoutEffect(() => {
    field.editor?.show(value);
  }, [field, value]);
  useLayoutEffect(() => {
    field.editor?.tune({ plain, crossOut, placeholder });
  }, [field, plain, crossOut, placeholder]);

  const { fontSize, lineHeight, color, minHeight, maxHeight, overflow, flex } =
    StyleSheet.flatten(style) ?? {};
  const own = {
    fontSize,
    lineHeight: typeof lineHeight === 'number' ? `${lineHeight}px` : undefined,
    color,
    minHeight,
    maxHeight,
    overflow,
    flex,
  } as CSSProperties;
  return <div ref={host} style={{ ...field_, ...own }} />;
}

// In a card that is dragged, where nothing is selected, this still is.
const field_: CSSProperties = { userSelect: 'text', cursor: 'text' };
