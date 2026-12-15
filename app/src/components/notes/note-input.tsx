import { useEffect, useImperativeHandle, useRef } from 'react';
import { Platform, TextInput } from 'react-native';

import { assistChange, assistKey, outsideBox } from '@/notes/text-edit';

import { applyEdit } from './apply-edit';
import { useEditorHub } from './editor-hub';
import { caretOf, setCaret } from './field-caret';

import type { Selection } from '@/notes/text-edit';
import type { Ref } from 'react';
import type { TextInputProps } from 'react-native';

/**
 * The text field every note is typed in, in the notes and on a card. It adds
 * what typing a note needs on top of a plain field: lists that continue on
 * Enter, `[]` + Space for a task box, and the keyboard shortcuts.
 */
export function NoteInput({
  ref,
  value,
  onChangeText,
  onKeyPress,
  onSelectionChange,
  onFocus,
  onBlur,
  boxed = false,
  ...props
}: Omit<TextInputProps, 'value' | 'onChangeText'> & {
  ref?: Ref<TextInput>;
  value: string;
  onChangeText: (text: string) => void;
  /** Boxes are drawn over the `- [ ]`s, so the caret stays out of those. */
  boxed?: boolean;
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
    if (!field.current || !at || at.start !== at.end) return;
    // On web the field is ahead of what has been rendered.
    const { value: typed } = field.current as unknown as { value?: string };
    const text = typed ?? live.current.value;
    const to = outsideBox(text, settled.current, at.start);
    settled.current = to;
    if (to !== at.start) setCaret(field.current, to);
  };

  const onChange = (next: string) => {
    const assisted =
      Platform.OS === 'web'
        ? null
        : assistChange(value, next, caret.current?.start ?? null);
    if (assisted && field.current)
      applyEdit(field.current, next, assisted, onChangeText);
    else onChangeText(next);
  };

  return (
    <TextInput
      {...props}
      ref={field}
      value={value}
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
        onSelectionChange?.(e);
        if (!boxed) return;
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
