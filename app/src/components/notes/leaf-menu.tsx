import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  ChangeIconIcon,
  MoveDownIcon,
  MoveUpIcon,
  TidyAllIcon,
  TidyIcon,
  TrashIcon,
} from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { DangerColor, OnAccentColor, Spacing, theme } from '@/constants/theme';

import { IconPicker } from './icon-picker';

import type { LeafIconName } from '@/constants/icon-paths';
import type { LeafMeta } from '@/notes/types';
import type { Room } from './rail-popover';

/** How much is in a leaf. */
export type LeafContents = { notes: number; photos: number; files: number };

/**
 * What you can do to a leaf, in a RailPopover beside it: change its icon,
 * move it, tidy its canvas (all of it, or leaving be what you arranged
 * yourself), or delete it, which asks first in the same spot as it can't be
 * undone. The last leaf can't be deleted.
 */
export function LeafMenu({
  leaf,
  index,
  count,
  room,
  contents,
  onIcon,
  onMove,
  onTidy,
  onDelete,
  onClose,
}: {
  leaf: LeafMeta;
  index: number;
  count: number;
  room: Room;
  contents: () => LeafContents;
  onIcon: (icon: LeafIconName) => void;
  onMove: (toIndex: number) => void;
  onTidy: (everything: boolean) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<'menu' | 'icon' | 'delete'>('menu');
  if (step === 'icon')
    return <IconPicker room={room} current={leaf.icon} onPick={onIcon} />;
  if (step === 'delete')
    return (
      <View style={styles.ask}>
        <ThemedText>Delete this leaf?</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {whatGoes(contents())}
        </ThemedText>
        <View style={styles.actions}>
          <Tap
            onPress={onDelete}
            hover={false}
            style={[styles.button, styles.danger]}
          >
            <ThemedText type="small" style={styles.onDanger}>
              Delete
            </ThemedText>
          </Tap>
          <Tap
            onPress={onClose}
            style={[styles.button, { borderColor: theme.border }]}
          >
            <ThemedText type="small" themeColor="textSecondary">
              Cancel
            </ThemedText>
          </Tap>
        </View>
      </View>
    );

  const row = (
    label: string,
    Icon: typeof TrashIcon,
    onPress: () => void,
    { off = false, danger = false } = {}
  ) => (
    <Tap
      onPress={onPress}
      disabled={off}
      style={[styles.row, off && styles.off]}
    >
      <Icon color={danger ? DangerColor : theme.textSecondary} />
      <ThemedText style={danger && styles.dangerText}>{label}</ThemedText>
    </Tap>
  );
  const { notes, photos, files } = contents();
  const off = notes + photos + files < 2;
  return (
    <View style={styles.menu}>
      {row('Change icon', ChangeIconIcon, () => setStep('icon'))}
      {row('Move up', MoveUpIcon, () => onMove(index - 1), {
        off: index === 0,
      })}
      {row('Move down', MoveDownIcon, () => onMove(index + 1), {
        off: index === count - 1,
      })}
      <View style={[styles.line, { backgroundColor: theme.border }]} />
      {row('Tidy', TidyIcon, () => onTidy(false), { off })}
      {row('Tidy everything', TidyAllIcon, () => onTidy(true), { off })}
      <View style={[styles.line, { backgroundColor: theme.border }]} />
      {row('Delete leaf', TrashIcon, () => setStep('delete'), {
        off: count === 1,
        danger: true,
      })}
    </View>
  );
}

/** Says what is deleted with a leaf, so nothing goes unnoticed. */
function whatGoes({ notes, photos, files }: LeafContents): string {
  const kinds: [number, string][] = [
    [notes, 'note'],
    [photos, 'photo'],
    [files, 'file'],
  ];
  const parts = kinds
    .filter(([n]) => n > 0)
    .map(([n, what]) => `${n} ${what}${n === 1 ? '' : 's'}`);
  if (parts.length === 0) return 'It’s empty.';
  const last = parts.pop();
  const all = parts.length > 0 ? `${parts.join(', ')} and ${last}` : last;
  const go = notes + photos + files === 1 ? 'goes' : 'go';
  return `${all} ${go} too. This can’t be undone.`;
}

const styles = StyleSheet.create({
  menu: {
    width: 216,
    paddingVertical: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    height: 48,
    paddingHorizontal: Spacing.three,
  },
  off: {
    opacity: 0.35,
  },
  line: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.one,
  },
  dangerText: {
    color: DangerColor,
  },
  ask: {
    width: 264,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingTop: Spacing.two + Spacing.one,
  },
  button: {
    flex: 1,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
  },
  danger: {
    backgroundColor: DangerColor,
    borderColor: DangerColor,
  },
  // Dark ink, as on the accent: the palette's red is too light for white.
  onDanger: {
    color: OnAccentColor,
  },
});
