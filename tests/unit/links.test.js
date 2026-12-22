import { beforeEach, describe, expect, it } from 'vitest';
import { parseUrl, parseStamps, stampLink, fmtSecs, dupOf } from '../../src/core/links.js';
import { esc, safeHref } from '../../src/core/dom.js';
import { S } from '../../src/core/state.js';

describe('parseUrl', () => {
  it('reads a YouTube watch link with a start time', () => {
    const p = parseUrl('https://www.youtube.com/watch?v=abc123XYZ_0&t=75s');
    expect(p).toMatchObject({ platform: 'youtube', vid: 'abc123XYZ_0', start: 75, key: 'youtube:abc123XYZ_0', host: 'youtube.com' });
  });

  it('gives every form of the same YouTube video one key', () => {
    const keys = [
      'https://youtu.be/abc123XYZ_0?si=tracking',
      'https://m.youtube.com/watch?v=abc123XYZ_0&feature=share',
      'https://www.youtube.com/shorts/abc123XYZ_0',
      'https://www.youtube.com/embed/abc123XYZ_0',
      'https://www.youtube.com/live/abc123XYZ_0?t=10',
    ].map((u) => parseUrl(u).key);
    expect(new Set(keys)).toEqual(new Set(['youtube:abc123XYZ_0']));
  });

  it('reads start times written as seconds or h/m/s', () => {
    expect(parseUrl('https://youtu.be/x1?t=90').start).toBe(90);
    expect(parseUrl('https://youtu.be/x1?t=1h2m3s').start).toBe(3723);
    expect(parseUrl('https://www.youtube.com/watch?v=x1&start=12').start).toBe(12);
    expect(parseUrl('https://youtu.be/x1').start).toBeNull();
  });

  it('reads Vimeo links, including a start time in the hash', () => {
    expect(parseUrl('https://vimeo.com/123456#t=30s')).toMatchObject({ platform: 'vimeo', vid: '123456', start: 30, key: 'vimeo:123456' });
  });

  it('names the other platforms it knows', () => {
    expect(parseUrl('https://www.instagram.com/reel/abc/').platform).toBe('instagram');
    expect(parseUrl('https://www.tiktok.com/@x/video/1').platform).toBe('tiktok');
    expect(parseUrl('https://fb.watch/abc/').platform).toBe('facebook');
    expect(parseUrl('https://x.com/a/status/1').platform).toBe('x');
    expect(parseUrl('https://www.hudl.com/video/1').platform).toBe('hudl');
    expect(parseUrl('https://coach.kajabi.com/lesson/1').platform).toBe('course');
  });

  it('builds a stable key for other sites: lower-case path, sorted query, tracking removed', () => {
    const a = parseUrl('https://Example.com/Drills/Tee/?utm_source=x&b=2&a=1');
    const b = parseUrl('https://www.example.com/drills/tee?a=1&b=2');
    expect(a.platform).toBe('other');
    expect(a.key).toBe('example.com/drills/tee?a=1&b=2');
    expect(b.key).toBe(a.key);
  });

  it('rejects anything that is not an http or https link', () => {
    for (const bad of ['', '   ', 'not a link', 'ftp://example.com/a', 'javascript:alert(1)', 'data:text/html,hi', null, undefined]) {
      expect(parseUrl(bad)).toBeNull();
    }
  });
});

describe('timestamps', () => {
  it('formats seconds', () => {
    expect(fmtSecs(5)).toBe('0:05');
    expect(fmtSecs(75)).toBe('1:15');
    expect(fmtSecs(3723)).toBe('1:02:03');
  });

  it('parses one stamp per line and keeps plain lines as notes', () => {
    expect(parseStamps('1:23 load early\n0:05 - setup\n1:02:03 finish\n\nfree text')).toEqual([
      { s: 83, label: 'load early', raw: '1:23 load early' },
      { s: 5, label: 'setup', raw: '0:05 - setup' },
      { s: 3723, label: 'finish', raw: '1:02:03 finish' },
      { s: null, label: 'free text' },
    ]);
    expect(parseStamps('')).toEqual([]);
    expect(parseStamps(undefined)).toEqual([]);
  });

  it('builds a link that starts at the stamp for YouTube and Vimeo only', () => {
    expect(stampLink({ platform: 'youtube', vid: 'abc' }, 83)).toBe('https://www.youtube.com/watch?v=abc&t=83s');
    expect(stampLink({ platform: 'vimeo', vid: '123' }, 83)).toBe('https://vimeo.com/123#t=83s');
    expect(stampLink({ platform: 'other', vid: null }, 83)).toBeNull();
  });
});

describe('dupOf', () => {
  beforeEach(() => {
    S.videos = new Map([['v1', { id: 'v1', key: 'youtube:abc', title: 'One' }]]);
  });

  it('finds a saved video with the same key', () => expect(dupOf('youtube:abc').id).toBe('v1'));
  it('ignores the video being edited', () => expect(dupOf('youtube:abc', 'v1')).toBeUndefined());
  it('finds nothing for a new key or an empty key', () => {
    expect(dupOf('youtube:new')).toBeUndefined();
    expect(dupOf('')).toBeFalsy();
  });
});

describe('output safety', () => {
  it('escapes the five HTML characters and tolerates empty values', () => {
    expect(esc(`<img src=x onerror="a('b')">&`)).toBe('&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
    expect(esc(null)).toBe('');
    expect(esc(undefined)).toBe('');
    expect(esc(0)).toBe('0');
  });

  it('allows only https links, escaped for use in an attribute', () => {
    expect(safeHref('https://example.com/a?b="c"')).toBe('https://example.com/a?b=&quot;c&quot;');
    expect(safeHref('HTTPS://example.com')).toBe('HTTPS://example.com');
    for (const bad of ['http://example.com', 'javascript:alert(1)', ' https://example.com', '', null]) expect(safeHref(bad)).toBeNull();
  });
});
