/**
 * Whether any part of a node shows inside a frame that clips it.
 *
 * @param {Element} node
 * @param {Element} frame
 */
export function overlaps(node, frame) {
  const box = node.getBoundingClientRect();
  const clip = frame.getBoundingClientRect();
  return (
    box.bottom > clip.top && box.top < clip.bottom && box.right > clip.left && box.left < clip.right
  );
}
