export type Half = 'notes' | 'canvas';

export type SelectAll = {
  /** The half with a section, or every card, selected; if one has. */
  all: Half | null;
  /** The half that keys apply to while no field has the caret. */
  current: () => Half;
  onSelect: (half: Half | null) => void;
  onDelete: (half: Half) => void;
  onCopy: (half: Half) => void;
  /** Copies it and, once that worked, archives it. */
  onCut: (half: Half) => void;
};

/** The notes' element, so a key or press in them can be told from others. */
export const NOTES_ID = 'mitsume-notes';

/** Native twin of use-select-all.web.ts: no hardware keyboard in V1. */
export function useSelectAll(_options: SelectAll): void {}
