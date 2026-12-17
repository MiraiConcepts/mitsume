/**
 * Pure sizing decision for the display rendition of a pasted image.
 * The canvas renders a downscaled WebP copy; the untouched original is
 * stored alongside it for future view/export (user decision).
 */

export const DISPLAY_MAX_EDGE = 2048;
/** Small originals pass through untouched — re-encoding buys nothing. */
export const DISPLAY_MAX_BYTES = 512 * 1024;
export const DISPLAY_WEBP_QUALITY = 0.8;

/** What every browser shows; anything else (a phone's HEIC) needs a copy. */
const SHOWN_EVERYWHERE = /^image\/(jpeg|png|webp|avif|svg\+xml)$/;

const textAt = (bytes: Uint8Array, at: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/**
 * Whether a picture moves, from the start of its file: a GIF (a still one
 * loses nothing by counting), an animated WebP, or an animated PNG, which says
 * so in a chunk before its first image.
 */
export function isAnimated(bytes: Uint8Array): boolean {
  if (textAt(bytes, 0, 3) === 'GIF') return true;
  if (textAt(bytes, 0, 4) === 'RIFF' && textAt(bytes, 8, 8) === 'WEBPVP8X')
    return (bytes[20] & 2) !== 0;
  if (textAt(bytes, 1, 3) !== 'PNG') return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 8; at + 8 <= bytes.length; at += view.getUint32(at) + 12) {
    const chunk = textAt(bytes, at + 4, 4);
    if (chunk === 'acTL') return true;
    if (chunk === 'IDAT') return false;
  }
  return false;
}

export type RenditionPlan =
  | { reencode: false }
  | { reencode: true; w: number; h: number };

export function renditionPlan(
  naturalW: number,
  naturalH: number,
  mime: string,
  bytes: number,
  animated: boolean
): RenditionPlan {
  // Re-encoding would leave only its first frame; pass through untouched.
  if (animated) return { reencode: false };
  const longEdge = Math.max(naturalW, naturalH);
  if (
    longEdge <= DISPLAY_MAX_EDGE &&
    bytes <= DISPLAY_MAX_BYTES &&
    SHOWN_EVERYWHERE.test(mime)
  )
    return { reencode: false };
  const scale = Math.min(1, DISPLAY_MAX_EDGE / longEdge);
  return {
    reencode: true,
    w: Math.max(1, Math.round(naturalW * scale)),
    h: Math.max(1, Math.round(naturalH * scale)),
  };
}
