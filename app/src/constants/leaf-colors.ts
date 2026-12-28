import type { LeafIconName } from './icon-paths';

/** Bright enough for the rail, and none of them the accent: that is the open leaf's bar. */
export const IconColors = {
  red: '#FF6B7A',
  crimson: '#D9434F',
  pink: '#FF8FC0',
  magenta: '#D6569A',
  orchid: '#EE8CF0',
  orange: '#FF9F68',
  rust: '#D9713A',
  yellow: '#F6D860',
  olive: '#B5A23A',
  lime: '#C0E06A',
  green: '#8FD694',
  forest: '#4FA35A',
  teal: '#6FD3C0',
  pine: '#2F9E8C',
  blue: '#8FB8FF',
  royal: '#4F7FE0',
  indigo: '#9D9BFF',
  cyan: '#7AD7F0',
  ocean: '#3A9CC0',
  purple: '#C9A0FF',
  violet: '#9560E0',
  brown: '#D9B08C',
  cocoa: '#A87850',
  grey: '#C3C7D1',
} as const;

/** Each icon has a color of its own, so that leaves are told apart at a glance. */
const NAMES: Record<keyof typeof IconColors, readonly LeafIconName[]> = {
  red: ['heart', 'calendar', 'flag', 'apple'],
  crimson: ['bookmark', 'place', 'car', 'dice'],
  pink: ['gift', 'baby', 'cake'],
  magenta: ['pill', 'microphone', 'scissors'],
  orchid: ['palette', 'sewing', 'yoga'],
  orange: ['pencil', 'people', 'food', 'run'],
  rust: ['luggage', 'pizza', 'rocket', 'fire'],
  yellow: ['idea', 'star', 'beach', 'sun'],
  olive: ['key', 'trophy', 'lamp', 'bolt'],
  lime: ['list', 'bike', 'tent', 'plant'],
  green: ['cart', 'phone', 'recycle'],
  forest: ['cash', 'mountain', 'ball'],
  teal: ['home', 'message', 'health', 'code'],
  pine: ['map', 'train', 'sofa', 'bowl'],
  blue: ['school', 'mail', 'plane', 'shirt'],
  royal: ['chart', 'world', 'laptop', 'gym'],
  indigo: ['headphones', 'moon', 'game', 'umbrella'],
  cyan: ['image', 'swim', 'cloud', 'snow'],
  ocean: ['boat', 'fish', 'laundry', 'glasses'],
  purple: ['music', 'bed', 'cat'],
  violet: ['wine', 'movie', 'camera'],
  brown: ['wallet', 'package', 'coffee', 'paw'],
  cocoa: ['book', 'work', 'soup', 'chess', 'dog'],
  grey: ['clock', 'building', 'tool', 'printer'],
};

const LeafColors = Object.fromEntries(
  (Object.keys(NAMES) as (keyof typeof IconColors)[]).flatMap((color) =>
    NAMES[color].map((name) => [name, IconColors[color]])
  )
) as Record<LeafIconName, string>;

/** An icon's color: for one without its own, always the same by its name. */
export function leafColor(name: string): string {
  if (name in LeafColors) return LeafColors[name as LeafIconName];
  const all = Object.values(IconColors);
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return all[sum % all.length];
}
