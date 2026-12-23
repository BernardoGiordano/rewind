import type { Database } from 'better-sqlite3';
import BetterSqlite3 from 'better-sqlite3';
import { statSync } from 'node:fs';

/**
 * A read-only connection to Navidrome's database, reopened when its files are replaced.
 *
 * Navidrome deletes the WAL files when it stops and creates new ones when it starts. A
 * connection it cannot see, such as one through a read-only container mount, keeps reading
 * the deleted files and mixes their old pages with the new ones in the database.
 */
export function navidromeDb(path: string): () => Database {
  let db: Database | null = null;
  let opened = '';
  return () => {
    const files = fileIds(path);
    if (!db?.open || files !== opened) {
      db?.close();
      db = new BetterSqlite3(path, { readonly: true });
      opened = files;
    }
    return db;
  };
}

/** The device and inode of the database and its WAL, which change when a file is replaced. */
function fileIds(path: string): string {
  return [path, `${path}-wal`]
    .map((file) => {
      const stat = statSync(file, { throwIfNoEntry: false });
      return stat ? `${stat.dev}:${stat.ino}` : '';
    })
    .join(' ');
}
