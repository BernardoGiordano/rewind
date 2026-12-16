import { defineComponent, SignalElement } from '@srljs/core';

import { AppCover } from '../cover.js';
import { AppEqualizer } from '../equalizer.js';
import { requestArtist } from './artist-click.js';

/** @import { SlideRow } from '../../models/types.js' */

/** One song, artist or album in a slide's list. Opens its artist. */
export class AppSlideRow extends SignalElement {
  static properties = { row: { attribute: false } };

  /** @type {SlideRow | undefined} */
  row = undefined;

  /** @param {Event} event */
  open(event) {
    requestArtist(this, this.row?.artistId, event);
  }

  /** @param {KeyboardEvent} event */
  openOnEnter(event) {
    if (event.key === 'Enter') this.open(event);
  }
}

await defineComponent({
  tag: 'app-slide-row',
  element: AppSlideRow,
  module: import.meta.url,
  uses: [AppCover, AppEqualizer],
});
