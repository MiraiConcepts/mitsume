/**
 * The app's design constants: color schemes, font families, and the spacing
 * scale. These are duplicated verbatim in @miraiconcepts/components, which this
 * app does not consume yet — keep them in step until it does.
 */

import '@/global.css';

import { Platform } from 'react-native';

import type { ColorValue, TextStyle } from 'react-native';

export const Colors = {
  light: {
    text: '#15141A',
    background: '#FFFFFF',
    /** Chrome and cards: the rail, the bars, a text card. */
    backgroundElement: '#F4F4F7',
    /** A step further: hover, key caps, the canvas's dots. */
    backgroundSelected: '#E6E7EC',
    /** Hairlines: dividers, and the edge of a card or a photo. */
    border: '#E1E2E8',
    textSecondary: '#60646C',
    /** Tappable text (Firefox brand blue; lightened in dark for legibility). */
    link: '#0060E0',
  },
  dark: {
    text: '#F4F4F6',
    background: '#1C1B22',
    backgroundElement: '#26252E',
    backgroundSelected: '#35343F',
    border: '#34333D',
    textSecondary: '#A8ABB3',
    link: '#5B9DFF',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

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
/** Text/icons on an accent-colored surface, in both schemes — dark ink, since
 * the Firefox orange is too light for white to stay readable on it. */
export const OnAccentColor = '#000000';
/** Destructive actions (Delete). The palette's red, as in hitome. */
export const DangerColor = '#FF505F';
/** The accent as a wash: a selected section of the notes. */
export const AccentTint = 'rgba(255,189,79,0.3)';
/** Where a picture will be, until it has loaded. */
export const PlaceholderColor = 'rgba(128,128,128,0.15)';
/** Behind a dialog. */
export const ScrimColor = 'rgba(0,0,0,0.5)';
