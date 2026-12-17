import type { FileItem, IngestedImage } from './types';

/** The largest file that can be attached; the server takes a little more. */
export const MOST_BYTES = 50 * 1024 * 1024;

/** Attached files up to this size are stored on every device (keep-blobs.ts). */
export const KEPT_FILE_BYTES = 10 * 1024 * 1024;

export class TooBigError extends Error {}

/** A file's card is this shape, as a photo's is the photo's. */
const CARD = { displayW: 3, displayH: 1 };

/** What a card keeps of a file. */
export const fileFields = (
  hash: string,
  name: string,
  mime: string | undefined,
  size: number
): IngestedImage => {
  const type = mime || 'application/octet-stream';
  return {
    ...CARD,
    name: name || 'File',
    displayHash: hash,
    displayMime: type,
    originalHash: hash,
    originalMime: type,
    originalSize: size,
  };
};

const sizeLabel = (bytes: number): string => {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 999_500) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
};

/** What it is and how big, like "PDF · 2.3 MB". */
export const aboutFile = ({ name, originalSize }: FileItem): string => {
  const ending = /[^.]\.([a-z0-9]{1,5})$/i.exec(name)?.[1].toUpperCase();
  return [ending, sizeLabel(originalSize)].filter(Boolean).join(' · ');
};

/** The name as one a file can have anywhere, its ending kept. */
export const safeName = (name: string): string =>
  name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, '_').slice(-100) || 'File';
