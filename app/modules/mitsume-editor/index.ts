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
  /** The note, as Markdown. */
  value: string;
  onChangeText: (event: { nativeEvent: { text: string } }) => void;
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
  /** How wide the room after the last line's words is now. */
  onRoom?: (event: { nativeEvent: { room: number } }) => void;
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

/** Whether this app was built with the field (Android, since 0.1.11). */
export const hasEditor =
  Platform.OS === 'android' &&
  requireOptionalNativeModule('MitsumeEditor') !== null;

/**
 * Android's own text field, with a note's Markdown drawn in it as you type.
 * It sets its own height. Only where `hasEditor`.
 */
export const MitsumeEditor: ComponentType<EditorProps> = hasEditor
  ? requireNativeView('MitsumeEditor')
  : () => null;
