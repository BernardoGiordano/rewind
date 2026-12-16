/**
 * The pixels of a cover as red, green and blue from 0 to 1, row by row.
 *
 * @typedef {{ width: number, height: number, data: Float32Array }} Pixels
 */

/** A loaded cover, or a drawing that stands in for one. @typedef {HTMLImageElement | HTMLCanvasElement} Cover */

/** The part of a cover to use, in its own pixels. @typedef {{ x: number, y: number, width: number, height: number }} Crop */

/** @type {CanvasRenderingContext2D | null} */
let scratch = null;

/**
 * The largest part of a cover with the given proportions.
 *
 * @param {Cover} cover
 * @param {number} ratio Width over height.
 * @param {{ x: number, y: number }} [focus] Where the part sits in what is left over, from 0 to 1.
 * @returns {Crop}
 */
export function cropOf(cover, ratio, focus = { x: 0.5, y: 0.5 }) {
  const [fullWidth, fullHeight] = sizeOf(cover);
  const width = Math.min(fullWidth, fullHeight * ratio);
  const height = Math.min(fullHeight, fullWidth / ratio);
  return { x: (fullWidth - width) * focus.x, y: (fullHeight - height) * focus.y, width, height };
}

/**
 * Reads a part of a cover at the given size. `turned` lays it on its side, its bottom
 * edge to the left.
 *
 * @param {Cover} cover
 * @param {Crop} crop
 * @param {number} width
 * @param {number} height
 * @param {boolean} [turned]
 * @returns {Pixels}
 */
export function readPixels(cover, crop, width, height, turned = false) {
  scratch ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const data = new Float32Array(width * height * 3);
  if (!scratch) return { width, height, data };

  scratch.canvas.width = width;
  scratch.canvas.height = height;
  scratch.imageSmoothingQuality = 'high';
  if (turned) scratch.setTransform(0, 1, -1, 0, width, 0);
  const [across, down] = turned ? [height, width] : [width, height];
  scratch.drawImage(cover, crop.x, crop.y, crop.width, crop.height, 0, 0, across, down);

  const bytes = scratch.getImageData(0, 0, width, height).data;
  for (let i = 0, o = 0; o < data.length; i += 4, o += 3) {
    data[o] = byte(bytes, i) / 255;
    data[o + 1] = byte(bytes, i + 1) / 255;
    data[o + 2] = byte(bytes, i + 2) / 255;
  }
  return { width, height, data };
}

/**
 * Brighter and richer colours, so a dark cover still leaves a visible trail.
 *
 * @param {Pixels} pixels
 * @param {number} bright The level the brightest parts reach.
 * @param {number} richness
 * @returns {Pixels}
 */
export function vivid({ width, height, data }, bright, richness) {
  const gain = Math.min(bright / Math.max(highLevel(data), 0.08), 3.2);
  return { width, height, data: enrich(data, gain, richness) };
}

/**
 * @param {Float32Array} data
 * @param {number} gain
 * @param {number} richness
 */
export function enrich(data, gain, richness) {
  const result = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 3) {
    const gray = ((at(data, i) + at(data, i + 1) + at(data, i + 2)) / 3) * gain;
    for (let c = i; c < i + 3; c += 1) {
      result[c] = clamp(gray + (at(data, c) * gain - gray) * richness);
    }
  }
  return result;
}

/**
 * Averages each row over `reach` pixels around every pixel.
 *
 * @param {Pixels} pixels
 * @param {number} reach
 * @returns {Pixels}
 */
export function blurRows({ width, height, data }, reach) {
  const half = Math.floor(reach / 2);
  if (half < 1) return { width, height, data };

  const result = new Float32Array(data.length);
  const size = half * 2 + 1;
  for (let y = 0; y < height; y += 1) {
    for (let c = 0; c < 3; c += 1) {
      const start = y * width * 3 + c;
      /** @param {number} x */
      const value = (x) => at(data, start + Math.min(Math.max(x, 0), width - 1) * 3);
      let sum = 0;
      for (let x = -half; x <= half; x += 1) sum += value(x);
      for (let x = 0; x < width; x += 1) {
        result[start + x * 3] = sum / size;
        sum += value(x + half + 1) - value(x - half);
      }
    }
  }
  return { width, height, data: result };
}

/**
 * The pixels as a canvas, see-through where `opacity` says so.
 *
 * @param {Pixels} pixels
 * @param {(x: number, y: number) => number} [opacity] From 0 to 1.
 * @returns {HTMLCanvasElement}
 */
export function toCanvas({ width, height, data }, opacity = () => 1) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return canvas;

  const image = context.createImageData(width, height);
  for (let y = 0, i = 0, o = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, i += 3, o += 4) {
      image.data[o] = at(data, i) * 255;
      image.data[o + 1] = at(data, i + 1) * 255;
      image.data[o + 2] = at(data, i + 2) * 255;
      image.data[o + 3] = opacity(x, y) * 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

/** The brightness that 96 of 100 pixels stay below. @param {Float32Array} data */
function highLevel(data) {
  const levels = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 3) {
    const level = Math.round(((at(data, i) + at(data, i + 1) + at(data, i + 2)) / 3) * 255);
    levels[level] = (levels[level] ?? 0) + 1;
  }
  let left = (data.length / 3) * 0.04;
  for (let level = 255; level > 0; level -= 1) {
    left -= levels[level] ?? 0;
    if (left <= 0) return level / 255;
  }
  return 0;
}

/** @param {Cover} cover @returns {[number, number]} */
function sizeOf(cover) {
  return cover instanceof HTMLCanvasElement
    ? [cover.width, cover.height]
    : [cover.naturalWidth, cover.naturalHeight];
}

/** @param {Float32Array} data @param {number} i */
function at(data, i) {
  return data[i] ?? 0;
}

/** @param {Uint8ClampedArray} data @param {number} i */
function byte(data, i) {
  return data[i] ?? 0;
}

/** @param {number} value */
export function clamp(value) {
  return Math.min(Math.max(value, 0), 1);
}
