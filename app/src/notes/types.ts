/** Plain-JSON shapes of the Yjs notes doc (what toJSON() yields). */

/** A leaf (one notepad + one canvas) as the rail lists it. */
export type LeafMeta = {
  id: string;
  /** Its icon's name (see LeafIconBodies in constants/icon-paths). */
  icon: string;
  createdAt: number;
  /** Rail position: the stored order, or createdAt for a leaf never moved. */
  order: number;
  /** Kept at the head of the rail, over a line, with the others pinned. */
  pinned: boolean;
  /** Its sections go to the archive once nobody wrote in them for a while. */
  temporal: boolean;
};

/** Where a card sits on its leaf's canvas: world coordinates, z stacks newest-on-top. */
type Placed = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  /**
   * Whether its chunk starts a section of the notes: true after a break you
   * made, false for what just follows on. Absent on older ones (see
   * sectionStarts in the store).
   */
  section?: boolean;
  /** Its section's title, on one chunk of a section that has one. */
  title?: string;
  /** When it was last written in, in a temporal leaf (see timeLeft). */
  touched?: number;
  /** You dragged or resized it: Tidy leaves the cards of its section be. */
  placed?: boolean;
  /** You gave it its width: a long note then isn't widened by itself. */
  sized?: boolean;
};

/**
 * One image card (x/y/w/h grid-snapped). Bytes live in the blob store keyed
 * by SHA-256 — the doc only ever references hashes (originals are kept
 * server-side for future view/export; the canvas renders the display
 * rendition). Images predate text cards, so `kind` is absent on old ones.
 */
export type ImageItem = Placed & {
  kind?: 'image';
  displayHash: string;
  /** Mime of the display rendition (its bytes may be re-encoded WebP). */
  displayMime: string;
  /** Natural pixel size of the display rendition. */
  displayW: number;
  displayH: number;
  originalHash: string;
  originalMime: string;
  originalSize: number;
  /**
   * An attached file rather than a picture: what it's called. It is kept like
   * a photo in all else (both hashes are its own; displayW/H shape its card),
   * so whatever holds for a photo's bytes and place holds for it too.
   */
  name?: string;
  /**
   * Taken out of the notes; it is only on the canvas. From when deleting a
   * photo there left its card: now that goes too.
   */
  hidden?: boolean;
};

/** One text card — a chunk of the leaf's notes (its Y.Text, as a string). */
export type TextItem = Placed & {
  kind: 'text';
  text: string;
};

/**
 * Cards put away together: a photo, a section or all of a canvas. They are
 * out of their leaf, kept here as they were, with where they go back to.
 */
export type ArchivedCards = {
  id: string;
  /** When. */
  at: number;
  leafId: string;
  /** That leaf's icon then, as it can be gone by now. */
  icon: string;
  /** In the order of the notes; `section` says which start one. */
  items: CanvasItem[];
  /** What was above and below them in the notes. */
  after: string | null;
  before: string | null;
  /** They were all there was of their sections. */
  whole: boolean;
};

/** A leaf in the archive: it stays a leaf, only not in the rail. */
export type ArchivedLeaf = {
  id: string;
  at: number;
  icon: string;
  items: CanvasItem[];
};

/** A card on a leaf's canvas, which is also one chunk of its notes. */
export type CanvasItem = ImageItem | TextItem;

export const isTextItem = (item: CanvasItem): item is TextItem =>
  item.kind === 'text';

export type FileItem = ImageItem & { name: string };

export const isFileItem = (item: CanvasItem): item is FileItem =>
  !isTextItem(item) && item.name !== undefined;

/** toJSON() of a leaf's items map: itemId → item. */
export type CanvasItems = Record<string, CanvasItem>;

/** The blob-derived fields of an ImageItem (position/z added by the caller). */
export type IngestedImage = Pick<
  ImageItem,
  | 'displayHash'
  | 'displayMime'
  | 'displayW'
  | 'displayH'
  | 'originalHash'
  | 'originalMime'
  | 'originalSize'
  | 'name'
>;
