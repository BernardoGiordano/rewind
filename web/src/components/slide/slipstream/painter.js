import { sliversOf } from '../../../models/listening-slivers.js';
import { paintOnce } from '../paint-once.js';
import { boxOf, boxOfNode } from '../scene.js';
import { drawSlivers, drawSmear, drawStack, isSliced, sinkInto } from './smear.js';
import { drawGrainy, standInFor } from './surface.js';

/** @import { DaySpan, StatType, TimelineDay } from '../../../models/types.js' */
/** @import { CoverImage } from '../cover-images.js' */
/** @import { Box, Scene } from '../scene.js' */
/** @import { Cover } from './pixels.js' */
/** @import { Trail } from './smear.js' */

/** A drawing with what it depends on. @typedef {{ key: unknown, draw: (context: CanvasRenderingContext2D) => void }} Artwork */

/** What every drawing on a card needs. @typedef {{ scene: Scene, detail: number, ground: string, tones: readonly string[] }} Studio */

/** The slides that cut a cover per day or per play. @type {ReadonlySet<StatType>} */
export const SLIVER_STATS = new Set(['summary', 'streak', 'late-night', 'recap']);

/**
 * Pixels of the covers that get cut. A thin sliver shows one column, so small ones do.
 * The library and the artist page use this size too, so Navidrome has many ready.
 */
const SLIVER_COVER = 100;

/** Pixels of the covers that fill a large part of a card. */
const LARGE_COVER = 600;
const MEDIUM_COVER = 300;
const FEW_SLIVERS = 12;

/** @type {Trail} */
const HERO_TRAIL = { fade: 1.3, keep: 0 };
/** @type {Trail} */
const BAR_TRAIL = { fade: 0.6, keep: 0.42 };
/** @type {Record<'portrait' | 'wide', Trail>} */
const ROW_TRAIL = { portrait: { fade: 1.2, keep: 0 }, wide: { fade: 1.1, keep: 0.25 } };

/**
 * The band of slivers behind a title, from the top edge of the card: how far it reaches
 * below the top of the title, and how much of it fades.
 */
const BANDS = /** @type {const} */ ({
  summary: {
    portrait: { reach: 78, fade: 210 },
    square: { reach: 64, fade: 186 },
    landscape: { reach: 48, fade: 174 },
  },
  streak: {
    portrait: { reach: 52, fade: 150 },
    square: { reach: 48, fade: 150 },
    landscape: { reach: 40, fade: 150 },
  },
  'late-night': {
    portrait: { reach: 62, fade: 157 },
    square: { reach: 46, fade: 100 },
    landscape: null,
  },
});

/** Moonlight on the covers of the night. */
const NIGHT_TINT = /** @type {const} */ ([0.52, 0.62, 1.08]);

/**
 * The picture below the text of a landscape list: late plays, or the cover of the top
 * entry. A longer text moves it down, towards `foot`.
 */
const LIST_PICTURE = { y: 300, width: 372, height: 300, gap: 20, foot: 640 };

/** The days of the year along the foot of the recap. */
const FOOT = /** @type {const} */ ({
  portrait: { x: 0, height: 60 },
  square: { x: 190, height: 26 },
  landscape: { x: 470, height: 26 },
});
const FOOT_TINT = /** @type {const} */ ([0.8, 0.8, 0.8]);

/** Copies of a cover per play, from the left edge of their row. */
const STACKS = /** @type {const} */ ({
  portrait: { x: -14, size: 76, step: 40 },
  square: { x: 0, size: 74, step: 15 },
  landscape: { x: 0, size: 88, step: 22 },
});
const LARGE_STACK = { x: -60, step: 44 };

/** Steps a stack has room for. More copies stand closer together. */
const STACK_STEPS = 3;
const MOST_COPIES = 12;

/**
 * Draws the Slipstream style: album covers smeared into long trails that fade into the
 * card, or cut into thin slivers, one per day or per play.
 *
 * It paints with the covers that have arrived, and again when more do.
 *
 * @param {Scene} scene
 */
export function paintSlipstream(scene) {
  const { card, slide, aspect, unit } = scene;
  const style = getComputedStyle(card);
  /** @type {Studio} */
  const studio = {
    scene,
    // Covers are photos, so the canvas follows the screen. Exports are twice its size.
    detail: Math.min(Math.max(Math.ceil(unit * 4) / 2, 2), 3),
    ground: style.getPropertyValue('--ground').trim(),
    tones: style.getPropertyValue('--tones').trim().split(/\s+/),
  };

  const art = card.querySelector('.slide-art');
  if (art instanceof HTMLCanvasElement) {
    const size = { width: card.clientWidth / unit, height: card.clientHeight / unit };
    const artworks = artworksOf(studio, size);
    paint(studio, art, size, [slide.type, aspect, artworks.map(({ key }) => key)], (context) => {
      context.fillStyle = studio.ground;
      context.fillRect(0, 0, size.width, size.height);
      for (const { draw } of artworks) draw(context);
    });
  }

  if (slide.layout === 'bars') paintBars(studio);
  if (slide.type === 'streak') paintStreaks(studio);
  if (slide.type === 'on-repeat') paintStacks(studio);
  else if (slide.layout === 'ranking' || slide.layout === 'list') paintRows(studio);
}

/**
 * What the card's own canvas shows.
 *
 * @param {Studio} studio
 * @param {{ width: number, height: number }} size
 * @returns {Artwork[]}
 */
function artworksOf(studio, size) {
  const { slide, aspect, card } = studio.scene;
  switch (slide.type) {
    case 'summary':
    case 'streak':
    case 'late-night':
      return present(sliverBand(studio, slide.type, size.width));
    case 'top-songs':
    case 'top-artists':
    case 'top-albums': {
      const box = boxOf(studio.scene, '.slide-covers');
      const cover = studio.scene.covers.within(card.querySelector('.slide-cover'));
      return present(box && slide.hero && smear(studio, cover, slide.hero.coverId, box));
    }
    case 'on-repeat':
    case 'song-of-month':
      return aspect === 'landscape' ? present(listPicture(studio)) : [];
    case 'recap':
      return present(recapPhoto(studio), yearAlongFoot(studio, size));
    default:
      return [];
  }
}

/**
 * The slivers behind the title, or beside the list of a landscape card.
 *
 * @param {Studio} studio
 * @param {'summary' | 'streak' | 'late-night'} type
 * @param {number} width
 * @returns {Artwork | null}
 */
function sliverBand(studio, type, width) {
  const { scene, detail, ground } = studio;
  const title = boxOf(scene, '.slide-title');
  const band = BANDS[type][scene.aspect];
  const albums = albumsOf(scene)[0];
  if (!title || !albums) return null;

  const box = band ? { x: 0, y: 0, width, height: title.y + band.reach } : pictureBox(scene);
  const { covers, key } = sliverCovers(studio, albums, box);
  return {
    key: [Object.values(box).map(round), key],
    draw: (context) => {
      drawSlivers(context, covers, box, {
        detail,
        ground,
        smeared: type === 'summary',
        ...(type === 'late-night' && { tint: NIGHT_TINT }),
      });
      sinkInto(context, box, band?.fade ?? box.height * 0.6, ground);
    },
  };
}

/**
 * The albums of each row of slivers on the card: first those of its large one, then one
 * list for every other streak. Null until the timeline loads.
 *
 * @param {Scene} scene
 * @returns {string[][]}
 */
function albumsOf({ slide, timeline }) {
  if (!timeline) return [];
  /** @param {DaySpan | null} span */
  const during = (span) => (span ? daysWithin(timeline, span).map((day) => day.album_id) : []);
  switch (slide.type) {
    case 'late-night':
      return sliversOf([timeline.flatMap((day) => day.night_albums)]);
    case 'streak':
      return sliversOf([during(slide.span), ...slide.bars.map((bar) => during(bar.span))]);
    default:
      return sliversOf([timeline.map((day) => day.album_id)]);
  }
}

/** @param {readonly TimelineDay[]} timeline @param {DaySpan} span */
function daysWithin(timeline, { from, to }) {
  return timeline.filter(({ day }) => day >= from && day <= to);
}

/** @param {Scene} scene @returns {Box} */
function pictureBox(scene) {
  const { y, width, height, gap, foot } = LIST_PICTURE;
  const words = [boxOf(scene, '.slide-title'), boxOf(scene, '.slide-lead .slide-note')];
  const end = Math.max(...words.map((box) => (box ? box.y + box.height + gap : 0)));
  const top = Math.max(y, end);
  return { x: 0, y: top, width, height: Math.min(height, foot - top) };
}

/**
 * The cover at the left of a landscape list: the song repeated most in a day, or the
 * song of the most played month.
 *
 * @param {Studio} studio
 * @returns {Artwork | null}
 */
function listPicture(studio) {
  const { scene, detail, ground } = studio;
  const { rows, type } = scene.slide;
  const most = Math.max(...rows.map((row) => row.plays), 0);
  const top = rows.find((row) => row.plays === most);
  if (!top) return null;

  const image = scene.covers.get(top.coverId, LARGE_COVER);
  const box = pictureBox(scene);
  if (type !== 'on-repeat') return smear(studio, image, top.coverId, box);
  const cover = coverOr(image, top.coverId, studio);
  const { x, step } = LARGE_STACK;
  const stack = { x, y: box.y, size: box.height, ...copiesOf(most, step) };
  return {
    key: [most, round(box.y), round(box.height), stateOf(image, top.coverId)],
    draw: (context) => cover && drawStack(context, cover, stack, ground, detail),
  };
}

/**
 * The trail beside the #1 artist's photo. The page shows the photo itself, so it can be
 * dragged, and the trail follows its crop.
 *
 * @param {Studio} studio
 * @returns {Artwork | null}
 */
function recapPhoto(studio) {
  const { scene } = studio;
  const hero = scene.slide.hero;
  const photo = boxOf(scene, '.slide-photo');
  if (!hero || !photo) return null;

  const [x = 50, y = 50] = getComputedStyle(
    scene.card.querySelector('.slide-photo app-pan-cover > div') ?? scene.card,
  )
    .backgroundPosition.split(' ')
    .map(parseFloat);
  const image = scene.covers.get(hero.coverId, LARGE_COVER);
  const box = { x: 0, y: photo.y, width: photo.x + photo.width, height: photo.height };
  return smear(studio, image, hero.coverId, box, {
    length: photo.width,
    focus: { x: x / 100, y: y / 100 },
  });
}

/**
 * @param {Studio} studio
 * @param {{ width: number, height: number }} size
 * @returns {Artwork | null}
 */
function yearAlongFoot(studio, size) {
  const { detail, ground } = studio;
  const { x, height } = FOOT[studio.scene.aspect];
  const albums = albumsOf(studio.scene)[0];
  if (!albums) return null;
  const box = { x, y: size.height - height, width: size.width - x, height };
  const { covers, key } = sliverCovers(studio, albums, box);
  return {
    key: [Object.values(box).map(round), key],
    draw: (context) => drawSlivers(context, covers, box, { detail, ground, tint: FOOT_TINT }),
  };
}

/** Each bar as the smeared cover of its top album. @param {Studio} studio */
function paintBars(studio) {
  const { card, slide } = studio.scene;
  const upright = slide.type === 'listening-clock';
  card.querySelectorAll('.slide-bars > .bar').forEach((row, i) => {
    const id = slide.bars[i]?.coverId ?? '';
    const cover = studio.scene.covers.within(row.querySelector('.bar-cover'));
    paintSmear(studio, row.querySelector('.bar-art'), cover, id, BAR_TRAIL, upright);
  });
}

/** The smeared cover at the left edge of each row. @param {Studio} studio */
function paintRows(studio) {
  const { card, slide, aspect } = studio.scene;
  const trail = ROW_TRAIL[aspect === 'portrait' ? 'portrait' : 'wide'];
  card.querySelectorAll('.slide-rows > li').forEach((row, i) => {
    const id = slide.rows[i]?.coverId ?? '';
    const cover = studio.scene.covers.within(row.querySelector('.row-cover'));
    paintSmear(studio, row.querySelector('.row-art'), cover, id, trail);
  });
}

/** The other streaks, each with the days it ran. @param {Studio} studio */
function paintStreaks(studio) {
  const { scene, detail, ground, tones } = studio;
  const { card, slide } = scene;
  const [, ...others] = albumsOf(scene);
  card.querySelectorAll('.slide-bars > .bar').forEach((row, i) => {
    const canvas = row.querySelector('.bar-art');
    const box = boxOfNode(studio.scene, canvas);
    const albums = others[i];
    if (!(canvas instanceof HTMLCanvasElement) || !box || !albums) return;
    // A streak whose albums are past the covers of this card shows the slide's colours.
    const { covers, key } =
      albums.length > 0
        ? sliverCovers(studio, albums, box)
        : { covers: [standInFor(slide.bars[i]?.key ?? '', tones, ground)], key: 'tones' };
    paint(studio, canvas, box, [key], (context) =>
      drawSlivers(context, covers, atOrigin(box), { detail, ground }),
    );
  });
}

/** One copy of the cover per play in each row. @param {Studio} studio */
function paintStacks(studio) {
  const { scene, ground, detail } = studio;
  const { x, size, step } = STACKS[scene.aspect];
  scene.card.querySelectorAll('.slide-rows > li').forEach((row, i) => {
    const canvas = row.querySelector('.row-art');
    const box = boxOfNode(scene, canvas);
    const entry = scene.slide.rows[i];
    if (!(canvas instanceof HTMLCanvasElement) || !box || !entry) return;
    const image = scene.covers.within(row.querySelector('.row-cover'));
    const cover = coverOr(image, entry.coverId, studio);
    const key = [entry.plays, stateOf(image, entry.coverId)];
    paint(studio, canvas, box, key, (context) => {
      if (!cover) return;
      const stack = { x, y: 0, size, ...copiesOf(entry.plays, step) };
      drawStack(context, cover, stack, ground, detail);
    });
  });
}

/**
 * How many copies stand for a number of plays, and how far apart.
 *
 * @param {number} plays
 * @param {number} step
 */
function copiesOf(plays, step) {
  const copies = Math.min(plays, MOST_COPIES);
  return { copies, step: copies - 1 > STACK_STEPS ? (step * STACK_STEPS) / (copies - 1) : step };
}

/**
 * A smeared cover on the card's own canvas.
 *
 * @param {Studio} studio
 * @param {CoverImage} image
 * @param {string} id
 * @param {Box} box
 * @param {{ length?: number, focus?: { x: number, y: number } }} [crop]
 * @returns {Artwork}
 */
function smear(studio, image, id, box, crop = {}) {
  const cover = coverOr(image, id, studio);
  return {
    key: [Object.values(box).map(round), Object.values(crop), stateOf(image, id)],
    draw: (context) =>
      cover &&
      drawSmear(context, cover, box, { trail: HERO_TRAIL, detail: studio.detail, ...crop }),
  };
}

/**
 * A smeared cover that fills a small canvas.
 *
 * @param {Studio} studio
 * @param {Element | null} canvas
 * @param {CoverImage} image
 * @param {string} id
 * @param {Trail} trail
 * @param {boolean} [upright]
 */
function paintSmear(studio, canvas, image, id, trail, upright = false) {
  const box = boxOfNode(studio.scene, canvas);
  if (!(canvas instanceof HTMLCanvasElement) || !box || box.height === 0) return;
  const cover = coverOr(image, id, studio);
  paint(studio, canvas, box, [trail, stateOf(image, id)], (context) => {
    if (!cover) return;
    drawSmear(context, cover, atOrigin(box), { trail, detail: studio.detail, upright });
  });
}

/**
 * @param {Studio} studio
 * @param {HTMLCanvasElement} canvas
 * @param {{ width: number, height: number }} size
 * @param {unknown} drawing What the picture depends on besides its size and colours.
 * @param {(context: CanvasRenderingContext2D) => void} draw
 */
function paint({ detail, ground, tones }, canvas, { width, height }, drawing, draw) {
  const size = [round(width), round(height)];
  const key = JSON.stringify(['slipstream', detail, size, ground, tones, drawing]);
  paintOnce(canvas, key, () => drawGrainy(canvas, { width, height }, detail, draw));
}

/**
 * @param {Studio} studio
 * @param {readonly string[]} albums
 * @param {Box} box Where their slivers go.
 */
function sliverCovers(studio, albums, box) {
  const large = albums.length > FEW_SLIVERS ? MEDIUM_COVER : LARGE_COVER;
  const size = isSliced(box, albums.length) && box.height > SLIVER_COVER ? large : SLIVER_COVER;
  const images = albums.map((id) => studio.scene.covers.get(id, size));
  return {
    covers: images.map((image, i) => coverOr(image, albums[i] ?? '', studio)),
    key: images.map((image, i) => stateOf(image, albums[i] ?? '')),
  };
}

/**
 * The cover to draw, or undefined while it loads.
 *
 * @param {CoverImage} image
 * @param {string} id
 * @param {Studio} studio
 * @returns {Cover | undefined}
 */
function coverOr(image, id, { tones, ground }) {
  return image === null ? standInFor(id, tones, ground) : image;
}

/** A cover's part in a key, which changes as it arrives. @param {CoverImage} image @param {string} id */
function stateOf(image, id) {
  if (image === undefined) return 0;
  return image === null ? `!${id}` : id;
}

/** @param {{ width: number, height: number }} size @returns {Box} */
function atOrigin({ width, height }) {
  return { x: 0, y: 0, width, height };
}

/** @param {readonly (Artwork | null)[]} artworks */
function present(...artworks) {
  return artworks.filter((artwork) => artwork !== null);
}

/** @param {number} value */
function round(value) {
  return Math.round(value * 10) / 10;
}
