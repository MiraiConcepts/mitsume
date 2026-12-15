import {
  addressOf,
  findLinks,
  linkAt,
  siteOf,
  soleLink,
  videoOf,
} from './links';

const urls = (text: string) => findLinks(text).map((link) => link.url);

describe('findLinks', () => {
  it('finds bare, www and named links', () => {
    expect(
      findLinks('see https://a.com/x, www.b.com and [C](https://c.com/d)')
    ).toMatchObject([
      { url: 'https://a.com/x', label: 'https://a.com/x', named: false },
      { url: 'https://www.b.com', label: 'www.b.com', named: false },
      { url: 'https://c.com/d', label: 'C', named: true },
    ]);
  });

  it('leaves the punctuation around an address to the sentence', () => {
    expect(urls('(https://a.com/x).')).toEqual(['https://a.com/x']);
    expect(urls('**https://a.com**')).toEqual(['https://a.com']);
    expect(urls('https://en.wikipedia.org/wiki/Go_(game)')).toEqual([
      'https://en.wikipedia.org/wiki/Go_(game)',
    ]);
  });

  it('ignores what only looks a bit like an address', () => {
    expect(
      urls('file.txt e.g. me@www.b.com https:// javascript:alert(1)')
    ).toEqual([]);
    expect(urls('[x](javascript:alert(1))')).toEqual([]);
  });

  it('gives the range of each link', () => {
    const text = 'go https://a.com now';
    const [{ start, end }] = findLinks(text);
    expect(text.slice(start, end)).toBe('https://a.com');
  });
});

describe('linkAt', () => {
  it('finds the link under the caret, edges included', () => {
    const text = 'go https://a.com now';
    expect(linkAt(text, 2)).toBeNull();
    expect(linkAt(text, 3)).toBe('https://a.com');
    expect(linkAt(text, 16)).toBe('https://a.com');
    expect(linkAt(text, 17)).toBeNull();
  });
});

describe('soleLink', () => {
  it('is the link of a note with nothing else in it', () => {
    expect(soleLink('  https://a.com/x\n')).toBe('https://a.com/x');
    expect(soleLink('see https://a.com/x')).toBeNull();
    expect(soleLink('https://a.com https://b.com')).toBeNull();
    expect(soleLink('[A](https://a.com)')).toBeNull();
    expect(soleLink('')).toBeNull();
  });
});

describe('videoOf', () => {
  const id = 'aqz-KE-bpKQ';

  it('reads every kind of YouTube address', () => {
    for (const url of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://m.youtube.com/watch?app=desktop&v=${id}&list=PL1`,
      `https://youtu.be/${id}?si=abc`,
      `https://youtube.com/shorts/${id}`,
      `https://www.youtube.com/live/${id}`,
      `https://www.youtube.com/embed/${id}`,
    ])
      expect(videoOf(url)).toEqual({ id, start: 0 });
  });

  it('keeps the start time', () => {
    expect(videoOf(`https://youtu.be/${id}?t=90`)?.start).toBe(90);
    expect(videoOf(`https://youtu.be/${id}?t=1h2m3s`)?.start).toBe(3723);
    expect(videoOf(`https://youtu.be/${id}?t=soon`)?.start).toBe(0);
  });

  it('is null for anything else', () => {
    for (const url of [
      'https://www.youtube.com/@Blender',
      'https://www.youtube.com/watch?v=short',
      `https://notyoutube.com/watch?v=${id}`,
      `https://youtube.com.evil.com/watch?v=${id}`,
    ])
      expect(videoOf(url)).toBeNull();
  });
});

describe('siteOf and addressOf', () => {
  it('read a link the way you would say it', () => {
    expect(siteOf('https://www.a.com/x?y=1')).toBe('a.com');
    expect(addressOf('https://www.a.com/x/')).toBe('a.com/x');
  });
});
