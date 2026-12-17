import '@/polyfills';

import { useFonts } from 'expo-font';
import { DarkTheme, Slot, ThemeProvider } from 'expo-router';
import { LogBox, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { BootScreen } from '@/components/boot-screen';
import { useHydrated } from '@/hooks/use-hydrated';
import { useSilentReload } from '@/hooks/use-silent-reload';

// Ours come with a toast of their own; a development build's banner for them
// would only cover the bar at the foot. They are still logged.
LogBox.ignoreLogs([/^mitsume:/]);

export default function RootLayout() {
  // Web loads the font at runtime (@font-face injection); native embeds it via
  // the expo-font config plugin.
  const [fontsLoaded, fontError] = useFonts({
    IoskeleyMono: require('../../assets/fonts/IoskeleyMono.ttf'),
  });
  const hydrated = useHydrated();
  useSilentReload();
  // Hold a full-page spinner until the shell can render truthfully: hydration
  // (the canvas restores its saved viewport from storage, which is unreadable
  // before it) and fonts (no font swap mid-boot). fontError falls through so
  // a failed font load degrades to fallback fonts instead of a stuck spinner.
  const ready = hydrated && (fontsLoaded || !!fontError);
  return (
    // Required by react-native-gesture-handler (canvas pan/pinch) on every
    // platform, web included — gestures aren't recognized outside this view.
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={DarkTheme}>
        {ready ? <Slot /> : <BootScreen />}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
