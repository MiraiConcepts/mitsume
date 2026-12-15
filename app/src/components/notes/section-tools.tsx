import { StyleSheet } from 'react-native';

import { CopyIcon, TrashIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CAN_COPY } from '@/utils/copy-text';

const ICON = 16;
export const TOOLS_HEIGHT = 24;

/**
 * Copy and delete for a section of the notes, at its top right while the
 * pointer is over it, or (on Android, which has none) you write in it. The caller places it clear of what's in the section.
 */
export function SectionTools({
  top,
  right,
  onHover,
  onLeave,
  onCopy,
  onDelete,
}: {
  top: number;
  right: number;
  /** The pointer came from the section onto these, which are outside it. */
  onHover: () => void;
  onLeave: () => void;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const { textSecondary, border } = useTheme();
  const tools = [
    ...(CAN_COPY
      ? [{ label: 'Copy section', Icon: CopyIcon, onPress: onCopy }]
      : []),
    { label: 'Delete section', Icon: TrashIcon, onPress: onDelete },
  ];
  return (
    <ThemedView
      type="backgroundElement"
      onPointerEnter={onHover}
      onPointerLeave={(e) => {
        // A finger lifting is the end of its tap, which needs them there.
        if (e.nativeEvent.pointerType !== 'touch') onLeave();
      }}
      style={[styles.tools, { top, right, borderColor: border }]}
    >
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
          <Icon size={ICON} color={textSecondary} />
        </Tap>
      ))}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  tools: {
    position: 'absolute',
    zIndex: 1,
    height: TOOLS_HEIGHT,
    flexDirection: 'row',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  tool: {
    width: TOOLS_HEIGHT + Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
