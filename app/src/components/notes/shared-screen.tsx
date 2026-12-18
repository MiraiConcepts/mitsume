import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LeafIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, theme } from '@/constants/theme';
import { useDismiss } from '@/hooks/use-dismiss';
import { iconLabel } from '@/notes/leaf-icon-name';

import { PageTitle } from './page-title';

import type { LeafMeta } from '@/notes/types';

const CELL = 64;

/**
 * In place of the open leaf, when another app shared something to mitsume:
 * which leaf it goes to. The rail's do as well. Back leaves it out.
 */
export function SharedScreen({
  count,
  leaves,
  onPick,
  onClose,
}: {
  count: number;
  leaves: LeafMeta[];
  onPick: (leafId: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  useDismiss(onClose);
  return (
    <ThemedView style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.page,
          {
            paddingTop: Spacing.four + insets.top,
            paddingBottom: Spacing.four + insets.bottom,
            paddingRight: Spacing.four + insets.right,
          },
        ]}
      >
        <PageTitle>
          {count === 1
            ? 'Add it to which leaf?'
            : `Add ${count} to which leaf?`}
        </PageTitle>
        <View style={styles.leaves}>
          {leaves.map(({ id, icon }) => (
            <Tap
              key={id}
              accessibilityLabel={`Add to ${iconLabel(icon)}`}
              onPress={() => onPick(id)}
              style={[styles.leaf, { borderColor: theme.border }]}
            >
              <LeafIcon name={icon} size={28} />
            </Tap>
          ))}
        </View>
        <Tap
          onPress={onClose}
          style={[styles.cancel, { borderColor: theme.border }]}
        >
          <ThemedText type="small" themeColor="textSecondary">
            Cancel
          </ThemedText>
        </Tap>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  page: {
    paddingLeft: Spacing.four,
    gap: Spacing.four,
  },
  leaves: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  leaf: {
    width: CELL,
    height: CELL,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cancel: {
    alignSelf: 'flex-start',
    height: 40,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
