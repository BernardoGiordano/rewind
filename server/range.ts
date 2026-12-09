/**
 * Scrobble times from `startTs` up to, not including, `endTs`, in epoch seconds. Null
 * means all time.
 *
 * Bounds fall on local midnight in the server's timezone (`TZ`), as the queries'
 * 'localtime' buckets do, so a range covers exactly the days it names.
 */
export type Range = { startTs: number; endTs: number } | null;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function resolveRange(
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

function yearBounds(year: number): { startTs: number; endTs: number } {
  return { startTs: localMidnight(year, 0, 1), endTs: localMidnight(year + 1, 0, 1) };
}

function customBounds(from: string, to: string): { startTs: number; endTs: number } {
  const [fromYear, fromMonth, fromDay] = parseDay(from);
  const [toYear, toMonth, toDay] = parseDay(to);
  const startTs = localMidnight(fromYear, fromMonth, fromDay);
  const endTs = localMidnight(toYear, toMonth, toDay + 1);
  if (!Number.isFinite(startTs) || !Number.isFinite(endTs) || endTs <= startTs) {
    throw new Error('Invalid date range');
  }
  return { startTs, endTs };
}

/** The year, month index and day of a YYYY-MM-DD date that exists on the calendar. */
function parseDay(value: string): [number, number, number] {
  const match = ISO_DATE_RE.exec(value);
  if (!match) throw new Error('Invalid date format; expected YYYY-MM-DD');
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (date.getMonth() !== month || date.getDate() !== day) {
    throw new Error(`Invalid date: ${value}`);
  }
  return [year, month, day];
}

/** A day past the end of its month rolls into the next one. */
function localMidnight(year: number, month: number, day: number): number {
  return Math.floor(new Date(year, month, day).getTime() / 1000);
}
