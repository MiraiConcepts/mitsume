import { Pressable, StyleSheet, View } from 'react-native';

import { FileIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { aboutFile } from '@/notes/files';
import { openFile } from '@/notes/open-file';
import { showToast } from '@/utils/toast';

import { SelectedEdge } from './selected-edge';

import type { FileItem } from '@/notes/types';

/** Opens the file, or says that it couldn't. */
export const openOrSay = (file: FileItem) =>
  void openFile(file).catch((error) => {
    console.warn('mitsume: could not open the file', error);
    showToast({ icon: 'alert', message: 'Couldn’t open it' });
  });

/** A file in the notes, a row to itself; pressing it opens it. */
export function FileRow({
  file,
  selected,
  onPress,
  register,
}: {
  file: FileItem;
  selected: boolean;
  onPress: () => void;
  register: (view: View | null) => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      ref={register}
      accessibilityRole="button"
      accessibilityLabel={`Open ${file.name}`}
      onPress={onPress}
      // Keyboard focus belongs to the note fields.
      focusable={false}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: theme.border,
        },
        pressed && styles.pressed,
      ]}
    >
      <FileIcon size={28} color={theme.textSecondary} />
      <Words file={file} />
      {selected && <SelectedEdge />}
    </Pressable>
  );
}

/**
 * A file's card on the canvas. Its name opens it; the rest is for selecting
 * and moving the card.
 */
export function FileCard({
  file,
  onOpen,
}: {
  file: FileItem;
  onOpen: () => void;
}) {
  const theme = useTheme();
  return (
    <ThemedView
      type="backgroundElement"
      style={[styles.row, styles.card, { borderColor: theme.border }]}
    >
      <View style={styles.icon}>
        <FileIcon size={28} color={theme.textSecondary} />
      </View>
      <Words file={file} onOpen={onOpen} />
    </ThemedView>
  );
}

function Words({ file, onOpen }: { file: FileItem; onOpen?: () => void }) {
  const theme = useTheme();
  return (
    <View style={styles.words}>
      <ThemedText
        type="small"
        numberOfLines={1}
        ellipsizeMode="middle"
        {...(onOpen && {
          role: 'link',
          onPress: onOpen,
          style: { color: theme.link },
        })}
      >
        {file.name}
      </ThemedText>
      <ThemedText
        themeColor="textSecondary"
        numberOfLines={1}
        style={styles.about}
      >
        {aboutFile(file)}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two + Spacing.one,
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
  },
  card: {
    width: '100%',
    height: '100%',
    paddingVertical: 0,
    overflow: 'hidden',
    pointerEvents: 'box-none',
  },
  icon: {
    pointerEvents: 'none',
  },
  words: {
    flex: 1,
    pointerEvents: 'box-none',
  },
  about: {
    fontSize: 12,
    lineHeight: 16,
    pointerEvents: 'none',
  },
  pressed: {
    opacity: 0.7,
  },
});
