import { computed, defineComponent, inject, SignalElement } from '@srljs/core';

import { SLIDE_SECONDS } from '../../models/video.js';
import { REWIND_VIDEO } from './rewind-video.js';

/** The video export: its settings first, then how far along the recording is. */
export class AppVideoDialog extends SignalElement {
  static properties = { sidebar: { attribute: false } };

  /** Whether the pinned sidebar takes room beside the card. */
  sidebar = false;

  #video = inject(REWIND_VIDEO);

  minSeconds = SLIDE_SECONDS.min;
  maxSeconds = SLIDE_SECONDS.max;

  choosing = this.#video.choosing;
  failed = this.#video.failed;
  status = this.#video.status;
  progress = this.#video.progress;
  slideSecondsLabel = this.#video.slideSecondsLabel;
  lengthLabel = this.#video.lengthLabel;

  /** The slider's value, which an input holds as text. */
  slideSeconds = computed(() => String(this.#video.slideSeconds.value));

  onMount() {
    this.querySelector('dialog')?.showModal();
  }

  /** @param {Event} event */
  setSlideSeconds(event) {
    if (event.target instanceof HTMLInputElement)
      this.#video.setSlideSeconds(Number(event.target.value));
  }

  record() {
    this.#video.record();
  }

  /** @param {Event} [event] The dialog's own cancel event, as Escape sends it. */
  close(event) {
    event?.preventDefault();
    this.#video.close();
  }
}

await defineComponent({
  tag: 'app-video-dialog',
  element: AppVideoDialog,
  module: import.meta.url,
});
