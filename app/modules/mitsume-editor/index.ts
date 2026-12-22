import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { ComponentType, Ref } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

/** What can be asked of the field itself. */
export type EditorHandle = {
  focus: () => Promise<void>;
  blur: () => Promise<void>;
  select: (start: number, end: number) => Promise<void>;
};

export type EditorProps = {
  ref?: Ref<EditorHandle>;
  /**
   * The note, as Markdown, and the `count` of the last change that is in it:
   * the field ignores a note older than what is typed in it.
   */
  note: { text: string; seen: number };
  /** `base` is what the field had before the change. */
  onChangeText: (event: {
    nativeEvent: { text: string; base: string; count: number };
  }) => void;
  onSelection?: (event: {
    nativeEvent: { start: number; end: number };
  }) => void;
  onFocusChange?: (event: { nativeEvent: { focused: boolean } }) => void;
  /** A link was pressed while the note wasn't being written in. */
  onOpenLink?: (event: { nativeEvent: { url: string } }) => void;
  /** Pictures the keyboard pasted, copied into the app. */
  onPaste?: (event: {
    nativeEvent: { files: { uri: string; name: string; mimeType: string }[] };
  }) => void;
  /** Backspace with nothing before the caret to take. */
  onKey?: (event: { nativeEvent: { key: 'Backspace' } }) => void;
  /** As `#RRGGBB`. */
  colors: Record<
    'text' | 'accent' | 'sign' | 'link' | 'faint' | 'code',
    string
  >;
  font: { size: number; line: number };
  placeholder?: string;
  /** As written, with no Markdown drawn. */
  plain?: boolean;
  /** Whether a done task's words are crossed out. */
  crossOut?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Whether this app was built with the field as it is now, which counts its
 * changes (Android, since 0.1.20). One built before, as a development build
 * can be, would show every note blank and write that over it: it gets the
 * plain field instead.
 */
export const hasEditor =
  Platform.OS === 'android' &&
  requireOptionalNativeModule<{ counts?: boolean }>('MitsumeEditor')?.counts ===
    true;

/**
 * Android's own text field, with a note's Markdown drawn in it as you type.
 * It sets its own height. Only where `hasEditor`.
 */
export const MitsumeEditor: ComponentType<EditorProps> = hasEditor
  ? requireNativeView('MitsumeEditor')
  : () => null;
