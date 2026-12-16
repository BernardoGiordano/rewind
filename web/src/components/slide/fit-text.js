const SMALLEST = 0.4;
const STEP = 0.04;

/**
 * Shrinks a text until it fits its box, in at most the number of lines `data-fit` allows.
 * The style sheet multiplies the font size by `--fit`.
 *
 * @param {HTMLElement} node
 */
export function fitText(node) {
  node.style.removeProperty('--fit');
  for (let scale = 1 - STEP; overflows(node) && scale >= SMALLEST; scale -= STEP) {
    node.style.setProperty('--fit', scale.toFixed(2));
  }
}

/** @param {HTMLElement} node */
function overflows(node) {
  if (node.clientWidth === 0) return false;
  const lines = Number(node.dataset['fit']) || 1;
  const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
  return node.scrollWidth > node.clientWidth + 1 || node.offsetHeight > lines * lineHeight + 2;
}
