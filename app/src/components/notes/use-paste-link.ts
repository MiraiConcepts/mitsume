/** The field of a paste: where its caret is, and what is in it. */
export type PastedInto = {
  selectionStart: number;
  selectionEnd: number;
  value: string;
};

/** Native twin of use-paste-link.web.ts: there, pasted links stay text. */
export function usePasteLinks(
  _onLinks: (links: string[], field: PastedInto) => boolean
): void {}
