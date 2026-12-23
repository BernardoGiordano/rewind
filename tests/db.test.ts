// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { navidromeDb } from '../server/db.ts';

let dir: string;
let path: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rewind-db-'));
  path = join(dir, 'navidrome.db');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

// Navidrome writes from its own process, because connections in one process share WAL state.
// It dies without closing, so its writes stay in the WAL.
const WRITE = `
const db = new (require('better-sqlite3'))(process.argv[1]);
db.pragma('journal_mode = WAL');
db.exec(process.argv[2]);
process.kill(process.pid, 'SIGKILL');`;

function navidrome(sql: string) {
  spawnSync(process.execPath, ['-e', WRITE, path, sql]);
}

it('keeps one connection while the files stay the same', () => {
  navidrome('CREATE TABLE scrobbles (submission_time INTEGER)');
  const getDb = navidromeDb(path);

  expect(getDb()).toBe(getDb());
});

it('reopens when Navidrome restarts with new WAL files', () => {
  navidrome('CREATE TABLE scrobbles (submission_time INTEGER); INSERT INTO scrobbles VALUES (1)');
  const getDb = navidromeDb(path);
  const plays = () => getDb().prepare('SELECT COUNT(*) AS n FROM scrobbles').get();
  expect(plays()).toEqual({ n: 1 });

  // Through a read-only container mount, Navidrome cannot see Rewind's connection.
  // It checkpoints and deletes the WAL files when it stops, and creates new ones when it starts.
  navidrome('PRAGMA wal_checkpoint(TRUNCATE)');
  rmSync(`${path}-wal`);
  rmSync(`${path}-shm`);
  navidrome('INSERT INTO scrobbles VALUES (2)');

  expect(plays()).toEqual({ n: 2 });
});
