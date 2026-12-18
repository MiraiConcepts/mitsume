import { StyleSheet, View } from 'react-native';

import { CopyIcon, ArchiveIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { Spacing } from '@/constants/theme';

const ICON = 16;
const HEIGHT = 24;

/** Copy and archive for a section of the notes, at the end of it. */
export function SectionTools({
  onCopy,
  onArchive,
}: {
  onCopy: () => void;
  onArchive: () => void;
}) {
  const tools = [
    { label: 'Copy section', Icon: CopyIcon, onPress: onCopy },
    { label: 'Archive section', Icon: ArchiveIcon, onPress: onArchive },
  ];
  return (
    <View style={styles.tools}>
      {tools.map(({ label, Icon, onPress }) => (
        <Tap
          key={label}
          accessibilityLabel={label}
          onPress={onPress}
          // Keyboard focus belongs to the note fields.
          focusable={false}
          // Small for a finger, and there's room above and below.
          hitSlop={{ top: Spacing.two, bottom: Spacing.one }}
          style={styles.tool}
        >
          <Icon size={ICON} />
        </Tap>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Beside them is still the section, to press for the caret.
  tools: {
    height: HEIGHT,
    marginTop: Spacing.one,
    // The icon is what lines up with the end of the line below, not its tint.
    marginRight: -Spacing.two,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    pointerEvents: 'box-none',
  },
  tool: {
    width: HEIGHT + Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
  },
});
