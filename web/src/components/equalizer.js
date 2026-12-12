import { defineComponent, SignalElement } from '@srljs/core';

/**
 * The animated bars marking the song now playing. Moving bars would freeze at a
 * random frame in an exported image, so the export leaves them out.
 */
export class AppEqualizer extends SignalElement {
  connectedCallback() {
    super.connectedCallback();
    this.classList.add('equalizer', 'export-ignore');
    this.setAttribute('aria-hidden', 'true');
  }
}

await defineComponent({ tag: 'app-equalizer', element: AppEqualizer, module: import.meta.url });
