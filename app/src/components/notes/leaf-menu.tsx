import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  ArchiveIcon,
  ChangeIconIcon,
  MoveDownIcon,
  MoveUpIcon,
  TidyAllIcon,
  TidyIcon,
} from '@/components/icons';
import { Spacing } from '@/constants/theme';

import { IconPicker } from './icon-picker';
import { MENU_WIDTH, MenuLine, MenuRow } from './menu-row';

import type { LeafMeta } from '@/notes/types';
import type { Room } from './rail-popover';

/** How much is in a leaf. */
export type LeafContents = { notes: number; photos: number; files: number };

/**
 * What you can do to a leaf, in a RailPopover beside it: change its icon,
 * move it, tidy its canvas (all of it, or leaving be what you arranged
 * yourself), or archive it. The last leaf can't be archived.
 */
export function LeafMenu({
  leaf,
  index,
  count,
  room,
  contents,
  sized,
  onIcon,
  onMove,
  onTidy,
  onArchive,
}: {
  leaf: LeafMeta;
  index: number;
  count: number;
  room: Room;
  contents: () => LeafContents;
  /** It has a note you made wider or narrower: one is enough to tidy. */
  sized: () => boolean;
  onIcon: (icon: string) => void;
  onMove: (toIndex: number) => void;
  onTidy: (everything: boolean) => void;
  onArchive: () => void;
}) {
  const [picking, setPicking] = useState(false);
  if (picking)
    return <IconPicker room={room} current={leaf.icon} onPick={onIcon} />;

  const { notes, photos, files } = contents();
  const off = notes + photos + files < 2;
  return (
    <View style={styles.menu}>
      <MenuRow
        label="Change icon"
        Icon={ChangeIconIcon}
        onPress={() => setPicking(true)}
      />
      <MenuRow
        label="Move up"
        Icon={MoveUpIcon}
        onPress={() => onMove(index - 1)}
        off={index === 0}
      />
      <MenuRow
        label="Move down"
        Icon={MoveDownIcon}
        onPress={() => onMove(index + 1)}
        off={index === count - 1}
      />
      <MenuLine />
      <MenuRow
        label="Tidy"
        Icon={TidyIcon}
        onPress={() => onTidy(false)}
        off={off}
      />
      <MenuRow
        label="Tidy everything"
        Icon={TidyAllIcon}
        onPress={() => onTidy(true)}
        off={off && !sized()}
      />
      <MenuLine />
      <MenuRow
        label="Archive leaf"
        Icon={ArchiveIcon}
        onPress={onArchive}
        off={count === 1}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  menu: {
    width: MENU_WIDTH,
    paddingVertical: Spacing.one,
  },
});
