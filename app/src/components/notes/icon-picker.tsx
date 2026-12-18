import { useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { LeafIcon, SearchIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { AccentColor, FontFamily, Spacing, theme } from '@/constants/theme';
import { searchIcons } from '@/notes/icon-search';
import { iconLabel } from '@/notes/leaf-icon-name';
import { useMoreIcons } from '@/notes/more-icons';

import type { Room } from './rail-popover';
import type { TextStyle } from 'react-native';

const CELL = 48;
const COLUMNS = 6;
const PADDING = Spacing.two;
/** Part of a row shows at the end, so you can tell there are more. */
const ROWS = 7.6;
const SEARCH = 48;

/**
 * The icons a leaf can have, in a RailPopover, with a search: Enter picks the
 * first it finds. Searching also finds many that aren't shown before.
 */
export function IconPicker({
  room,
  current,
  onPick,
}: {
  room: Room;
  /** The one it has now. */
  current?: string;
  onPick: (icon: string) => void;
}) {
  const columns = Math.min(
    COLUMNS,
    Math.floor((room.width - 2 * PADDING) / CELL)
  );
  const [query, setQuery] = useState('');
  const more = useMoreIcons(true);
  const found = searchIcons(query, typeof more === 'object' ? more : null);
  return (
    <View style={{ width: columns * CELL + 2 * PADDING }}>
      <View style={styles.search}>
        <SearchIcon size={20} color={theme.textSecondary} />
        <TextInput
          accessibilityLabel="Search icons"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => {
            if (query.trim() && found[0]) onPick(found[0]);
          }}
          placeholder="Search for more"
          placeholderTextColor={theme.textSecondary}
          selectionColor={AccentColor}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          // A phone's keyboard would cover the icons before you've seen them.
          autoFocus={Platform.OS === 'web'}
          style={styles.field}
        />
      </View>
      <ScrollView
        // As tall whatever is found, so it doesn't jump about as you type.
        style={{
          height: Math.min(ROWS * CELL + PADDING, room.height - SEARCH),
          flexGrow: 0,
        }}
        contentContainerStyle={styles.grid}
        keyboardShouldPersistTaps="handled"
      >
        {found.length === 0 && (
          <ThemedText
            type="small"
            themeColor="textSecondary"
            style={styles.none}
          >
            No icon for that
          </ThemedText>
        )}
        {found.map((name) => (
          <Tap
            key={name}
            accessibilityLabel={iconLabel(name)}
            onPress={() => onPick(name)}
            style={[styles.cell, name === current && styles.current]}
          >
            <LeafIcon name={name} size={28} />
          </Tap>
        ))}
      </ScrollView>
    </View>
  );
}

const webField = Platform.select({
  web: { outlineStyle: 'none' } as unknown as TextStyle,
});

const styles = StyleSheet.create({
  current: {
    backgroundColor: theme.backgroundSelected,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: SEARCH,
    paddingHorizontal: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.border,
  },
  field: {
    flex: 1,
    height: '100%',
    padding: 0,
    color: theme.text,
    fontFamily: FontFamily,
    fontSize: 16,
    ...webField,
  },
  none: {
    padding: Spacing.two,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: PADDING,
  },
  cell: {
    width: CELL,
    height: CELL,
    borderRadius: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
