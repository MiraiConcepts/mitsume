import type { LeafIconName } from './icon-paths';

/** Bright enough for the rail, and none of them the accent: that is the open leaf's bar. */
export const IconColors = {
  red: '#FF6B7A',
  pink: '#FF8FC0',
  orange: '#FF9F68',
  yellow: '#F6D860',
  green: '#8FD694',
  teal: '#6FD3C0',
  blue: '#8FB8FF',
  cyan: '#7AD7F0',
  purple: '#C9A0FF',
  brown: '#D9B08C',
  grey: '#C3C7D1',
} as const;

/** Each icon has a color of its own, so that leaves are told apart at a glance. */
const NAMES: Record<keyof typeof IconColors, readonly LeafIconName[]> = {
  red: [
    'heart',
    'bookmark',
    'calendar',
    'flag',
    'place',
    'car',
    'apple',
    'scissors',
    'dice',
  ],
  pink: ['gift', 'baby', 'cake', 'pill', 'microphone', 'palette'],
  orange: [
    'pencil',
    'people',
    'luggage',
    'tent',
    'food',
    'pizza',
    'run',
    'rocket',
    'dog',
    'fire',
  ],
  yellow: [
    'book',
    'idea',
    'star',
    'key',
    'trophy',
    'beach',
    'lamp',
    'sun',
    'bolt',
  ],
  green: [
    'cart',
    'list',
    'phone',
    'cash',
    'bike',
    'mountain',
    'recycle',
    'plant',
  ],
  teal: ['home', 'message', 'map', 'train', 'health', 'sofa', 'code'],
  blue: [
    'chart',
    'school',
    'mail',
    'plane',
    'world',
    'shirt',
    'laptop',
    'headphones',
  ],
  cyan: ['image', 'boat', 'fish', 'swim', 'laundry', 'cloud', 'snow'],
  purple: [
    'music',
    'wine',
    'yoga',
    'bed',
    'umbrella',
    'game',
    'sewing',
    'cat',
    'moon',
  ],
  brown: ['wallet', 'work', 'package', 'coffee', 'soup', 'chess', 'paw'],
  grey: [
    'camera',
    'clock',
    'building',
    'gym',
    'ball',
    'glasses',
    'tool',
    'movie',
    'printer',
    'bowl',
  ],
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
