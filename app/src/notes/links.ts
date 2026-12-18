/** A web address in a note: where it is, where it goes, what it reads as. */
export type Link = {
  start: number;
  end: number;
  url: string;
  label: string;
  /** Written `[label](address)` rather than as the bare address. */
  named: boolean;
};

// Only what is plainly an address: `file.txt` and `e.g.` must stay text.
const LINK =
  /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(?<![\w@/.-])(?:https?:\/\/|www\.)[^\s<>"`]+/gi;

/** Punctuation after an address ends the sentence, not the address. */
const TRAILING = /[.,;:!?'*~]$/;

const count = (text: string, char: string): number =>
  text.split(char).length - 1;

/** A bare match without what belongs to the text around it. */
function trimAddress(raw: string): string {
  let text = raw;
  for (;;) {
    const unopened =
      (text.endsWith(')') && count(text, ')') > count(text, '(')) ||
      (text.endsWith(']') && count(text, ']') > count(text, '['));
    if (!unopened && !TRAILING.test(text)) return text;
    text = text.slice(0, -1);
  }
}

const parse = (address: string): URL | null => {
  try {
    const url = new URL(address);
    return url.hostname.includes('.') || url.hostname === 'localhost'
      ? url
      : null;
  } catch {
    return null;
  }
};

/** The links in a text, in order. */
export function findLinks(text: string): Link[] {
  const links: Link[] = [];
  for (const m of text.matchAll(LINK)) {
    const start = m.index;
    const named = m[1] !== undefined;
    const label = named ? m[1] : trimAddress(m[0]);
    const url = named
      ? m[2]
      : /^www\./i.test(label)
        ? `https://${label}`
        : label;
    if (!parse(url)) continue;
    const end = start + (named ? m[0].length : label.length);
    links.push({ start, end, url, label, named });
  }
  return links;
}

/** The address of the link at `index`, or at its very end; else null. */
export const linkAt = (text: string, index: number): string | null =>
  findLinks(text).find(({ start, end }) => start <= index && index <= end)
    ?.url ?? null;

/** The address when a note is nothing but one bare link; else null. */
export function soleLink(text: string): string | null {
  const trimmed = text.trim();
  const [link] = findLinks(trimmed);
  return link && !link.named && link.start === 0 && link.end === trimmed.length
    ? link.url
    : null;
}

/** The addresses when a text is nothing but links, one to a line; else null. */
export function linksIn(text: string): string[] | null {
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  const links = lines.map(soleLink).filter((link) => link !== null);
  return links.length > 0 && links.length === lines.length ? links : null;
}

/** A YouTube video, and the second it should start at. */
export type Video = { id: string; start: number };

/** `90`, `90s` or `1h2m3s`, as YouTube writes a start time, in seconds. */
function seconds(time: string | null): number {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(time ?? '');
  if (!m) return 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** The video a YouTube address is for; null for any other address. */
export function videoOf(address: string): Video | null {
  const url = parse(address);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const [, first, second] = url.pathname.split('/');
  const id =
    host === 'youtu.be'
      ? first
      : host === 'youtube.com' || host === 'youtube-nocookie.com'
        ? first === 'watch'
          ? url.searchParams.get('v')
          : ['shorts', 'live', 'embed'].includes(first)
            ? second
            : null
        : null;
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const { searchParams } = url;
  return {
    id,
    start: seconds(searchParams.get('t') ?? searchParams.get('start')),
  };
}

/** A link's site as you'd say it: `example.com`. */
export const siteOf = (address: string): string =>
  parse(address)?.hostname.replace(/^www\./, '') ?? address;

/** Where nearly every site has its logo, if only a small one. */
export const logoOf = (address: string): string | null => {
  const url = parse(address);
  return url && `https://${url.hostname}/favicon.ico`;
};

/** A link's address as you'd read it: without `https://www.` or a last `/`. */
export const addressOf = (address: string): string =>
  address.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
