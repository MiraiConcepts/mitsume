/** Run with `bun test` here. */
import { describe, expect, it } from 'bun:test';

import { allowedUrl, isPublicAddress, parsePage, publicLookup } from './preview';

const page = new URL('https://example.com/post/1');

describe('isPublicAddress', () => {
  it('refuses everything on our side', () => {
    for (const address of [
      '127.0.0.1',
      '0.0.0.0',
      '10.1.2.3',
      '172.18.0.2',
      '192.168.1.1',
      '100.64.0.1',
      '100.127.255.254',
      '169.254.169.254',
      '224.0.0.1',
      '255.255.255.255',
      '::1',
      '::',
      'fe80::1',
      'fd7a:115c:a1e0::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '64:ff9b::7f00:1',
      '2002:7f00:1::',
      '2001:0:1::1',
      'not an address',
    ])
      expect([address, isPublicAddress(address)]).toEqual([address, false]);
  });

  it('takes public ones', () => {
    for (const address of ['1.1.1.1', '100.128.0.1', '172.32.0.1', '2606:4700:4700::1111'])
      expect([address, isPublicAddress(address)]).toEqual([address, true]);
  });
});

describe('allowedUrl', () => {
  it('refuses other schemes, ports, logins and private IPs in any spelling', () => {
    for (const address of [
      'file:///etc/passwd',
      'ftp://example.com/',
      'https://example.com:8443/',
      'https://me:pw@example.com/',
      'http://127.0.0.1/',
      'http://2130706433/',
      'http://0x7f.1/',
      'http://017700000001/',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
      'nonsense',
    ])
      expect([address, allowedUrl(address)]).toEqual([address, null]);
  });

  it('follows a relative redirect', () => {
    expect(allowedUrl('/b', page)?.href).toBe('https://example.com/b');
    expect(allowedUrl('http://10.0.0.1/', page)).toBeNull();
  });
});

describe('publicLookup', () => {
  it('refuses a name that leads to our side', async () => {
    for (const all of [true, false]) {
      const error = await new Promise((resolve) =>
        publicLookup('localhost', { all }, resolve),
      );
      expect(String(error)).toContain('not a public address');
    }
  });
});

describe('parsePage', () => {
  it('prefers what the page says for sharing', () => {
    expect(
      parsePage(
        `<html><head><title>Plain</title>
         <meta property="og:title" content="Cats &amp; dogs > birds &#8212; &#x27;really&#x27;">
         <meta content='Example' property='og:site_name'/>
         <META NAME=twitter:image CONTENT=https://cdn.example.com/t.jpg>
         <meta property="og:image" content="/pic.jpg?a=1&amp;b=2"></head>`,
        page,
      ),
    ).toEqual({
      title: "Cats & dogs > birds — 'really'",
      site: 'Example',
      image: 'https://example.com/pic.jpg?a=1&b=2',
    });
  });

  it('falls back to the title', () => {
    expect(parsePage('<title>\n  Just\n a title </title>', page)).toEqual({
      title: 'Just a title',
      site: null,
      image: null,
    });
  });

  it('ignores tags in scripts, comments and the body', () => {
    const tag = '<meta property="og:title" content="no">';
    expect(
      parsePage(
        `<head><script>x='${tag}'</script><!-- ${tag} --><title>yes</title></head><body>${tag}`,
        page,
      ).title,
    ).toBe('yes');
  });

  it('gives only https pictures', () => {
    for (const src of ['http://a.com/x.jpg', 'data:image/png;base64,AA', 'https://192.168.1.1/x.jpg'])
      expect(
        parsePage(`<meta property="og:image" content="${src}">`, page).image,
      ).toBeNull();
  });

  it('stays quick on a hostile page', () => {
    for (const piece of ['<meta ', '<meta a="', '<script', '<!--', '<title>', '<', '<meta a=b ']) {
      const started = performance.now();
      parsePage(piece.repeat(Math.ceil(1_000_000 / piece.length)), page);
      expect(performance.now() - started).toBeLessThan(1500);
    }
  });
});
