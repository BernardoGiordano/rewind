import { defineComponent, inject, signal, SignalElement } from '@srljs/core';

import { SOUNDTRACK } from './dashboard/soundtrack.js';
import { watch } from '../utils/watch.js';

/**
 * Animated bars beside a song or album title, shown while the soundtrack plays it.
 * Moving bars would freeze at a random frame in an exported image, so the export
 * leaves them out.
 */
export class AppEqualizer extends SignalElement {
  #soundtrack = inject(SOUNDTRACK);
  #songId = signal(/** @type {string | undefined} */ (undefined));
  #albumId = signal(/** @type {string | undefined} */ (undefined));

  /**
   * The song that shows the bars while it plays.
   *
   * @returns {string | undefined}
   */
  get songId() {
    return this.#songId.value;
  }

  set songId(id) {
    this.#songId.value = id;
  }

  /**
   * The album whose songs show the bars while one plays.
   *
   * @returns {string | undefined}
   */
  get albumId() {
    return this.#albumId.value;
  }

  set albumId(id) {
    this.#albumId.value = id;
  }

  connectedCallback() {
    super.connectedCallback();
    this.classList.add('export-ignore');
    this.setAttribute('aria-hidden', 'true');
    watch(this, () => {
      const soundtrack = this.#soundtrack;
      this.hidden =
        !soundtrack.playsSong(this.#songId.value) && !soundtrack.playsAlbum(this.#albumId.value);
    });
  }
}

await defineComponent({ tag: 'app-equalizer', element: AppEqualizer, module: import.meta.url });
