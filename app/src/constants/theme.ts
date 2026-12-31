/**
 * The app's design constants: colors, font families, and the spacing
 * scale. These are duplicated verbatim in @miraiconcepts/components, which this
 * app does not consume yet — keep them in step until it does.
 */

import '@/global.css';

import { Platform } from 'react-native';

import type { ColorValue, TextStyle } from 'react-native';

/** The app is dark, whatever the device is set to. */
export const theme = {
  text: '#F4F4F6',
  /** Also in global.css and the web manifest, for before the app is there. */
  background: '#1E1D24',
  /** Around the page, and darker: the rail and the bar. */
  frame: '#15141A',
  /** On the canvas: a section's card and all that is on it, and its edge. */
  card: '#292831',
  cardEdge: '#373641',
  /** On the page: menus, small controls. */
  backgroundElement: '#292831',
  /** A step further: hover, key caps. */
  backgroundSelected: '#35343F',
  /** Hairlines: dividers, and the edges of what is on the page. */
  border: '#373641',
  /** The canvas's dots: the accent, faded into the page. */
  dot: '#665032',
  textSecondary: '#A8ABB3',
  /** Tappable text: Firefox's brand blue, lightened to be legible. */
  link: '#5B9DFF',
} as const;

export type ThemeColor = keyof typeof theme;

/**
 * The app's one typeface: Ioskeley Mono (Semi-Condensed, Latin), as on the
 * blog. assets/fonts/README.md says how the file was made. It has one weight;
 * a bold style is thickened from it. On web the list in global.css adds what
 * to fall back on.
 */
export const FontFamily = Platform.select({
  web: 'var(--font)',
  default: 'IoskeleyMono',
});

/**
 * Bold, in a text of this color. Android won't thicken a typeface that has no
 * bold of its own, and shows the phone's font instead; there the letters are
 * drawn twice, half a pixel apart.
 */
export const bold = (color: ColorValue): TextStyle =>
  Platform.OS === 'android'
    ? {
        fontWeight: 'normal',
        textShadowColor: color,
        textShadowOffset: { width: 0.5, height: 0 },
        textShadowRadius: 0.1,
      }
    : { fontWeight: 700 };

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/**
 * Brand accent (matches the app icon). Duplicated in static config that can't
 * import TS — keep in sync when changing: app.json (adaptiveIcon + splash
 * backgroundColor), public/manifest.json (theme_color), and
 * android/app/src/main/res/values/colors.xml (iconBackground +
 * splashscreen_background).
 */
// Firefox brand palette (brandcolorcode.com/firefox): orange #FFBD4F,
// blue #0060E0, yellow #FFEA7F, red #FF505F, pink #E11586, purple #B933E1.
export const AccentColor = '#FFBD4F';
/** Text/icons on an accent-colored surface — dark ink, since
 * the Firefox orange is too light for white to stay readable on it. */
export const OnAccentColor = '#000000';
/** Destructive actions (Delete). The palette's red, as in hitome. */
export const DangerColor = '#FF505F';
/** The accent as a wash: a selected section of the notes. */
export const AccentTint = 'rgba(255,189,79,0.3)';
/** Where a picture will be, until it has loaded. */
export const PlaceholderColor = 'rgba(128,128,128,0.15)';
