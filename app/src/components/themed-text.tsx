import { StyleSheet, Text } from 'react-native';

import { FontFamily, ThemeColor, bold } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { TextProps, TextStyle } from 'react-native';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({
  style,
  type = 'default',
  themeColor,
  ...rest
}: ThemedTextProps) {
  const theme = useTheme();
  const color = theme[themeColor ?? 'text'];
  const own = [{ color, fontFamily: FontFamily }, styles[type], style];
  const { fontWeight, color: shown } = StyleSheet.flatten<TextStyle>(own);
  const heavy = fontWeight === 'bold' || Number(fontWeight) >= 600;

  return <Text style={[own, heavy && bold(shown ?? color)]} {...rest} />;
}

const styles = StyleSheet.create({
  small: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 500,
  },
  smallBold: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 700,
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: 500,
  },
  title: {
    fontSize: 48,
    fontWeight: 600,
    lineHeight: 52,
  },
  subtitle: {
    fontSize: 32,
    lineHeight: 44,
    fontWeight: 600,
  },
  code: {
    fontWeight: 500,
    fontSize: 12,
  },
});
