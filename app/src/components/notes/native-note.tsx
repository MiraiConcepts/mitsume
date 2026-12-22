import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';

import { AccentColor, theme } from '@/constants/theme';
import { ingestDocument } from '@/notes/ingest';
import { useSettings } from '@/settings/settings';

import { MitsumeEditor } from '../../../modules/mitsume-editor';
import { useEditorHub } from './editor-hub';
import { placeReady } from './place-ready';

import type { EditorHandle } from '../../../modules/mitsume-editor';
import type { Selection } from '@/notes/text-edit';
import type { DocumentPickerAsset } from 'expo-document-picker';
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
 * modules/mitsume-editor). Its lists and task boxes are the field's own
 * doing, as you type.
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
  /** With what the field had before: the note can be ahead of that. */
  onChangeText: (text: string, base?: string) => void;
  onCaret: (caret: Selection) => void;
  plain?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const hub = useEditorHub();
  const { crossOut } = useSettings();
  const [field] = useState(() => new NativeField());
  const input = field as unknown as TextInput;
  useImperativeHandle(ref, () => input, [input]);
  const [seen, setSeen] = useState(0);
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
      note={{ text: value, seen }}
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
      // Lists and boxes are the field's own doing (Assist.kt): typing is
      // faster than a round trip through here.
      onChangeText={({ nativeEvent: { text, base, count } }) => {
        onChangeText(text, base);
        // After it: said before the note has the change, it would be undone.
        setSeen(count);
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
      onPaste={({ nativeEvent: { files } }) => {
        const place = hub.photoSpot();
        if (place)
          void placeReady(
            place,
            files as DocumentPickerAsset[],
            ingestDocument
          );
      }}
      onOpenLink={({ nativeEvent: { url } }) => void Linking.openURL(url)}
    />
  );
}
