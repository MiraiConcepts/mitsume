import { Platform } from 'react-native';

/**
 * SPIKE: pictures to put in a note, looked for in two free libraries. The app
 * asks them itself; without a key Openverse takes 10 searches a day from one
 * address. A finished version would ask through the sync server, with a key.
 */
export type Picture = {
  id: string;
  title: string;
  thumb: string;
  /** Where to get it, the best first. */
  from: string[];
};

export type Pictures = {
  found: Picture[];
  /** Openverse had no more searches for today. */
  usedUp: boolean;
  /** Neither library answered. */
  failed: boolean;
};

const PER_LIBRARY = 20;
const TIMEOUT_MS = 10_000;

/** A browser sends its own; Wikimedia turns away an app that sends none. */
export const HEADERS: Record<string, string> =
  Platform.OS === 'web' ? {} : { 'User-Agent': 'NotePictures/1.0' };

class UsedUpError extends Error {}

async function getJson(url: string): Promise<unknown> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: stop.signal });
    if (res.status === 429) throw new UsedUpError();
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function openverse(words: string): Promise<Picture[]> {
  const { results } = (await getJson(
    `https://api.openverse.org/v1/images/?q=${encodeURIComponent(words)}` +
      `&page_size=${PER_LIBRARY}&excluded_source=wikimedia`
  )) as {
    results: { id: string; title?: string; url: string; thumbnail: string }[];
  };
  return results.map(({ id, title, url, thumbnail }) => ({
    id,
    title: title ?? words,
    thumb: thumbnail,
    from: [url, thumbnail],
  }));
}

async function wikimedia(words: string): Promise<Picture[]> {
  // By title alone: by description too, much of it is something else.
  const titled = words
    .replace(/["\\:]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `intitle:"${word}"`)
    .join(' ');
  if (!titled) return [];
  const { query } = (await getJson(
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
      `&generator=search&gsrnamespace=6&gsrlimit=${PER_LIBRARY}` +
      `&gsrsearch=${encodeURIComponent(`${titled} filetype:bitmap`)}` +
      '&prop=imageinfo&iiprop=url&iiurlwidth=500'
  )) as {
    query?: {
      pages: Record<
        string,
        {
          pageid: number;
          index: number;
          title: string;
          imageinfo?: {
            thumburl: string;
            responsiveUrls?: Record<string, string>;
          }[];
        }
      >;
    };
  };
  return Object.values(query?.pages ?? {})
    .sort((a, b) => a.index - b.index)
    .flatMap(({ pageid, title, imageinfo }) => {
      const info = imageinfo?.[0];
      if (!info) return [];
      // 1280 wide: the originals can be tens of megabytes.
      const large = info.responsiveUrls?.['2'];
      return {
        id: `wikimedia:${pageid}`,
        title: title.replace(/^File:|\.\w+$/g, ''),
        thumb: info.thumburl,
        from: large ? [large, info.thumburl] : [info.thumburl],
      };
    });
}

async function find(words: string): Promise<Pictures> {
  const answers = await Promise.allSettled([
    openverse(words),
    wikimedia(words),
  ]);
  const lists = answers.map((a) => (a.status === 'fulfilled' ? a.value : []));
  const found: Picture[] = [];
  for (let i = 0; i < PER_LIBRARY; i += 1)
    for (const list of lists) if (list[i]) found.push(list[i]);
  return {
    found,
    usedUp: answers.some(
      (a) => a.status === 'rejected' && a.reason instanceof UsedUpError
    ),
    failed: answers.every((a) => a.status === 'rejected'),
  };
}

/** Asked for this session, as searches are few; not when one went wrong. */
const asked = new Map<string, Promise<Pictures>>();

export function findPictures(words: string): Promise<Pictures> {
  const key = words.trim().toLowerCase();
  const known = asked.get(key);
  if (known) return known;
  const answer = find(key).then((pictures) => {
    if (pictures.failed) asked.delete(key);
    return pictures;
  });
  asked.set(key, answer);
  return answer;
}
