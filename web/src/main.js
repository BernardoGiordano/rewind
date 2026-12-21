import { inject, provide, startApplication } from '@srljs/core';

import './template-globals.js';
import { API, createApi } from './services/api.js';
import { AUTH, AuthService } from './services/auth.js';
import { CARD_STYLE, CardStyleService } from './services/card-style.js';
import { INTERFACE_STYLE, InterfaceStyle } from './services/interface-style.js';
import { NAVIDROME, NavidromeService } from './services/navidrome.js';
import { THEME, ThemeService } from './services/theme.js';
import { TIME_UNIT, TimeUnitService } from './services/time-unit.js';
import { LAYOUT, LayoutModeService } from './shell/layout-mode.js';
import { NAVIGATION_HISTORY, NavigationHistory } from './shell/navigation-history.js';
import { REWIND_RANGE, RewindRange } from './shell/rewind-range.js';
import { REWIND_SORT, RewindSort } from './shell/rewind-sort.js';
import { SECTION_REGISTRY, SectionRegistry } from './shell/section-registry.js';
import { SHELL, ShellState } from './shell/shell-state.js';
import { COVER_FOCUS, CoverFocusStore } from './components/pan-cover.js';
import { DASHBOARD, DashboardState } from './components/dashboard/dashboard-state.js';
import { STAT_NAVIGATOR, StatNavigator } from './components/dashboard/stat-navigator.js';
import { STAT_STORE, StatStore } from './components/dashboard/stat-store.js';
import { TIMELINE_STORE, TimelineStore } from './components/dashboard/timeline-store.js';
import { REWIND_VIDEO, RewindVideo } from './components/dashboard/rewind-video.js';
import { SOUNDTRACK, Soundtrack } from './components/dashboard/soundtrack.js';

await startApplication({
  providers: () => {
    provide(API, createApi);
    provide(AUTH, () => new AuthService());
    provide(NAVIDROME, () => new NavidromeService());
    provide(THEME, () => new ThemeService());
    provide(TIME_UNIT, () => new TimeUnitService());
    provide(CARD_STYLE, () => new CardStyleService());
    provide(LAYOUT, () => new LayoutModeService());
    provide(SECTION_REGISTRY, () => new SectionRegistry());
    provide(SHELL, () => new ShellState());
    provide(NAVIGATION_HISTORY, () => new NavigationHistory());
    provide(REWIND_RANGE, () => new RewindRange());
    provide(REWIND_SORT, () => new RewindSort());
    provide(STAT_NAVIGATOR, () => new StatNavigator(inject(REWIND_RANGE)));
    provide(
      INTERFACE_STYLE,
      () => new InterfaceStyle(inject(CARD_STYLE), inject(THEME), inject(STAT_NAVIGATOR)),
    );
    provide(STAT_STORE, () => new StatStore());
    provide(TIMELINE_STORE, () => new TimelineStore());
    provide(DASHBOARD, () => new DashboardState());
    provide(
      SOUNDTRACK,
      () =>
        new Soundtrack(
          inject(NAVIDROME),
          inject(REWIND_RANGE),
          inject(REWIND_SORT),
          inject(STAT_NAVIGATOR),
        ),
    );
    provide(COVER_FOCUS, () => new CoverFocusStore());
    provide(REWIND_VIDEO, () => new RewindVideo());

    // Before the root renders, so the first paint is already in the right colours.
    inject(THEME).initialize();
    inject(INTERFACE_STYLE).initialize();

    // From the first page on, so "Back" knows whether it would leave the site.
    inject(NAVIGATION_HISTORY);
  },

  // The guards then decide from a known session rather than racing its request.
  ready: () => inject(AUTH).bootstrap().catch(() => null),

  root: { load: () => import('./app-root.js').then((m) => m.AppRoot) },
});
