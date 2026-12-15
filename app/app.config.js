// Dev-variant switch: `APP_VARIANT=development expo run:android` builds under a
// separate package id + distinct label and blue icon so the debug (hot-reload) install
// coexists with — and is tellable apart from — the release-signed Obtainium app
// on a device. Everything here is config-driven so it survives `expo prebuild`
// (including --clean); do NOT hand-edit the generated android/ tree. CI/release
// builds never set APP_VARIANT and use app.json verbatim.
const IS_DEV = process.env.APP_VARIANT === 'development';

// The same blue as the installed web dev app's icons.
const DEV_BLUE = '#5B9DFF';

// A plain blue behind the (transparent) mark: the background image would win
// over the color, so it is left out.
const devAndroid = (android, packageId) => ({
  ...android,
  package: packageId,
  adaptiveIcon: {
    ...android.adaptiveIcon,
    backgroundColor: DEV_BLUE,
    backgroundImage: undefined,
  },
});

const withDevSplash = (plugins) =>
  plugins.map((plugin) =>
    Array.isArray(plugin) && plugin[0] === 'expo-splash-screen'
      ? [plugin[0], { ...plugin[1], backgroundColor: DEV_BLUE }]
      : plugin
  );

module.exports = ({ config }) => ({
  ...config,
  ...(IS_DEV
    ? {
        // Launcher app label comes from expo.name (@string/app_name).
        name: 'mitsume (dev)',
        android: devAndroid(config.android, 'com.miraiconcepts.mitsume.dev'),
        plugins: withDevSplash(config.plugins),
      }
    : {}),
});
