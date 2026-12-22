import type { RefObject } from 'react';
import type { View } from 'react-native';

/** Native twin of use-modal-focus.web.ts: there are no keys to keep in. */
export function useModalFocus(_modal: RefObject<View | null>): void {}

export function leaveFocus(): void {}
