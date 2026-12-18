import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { theme } from '@/constants/theme';

const BLINK_MS = 530;
const WIDTH = 2;

/**
 * The caret in a heading, which is larger than the field's own text: the
 * field's caret would be beside its letters. Give it its place as a key, for
 * it to stay lit while it moves.
 */
export function HeadingCaret({
  x,
  height,
  line,
}: {
  x: number;
  height: number;
  /** How high the line is it stands in the middle of. */
  line: number;
}) {
  const [lit, setLit] = useState(true);
  useEffect(() => {
    const timer = setInterval(() => setLit((now) => !now), BLINK_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    <View
      testID="heading-caret"
      style={[
        styles.caret,
        { left: x - WIDTH / 2, top: (line - height) / 2, height },
        !lit && styles.off,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  caret: {
    position: 'absolute',
    width: WIDTH,
    backgroundColor: theme.text,
    pointerEvents: 'none',
  },
  off: {
    opacity: 0,
  },
});
