# Coding standards

These are the rules reviews in this repo check. `npm run check` already covers types, template types and message keys, so this file leaves them out.

## Pull requests

- Keep one feature per PR. Unrelated changes go in separate PRs.
- Branch from current master and resolve conflicts before asking for review.
- Run `npm test`, `npm run check` and `npm run build` before asking for review.
- The description names the functions and files the code actually uses.
- Format only the lines you change. Run Prettier on new code, not on whole files, because older code predates `.prettierrc`.
- Visual changes include screenshots taken on current master.

## Web architecture

- Services own state and everything derived from it:
  - `RewindRange` (`web/src/shell/rewind-range.js`) owns the selected range and its labels.
  - `StatNavigator` (`web/src/components/dashboard/stat-navigator.js`) owns which stat is shown, in what order, and its name.
- Components are thin adapters. They assign a service's computed or function to a field (`rangeLabel = this.#range.label`) and never rebuild it.
- Only services build `{ t, locale: locale.value }` for a model function. If a component needs a label, it reads the service's computed.
- One function names a thing everywhere it appears. The sidebar, the mobile sheet, the stat pill and the card all show the same label.
- Pure logic lives in `web/src/models/` as plain functions, one concern per module:
  - `range.js` holds range parsing, matching and labels.
  - `stats.js` holds stat definitions only.
  - `slide.js` builds slides from data and a `SlideFormat`.
- Reuse the private helpers a module already has (`shiftDays`, `sameDate`, `startOfToday` in `range.js`) instead of rewriting them.
- A function that depends on the date takes `today` as its last, optional parameter, defaulting to `startOfToday()`. Tests pass a fixed date.

## Cards and export

- Cards render from data, never from live playback state. A card looks the same with or without music configured, and nothing shifts when the soundtrack loads.
- Anything live, such as the equalizer or a now-playing mark, carries the `export-ignore` class so exported PNGs leave it out.
- Size inline icons and marks in `em`, so they scale with the text beside them.
- Markup repeated across templates becomes one component.
- Check every card mode (portrait, square, landscape) for overflow and truncation.

## Types and data

- `types.d.ts` matches the wire. A field the server always sends is required.
- Mark a field optional only when it can really be absent, never to spare a caller an update.
- Don't widen a shared type for one caller. Add a separate field instead.
- Give a value with a fixed set of options a union type, and map each option to its key or string. Never derive one string from another by `replace` or concatenation.
- Queries that feed a user's stats filter by that user and the selected range.
- Build a query's range filter once. Don't copy a CTE for the ranged and all-time cases.

## Translations

- Every string a user sees goes through `t()`.
- Pass `t()` a literal key. `srl check` verifies literal keys but can only report computed ones.
- Add new keys to every locale in `web/app.manifest.json`. `tests/i18n.test.ts` checks keys and placeholders.
- Remove keys the code no longer uses.
- Punctuation belongs in the message, not the template, so each language can place its own.
- Format numbers with `num()` so they follow the active locale.

## Tests

- New behaviour gets a test in `tests/`, in the file for the module it covers.
- Date logic tests pass a fixed `today` and cover midnight, month and year boundaries.
- When two labels describe the same thing, a test asserts they agree.
- New fields and query columns get covered.

## Code style

- Exported functions carry JSDoc types. Type-only imports use `/** @import ... */` at the top of the file.
- Comments describe present behaviour in short sentences, with no history.
- Names say what a thing holds or does. A method doesn't reuse the name of a function it imports.
- Delete dead branches and conditions that can never change the result.
- Add a fallback only when a real caller needs it.
