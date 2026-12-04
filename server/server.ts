import type { Database } from 'better-sqlite3';
import BetterSqlite3 from 'better-sqlite3';
import express from 'express';
import { libraryRouter } from './library.ts';
import { soundtrackFor } from './soundtrack.ts';
import { parseSort, rankBy, type Sort } from './sort.ts';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
} from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

const app = express();

function resolveDbPath(): string {
  const localPath = join(process.cwd(), 'navidrome.db');
  if (existsSync(localPath)) return localPath;
  return process.env['DB_PATH'] ?? '/data/navidrome.db';
}

let db: Database | null = null;

function getDb(): Database {
  if (!db || !db.open) {
    db = new BetterSqlite3(resolveDbPath(), { readonly: true });
  }
  return db;
}

process.on('exit', () => db?.close());
process.on('SIGINT', () => {
  db?.close();
  process.exit(0);
});
process.on('SIGTERM', () => {
  db?.close();
  process.exit(0);
});

function queryAll<T>(db: Database, sql: string, params: (string | number | null)[] = []): T[] {
  return db.prepare(sql).all(...params) as T[];
}

function queryOne<T>(db: Database, sql: string, params: (string | number | null)[] = []): T | null {
  return (db.prepare(sql).get(...params) as T) ?? null;
}

function yearBounds(year: number): { startTs: number; endTs: number } {
  const startTs = Math.floor(new Date(`${year}-01-01T00:00:00Z`).getTime() / 1000);
  const endTs = Math.floor(new Date(`${year + 1}-01-01T00:00:00Z`).getTime() / 1000);
  return { startTs, endTs };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function customBounds(from: string, to: string): { startTs: number; endTs: number } {
  if (!ISO_DATE_RE.test(from) || !ISO_DATE_RE.test(to)) {
    throw new Error('Invalid date format; expected YYYY-MM-DD');
  }
  const startTs = Math.floor(new Date(`${from}T00:00:00Z`).getTime() / 1000);
  const toDate = new Date(`${to}T00:00:00Z`);
  toDate.setUTCDate(toDate.getUTCDate() + 1);
  const endTs = Math.floor(toDate.getTime() / 1000);
  if (!Number.isFinite(startTs) || !Number.isFinite(endTs) || endTs <= startTs) {
    throw new Error('Invalid date range');
  }
  return { startTs, endTs };
}

type Range = { startTs: number; endTs: number } | null;

function resolveRange(
  yearParam: string | undefined,
  fromParam: string | undefined,
  toParam: string | undefined,
): Range {
  if (fromParam && toParam) return customBounds(fromParam, toParam);
  if (yearParam) {
    const y = parseInt(yearParam, 10);
    if (!Number.isFinite(y)) throw new Error('Invalid year');
    return yearBounds(y);
  }
  return null;
}

// --- Auth context resolution (env transparent mode or session cookie) ---

type AuthContext = {
  uid: string;
  username: string;
  password: string;
  mode: 'env' | 'session';
};

function resolveUserId(db: Database, username: string): string | null {
  const row = queryOne<{ id: string }>(db, `SELECT id FROM user WHERE user_name = ?`, [username]);
  return row?.id ?? null;
}

function resolveAuth(req: express.Request): AuthContext | null {
  const db = getDb();
  const envUser = process.env['NAVIDROME_USER'];
  const envKey = process.env['NAVIDROME_API_KEY'];
  if (envUser && envKey) {
    const uid = resolveUserId(db, envUser);
    if (uid) {
      return { uid, username: envUser, password: envKey, mode: 'env' };
    }
  }
  const session = readSession(req);
  if (session) {
    return { ...session, mode: 'session' };
  }
  return null;
}

function envAuthAvailable(): boolean {
  const envUser = process.env['NAVIDROME_USER'];
  const envKey = process.env['NAVIDROME_API_KEY'];
  if (!envUser || !envKey) return false;
  try {
    return resolveUserId(getDb(), envUser) !== null;
  } catch {
    return false;
  }
}

function requireAuth(
  req: express.Request,
  res: express.Response,
): AuthContext | null {
  const auth = resolveAuth(req);
  if (!auth) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }
  return auth;
}

// --- Session cookie (AES-256-GCM) ---

const SESSION_COOKIE = 'rewind_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 365; // 1 year

let cachedSessionKey: Buffer | null = null;

function getSessionKey(): Buffer {
  if (cachedSessionKey) return cachedSessionKey;
  let secret = process.env['SESSION_SECRET'];
  if (!secret) {
    const secretFile = join(process.cwd(), '.rewind-session-secret');
    if (existsSync(secretFile)) {
      secret = readFileSync(secretFile, 'utf8').trim();
    } else {
      secret = randomBytes(32).toString('hex');
      try {
        writeFileSync(secretFile, secret, { mode: 0o600 });
        console.log('[auth] Generated new session secret at', secretFile);
      } catch (err) {
        console.warn(
          '[auth] Could not persist session secret — sessions will not survive restart:',
          err instanceof Error ? err.message : err,
        );
      }
    }
  }
  cachedSessionKey = scryptSync(secret, 'rewind-session-v1', 32);
  return cachedSessionKey;
}

type SessionPayload = {
  uid: string;
  username: string;
  password: string;
  exp: number;
};

function encryptSession(payload: SessionPayload): string {
  const key = getSessionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString('base64url');
}

function decryptSession(token: string): SessionPayload | null {
  try {
    const buf = Buffer.from(token, 'base64url');
    if (buf.length < 28) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const key = getSessionKey();
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(plain.toString('utf8')) as SessionPayload;
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    if (!k) continue;
    const v = part.slice(eq + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function readSession(
  req: express.Request,
): { uid: string; username: string; password: string } | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const data = decryptSession(token);
  if (!data) return null;
  if (typeof data.exp !== 'number' || data.exp < Math.floor(Date.now() / 1000)) return null;
  return { uid: data.uid, username: data.username, password: data.password };
}

function isSecureRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const xfp = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(xfp) ? xfp[0] : xfp;
  return typeof proto === 'string' && proto.split(',')[0].trim() === 'https';
}

function writeSessionCookie(
  req: express.Request,
  res: express.Response,
  payload: { uid: string; username: string; password: string },
): void {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const token = encryptSession({ ...payload, exp });
  const secure = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=${SESSION_TTL_SECONDS}`,
  );
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=0`,
  );
}

// --- Navidrome Subsonic API config ---

function getNavidromeUrl(): string | null {
  return process.env['NAVIDROME_URL'] ?? null;
}

function getNavidromeUser(): string | null {
  return process.env['NAVIDROME_USER'] ?? null;
}

function getNavidromeApiKey(): string | null {
  return process.env['NAVIDROME_API_KEY'] ?? null;
}

/** Validate credentials against Navidrome via Subsonic ping endpoint. */
function pingSubsonic(baseUrl: string, user: string, password: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const params = buildSubsonicAuthParams(user, password);
      const cleanBase = baseUrl.replace(/\/$/, '');
      const url = `${cleanBase}/rest/ping.view?${params.toString()}`;
      const requester = url.startsWith('https') ? httpsRequest : httpRequest;
      const proxyReq = requester(url, (proxyRes) => {
        const chunks: Buffer[] = [];
        proxyRes.on('data', (c: Buffer) => chunks.push(c));
        proxyRes.on('end', () => {
          if (!proxyRes.statusCode || proxyRes.statusCode >= 400) {
            resolve(false);
            return;
          }
          try {
            const body = Buffer.concat(chunks).toString('utf8');
            const json = JSON.parse(body);
            const status = json?.['subsonic-response']?.status;
            resolve(status === 'ok');
          } catch {
            resolve(false);
          }
        });
      });
      proxyReq.on('error', () => resolve(false));
      proxyReq.end();
    } catch {
      resolve(false);
    }
  });
}

/** Build Subsonic auth params using token-based auth (salt + md5). */
function buildSubsonicAuthParams(user: string, apiKey: string): URLSearchParams {
  const salt = Math.random().toString(36).substring(2, 10);
  const token = createHash('md5')
    .update(apiKey + salt)
    .digest('hex');
  const params = new URLSearchParams({
    u: user,
    t: token,
    s: salt,
    v: '1.16.1',
    c: 'navidrome-rewind',
    f: 'json',
  });
  return params;
}

function isCoverArtAvailable(): boolean {
  return !!getNavidromeUrl();
}

app.use('/api/library', libraryRouter({ getDb, requireAuth, getUrl: getNavidromeUrl, authParams: buildSubsonicAuthParams }));

// --- /api/config ---

function noCache(res: express.Response): void {
  res.setHeader('Cache-Control', 'no-store');
}

app.get('/api/config', (_req, res) => {
  noCache(res);
  res.json({ coverArtAvailable: isCoverArtAvailable(), musicAvailable: !!getNavidromeUrl() });
});

// --- /api/auth/* ---

const jsonParser = express.json({ limit: '16kb' });

app.get('/api/auth/me', (req, res) => {
  noCache(res);
  const auth = resolveAuth(req);
  if (!auth) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ username: auth.username, mode: auth.mode });
});

app.post('/api/auth/login', jsonParser, async (req, res) => {
  noCache(res);
  if (envAuthAvailable()) {
    res.status(409).json({
      error: 'login_disabled',
      message: 'Server is configured for env-based auth; login is disabled',
    });
    return;
  }
  const body = (req.body ?? {}) as { username?: unknown; password?: unknown };
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password) {
    res.status(400).json({ error: 'credentials_required', message: 'Username and password are required' });
    return;
  }
  const baseUrl = getNavidromeUrl();
  if (!baseUrl) {
    res.status(503).json({
      error: 'navidrome_not_configured',
      message: 'NAVIDROME_URL is not configured on the server',
    });
    return;
  }
  const ok = await pingSubsonic(baseUrl, username, password);
  if (!ok) {
    res.status(401).json({ error: 'invalid_credentials', message: 'Invalid username or password' });
    return;
  }
  const db = getDb();
  const uid = resolveUserId(db, username);
  if (!uid) {
    res.status(404).json({
      error: 'user_not_found',
      message: `No Navidrome user found with user_name='${username}'`,
    });
    return;
  }
  writeSessionCookie(req, res, { uid, username, password });
  res.json({ username, mode: 'session' });
});

app.post('/api/auth/logout', (req, res) => {
  noCache(res);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// --- /api/cover/:id — proxy to Navidrome getCoverArt ---

app.get('/api/cover/:id', (req, res) => {
  const baseUrl = getNavidromeUrl();
  if (!baseUrl) {
    res.status(503).json({ error: 'NAVIDROME_URL not configured' });
    return;
  }

  const auth = requireAuth(req, res);
  if (!auth) return;

  const coverId = req.params['id'];
  const size = (req.query['size'] as string) ?? '150';
  const authParams = buildSubsonicAuthParams(auth.username, auth.password);
  authParams.set('id', coverId);
  authParams.set('size', size);

  const cleanBase = baseUrl.replace(/\/$/, '');
  const coverUrl = `${cleanBase}/rest/getCoverArt?${authParams.toString()}`;

  console.log(
    '[cover] Fetching:',
    coverUrl.replace(/&t=[^&]+/, '&t=***').replace(/&s=[^&]+/, '&s=***'),
  );

  const requester = coverUrl.startsWith('https') ? httpsRequest : httpRequest;
  const proxyReq = requester(coverUrl, (proxyRes) => {
    console.log(
      '[cover] Response status:',
      proxyRes.statusCode,
      'content-type:',
      proxyRes.headers['content-type'],
    );
    const contentType = proxyRes.headers['content-type'] ?? 'image/jpeg';
    if (proxyRes.statusCode && proxyRes.statusCode >= 400) {
      const chunks: Buffer[] = [];
      proxyRes.on('data', (chunk: Buffer) => chunks.push(chunk));
      proxyRes.on('end', () => {
        console.error('[cover] Upstream error body:', Buffer.concat(chunks).toString());
      });
      res.status(502).json({ error: `Upstream returned ${proxyRes.statusCode}` });
      return;
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    proxyRes.pipe(res);
  });
  proxyReq.on('error', (err) => {
    console.error('[cover] Proxy request error:', err.message);
    res.status(502).json({ error: 'Failed to fetch cover art' });
  });
  proxyReq.end();
});

// --- /api/soundtrack — one song per stat slide ---

app.get('/api/soundtrack', (req, res) => {
  try {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const range = resolveRange(
      req.query['year'] as string | undefined,
      req.query['from'] as string | undefined,
      req.query['to'] as string | undefined,
    );
    const sort = parseSort(req.query['sort']);
    noCache(res);
    res.json(soundtrackFor(getDb(), auth.uid, range, sort));
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- /api/stream/:id — proxy to Navidrome stream ---

const STREAM_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified'];

app.get('/api/stream/:id', (req, res) => {
  const baseUrl = getNavidromeUrl();
  if (!baseUrl) {
    res.status(503).json({ error: 'NAVIDROME_URL not configured' });
    return;
  }

  const auth = requireAuth(req, res);
  if (!auth) return;

  const params = buildSubsonicAuthParams(auth.username, auth.password);
  params.set('id', req.params['id']);

  // The original file streams with Range support, so the browser seeks by itself.
  // A browser that cannot decode it asks for MP3, which Navidrome transcodes from an offset.
  if (req.query['format'] === 'mp3') {
    params.set('format', 'mp3');
    params.set('maxBitRate', '192');
    const offset = Number(req.query['offset']);
    if (Number.isInteger(offset) && offset > 0) params.set('timeOffset', String(offset));
  }

  const streamUrl = `${baseUrl.replace(/\/$/, '')}/rest/stream?${params.toString()}`;
  const headers: Record<string, string> = {};
  if (req.headers.range) headers['Range'] = req.headers.range;

  const requester = streamUrl.startsWith('https') ? httpsRequest : httpRequest;
  const proxyReq = requester(streamUrl, { headers }, (proxyRes) => {
    const status = proxyRes.statusCode ?? 502;
    const contentType = proxyRes.headers['content-type'] ?? '';

    // Subsonic reports a failure as a JSON body, often with status 200.
    if (status >= 400 || contentType.includes('json')) {
      proxyRes.resume();
      console.error('[stream] Upstream failed for', req.params['id'], 'status:', status);
      res.status(502).json({ error: 'Failed to stream song' });
      return;
    }

    res.status(status);
    for (const name of STREAM_HEADERS) {
      const value = proxyRes.headers[name];
      if (value !== undefined) res.setHeader(name, value);
    }
    proxyRes.pipe(res);
  });
  // The browser drops a request when it seeks or changes song.
  let dropped = false;
  res.on('close', () => {
    if (res.writableFinished) return;
    dropped = true;
    proxyReq.destroy();
  });

  proxyReq.on('error', (err) => {
    if (dropped) return;
    if (res.headersSent) {
      res.destroy();
      return;
    }
    console.error('[stream] Proxy request error:', err.message);
    res.status(502).json({ error: 'Failed to stream song' });
  });
  proxyReq.end();
});

// --- Available years ---
app.get('/api/years', (req, res) => {
  try {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const db = getDb();
    const rows = queryAll<{ year: string }>(
      db,
      `
      SELECT DISTINCT strftime('%Y', submission_time, 'unixepoch') AS year
      FROM scrobbles
      WHERE user_id = ?
      ORDER BY year DESC
    `,
      [auth.uid],
    );
    noCache(res);
    res.json(rows.map((r) => r.year));
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- Stats router ---
app.get('/api/stats/:type', (req, res) => {
  const statType = req.params['type'];
  const yearParam = req.query['year'] as string | undefined;
  const fromParam = req.query['from'] as string | undefined;
  const toParam = req.query['to'] as string | undefined;

  try {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const range = resolveRange(yearParam, fromParam, toParam);
    const sort = parseSort(req.query['sort']);
    const db = getDb();
    const uid = auth.uid;
    let result: unknown;

    switch (statType) {
      case 'summary':
        result = getSummary(db, uid, range);
        break;
      case 'top-songs':
        result = getTopSongs(db, uid, range, sort);
        break;
      case 'top-artists':
        result = getTopArtists(db, uid, range, sort);
        break;
      case 'top-albums':
        result = getTopAlbums(db, uid, range, sort);
        break;
      case 'top-genres':
        result = getTopGenres(db, uid, range, sort);
        break;
      case 'listening-clock':
        result = range ? getListeningClock(db, uid, range) : [];
        break;
      case 'monthly-trends':
        result = range ? getMonthlyTrends(db, uid, range) : [];
        break;
      case 'day-of-week':
        result = range ? getDayOfWeek(db, uid, range) : [];
        break;
      case 'streak':
        result = range ? getStreak(db, uid, range) : [];
        break;
      case 'late-night':
        result = range ? getLateNight(db, uid, range, sort) : [];
        break;
      case 'on-repeat':
        result = range ? getOnRepeat(db, uid, range) : [];
        break;
      case 'song-of-month':
        result = range ? getSongOfMonth(db, uid, range, sort) : [];
        break;
      case 'favorite-decades':
        result = getFavoriteDecades(db, uid, range, sort);
        break;
      case 'recap':
        result = getRecap(db, uid, range, sort);
        break;
      default:
        res.status(404).json({ error: `Unknown stat type: ${statType}` });
        return;
    }

    noCache(res);
    res.json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// --- Query functions ---

function getSummary(db: Database, uid: string, range: Range) {
  if (range) {
    return queryOne(
      db,
      `
      SELECT
        COUNT(*) AS total_plays,
        COUNT(DISTINCT mf.id) AS unique_songs,
        COUNT(DISTINCT mf.artist_id) AS unique_artists,
        COUNT(DISTINCT mf.album_id) AS unique_albums,
        ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes,
        ROUND(SUM(mf.duration) / 86400.0, 1) AS total_days
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
    `,
      [uid, range.startTs, range.endTs],
    );
  }
  return queryOne(
    db,
    `
    SELECT
      COUNT(*) AS total_plays,
      COUNT(DISTINCT mf.id) AS unique_songs,
      COUNT(DISTINCT mf.artist_id) AS unique_artists,
      COUNT(DISTINCT mf.album_id) AS unique_albums,
      ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes,
      ROUND(SUM(mf.duration) / 86400.0, 1) AS total_days
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ?
  `,
    [uid],
  );
}

function getTopSongs(db: Database, uid: string, range: Range, sort: Sort) {
  if (range) {
    return queryAll(
      db,
      `
      SELECT mf.id AS id, mf.title, mf.artist, mf.album, COUNT(*) AS plays,
        ROUND(mf.duration * COUNT(*) / 60.0, 1) AS total_minutes,
        mf.album_id, mf.artist_id
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
      GROUP BY mf.id ORDER BY ${rankBy(sort)}, mf.id LIMIT 100
    `,
      [uid, range.startTs, range.endTs],
    );
  }
  return queryAll(
    db,
    `
    SELECT mf.id AS id, mf.title, mf.artist, mf.album, COUNT(*) AS plays,
      ROUND(mf.duration * COUNT(*) / 60.0, 1) AS total_minutes,
      mf.album_id, mf.artist_id
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ?
    GROUP BY mf.id ORDER BY ${rankBy(sort)}, mf.id LIMIT 100
  `,
    [uid],
  );
}

function getTopArtists(db: Database, uid: string, range: Range, sort: Sort) {
  if (range) {
    return queryAll(
      db,
      `
      SELECT COALESCE(a.name, mf.artist) AS artist,
        COUNT(*) AS plays,
        COUNT(DISTINCT mf.id) AS unique_tracks,
        ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes,
        mf.artist_id
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      LEFT JOIN artist a ON a.id = mf.artist_id
      WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
      GROUP BY mf.artist_id ORDER BY ${rankBy(sort)}, mf.artist_id LIMIT 100
    `,
      [uid, range.startTs, range.endTs],
    );
  }
  return queryAll(
    db,
    `
    SELECT COALESCE(a.name, mf.artist) AS artist,
      COUNT(*) AS plays,
      COUNT(DISTINCT mf.id) AS unique_tracks,
      ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes,
      mf.artist_id
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    LEFT JOIN artist a ON a.id = mf.artist_id
    WHERE s.user_id = ?
    GROUP BY mf.artist_id ORDER BY ${rankBy(sort)}, mf.artist_id LIMIT 100
  `,
    [uid],
  );
}

function getTopAlbums(db: Database, uid: string, range: Range, sort: Sort) {
  if (range) {
    return queryAll(
      db,
      `
      SELECT mf.album, mf.album_artist, COUNT(*) AS plays,
        ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes,
        mf.album_id, mf.artist_id
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
      GROUP BY mf.album_id ORDER BY ${rankBy(sort)}, mf.album_id LIMIT 100
    `,
      [uid, range.startTs, range.endTs],
    );
  }
  return queryAll(
    db,
    `
    SELECT mf.album, mf.album_artist, COUNT(*) AS plays,
      ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes,
      mf.album_id, mf.artist_id
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ?
    GROUP BY mf.album_id ORDER BY ${rankBy(sort)}, mf.album_id LIMIT 100
  `,
    [uid],
  );
}

function getTopGenres(db: Database, uid: string, range: Range, sort: Sort) {
  if (range) {
    return queryAll(
      db,
      `
      WITH genre_songs AS (
        SELECT
          g.value->>'$.value' AS genre,
          mf.id AS song_id,
          mf.title AS song_title,
          mf.artist AS song_artist,
          mf.artist_id AS song_artist_id,
          mf.album_id AS song_album_id,
          COUNT(*) AS song_plays,
          SUM(mf.duration) AS song_duration,
          ROW_NUMBER() OVER (
            PARTITION BY g.value->>'$.value'
            ORDER BY COALESCE(mf.missing, 0) ASC, ${rankBy(sort)}, mf.id ASC
          ) AS rn
        FROM scrobbles s
        JOIN media_file mf ON s.media_file_id = mf.id,
          json_each(json_extract(mf.tags, '$.genre')) AS g
        WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
          AND g.value->>'$.value' IS NOT NULL AND TRIM(g.value->>'$.value') != ''
        GROUP BY 1, mf.id
      )
      SELECT
        genre,
        SUM(song_plays) AS plays,
        ROUND(SUM(song_duration) / 60.0, 1) AS total_minutes,
        MAX(CASE WHEN rn = 1 THEN song_id END) AS song_id,
        MAX(CASE WHEN rn = 1 THEN song_title END) AS song_title,
        MAX(CASE WHEN rn = 1 THEN song_artist END) AS song_artist,
        MAX(CASE WHEN rn = 1 THEN song_artist_id END) AS song_artist_id,
        MAX(CASE WHEN rn = 1 THEN song_album_id END) AS song_album_id
      FROM genre_songs
      GROUP BY genre
      ORDER BY ${rankBy(sort, 'SUM(song_plays)', 'SUM(song_duration)')}, genre
      LIMIT 100
    `,
      [uid, range.startTs, range.endTs],
    );
  }
  return queryAll(
    db,
    `
    WITH genre_songs AS (
      SELECT
        g.value->>'$.value' AS genre,
        mf.id AS song_id,
        mf.title AS song_title,
        mf.artist AS song_artist,
        mf.artist_id AS song_artist_id,
        mf.album_id AS song_album_id,
        COUNT(*) AS song_plays,
        SUM(mf.duration) AS song_duration,
        ROW_NUMBER() OVER (
          PARTITION BY g.value->>'$.value'
          ORDER BY COALESCE(mf.missing, 0) ASC, ${rankBy(sort)}, mf.id ASC
        ) AS rn
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id,
        json_each(json_extract(mf.tags, '$.genre')) AS g
      WHERE s.user_id = ?
        AND g.value->>'$.value' IS NOT NULL AND TRIM(g.value->>'$.value') != ''
      GROUP BY 1, mf.id
    )
    SELECT
      genre,
      SUM(song_plays) AS plays,
      ROUND(SUM(song_duration) / 60.0, 1) AS total_minutes,
      MAX(CASE WHEN rn = 1 THEN song_id END) AS song_id,
      MAX(CASE WHEN rn = 1 THEN song_title END) AS song_title,
      MAX(CASE WHEN rn = 1 THEN song_artist END) AS song_artist,
      MAX(CASE WHEN rn = 1 THEN song_artist_id END) AS song_artist_id,
      MAX(CASE WHEN rn = 1 THEN song_album_id END) AS song_album_id
    FROM genre_songs
    GROUP BY genre
    ORDER BY ${rankBy(sort, 'SUM(song_plays)', 'SUM(song_duration)')}, genre
    LIMIT 100
  `,
    [uid],
  );
}

function getListeningClock(db: Database, uid: string, range: NonNullable<Range>) {
  const { startTs, endTs } = range;
  return queryAll(
    db,
    `
    SELECT CAST(strftime('%H', s.submission_time, 'unixepoch') AS INTEGER) AS hour,
      COUNT(*) AS plays,
      ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
    GROUP BY hour ORDER BY hour
  `,
    [uid, startTs, endTs],
  );
}

function getMonthlyTrends(db: Database, uid: string, range: NonNullable<Range>) {
  const { startTs, endTs } = range;
  return queryAll(
    db,
    `
    SELECT strftime('%Y-%m', s.submission_time, 'unixepoch') AS month,
      COUNT(*) AS plays,
      COUNT(DISTINCT mf.id) AS unique_songs,
      COUNT(DISTINCT mf.artist_id) AS unique_artists,
      ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
    GROUP BY month ORDER BY month
  `,
    [uid, startTs, endTs],
  );
}

function getDayOfWeek(db: Database, uid: string, range: NonNullable<Range>) {
  const { startTs, endTs } = range;
  return queryAll(
    db,
    `
    SELECT
      CASE CAST(strftime('%w', s.submission_time, 'unixepoch') AS INTEGER)
        WHEN 0 THEN 'Sunday' WHEN 1 THEN 'Monday' WHEN 2 THEN 'Tuesday'
        WHEN 3 THEN 'Wednesday' WHEN 4 THEN 'Thursday' WHEN 5 THEN 'Friday'
        WHEN 6 THEN 'Saturday'
      END AS day,
      COUNT(*) AS plays,
      ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
    GROUP BY strftime('%w', s.submission_time, 'unixepoch')
    ORDER BY ((CAST(strftime('%w', s.submission_time, 'unixepoch') AS INTEGER) + 6) % 7) ASC
  `,
    [uid, startTs, endTs],
  );
}

function getStreak(db: Database, uid: string, range: NonNullable<Range>) {
  const { startTs, endTs } = range;
  return queryAll(
    db,
    `
    WITH daily_plays AS (
      SELECT DISTINCT date(s.submission_time, 'unixepoch') AS play_date
      FROM scrobbles s
      WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
    ),
    numbered AS (
      SELECT play_date,
        julianday(play_date) - ROW_NUMBER() OVER (ORDER BY play_date) AS streak_group
      FROM daily_plays
    )
    SELECT MIN(play_date) AS streak_start, MAX(play_date) AS streak_end,
      COUNT(*) AS streak_days
    FROM numbered GROUP BY streak_group ORDER BY streak_days DESC, streak_start DESC LIMIT 100
  `,
    [uid, startTs, endTs],
  );
}

function getLateNight(db: Database, uid: string, range: NonNullable<Range>, sort: Sort) {
  const { startTs, endTs } = range;
  return queryAll(
    db,
    `
    SELECT mf.id AS id, mf.title, mf.artist, COUNT(*) AS late_night_plays,
      ROUND(SUM(mf.duration) / 60.0, 1) AS late_night_minutes,
      mf.album_id, mf.artist_id
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
      AND CAST(strftime('%H', s.submission_time, 'unixepoch') AS INTEGER) BETWEEN 0 AND 4
    GROUP BY mf.id ORDER BY ${rankBy(sort)}, mf.id LIMIT 100
  `,
    [uid, startTs, endTs],
  );
}

function getOnRepeat(db: Database, uid: string, range: NonNullable<Range>) {
  const { startTs, endTs } = range;
  return queryAll(
    db,
    `
    SELECT date(s.submission_time, 'unixepoch') AS the_date,
      mf.id AS id, mf.title, mf.artist, mf.artist_id, mf.album_id, COUNT(*) AS plays_that_day
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
    GROUP BY the_date, mf.id HAVING COUNT(*) >= 3
    ORDER BY plays_that_day DESC, the_date DESC, mf.id LIMIT 100
  `,
    [uid, startTs, endTs],
  );
}

function getSongOfMonth(db: Database, uid: string, range: NonNullable<Range>, sort: Sort) {
  const { startTs, endTs } = range;
  return queryAll(
    db,
    `
    WITH monthly_counts AS (
      SELECT strftime('%Y-%m', s.submission_time, 'unixepoch') AS month,
        mf.id AS id, mf.title, mf.artist, COUNT(*) AS plays,
        ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes,
        mf.album_id, mf.artist_id,
        ROW_NUMBER() OVER (
          PARTITION BY strftime('%Y-%m', s.submission_time, 'unixepoch')
          ORDER BY ${rankBy(sort)}, mf.id
        ) AS rn
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
      GROUP BY month, mf.id
    )
    SELECT month, id, title, artist, plays, total_minutes, album_id, artist_id
    FROM monthly_counts WHERE rn = 1 ORDER BY month
  `,
    [uid, startTs, endTs],
  );
}

function getFavoriteDecades(db: Database, uid: string, range: Range, sort: Sort) {
  if (range) {
    return queryAll(
      db,
      `
      SELECT (mf.year / 10) * 10 AS decade, COUNT(*) AS total_plays,
        COUNT(DISTINCT mf.artist_id) AS unique_artists,
        ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
        AND mf.year > 0
      GROUP BY decade ORDER BY ${rankBy(sort)}, decade LIMIT 100
    `,
      [uid, range.startTs, range.endTs],
    );
  }
  return queryAll(
    db,
    `
    SELECT (mf.year / 10) * 10 AS decade, SUM(a.play_count) AS total_plays,
      COUNT(DISTINCT mf.artist_id) AS unique_artists,
      ROUND(SUM(mf.duration * a.play_count) / 60.0, 1) AS total_minutes
    FROM annotation a
    JOIN media_file mf ON a.item_id = mf.id
    WHERE a.item_type = 'media_file' AND a.user_id = ? AND a.play_count > 0 AND mf.year > 0
    GROUP BY decade ORDER BY ${rankBy(sort, 'SUM(a.play_count)', 'SUM(mf.duration * a.play_count)')}, decade LIMIT 100
  `,
    [uid],
  );
}

function getRecap(db: Database, uid: string, range: Range, sort: Sort) {
  const topArtists = getTopArtists(db, uid, range, sort) as Array<{
    artist: string;
    plays: number;
    unique_tracks: number;
    total_minutes: number;
    artist_id: string;
  }>;
  const topSongs = getTopSongs(db, uid, range, sort) as Array<{
    id: string;
    title: string;
    artist: string;
    album: string;
    plays: number;
    total_minutes: number;
    album_id: string;
    artist_id: string;
  }>;
  const summary = getSummary(db, uid, range) as { total_minutes: number };
  const topGenres = getTopGenres(db, uid, range, sort) as Array<{
    genre: string;
    plays: number;
    total_minutes: number;
  }>;

  return {
    top_artist: topArtists[0] ?? null,
    top_artists: topArtists,
    top_songs: topSongs,
    total_minutes: summary?.total_minutes ?? 0,
    top_genre: topGenres[0]?.genre ?? 'Unknown',
  };
}

// --- /api/artist/:id — combined artist detail payload ---
app.get('/api/artist/:id', (req, res) => {
  const artistId = req.params['id'];
  const yearParam = req.query['year'] as string | undefined;
  const fromParam = req.query['from'] as string | undefined;
  const toParam = req.query['to'] as string | undefined;

  try {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const range = resolveRange(yearParam, fromParam, toParam);
    const sort = parseSort(req.query['sort']);
    const db = getDb();
    const uid = auth.uid;

    const profile = getArtistProfile(db, uid, artistId, range, sort);
    if (!profile.artist) {
      res.status(404).json({ error: 'Artist not found' });
      return;
    }

    const result = {
      ...profile,
      heatmap: getArtistHeatmap(db, uid, artistId, range),
      top_tracks: getArtistTopTracks(db, uid, artistId, range, sort),
      top_albums: getArtistTopAlbums(db, uid, artistId, range, sort),
      listening_clock: getArtistClock(db, uid, artistId, range),
      day_of_week: getArtistDayOfWeek(db, uid, artistId, range),
      rank_trajectory: getArtistRankTrajectory(db, uid, artistId, range, sort),
      song_of_month: getArtistSongOfMonth(db, uid, artistId, range, sort),
      recent_scrobbles: getArtistRecentScrobbles(db, uid, artistId),
    };

    noCache(res);
    res.json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

function rangeClause(range: Range, alias = 's'): { sql: string; params: number[] } {
  if (!range) return { sql: '', params: [] };
  return {
    sql: ` AND ${alias}.submission_time >= ? AND ${alias}.submission_time < ?`,
    params: [range.startTs, range.endTs],
  };
}

function getArtistProfile(db: Database, uid: string, artistId: string, range: Range, sort: Sort) {
  const rc = rangeClause(range);
  const inRange = queryOne<{
    artist: string | null;
    plays: number;
    unique_tracks: number;
    total_minutes: number;
  }>(
    db,
    `
    SELECT COALESCE((SELECT a.name FROM artist a WHERE a.id = mf.artist_id), MAX(mf.artist)) AS artist,
      COUNT(*) AS plays,
      COUNT(DISTINCT mf.id) AS unique_tracks,
      ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND mf.artist_id = ?${rc.sql}
  `,
    [uid, artistId, ...rc.params],
  );

  const overall = queryOne<{ total_plays: number }>(
    db,
    `
    SELECT COUNT(*) AS total_plays
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ?${rc.sql}
  `,
    [uid, ...rc.params],
  );

  const rank = queryOne<{ rnk: number; total_artists: number }>(
    db,
    `
    WITH ranked AS (
      SELECT mf.artist_id,
        RANK() OVER (ORDER BY ${rankBy(sort)}, mf.artist_id) AS rnk
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ?${rc.sql}
      GROUP BY mf.artist_id
    )
    SELECT rnk,
      (SELECT COUNT(*) FROM ranked) AS total_artists
    FROM ranked WHERE artist_id = ?
  `,
    [uid, ...rc.params, artistId],
  );

  // Always-scoped (ignore range) — first/last scrobble across full history
  const lifetime = queryOne<{
    first_scrobble: number | null;
    last_scrobble: number | null;
    lifetime_plays: number;
    lifetime_unique_tracks: number;
  }>(
    db,
    `
    SELECT MIN(s.submission_time) AS first_scrobble,
      MAX(s.submission_time) AS last_scrobble,
      COUNT(*) AS lifetime_plays,
      COUNT(DISTINCT mf.id) AS lifetime_unique_tracks
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND mf.artist_id = ?
  `,
    [uid, artistId],
  );

  // Fallback name if not in range but exists in library
  let artistName = inRange?.artist ?? null;
  if (!artistName) {
    const anyRow = queryOne<{ artist: string }>(
      db,
      `
      SELECT COALESCE((SELECT a.name FROM artist a WHERE a.id = mf.artist_id), mf.artist) AS artist
      FROM media_file mf WHERE mf.artist_id = ? LIMIT 1
    `,
      [artistId],
    );
    artistName = anyRow?.artist ?? null;
  }

  // Library depth: tracks the user has ever played vs. total tracks by artist in library
  const libraryDepth = queryOne<{ played_tracks: number; library_tracks: number }>(
    db,
    `
    SELECT
      (SELECT COUNT(DISTINCT mf.id)
        FROM scrobbles s JOIN media_file mf ON s.media_file_id = mf.id
        WHERE s.user_id = ? AND mf.artist_id = ?) AS played_tracks,
      (SELECT COUNT(*) FROM media_file mf WHERE mf.artist_id = ?) AS library_tracks
  `,
    [uid, artistId, artistId],
  );

  const totalPlaysAll = overall?.total_plays ?? 0;
  const sharePct = totalPlaysAll > 0 && inRange ? (inRange.plays / totalPlaysAll) * 100 : 0;

  return {
    artist_id: artistId,
    artist: artistName,
    plays: inRange?.plays ?? 0,
    unique_tracks: inRange?.unique_tracks ?? 0,
    total_minutes: inRange?.total_minutes ?? 0,
    rank: rank?.rnk ?? null,
    total_artists: rank?.total_artists ?? null,
    share_pct: Math.round(sharePct * 100) / 100,
    first_scrobble: lifetime?.first_scrobble ?? null,
    last_scrobble: lifetime?.last_scrobble ?? null,
    lifetime_plays: lifetime?.lifetime_plays ?? 0,
    lifetime_unique_tracks: lifetime?.lifetime_unique_tracks ?? 0,
    played_tracks: libraryDepth?.played_tracks ?? 0,
    library_tracks: libraryDepth?.library_tracks ?? 0,
  };
}

function getArtistHeatmap(db: Database, uid: string, artistId: string, range: Range) {
  const rc = rangeClause(range);
  return queryAll(
    db,
    `
    SELECT date(s.submission_time, 'unixepoch') AS day, COUNT(*) AS plays
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND mf.artist_id = ?${rc.sql}
    GROUP BY day ORDER BY day
  `,
    [uid, artistId, ...rc.params],
  );
}

function getArtistTopTracks(db: Database, uid: string, artistId: string, range: Range, sort: Sort) {
  const rc = rangeClause(range);
  return queryAll(
    db,
    `
    SELECT mf.id, mf.title, mf.album, mf.album_id,
      COUNT(*) AS plays,
      ROUND(mf.duration * COUNT(*) / 60.0, 1) AS total_minutes
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND mf.artist_id = ?${rc.sql}
    GROUP BY mf.id ORDER BY ${rankBy(sort)}, mf.id LIMIT 100
  `,
    [uid, artistId, ...rc.params],
  );
}

function getArtistTopAlbums(db: Database, uid: string, artistId: string, range: Range, sort: Sort) {
  const rc = rangeClause(range);
  return queryAll(
    db,
    `
    SELECT mf.album, mf.album_id,
      COUNT(*) AS plays,
      COUNT(DISTINCT mf.id) AS unique_tracks,
      ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND mf.artist_id = ?${rc.sql}
    GROUP BY mf.album_id ORDER BY ${rankBy(sort)}, mf.album_id LIMIT 50
  `,
    [uid, artistId, ...rc.params],
  );
}

function getArtistClock(db: Database, uid: string, artistId: string, range: Range) {
  const rc = rangeClause(range);
  return queryAll(
    db,
    `
    SELECT CAST(strftime('%H', s.submission_time, 'unixepoch') AS INTEGER) AS hour,
      COUNT(*) AS plays
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND mf.artist_id = ?${rc.sql}
    GROUP BY hour ORDER BY hour
  `,
    [uid, artistId, ...rc.params],
  );
}

function getArtistDayOfWeek(db: Database, uid: string, artistId: string, range: Range) {
  const rc = rangeClause(range);
  return queryAll(
    db,
    `
    SELECT
      CASE CAST(strftime('%w', s.submission_time, 'unixepoch') AS INTEGER)
        WHEN 0 THEN 'Sunday' WHEN 1 THEN 'Monday' WHEN 2 THEN 'Tuesday'
        WHEN 3 THEN 'Wednesday' WHEN 4 THEN 'Thursday' WHEN 5 THEN 'Friday'
        WHEN 6 THEN 'Saturday'
      END AS day,
      COUNT(*) AS plays
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND mf.artist_id = ?${rc.sql}
    GROUP BY strftime('%w', s.submission_time, 'unixepoch')
    ORDER BY ((CAST(strftime('%w', s.submission_time, 'unixepoch') AS INTEGER) + 6) % 7) ASC
  `,
    [uid, artistId, ...rc.params],
  );
}

function getArtistRankTrajectory(db: Database, uid: string, artistId: string, range: Range, sort: Sort) {
  const rc = rangeClause(range);
  return queryAll(
    db,
    `
    WITH monthly AS (
      SELECT strftime('%Y-%m', s.submission_time, 'unixepoch') AS month,
        mf.artist_id, COUNT(*) AS plays, SUM(mf.duration) AS duration
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ?${rc.sql}
      GROUP BY month, mf.artist_id
    ),
    ranked AS (
      SELECT month, artist_id, plays,
        RANK() OVER (PARTITION BY month ORDER BY ${rankBy(sort, 'plays', 'duration')}, artist_id) AS rnk
      FROM monthly
    )
    SELECT month, plays, rnk FROM ranked WHERE artist_id = ? ORDER BY month
  `,
    [uid, ...rc.params, artistId],
  );
}

function getArtistSongOfMonth(db: Database, uid: string, artistId: string, range: Range, sort: Sort) {
  const rc = rangeClause(range);
  return queryAll(
    db,
    `
    WITH monthly_counts AS (
      SELECT strftime('%Y-%m', s.submission_time, 'unixepoch') AS month,
        mf.title, mf.album_id, COUNT(*) AS plays,
        ROUND(SUM(mf.duration) / 60.0, 1) AS total_minutes,
        ROW_NUMBER() OVER (
          PARTITION BY strftime('%Y-%m', s.submission_time, 'unixepoch')
          ORDER BY ${rankBy(sort)}, mf.id
        ) AS rn
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ? AND mf.artist_id = ?${rc.sql}
      GROUP BY month, mf.id
    )
    SELECT month, title, album_id, plays, total_minutes FROM monthly_counts WHERE rn = 1 ORDER BY month
  `,
    [uid, artistId, ...rc.params],
  );
}

function getArtistRecentScrobbles(db: Database, uid: string, artistId: string) {
  return queryAll(
    db,
    `
    SELECT mf.title, mf.album, mf.album_id, s.submission_time AS played_at
    FROM scrobbles s
    JOIN media_file mf ON s.media_file_id = mf.id
    WHERE s.user_id = ? AND mf.artist_id = ?
    ORDER BY s.submission_time DESC LIMIT 25
  `,
    [uid, artistId],
  );
}

// --- Static files ---

/**
 * The frontend build, `dist/web/public` beside `dist/server`. In development
 * `srl serve` sends the frontend and proxies `/api` here, so the directory is
 * absent and this process serves the API alone.
 */
const publicDir = join(import.meta.dirname, '../web/public');

/** Hash-named files never change. Every other file names the current release. */
function cacheControl(path: string): string {
  return /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache';
}

if (existsSync(join(publicDir, 'index.html'))) {
  // The build hashes the favicon under /assets/. Browsers still ask for /favicon.ico
  // on documents that name no icon, such as an API response opened directly.
  const favicon = readdirSync(join(publicDir, 'assets')).find((name) => /^favicon-.+\.ico$/.test(name));
  if (favicon) {
    app.get('/favicon.ico', (_req, res) => {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(join(publicDir, 'assets', favicon));
    });
  }

  app.use(
    express.static(publicDir, {
      index: false,
      redirect: false,
      setHeaders: (res, path) => res.setHeader('Cache-Control', cacheControl(path)),
    }),
  );

  // A page URL that names no file belongs to the client router. A missing asset
  // stays a 404, so a stale chunk fails loudly instead of loading HTML.
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api/') || extname(req.path) !== '') return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(publicDir, 'index.html'));
  });
}

// --- Start ---

const port = process.env['PORT'] || 4000;

console.log('--- Navidrome Rewind ---');
console.log('DB path:          ', resolveDbPath());
console.log('Navidrome URL:    ', getNavidromeUrl() ?? '(not set)');
const envUser = getNavidromeUser();
const envKey = getNavidromeApiKey();
if (envUser && envKey) {
  console.log('Auth mode:         transparent (NAVIDROME_USER + NAVIDROME_API_KEY)');
  console.log('Navidrome user:   ', envUser);
} else {
  console.log('Auth mode:         login (per-user via /login)');
}
console.log('Cover art:        ', isCoverArtAvailable() ? '✓ enabled' : '✗ disabled (set NAVIDROME_URL)');
console.log('------------------------');

app.listen(port, (error) => {
  if (error) throw error;
  console.log(`Node Express server listening on http://localhost:${port}`);
});
