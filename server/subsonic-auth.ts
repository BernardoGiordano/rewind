import { createHash } from 'node:crypto';

/** Every API key Navidrome generates starts with this. */
const API_KEY_PREFIX = 'nds_';

/**
 * Build the Subsonic auth params for a user and their password or Navidrome API key.
 *
 * Navidrome stores keys hashed, so it cannot check a token made from one. A key goes in the
 * password param, where Navidrome also checks that it belongs to the user. A password goes as
 * a salted token.
 */
export function subsonicAuthParams(user: string, secret: string): URLSearchParams {
  const params = new URLSearchParams({ u: user });
  if (secret.startsWith(API_KEY_PREFIX)) {
    params.set('p', secret);
  } else {
    const salt = Math.random().toString(36).substring(2, 10);
    params.set(
      't',
      createHash('md5')
        .update(secret + salt)
        .digest('hex'),
    );
    params.set('s', salt);
  }
  params.set('v', '1.16.1');
  params.set('c', 'navidrome-rewind');
  params.set('f', 'json');
  return params;
}

/** Mask the credentials in a Subsonic URL, so it can be logged. */
export function redactSubsonicAuth(url: string): string {
  return url.replace(/([?&][pts]=)[^&]*/g, '$1***');
}
