# Site Lead Mode Performance Profiling (W3-05 & W3-06)

This guide documents what was measured for the GatePass **Site Lead Mode** 1,000+ worker list, the exact optimizations applied, and how to re-verify performance using React Native profiling tools.

## 1. Baseline Bottlenecks Identified (Pre-W3-05)

| Area | Baseline Issue | Impact at 1,000+ Workers |
| --- | --- | --- |
| List Rendering | `filteredCandidates.map(...)` inside a `ScrollView` | All matched rows mounted eagerly; dropped frames and high memory overhead on tablet and phone. |
| Row Re-renders | Inline row renderer & closure per worker (`() => selectWorker(worker)`) | Selecting one worker or typing a search character re-rendered every visible row. |
| Search Input | Filtering triggered synchronously on every keystroke | JS thread spikes during fast typing across 1,000+ records (`search lag`). |
| Directory Merge | Repeated allocations for unchanged mock records | Broke shallow equality checks inside memoized list items. |
| Pagination | No scroll-triggered incremental loading | Large result sets had to be rendered in one batch or manually paged. |

## 2. Optimizations Applied

1. **Deterministic 1,000+ Worker Dataset (`src/api/mocks/site-lead-workers-mock.ts`)**
   - Generates `1,000` deterministic mock workers (`W1001`–`W2000`) cached once at module load, merged after seeded roster workers (`W001`–`W008`) for **1,008** total unique workers with zero ID collisions.
   - `mergeSiteLeadWorkerDirectory` reuses immutable mock worker references when no live attendance override exists, preserving `React.memo` cache hits.
   - Activity log timestamps are indexed once in `O(log)` using a `Map` rather than scanning per worker.

2. **Debounced Search + Deduplicated Pagination (`src/hooks/use-debounced-value.ts`, `src/hooks/use-site-lead-check-in.ts`)**
   - Search queries debounce by **250 ms** (`SITE_LEAD_SEARCH_DEBOUNCE_MS`) via `useDebouncedValue`, eliminating intermediate filter passes during rapid typing.
   - Page-based pagination (`SITE_LEAD_DEFAULT_PAGE_SIZE = 25`) loads additional pages via `FlatList` `onEndReached` (`onEndReachedThreshold: 0.4`) with a manual **Load more workers** fallback button.
   - `deduplicateSiteLeadWorkers` enforces unique `workerId` keys across both local and remote (`searchAdapter`) page merges.

3. **Memoized Fixed-Height Row + Tuned `FlatList` (`src/components/site-lead-worker-row.tsx`, `src/screens/site-lead-mode-screen.tsx`)**
   - Extracted `SiteLeadWorkerRow` wrapped in `React.memo` with an explicit field comparator and stable `useCallback` press handler so selecting a row only re-renders the previously selected row and the newly selected row.
   - Fixed row height (`68px`) + separator (`8px`) enables exact `getSiteLeadWorkerItemLayout` calculations without dynamic layout measurement.
   - Tuned `FlatList` props (`SITE_LEAD_FLATLIST_TUNING`):
     - `keyExtractor`: stable `workerId`
     - `getItemLayout`: constant-stride `76px` calculation
     - `initialNumToRender: 15`
     - `maxToRenderPerBatch: 15`
     - `windowSize: 7`
     - `updateCellsBatchingPeriod: 50`
     - `removeClippedSubviews: true`
   - Eliminated nested `FlatList`-inside-`ScrollView`: on tablet landscape, the left column is a dedicated `FlatList` while the right column (`Worker Summary & Actions`) scrolls independently; on phone, a single root `FlatList` hosts the header and virtualized worker rows.

4. **Dev-Only Render Profiling Hook (`src/hooks/use-render-profiler.ts`)**
   - `useRenderProfiler('SiteLeadModeScreen')` counts commits and tracks average inter-commit intervals in `__DEV__` with zero production overhead and optional rapid re-render burst logging (`logInDev: true`).

## 3. Profiling Checklist (React Native Tools)

Run the app in Release/Profile mode or Dev mode with JS Dev Mode disabled when measuring FPS:

- **React DevTools Profiler (Render Count)**
  - Record a trace while selecting worker `W001`, then `W002`, then `W1005`.
  - Confirm `SiteLeadWorkerRow` only commits for the deselected and newly selected rows (2 row commits, not 25+).
  - Confirm `SiteLeadModeScreen` commit duration stays `< 8 ms` per interaction.
- **Search Lag Check**
  - Type `"Field Engineer"` rapidly into `Search worker`.
  - Confirm the search input stays responsive with zero dropped keystrokes and the list filters once after the 250 ms debounce window settles.
- **React Native Perf Monitor / Flipper (Scroll Smoothness)**
  - Enable **Show Perf Monitor** from the React Native Dev Menu.
  - Fling-scroll through 10+ pages (`250+` loaded rows) on iPad landscape and iPhone portrait.
  - Target: UI thread `60 FPS` (or `120 FPS` on ProMotion), JS thread `>= 55 FPS` with zero blank-frame stalls during `onEndReached` page appends.
- **Duplicate Key & Memory Sanity**
  - Scroll rapidly across page boundaries and toggle search queries; confirm zero `Encountered two children with the same key` warnings in Metro/LogBox.
