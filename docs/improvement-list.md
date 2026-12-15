# W1-02 GatePass Code Review — Improvement Notes


## Immediate / Week 1 (Foundations & Code Quality)

- Enable TypeScript `strict` mode and remove all explicit untyped escape-hatch annotations across the codebase.
- Align folder structure to `src/api/services`, `src/hooks`, `src/store`, `src/screens`, `src/components`, and `src/types`.
- Standardize filenames to `kebab-case` and move API/mock calls and business logic out of screens.
- Add loading, empty, error, and offline states across screens along with reusable UI components and unit tests.
- Add npm scripts for `lint`, `typecheck`, and Prettier format checks.

## Upcoming Weeks (Week 2+ Reliability & Features)

- Queue offline "Mark Safe" actions, retry on reconnect without duplicates, and verify alerts in background/killed app states.
- Add focused tests for key flows, MQTT/network edge cases, and offline behavior.
