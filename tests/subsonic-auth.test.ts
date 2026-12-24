// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { redactSubsonicAuth, subsonicAuthParams } from '../server/subsonic-auth.ts';

const KEY = 'nds_0123456789abcdefghijkl';

describe('subsonicAuthParams', () => {
  it('sends a password as a salted token', () => {
    const params = subsonicAuthParams('listener', 'secret');
    const salt = params.get('s');
    expect(salt).toBeTruthy();
    expect(params.get('t')).toBe(createHash('md5').update(`secret${salt}`).digest('hex'));
    expect(params.has('p')).toBe(false);
  });

  it('sends an API key as the password, with no token', () => {
    const params = subsonicAuthParams('listener', KEY);
    expect(params.get('p')).toBe(KEY);
    expect(params.has('t')).toBe(false);
    expect(params.has('s')).toBe(false);
  });

  it('takes only the key prefix as the mark of a key', () => {
    expect(subsonicAuthParams('listener', `my-${KEY}`).has('p')).toBe(false);
  });

  it.each(['secret', KEY])('names the user, version, client and format with %s', (secret) => {
    const params = subsonicAuthParams('listener', secret);
    expect(params.get('u')).toBe('listener');
    expect(params.get('v')).toBe('1.16.1');
    expect(params.get('c')).toBe('navidrome-rewind');
    expect(params.get('f')).toBe('json');
  });
});

describe('redactSubsonicAuth', () => {
  const urlFor = (secret: string) => {
    const params = subsonicAuthParams('listener', secret);
    params.set('id', 'al-1');
    params.set('size', '150');
    return { params, url: `http://navidrome.test/rest/getCoverArt?${params}` };
  };

  it('hides an API key', () => {
    const redacted = redactSubsonicAuth(urlFor(KEY).url);
    expect(redacted).not.toContain(KEY);
    expect(redacted).toContain('p=***');
  });

  it('hides a token and its salt', () => {
    const { params, url } = urlFor('secret');
    const redacted = redactSubsonicAuth(url);
    expect(redacted).not.toContain(params.get('t'));
    expect(redacted).toContain('t=***');
    expect(redacted).toContain('s=***');
  });

  it('keeps the other params', () => {
    const redacted = redactSubsonicAuth(urlFor(KEY).url);
    expect(redacted).toContain('u=listener');
    expect(redacted).toContain('id=al-1');
    expect(redacted).toContain('size=150');
  });
});
