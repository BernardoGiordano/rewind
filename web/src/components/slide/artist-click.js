/**
 * Asks the page to open the artist behind a part of a slide.
 *
 * @param {HTMLElement} source
 * @param {string | undefined} artistId
 * @param {Event} [event]
 */
export function requestArtist(source, artistId, event) {
  if (!artistId) return;
  event?.stopPropagation();
  source.dispatchEvent(new CustomEvent('artist-click', { detail: artistId, bubbles: true }));
}
