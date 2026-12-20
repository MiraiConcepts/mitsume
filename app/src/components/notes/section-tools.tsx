import { StyleSheet, View } from 'react-native';

import { ArchiveIcon, CopyIcon, MoveDownIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { IconColors } from '@/constants/leaf-colors';
import { Spacing, theme } from '@/constants/theme';

const ICON = 16;
const HEIGHT = 24;
/** How wide all three are, and a gap before them. */
export const TOOLS_ROOM = 3 * (HEIGHT + Spacing.two) + 4 + Spacing.two;

/**
 * For a section of the notes, at the end of it: move it to the end of the
 * notes (but for the last one), copy, archive.
 */
export function SectionTools({
  over = false,
  onMove,
  onCopy,
  onArchive,
}: {
  /** There is room for them after the section's last words: no row of their own. */
  over?: boolean;
  /** Not for the section that is last already. */
  onMove?: () => void;
  onCopy: () => void;
  onArchive: () => void;
}) {
  const tools = [
    ...(onMove
      ? [
          {
            label: 'Move section to the end',
            Icon: MoveDownIcon,
            color: IconColors.teal as string | undefined,
            onPress: onMove,
          },
        ]
      : []),
    {
      label: 'Copy section',
      Icon: CopyIcon,
      color: undefined,
      onPress: onCopy,
    },
    {
      label: 'Archive section',
      Icon: ArchiveIcon,
      color: undefined,
      onPress: onArchive,
    },
  ];
  return (
    <View style={[styles.tools, over && styles.over]}>
      <View style={[styles.group, { borderColor: theme.border }]}>
        {tools.map(({ label, Icon, color, onPress }, index) => (
          <Tap
            key={label}
            accessibilityLabel={label}
            onPress={onPress}
            // Keyboard focus belongs to the note fields.
            focusable={false}
            // Small for a finger, and there's room above and below.
            hitSlop={{ top: Spacing.two, bottom: Spacing.one }}
            style={[
              styles.tool,
              index > 0 && styles.next,
              { borderLeftColor: theme.border },
            ]}
          >
            <Icon size={ICON} color={color} />
          </Tap>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Beside them is still the section, to press for the caret.
  tools: {
    marginTop: Spacing.two,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    pointerEvents: 'box-none',
  },
  // On the last line, after its words.
  over: {
    marginTop: -(HEIGHT + 2),
  },
  // One thing with three parts: an outline around them, a line between.
  group: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: Spacing.one,
    overflow: 'hidden',
  },
  tool: {
    width: HEIGHT + Spacing.two,
    height: HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  next: {
    borderLeftWidth: 1,
  },
});
