# Site Lead Mode — Performance Notes

Quick notes on why the 1,000+ worker list lagged before W3-05, what we changed, and how to re-check it on a device.

## What was slow before

- Rendered the worker list with `.map()` inside a `ScrollView`, so everything mounted at once.
- Inline arrow functions per row re-rendered all visible rows whenever you tapped one worker or typed in search.
- Search filtered on every keystroke, causing noticeable lag across 1,000+ items.
- Directory merge created new object references on every pass, which broke `React.memo`.
- No `onEndReached` pagination for larger result sets.

## What we changed

- **Mock dataset (`site-lead-workers-mock.ts`)**: Added 1,000 deterministic mock workers (`W1001`–`W2000`) cached at module load alongside `W001`–`W008` (1,008 total, no duplicate IDs). Reused unchanged object references when there's no live override, and switched activity log timestamp lookups to a `Map`.
- **Debounced search & pagination (`use-debounced-value.ts`, `use-site-lead-check-in.ts`)**: Added a 250 ms debounce on search input. Paged results in batches of 25 using `onEndReached` (`0.4` threshold) with a manual "Load more workers" button as fallback. Deduplicated merged pages by `workerId`.
- **Memoized row & `FlatList` tuning (`site-lead-worker-row.tsx`, `site-lead-mode-screen.tsx`)**:
  - Moved rows into `SiteLeadWorkerRow` with `React.memo` and a stable `useCallback` handler.
  - Locked row height to `68px` (+ `8px` separator) so `getItemLayout` uses a fixed stride of `76px`.
  - Set `initialNumToRender: 15`, `maxToRenderPerBatch: 15`, `windowSize: 7`, `updateCellsBatchingPeriod: 50`, and `removeClippedSubviews: true`.
  - Removed nested `FlatList` inside `ScrollView` (tablet landscape keeps the list and summary pane scrolling separately; phone uses a single root `FlatList`).
- **Dev profiler hook (`use-render-profiler.ts`)**: Tracks commit counts and average intervals for `SiteLeadModeScreen` in `__DEV__` only.

## How to verify (RN Tools)

Run with JS Dev Mode off (or a Profile/Release build) when checking FPS:

- **React DevTools Profiler**: Tap `W001` → `W002` → `W1005`. Only the deselected and newly selected rows should re-render (2 row commits, not 25+). Keep `SiteLeadModeScreen` commits under `8 ms`.
- **Search lag**: Type `"Field Engineer"` quickly. Input shouldn't drop characters, and the list should filter once after the 250 ms debounce.
- **Perf Monitor (scroll)**: Turn on **Show Perf Monitor** and fling-scroll past 10+ pages (250+ rows) on iPad landscape and iPhone portrait. Aim for `60 FPS` UI thread (`>= 55 FPS` JS thread) with no stalls on `onEndReached`.
- **Keys & warnings**: Jump between search queries and scroll across page breaks—check Metro/LogBox for zero duplicate key warnings.
