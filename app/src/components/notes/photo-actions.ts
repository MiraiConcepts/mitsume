import { ArchiveIcon, CopyIcon, SaveIcon, ShareIcon } from '@/components/icons';
import { isFileItem } from '@/notes/types';

import type { ImageItem } from '@/notes/types';

/** What you can do to a photo or file, in the bar and on right-click. */
export type PhotoAction = {
  label: string;
  keys: 'copy' | 'share' | 'save' | 'archive';
  Icon: typeof ArchiveIcon;
  onPress: () => void;
};

export type PhotoDeeds = {
  copy: (item: ImageItem) => void;
  /** Where the app can: the phone. */
  share?: (item: ImageItem) => void;
  save: (item: ImageItem) => void;
  archive: (id: string) => void;
};

/** A file isn't copied: the clipboard only takes pictures and text. */
export const actionsFor = (
  item: ImageItem,
  { copy, share, save, archive }: PhotoDeeds
): PhotoAction[] => [
  ...(isFileItem(item)
    ? []
    : [
        {
          label: 'Copy',
          keys: 'copy' as const,
          Icon: CopyIcon,
          onPress: () => copy(item),
        },
      ]),
  ...(share
    ? [
        {
          label: 'Share',
          keys: 'share' as const,
          Icon: ShareIcon,
          onPress: () => share(item),
        },
      ]
    : []),
  { label: 'Save', keys: 'save', Icon: SaveIcon, onPress: () => save(item) },
  {
    label: 'Archive',
    keys: 'archive',
    Icon: ArchiveIcon,
    onPress: () => archive(item.id),
  },
];
