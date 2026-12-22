import { useEffect, useState } from 'react';

import { fieldOf } from '@/editor/field';

import type { RefObject } from 'react';
import type { View } from 'react-native';

const TABBABLE = 'input, textarea, button, a[href], [tabindex]';

type Modal = { from: Element | null };

/** Those open, the latest last: that one has the focus. */
const open: Modal[] = [];

/** What is open closes to go somewhere else: focus isn't to go back. */
export function leaveFocus(): void {
  for (const modal of open) modal.from = null;
}

const tabbable = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (el) =>
      el.tabIndex >= 0 &&
      el.getAttribute('aria-disabled') !== 'true' &&
      el.offsetParent !== null
  );

/**
 * A menu, the search or the like takes the keyboard's focus while it is there
 * (Tab goes round in it), and gives it back to where it was, caret and all.
 */
export function useModalFocus(ref: RefObject<View | null>): void {
  // While drawing: a field in it takes the focus before any effect runs.
  const [modal] = useState<Modal>(() => {
    // Opened from another, which goes: back to where that one was opened.
    const under = open.at(-1);
    return { from: under ? under.from : document.activeElement };
  });
  useEffect(() => {
    const root = ref.current as unknown as HTMLElement | null;
    if (!root) return;
    open.push(modal);
    root.tabIndex = -1;
    root.style.outline = 'none';
    // It is drawn once it has been measured: until then, and for a menu with
    // no field, it has the focus as a whole.
    if (!root.contains(document.activeElement)) root.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || open.at(-1) !== modal) return;
      const all = tabbable(root);
      const at = all.indexOf(document.activeElement as HTMLElement);
      const inside = root.contains(document.activeElement);
      const next = e.shiftKey ? at <= 0 : at === all.length - 1;
      if (inside && !next) return;
      e.preventDefault();
      (e.shiftKey ? all.at(-1) : all[0])?.focus();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      open.splice(open.indexOf(modal), 1);
      const now = document.activeElement;
      // Something else has taken it already.
      if (now && now !== document.body && !root.contains(now)) return;
      const { from } = modal;
      if (!(from instanceof HTMLElement) || !from.isConnected) return;
      // A note puts its caret back itself: the browser would at its start.
      const note = fieldOf(from);
      if (note) note.focus();
      else from.focus({ preventScroll: true });
    };
  }, [ref, modal]);
}
