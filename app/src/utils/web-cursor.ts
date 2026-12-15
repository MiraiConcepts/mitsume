import { Platform } from 'react-native';

import type { ViewStyle } from 'react-native';

/** A CSS cursor, on web; RN's style types don't list most of them. */
export const webCursor = (cursor: string): ViewStyle | undefined =>
  Platform.OS === 'web' ? ({ cursor } as unknown as ViewStyle) : undefined;
