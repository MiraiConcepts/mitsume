/**
 * Link previews: the title, site name and picture a page gives for itself,
 * which a browser may not read from another site. The address comes from a
 * note and the page from anywhere, so neither is trusted:
 *
 * - Only public addresses. This container can reach the tailnet, the home
 *   network and the other containers; a link must not. Every hop is checked,
 *   and the connection goes to the very address that was checked, so a name
 *   can't answer differently the second time.
 * - Bounded time, size, redirects and work, whatever the page sends.
 *
 * Only the words and the picture's address go back; never the page.
 */
import { lookup as dnsLookup } from 'node:dns';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

import type { IncomingMessage } from 'node:http';
import type { LookupFunction } from 'node:net';
import type { Readable } from 'node:stream';

export type Preview = {
  title: string | null;
  site: string | null;
  image: string | null;
  /** The site's logo, for where a page has no picture. */
  icon: string | null;
};

const TIMEOUT_MS = 6_000;
const MAX_BYTES = 1_000_000;
const MAX_REDIRECTS = 5;
const MAX_TEXT = 300;
const MAX_RUNNING = 8;
const CACHE_SIZE = 500;
const FOUND_MS = 24 * 60 * 60 * 1000;
const FAILED_MS = 10 * 60 * 1000;

const privateV4 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier NAT, and so Tailscale
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3], // multicast and everything reserved above it
] as const)
  privateV4.addSubnet(net, bits, 'ipv4');

// IPv6 the other way round: only global unicast, less the parts of it that
// are reserved or wrap an IPv4 address.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const reservedV6 = new BlockList();
reservedV6.addSubnet('2001::', 23, 'ipv6');
reservedV6.addSubnet('2001:db8::', 32, 'ipv6');
reservedV6.addSubnet('2002::', 16, 'ipv6');
reservedV6.addSubnet('3fff::', 20, 'ipv6');

/** Whether an IP address is out on the internet rather than on our side. */
export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !privateV4.check(address, 'ipv4');
    case 6:
      return (
        globalV6.check(address, 'ipv6') && !reservedV6.check(address, 'ipv6')
      );
    default:
      return false;
  }
}

/** The address as a URL we're willing to ask for; null otherwise. */
export function allowedUrl(address: string, base?: URL): URL | null {
  let url: URL;
  try {
    url = new URL(address, base);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  // A port other than the usual one is some service, not a web page.
  if (url.port || url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // A name is checked once it has been looked up (below); a bare IP never is.
  if (isIP(host) && !isPublicAddress(host)) return null;
  return url;
}

/** A DNS lookup that only answers with public addresses. */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return callback(error, '', 0);
    if (!found.length || !found.every((a) => isPublicAddress(a.address)))
      return callback(new Error('not a public address'), '', 0);
    if (options.all) callback(null, found);
    else callback(null, found[0].address, found[0].family);
  });
};

const request = (url: URL, signal: AbortSignal): Promise<IncomingMessage> =>
  new Promise((resolve, reject) => {
    const get = url.protocol === 'https:' ? httpsGet : httpGet;
    get(
      url,
      {
        agent: false,
        lookup: publicLookup,
        signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'gzip, deflate, br',
          'Accept-Language': 'en',
          'User-Agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)',
        },
      },
      resolve,
    ).on('error', reject);
  });

/**
 * The start of a page, unpacked: up to the end of its head or, if it's the
 * `whole` page we need, of that; never more than MAX_BYTES.
 */
async function readPage(
  response: IncomingMessage,
  whole: boolean,
): Promise<Buffer> {
  const unpack = {
    gzip: createGunzip,
    br: createBrotliDecompress,
    deflate: createInflate,
  }[response.headers['content-encoding']?.toLowerCase() ?? ''];
  let body: Readable = response;
  if (unpack) {
    const unpacked = unpack();
    response.on('error', (error) => unpacked.destroy(error));
    body = response.pipe(unpacked);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  let tail = '';
  try {
    for await (const chunk of body as AsyncIterable<Buffer>) {
      chunks.push(chunk);
      size += chunk.length;
      const text = tail + chunk.toString('latin1');
      if (size >= MAX_BYTES || (!whole && /<\/head/i.test(text))) break;
      tail = text.slice(-8);
    }
  } finally {
    response.destroy();
  }
  return Buffer.concat(chunks).subarray(0, MAX_BYTES);
}

function decode(body: Buffer, contentType: string): string {
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(
      body.subarray(0, 2048).toString('latin1'),
    )?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  bull: '•',
};

const unescape = (text: string): string =>
  text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w{2,8}));/gi, (all, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

const clean = (text: string | undefined): string | null =>
  unescape((text ?? '').slice(0, 4 * MAX_TEXT))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT) || null;

const SPACE = /\s/;

/**
 * One tag's attributes, from just after its name, and where it ends. By hand
 * and in one pass: a `>` inside quotes doesn't end it, and no page can make
 * this slow, as it could a regular expression.
 */
function readTag(
  html: string,
  from: number,
): { attributes: Map<string, string>; end: number } {
  const attributes = new Map<string, string>();
  let at = from;
  while (at < html.length && html[at] !== '>') {
    if (SPACE.test(html[at]) || html[at] === '/' || html[at] === '=') {
      at += 1;
      continue;
    }
    const nameStart = at;
    while (at < html.length && !/[\s=>/]/.test(html[at])) at += 1;
    const name = html.slice(nameStart, at).toLowerCase();
    while (at < html.length && SPACE.test(html[at])) at += 1;
    let value = '';
    if (html[at] === '=') {
      at += 1;
      while (at < html.length && SPACE.test(html[at])) at += 1;
      const quote = html[at];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, at + 1);
        const stop = close < 0 ? html.length : close;
        value = html.slice(at + 1, stop);
        at = stop + 1;
      } else {
        const start = at;
        while (at < html.length && !/[\s>]/.test(html[at])) at += 1;
        value = html.slice(start, at);
      }
    }
    if (!attributes.has(name)) attributes.set(name, value);
  }
  return { attributes, end: at + 1 };
}

/** How good an icon is at the size of a logo; 0 for one that won't do. */
function iconWorth(attributes: Map<string, string>): number {
  const rel = (attributes.get('rel') ?? '').toLowerCase().split(/\s+/);
  if (rel.some((word) => word.startsWith('apple-touch-icon'))) return 1000;
  if (!rel.includes('icon')) return 0;
  const size = Number(/^\d{1,4}/.exec(attributes.get('sizes') ?? '')?.[0] ?? 0);
  return 1 + Math.min(size, 900);
}

/** What a page says about itself in its head. */
export function parsePage(html: string, page: URL): Preview {
  const meta = new Map<string, string>();
  const lower = html.toLowerCase();
  let title: string | undefined;
  let logo = { href: '/favicon.ico', worth: 0 };
  let at = 0;
  for (;;) {
    at = html.indexOf('<', at);
    if (at < 0) break;
    if (html.startsWith('<!--', at)) {
      at = html.indexOf('-->', at + 4);
      if (at < 0) break;
      continue;
    }
    const name = /^[a-z]+/.exec(lower.slice(at + 1, at + 12))?.[0] ?? '';
    if (!name) {
      if (lower.startsWith('</head', at)) break;
      at += 1;
      continue;
    }
    const { attributes, end } = readTag(html, at + 1 + name.length);
    at = end;
    if (name === 'meta') {
      const key = (
        attributes.get('property') ?? attributes.get('name')
      )?.toLowerCase();
      const content = attributes.get('content');
      if (key && content && !meta.has(key)) meta.set(key, content);
    } else if (name === 'link') {
      const href = attributes.get('href');
      const worth = href ? iconWorth(attributes) : 0;
      if (href && href.length <= 2048 && worth > logo.worth)
        logo = { href, worth };
    } else if (name === 'script' || name === 'style' || name === 'title') {
      // Their contents are text, whatever tags it seems to hold.
      const close = lower.indexOf(`</${name}`, at);
      if (close < 0) break;
      if (name === 'title') title ??= html.slice(at, close);
      at = close + 2;
    }
  }

  const picture =
    meta.get('og:image:secure_url') ??
    meta.get('og:image') ??
    meta.get('og:image:url') ??
    meta.get('twitter:image') ??
    meta.get('twitter:image:src');
  // The app is on https, where a plain http picture wouldn't load.
  const secure = (address: string): string | null => {
    const url = allowedUrl(unescape(address.trim()), page);
    return url?.protocol === 'https:' ? url.href : null;
  };
  return {
    title: clean(meta.get('og:title') ?? meta.get('twitter:title') ?? title),
    site: clean(meta.get('og:site_name')),
    image: picture && picture.length <= 2048 ? secure(picture) : null,
    icon: secure(logo.href),
  };
}

const isOn = (url: URL, site: string): boolean =>
  url.hostname === site || url.hostname.endsWith(`.${site}`);

/**
 * The picture in a Wikipedia article's box of facts. Its head has none when
 * that isn't free to use, as with a poster or a logo.
 */
export function factsPicture(html: string, page: URL): string | null {
  const box = html.indexOf('infobox-image');
  const at = box < 0 ? -1 : html.indexOf('<img', box);
  // Further on it is some other picture.
  if (at < 0 || at - box > 2000) return null;
  const src = readTag(html, at + 4).attributes.get('src');
  const url = src ? allowedUrl(unescape(src), page) : null;
  return url?.protocol === 'https:' ? url.href : null;
}

const REDDIT_ICON =
  'https://www.redditstatic.com/shreddit/assets/favicon/192x192.png';

/** Reddit shows us no posts, but does tell what one is called. */
export function redditAsk(url: URL): URL | null {
  if (!isOn(url, 'reddit.com') || !/\/comments\//.test(url.pathname)) return null;
  const ask = new URL('https://www.reddit.com/oembed');
  ask.searchParams.set('url', `https://www.reddit.com${url.pathname}`);
  return ask;
}

export function parseReddit(json: string): Preview | null {
  const { title } = JSON.parse(json) as { title?: unknown };
  if (typeof title !== 'string' || !title) return null;
  return { title: clean(title), site: 'Reddit', image: null, icon: REDDIT_ICON };
}

async function fetchReddit(
  ask: URL,
  signal: AbortSignal,
): Promise<Preview | null> {
  const response = await request(ask, signal);
  if (response.statusCode !== 200) {
    response.destroy();
    return null;
  }
  return parseReddit((await readPage(response, true)).toString());
}

async function fetchPreview(address: string): Promise<Preview | null> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = allowedUrl(address);
  const ask = url && redditAsk(url);
  if (ask) {
    const found = await fetchReddit(ask, signal).catch(() => null);
    if (found) return found;
  }
  for (let hop = 0; url && hop <= MAX_REDIRECTS; hop += 1) {
    const response = await request(url, signal);
    const status = response.statusCode ?? 0;
    const { location, 'content-type': type = '' } = response.headers;
    if (status >= 300 && status < 400 && location) {
      response.destroy();
      url = allowedUrl(location, url);
      continue;
    }
    if (status !== 200 || !/^(text\/html|application\/xhtml)/i.test(type)) {
      response.destroy();
      return null;
    }
    const wiki = isOn(url, 'wikipedia.org');
    const html = decode(await readPage(response, wiki), type);
    const preview = parsePage(html, url);
    if (wiki) preview.image ??= factsPicture(html, url);
    return preview;
  }
  return null;
}

type Answer = { preview: Promise<Preview | null>; until: number };
const answers = new Map<string, Answer>();
let running = 0;

/** The preview of a link, or null when there's none to be had. */
export function previewOf(address: string): Promise<Preview | null> {
  const known = answers.get(address);
  if (known && known.until > Date.now()) return known.preview;
  if (running >= MAX_RUNNING) return Promise.resolve(null);
  running += 1;
  const answer: Answer = {
    until: Infinity,
    preview: fetchPreview(address)
      .catch(() => null)
      .then((preview) => {
        running -= 1;
        answer.until = Date.now() + (preview ? FOUND_MS : FAILED_MS);
        return preview;
      }),
  };
  answers.delete(address);
  answers.set(address, answer);
  // Oldest first, as a Map keeps them.
  for (const key of answers.keys()) {
    if (answers.size <= CACHE_SIZE) break;
    answers.delete(key);
  }
  return answer.preview;
}
