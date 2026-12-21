import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  ArchiveIcon,
  ChangeIconIcon,
  MoveDownIcon,
  MoveUpIcon,
  PinIcon,
  TimerIcon,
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
 * pin it to the head of the rail (or let it go), make it temporal (its
 * sections then go to the archive after some days, see Settings), move it among the pinned
 * ones or among the others, whichever it is, tidy its canvas (all of it, or leaving be what you arranged
 * yourself), or archive it. The last leaf can't be archived.
 */
export function LeafMenu({
  leaf,
  index,
  first,
  last,
  count,
  room,
  contents,
  sized,
  onIcon,
  onPin,
  onTemporal,
  onMove,
  onTidy,
  onArchive,
}: {
  leaf: LeafMeta;
  index: number;
  /** Where its own kind, pinned or not, starts and ends in the rail. */
  first: number;
  last: number;
  count: number;
  room: Room;
  contents: () => LeafContents;
  /** It has a note you made wider or narrower: one is enough to tidy. */
  sized: () => boolean;
  onIcon: (icon: string) => void;
  onPin: (pinned: boolean) => void;
  onTemporal: (temporal: boolean) => void;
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
        label={leaf.pinned ? 'Unpin' : 'Pin'}
        Icon={PinIcon}
        onPress={() => onPin(!leaf.pinned)}
      />
      <MenuRow
        label={leaf.temporal ? 'Keep for good' : 'Make temporal'}
        Icon={TimerIcon}
        onPress={() => onTemporal(!leaf.temporal)}
      />
      <MenuRow
        label="Move up"
        Icon={MoveUpIcon}
        onPress={() => onMove(index - 1)}
        off={index === first}
      />
      <MenuRow
        label="Move down"
        Icon={MoveDownIcon}
        onPress={() => onMove(index + 1)}
        off={index === last}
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
