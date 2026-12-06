import { afterAll, beforeAll } from 'vitest';

/**
 * Runs the file's tests as if the server ran with `TZ` set to `zone`. Node passes a
 * change to `TZ` on to SQLite, so the queries' 'localtime' buckets follow it too.
 */
export function useTimezone(zone: string): void {
  const system = process.env['TZ'];
  beforeAll(() => {
    process.env['TZ'] = zone;
  });
  afterAll(() => {
    if (system === undefined) delete process.env['TZ'];
    else process.env['TZ'] = system;
  });
}
