/**
 * How much a cover's mark shows, in whole steps of plays. The steps are the same on every
 * page, so two covers compare wherever they are.
 */

/** @typedef {'artists' | 'albums'} TileKind */

/** Plays in one ring of a record, and the rings that fit on it. */
const RINGS = {
  albums: { plays: 5, most: 14 },
  artists: { plays: 25, most: 10 },
};

/** The plays from which a cut opens onto one more sheet. The first two come together. */
const SHEETS = {
  albums: [5, 15, 40],
  artists: [25, 100, 250],
};

/** @param {number} plays @param {TileKind} kind */
export function ringCount(plays, kind) {
  const { plays: step, most } = RINGS[kind];
  return Math.min(Math.ceil(plays / step), most);
}

/** @param {number} plays @param {TileKind} kind */
export function sheetCount(plays, kind) {
  if (plays <= 0) return 0;
  return 2 + SHEETS[kind].filter((from) => plays >= from).length;
}
