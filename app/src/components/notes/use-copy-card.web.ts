import { useEffect } from 'react';

import { copyImage } from '@/notes/copy-image.web';
import { soleLink } from '@/notes/links';
import { isFileItem, isTextItem } from '@/notes/types';
import { showToast } from '@/utils/toast';

import { isEditable } from './is-editable';

import type { CanvasItem } from '@/notes/types';

const copy = async (item: CanvasItem): Promise<string> => {
  if (isFileItem(item)) {
    await navigator.clipboard.writeText(item.name);
    return 'File name copied';
  }
  if (!isTextItem(item)) {
    await copyImage(item);
    return 'Image copied';
  }
  const link = soleLink(item.text);
  await navigator.clipboard.writeText(link ?? item.text);
  return link ? 'Link copied' : 'Text copied';
};

/**
 * mod+C with a card selected, in the notes or on the canvas, puts it on the
 * clipboard: the image, the link's address or the note's text. In a text
 * field the key copies text as ever. `selected` must be referentially stable.
 */
export function useCopyCard(selected: () => CanvasItem | null): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== 'c' || isEditable(e.target)) return;
      const item = selected();
      if (!item) return;
      e.preventDefault();
      if (e.repeat) return;
      copy(item).then(
        (message) => showToast({ icon: 'check', message }),
        (error) => {
          console.warn('mitsume: could not copy the card', error);
          showToast({ icon: 'alert', message: 'Couldn’t copy it' });
        }
      );
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selected]);
}
