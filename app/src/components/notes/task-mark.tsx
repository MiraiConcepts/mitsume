import { View } from 'react-native';

import { TaskIcon } from '@/components/icons';
import { AccentColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { webCursor } from '@/utils/web-cursor';

/** A task's box as it's drawn, ticked or not, on a card and in the notes. */
export function TaskMark({
  checked,
  size,
}: {
  checked: boolean;
  size: number;
}) {
  const theme = useTheme();
  return (
    <View style={[{ width: size, height: size }, webCursor('pointer')]}>
      <TaskIcon
        checked={checked}
        size={size}
        color={checked ? AccentColor : theme.textSecondary}
      />
    </View>
  );
}
