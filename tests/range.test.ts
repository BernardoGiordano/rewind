// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ALL_TIME,
  customRangeLabel,
  paramsMatch,
  rangeFromParams,
  rangeLabel,
  rangePresets,
  rangeShortLabel,
  rangeSlug,
  rangeSummaryTitle,
  rangeToParams,
  sameRange,
} from '../web/src/models/range.js';
import type { StatRange } from '../web/src/models/types.js';
import { bundleI18n } from './i18n.js';

const en = bundleI18n('en');
const it_ = bundleI18n('it');
const es = bundleI18n('es');
const fr = bundleI18n('fr');
const ptBR = bundleI18n('pt-BR');
const zhCN = bundleI18n('zh-CN');

const reader = (params: Record<string, string>) => ({
  get: (name: string) => params[name] ?? null,
});

const YEAR: StatRange = { kind: 'year', year: '2024' };
const CUSTOM: StatRange = { kind: 'custom', from: '2024-03-01', to: '2024-03-31' };

describe('sameRange', () => {
  it('matches identical ranges of every kind', () => {
    expect(sameRange(ALL_TIME, { kind: 'all-time' })).toBe(true);
    expect(sameRange(YEAR, { kind: 'year', year: '2024' })).toBe(true);
    expect(sameRange(CUSTOM, { kind: 'custom', from: '2024-03-01', to: '2024-03-31' })).toBe(true);
  });

  it('separates different kinds', () => {
    expect(sameRange(ALL_TIME, YEAR)).toBe(false);
    expect(sameRange(YEAR, CUSTOM)).toBe(false);
  });

  it('separates different values of the same kind', () => {
    expect(sameRange(YEAR, { kind: 'year', year: '2023' })).toBe(false);
    expect(sameRange(CUSTOM, { kind: 'custom', from: '2024-03-01', to: '2024-04-30' })).toBe(false);
  });
});

describe('rangeToParams', () => {
  it('nulls the params the kind does not use, so a merge clears them', () => {
    expect(rangeToParams(YEAR)).toEqual({ year: '2024', from: null, to: null, range: null });
    expect(rangeToParams(CUSTOM)).toEqual({
      year: null,
      from: '2024-03-01',
      to: '2024-03-31',
      range: null,
    });
    expect(rangeToParams(ALL_TIME)).toEqual({
      year: null,
      from: null,
      to: null,
      range: 'all-time',
    });
  });
});

describe('rangeFromParams', () => {
  it('reads each kind back', () => {
    expect(rangeFromParams(reader({ year: '2024' }))).toEqual(YEAR);
    expect(rangeFromParams(reader({ from: '2024-03-01', to: '2024-03-31' }))).toEqual(CUSTOM);
    expect(rangeFromParams(reader({ range: 'all-time' }))).toEqual(ALL_TIME);
  });

  it('prefers a custom range over a year', () => {
    const params = reader({ year: '2024', from: '2023-01-01', to: '2023-12-31' });
    expect(rangeFromParams(params)).toEqual({
      kind: 'custom',
      from: '2023-01-01',
      to: '2023-12-31',
    });
  });

  it('round-trips every kind', () => {
    for (const range of [ALL_TIME, YEAR, CUSTOM]) {
      const params = rangeToParams(range);
      const read = rangeFromParams({ get: (name) => params[name as keyof typeof params] });
      expect(read).toEqual(range);
    }
  });

  it('returns null when the URL carries no range', () => {
    expect(rangeFromParams(reader({}))).toBeNull();
    expect(rangeFromParams(reader({ stat: 'top-songs' }))).toBeNull();
  });

  it('rejects malformed values rather than passing them to the API', () => {
    expect(rangeFromParams(reader({ year: 'last' }))).toBeNull();
    expect(rangeFromParams(reader({ year: '24' }))).toBeNull();
    expect(rangeFromParams(reader({ from: '2024-03-01', to: 'tomorrow' }))).toBeNull();
    expect(rangeFromParams(reader({ range: 'forever' }))).toBeNull();
  });

  it('needs both ends of a custom range', () => {
    expect(rangeFromParams(reader({ from: '2024-03-01' }))).toBeNull();
    expect(rangeFromParams(reader({ to: '2024-03-31' }))).toBeNull();
  });
});

describe('paramsMatch', () => {
  it('accepts a URL already carrying the range', () => {
    expect(paramsMatch({ year: '2024', stat: 'summary' }, rangeToParams(YEAR))).toBe(true);
  });

  it('rejects a URL with a stale param of another kind', () => {
    expect(paramsMatch({ year: '2024', range: 'all-time' }, rangeToParams(YEAR))).toBe(false);
  });

  it('rejects a URL missing the range', () => {
    expect(paramsMatch({}, rangeToParams(YEAR))).toBe(false);
  });
});

describe('rangeLabel', () => {
  const today = new Date(2026, 8, 14);

  it('names all-time and a year', () => {
    expect(rangeLabel(ALL_TIME, en)).toBe('All Time');
    expect(rangeLabel(YEAR, en)).toBe('2024');
  });

  it('names a rolling week ending today or yesterday', () => {
    expect(customRangeLabel('2026-09-07', '2026-09-14', en, today)).toBe('Last Week');
    expect(customRangeLabel('2026-09-06', '2026-09-13', en, today)).toBe('Last Week');
  });

  it('names the previous calendar month', () => {
    expect(customRangeLabel('2026-08-01', '2026-08-31', en, today)).toBe('Last Month');
  });

  it('names a rolling 30 days ending today or yesterday as last month', () => {
    expect(customRangeLabel('2026-08-15', '2026-09-14', en, today)).toBe('Last Month');
    expect(customRangeLabel('2026-08-14', '2026-09-13', en, today)).toBe('Last Month');
  });

  it('names a full month, adding the year only when it is not this one', () => {
    expect(customRangeLabel('2026-03-01', '2026-03-31', en, today)).toBe('March');
    expect(customRangeLabel('2024-03-01', '2024-03-31', en, today)).toBe('March 2024');
  });

  it('falls back to dates, adding the year only when it is not this one', () => {
    expect(customRangeLabel('2026-03-02', '2026-03-20', en, today)).toBe('Mar 2 – Mar 20');
    expect(customRangeLabel('2024-03-02', '2024-03-20', en, today)).toBe('Mar 2 – Mar 20, 2024');
  });

  it('carries both years across a boundary', () => {
    expect(customRangeLabel('2024-12-20', '2025-01-10', en, today)).toBe(
      'Dec 20, 2024 – Jan 10, 2025',
    );
  });

  it('writes the same ranges in Italian', () => {
    expect(rangeLabel(ALL_TIME, it_)).toBe('Da sempre');
    expect(customRangeLabel('2026-09-07', '2026-09-14', it_, today)).toBe('Ultima settimana');
    expect(customRangeLabel('2024-03-01', '2024-03-31', it_, today)).toBe('Marzo 2024');
    expect(customRangeLabel('2024-03-02', '2024-03-20', it_, today)).toBe('2 mar – 20 mar 2024');
    expect(customRangeLabel('2024-12-20', '2025-01-10', it_, today)).toBe(
      '20 dic 2024 – 10 gen 2025',
    );
  });
  it('writes the same ranges in Spanish', () => {
    expect(rangeLabel(ALL_TIME, es)).toBe('Desde siempre');
    expect(customRangeLabel('2026-09-07', '2026-09-14', es, today)).toBe('Última semana');
    expect(customRangeLabel('2024-03-01', '2024-03-31', es, today)).toBe('Marzo de 2024');
    expect(customRangeLabel('2024-03-02', '2024-03-20', es, today)).toBe('2 mar – 20 mar 2024');
    expect(customRangeLabel('2024-12-20', '2025-01-10', es, today)).toBe(
      '20 dic 2024 – 10 ene 2025',
    );
  });
  it('writes the same ranges in French', () => {
    expect(rangeLabel(ALL_TIME, fr)).toBe('Depuis toujours');
    expect(customRangeLabel('2026-09-07', '2026-09-14', fr, today)).toBe('Semaine dernière');
    expect(customRangeLabel('2024-03-01', '2024-03-31', fr, today)).toBe('Mars 2024');
    expect(customRangeLabel('2024-03-02', '2024-03-20', fr, today)).toBe('2 mars – 20 mars 2024');
    expect(customRangeLabel('2024-12-20', '2025-01-10', fr, today)).toBe(
      '20 déc. 2024 – 10 janv. 2025',
    );
  });
  it('writes the same ranges in Brazilian Portuguese', () => {
    expect(rangeLabel(ALL_TIME, ptBR)).toBe('Desde sempre');
    expect(customRangeLabel('2026-09-07', '2026-09-14', ptBR, today)).toBe('Última semana');
    expect(customRangeLabel('2024-03-01', '2024-03-31', ptBR, today)).toBe('Março de 2024');
    expect(customRangeLabel('2024-03-02', '2024-03-20', ptBR, today)).toBe(
      '2 de mar. – 20 de mar. de 2024',
    );
    expect(customRangeLabel('2024-12-20', '2025-01-10', ptBR, today)).toBe(
      '20 de dez. de 2024 – 10 de jan. de 2025',
    );
  });
  it('writes the same ranges in Simplified Chinese', () => {
    expect(rangeLabel(ALL_TIME, zhCN)).toBe('全部时间');
    expect(customRangeLabel('2026-09-07', '2026-09-14', zhCN, today)).toBe('最近一周');
    expect(customRangeLabel('2024-03-01', '2024-03-31', zhCN, today)).toBe('2024年3月');
    expect(customRangeLabel('2024-03-02', '2024-03-20', zhCN, today)).toBe('2024年3月2日至3月20日');
    expect(customRangeLabel('2024-12-20', '2025-01-10', zhCN, today)).toBe(
      '2024年12月20日至2025年1月10日',
    );
  });
});

describe('rangeShortLabel', () => {
  it('fits the rail', () => {
    expect(rangeShortLabel(ALL_TIME, en)).toBe('All');
    expect(rangeShortLabel(YEAR, en)).toBe('2024');
    expect(rangeShortLabel(CUSTOM, en)).toBe('Custom');
  });
});

describe('rangeSlug', () => {
  it('names an exported file', () => {
    expect(rangeSlug(ALL_TIME)).toBe('all-time');
    expect(rangeSlug(YEAR)).toBe('2024');
    expect(rangeSlug(CUSTOM)).toBe('2024-03-01_2024-03-31');
  });
});

describe('rangePresets', () => {
  const today = new Date(2026, 2, 15);

  it('resolves each window against today', () => {
    const ranges = Object.fromEntries(rangePresets(today).map((p) => [en.t(p.labelKey), p.range]));
    expect(ranges['All time']).toEqual(ALL_TIME);
    expect(ranges['Last week']).toEqual({ kind: 'custom', from: '2026-03-08', to: '2026-03-15' });
    expect(ranges['Last 30 days']).toEqual({
      kind: 'custom',
      from: '2026-02-13',
      to: '2026-03-15',
    });
    expect(ranges['Last month']).toEqual({ kind: 'custom', from: '2026-02-01', to: '2026-02-28' });
  });

  it('labels each window the way the rest of the app names it', () => {
    const labels = rangePresets(today).map((p) => rangeLabel(p.range, en, today));
    expect(labels).toEqual(['All Time', 'Last Week', 'Last Month', 'Last Month']);
  });

  it('reaches back across a year boundary in January', () => {
    const january = new Date(2026, 0, 10);
    const lastMonth = rangePresets(january).find(
      (p) => p.labelKey === 'range.preset.lastMonth',
    )!.range;
    expect(lastMonth).toEqual({ kind: 'custom', from: '2025-12-01', to: '2025-12-31' });
  });
});

describe('rangeSummaryTitle', () => {
  const today = new Date(2026, 2, 15);
  const yesterday = new Date(2026, 2, 14);

  /** The range a quick pick resolves to on `day`. */
  const pick = (labelKey: string, day: Date) =>
    rangePresets(day).find((p) => p.labelKey === labelKey)!.range;

  it('names all time, a past year, this year and an unnamed span', () => {
    expect(rangeSummaryTitle(ALL_TIME, en, today)).toBe('Your All Time in Music');
    expect(rangeSummaryTitle(YEAR, en, today)).toBe('Your 2024 in Music');
    expect(rangeSummaryTitle({ kind: 'year', year: '2026' }, en, today)).toBe('Your Year in Music');
    expect(rangeSummaryTitle(CUSTOM, en, today)).toBe('This Period in Music');
  });

  it('names each quick pick, calling the last 30 days last month', () => {
    expect(rangeSummaryTitle(pick('range.preset.lastWeek', today), en, today)).toBe(
      'Your Last Week in Music',
    );
    expect(rangeSummaryTitle(pick('range.preset.last30Days', today), en, today)).toBe(
      'Your Last Month in Music',
    );
    expect(rangeSummaryTitle(pick('range.preset.lastMonth', today), en, today)).toBe(
      'Your Last Month in Music',
    );
  });

  it('keeps a rolling window named the day after it was picked', () => {
    expect(rangeSummaryTitle(pick('range.preset.lastWeek', yesterday), en, today)).toBe(
      'Your Last Week in Music',
    );
    expect(rangeSummaryTitle(pick('range.preset.last30Days', yesterday), en, today)).toBe(
      'Your Last Month in Music',
    );

    const acrossYears = pick('range.preset.lastWeek', new Date(2026, 0, 2));
    expect(rangeSummaryTitle(acrossYears, en, new Date(2026, 0, 3))).toBe(
      'Your Last Week in Music',
    );
  });

  it('drops the last month title once the month turns', () => {
    const february = pick('range.preset.lastMonth', new Date(2026, 2, 31));
    expect(rangeSummaryTitle(february, en, new Date(2026, 3, 1))).toBe('This Period in Music');
  });

  it('names the same windows rangeLabel names', () => {
    const titles: Record<string, string> = {
      'Last Week': 'Your Last Week in Music',
      'Last Month': 'Your Last Month in Music',
    };
    const april = new Date(2026, 3, 1);
    const ranges = [...rangePresets(april), ...rangePresets(new Date(2026, 2, 31))]
      .map((p) => p.range)
      .filter((range) => range.kind === 'custom');

    for (const range of ranges) {
      const label = rangeLabel(range, en, april);
      expect(rangeSummaryTitle(range, en, april), label).toBe(
        titles[label] ?? 'This Period in Music',
      );
    }
  });
});
