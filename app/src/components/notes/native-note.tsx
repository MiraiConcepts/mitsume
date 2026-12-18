import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';

import { AccentColor, theme } from '@/constants/theme';
import { assistChange } from '@/notes/text-edit';
import { useSettings } from '@/settings/settings';

import { MitsumeEditor } from '../../../modules/mitsume-editor';
import { applyEdit } from './apply-edit';
import { useEditorHub } from './editor-hub';

import type { EditorHandle } from '../../../modules/mitsume-editor';
import type { Selection } from '@/notes/text-edit';
import type { Ref } from 'react';
import type {
  StyleProp,
  TextInput,
  TextInputProps,
  TextStyle,
  ViewStyle,
} from 'react-native';

/**
 * The native field as the notes know a text field (see field-caret.ts): where
 * its caret is, and how to focus it. Handed out as the field's ref.
 */
class NativeField {
  view: EditorHandle | null = null;
  selectionStart = 0;
  selectionEnd = 0;
  focused = false;

  attach(view: EditorHandle | null) {
    this.view = view;
  }

  /** The field says where its caret is, or whether you are in it. */
  told(caret: Selection | null, focused = this.focused) {
    this.selectionStart = caret?.start ?? this.selectionStart;
    this.selectionEnd = caret?.end ?? this.selectionEnd;
    this.focused = focused;
  }

  setSelectionRange(start: number, end = start) {
    this.told({ start, end });
    void this.view?.select(start, end);
  }

  focus() {
    void this.view?.focus();
  }

  blur() {
    void this.view?.blur();
  }

  isFocused(): boolean {
    return this.focused;
  }
}

/** A color as the field takes it: `#RRGGBB`, or what it has already. */
const hex = (color: unknown, or: string): string =>
  typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : or;

/**
 * A note in Android's own text field, its Markdown drawn as you type (see
 * modules/mitsume-editor). The note's lists and task boxes are continued
 * here, as in every field; the boxes themselves are the field's.
 */
export function NativeNote({
  ref,
  value,
  onChangeText,
  onKeyPress,
  onCaret,
  onFocus,
  onBlur,
  plain,
  placeholder,
  style,
}: Pick<TextInputProps, 'onKeyPress' | 'onFocus' | 'onBlur' | 'placeholder'> & {
  ref?: Ref<TextInput>;
  value: string;
  onChangeText: (text: string) => void;
  onCaret: (caret: Selection) => void;
  plain?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const hub = useEditorHub();
  const { crossOut } = useSettings();
  const [field] = useState(() => new NativeField());
  const input = field as unknown as TextInput;
  useImperativeHandle(ref, () => input, [input]);
  const live = useRef({ value, onChangeText });
  useEffect(() => {
    live.current = { value, onChangeText };
  });
  useEffect(
    () =>
      hub.register(input, {
        text: () => live.current.value,
        selection: () => ({
          start: field.selectionStart,
          end: field.selectionEnd,
        }),
        change: (text) => live.current.onChangeText(text),
      }),
    [hub, field, input]
  );

  const { fontSize, lineHeight, color, ...box } =
    StyleSheet.flatten(style) ?? {};
  const size = fontSize ?? 16;
  return (
    <MitsumeEditor
      ref={(view) => field.attach(view)}
      value={value}
      plain={plain}
      crossOut={crossOut}
      placeholder={placeholder}
      font={{ size, line: lineHeight ?? Math.round(size * 1.56) }}
      colors={{
        text: hex(color, theme.text),
        accent: AccentColor,
        sign: '#6E6C7A',
        link: theme.link,
        faint: theme.textSecondary,
        code: theme.backgroundSelected,
      }}
      style={box as ViewStyle}
      onChangeText={({ nativeEvent: { text } }) => {
        const assisted = assistChange(value, text, field.selectionStart);
        if (assisted) applyEdit(input, text, assisted, onChangeText);
        else onChangeText(text);
      }}
      onSelection={({ nativeEvent: caret }) => {
        field.told(caret);
        onCaret(caret);
      }}
      onFocusChange={({ nativeEvent: { focused } }) => {
        field.told(null, focused);
        if (focused) {
          hub.focused(input);
          onFocus?.(undefined as never);
        } else {
          hub.blurred(input);
          onBlur?.(undefined as never);
        }
      }}
      onKey={({ nativeEvent }) =>
        onKeyPress?.({ nativeEvent, target: input } as never)
      }
      onOpenLink={({ nativeEvent: { url } }) => void Linking.openURL(url)}
    />
  );
}
