import { LeafIconBodies } from '@/constants/icon-paths';

import { moreName } from './leaf-icon-name';

import type { LeafIconName } from '@/constants/icon-paths';
import type { MoreIcons } from './more-icons';

const ICONS = Object.keys(LeafIconBodies) as LeafIconName[];

/** What else you might call each icon, or use it for. */
const WORDS: Record<LeafIconName, string> = {
  book: 'read reading notes novel library diary journal',
  heart:
    'love favourite favorite like relationship date dating romance wedding marriage valentine crush kiss hug anniversary',
  cart: 'shopping shop buy groceries store market',
  home: 'house flat apartment family renovation rent',
  image: 'photo picture art gallery',
  music: 'song sound playlist concert guitar band',
  chart: 'pie graph data stats budget report',
  idea: 'light bulb lamp inspiration think brainstorm',
  star: 'favourite favorite best wish rating',
  gift: 'present birthday christmas party',
  wallet: 'money finance budget bank pay',
  camera: 'photo photography picture film',
  work: 'briefcase job office business career',
  school: 'study learn education course university class graduation',
  pencil: 'write edit draw draft writing',
  bookmark: 'save later read saved',
  list: 'todo tasks checklist to-do check',
  calendar: 'date plan schedule event month appointment',
  clock: 'time hour later reminder alarm',
  mail: 'email letter post inbox',
  message: 'chat talk comment conversation text',
  phone: 'call mobile contact number',
  people: 'users friends family team group contacts',
  baby: 'child kid pregnancy pregnant family pram newborn mum mom',
  key: 'password lock security login access',
  flag: 'goal country milestone report',
  trophy: 'win award goal prize achievement',
  cash: 'money finance salary pay bills savings',
  package: 'box parcel delivery order moving shipping',
  plane: 'travel flight trip holiday vacation airport',
  place: 'map pin location address visit',
  map: 'travel route trip directions place',
  building: 'city office work apartment tower',
  world: 'globe earth travel web internet language',
  car: 'drive vehicle road transport auto',
  train: 'travel commute railway station metro subway',
  boat: 'sail sailing ship sea travel ferry',
  luggage: 'suitcase bag packing travel trip holiday',
  bike: 'cycle cycling bicycle ride sport',
  beach: 'holiday vacation sea summer umbrella swim travel',
  mountain: 'hike hiking climb nature outdoors ski',
  tent: 'camping camp outdoors hike festival',
  coffee: 'tea drink cafe cup break',
  food: 'eat restaurant recipe cooking dinner lunch kitchen fork',
  pizza: 'food eat takeaway italian slice',
  soup: 'food cook cooking pot stew recipe bowl',
  cake: 'birthday baking bake dessert party sweet',
  apple: 'cherries cherry fruit food diet healthy groceries',
  wine: 'glass drink bar alcohol cocktail',
  fish: 'fishing seafood sushi aquarium pet',
  gym: 'fitness workout weights exercise sport dumbbell',
  run: 'running jog fitness exercise sport marathon',
  ball: 'football soccer sport game',
  swim: 'swimming pool sport exercise water',
  yoga: 'meditation stretch exercise wellness calm',
  health: 'doctor medical hospital medicine physio stethoscope',
  pill: 'medicine medication vitamins pharmacy drug',
  bed: 'sleep hotel rest bedroom night',
  sofa: 'couch furniture living room home relax',
  lamp: 'light furniture home decor',
  laundry: 'washing machine wash clothes cleaning chores',
  shirt: 'clothes fashion wardrobe laundry outfit',
  glasses: 'eyes optician reading spectacles',
  scissors: 'cut hair haircut barber craft coupon',
  umbrella: 'rain weather insurance',
  tool: 'wrench fix repair diy settings spanner maintenance',
  recycle: 'rubbish trash waste environment green bins',
  code: 'programming developer software dev tech',
  rocket: 'launch startup space project ship',
  laptop: 'computer tech work pc',
  game: 'gaming controller play console video',
  chess: 'horse knight animal board game strategy play pawn',
  dice: 'board game play luck random tabletop',
  headphones: 'audio podcast music listen',
  microphone: 'sing karaoke podcast record voice speech',
  movie: 'film cinema tv show series watch video',
  palette: 'art paint design colour color creative',
  sewing: 'needle thread knitting craft sew clothes mend',
  printer: 'print 3d paper',
  plant: 'garden nature leaf flower lotus wellness',
  paw: 'pet animal dog cat vet',
  cat: 'pet animal kitten',
  dog: 'pet animal puppy',
  bowl: 'pet food feeding dog cat',
  sun: 'weather summer day morning',
  moon: 'night sleep evening dream',
  cloud: 'weather sky rain storage',
  snow: 'winter cold ski weather christmas frozen',
  fire: 'flame hot streak urgent',
  bolt: 'lightning energy power electric fast',
};

/** Of the ones only found by searching, as many as are worth looking through. */
const MOST_MORE = 60;

/**
 * The icons that fit what you typed, by stored name: each word of it has to
 * start one of the icon's. Those called that come before those only meant by
 * it, and the app's own before `more` of them, which show only once you type.
 */
export function searchIcons(
  query: string,
  more: MoreIcons | null = null
): string[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (words: string[]) =>
    terms.every((term) => words.some((word) => word.startsWith(term)));
  const search = <T extends string>(
    names: readonly T[],
    wordsOf: (name: T) => string
  ): T[] => {
    const called = names.filter((name) => fits(name.split('-')));
    const meant = names.filter(
      (name) =>
        !called.includes(name) &&
        fits([...name.split('-'), ...wordsOf(name).split(/[ -]/)])
    );
    return [...called, ...meant];
  };
  const own = search(ICONS, (name) => WORDS[name]);
  if (!more || terms.length === 0) return own;
  const others = search(Object.keys(more), (name) => more[name][1]);
  return [...own, ...others.slice(0, MOST_MORE).map(moreName)];
}
