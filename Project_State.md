# Project state

Updated 2026-12-26.

**Phase:** 1, foundation and game engine. **Milestone:** 01, rules (implemented and unit tested; awaiting review).

## Completed
Repository, strict TypeScript, Vitest, CI workflow; domain types; Night Ferry A, B, C; mission validation; route solver; job and insider assignment; handoff; sealed ballots; ties and quorum; personal and team scoring; match state machine and debrief.

## In progress
Nothing.

## Pending
Phases 2-6 (see TODO.md). No server, database, networking or UI exists.

## Stack
Node 24 LTS (>= 22.12), TypeScript 7.1, Vitest 5, npm workspaces.

## Decisions
- Engine is pure and server-only; time and randomness are injected.
- Answers are derived by the solver, never stored.
- Jobs are shuffled onto seats at match start.
- Variant B rotates each route's data to the next label; tie order stays fixed.
- Variant C is A with round 1 budget 8 and time limit 10.
- Each round gets one replay; a failed replay ends the match unranked.
- An unranked debrief keeps points from resolved rounds and has no team result.
- Only round 1 records energy and reserve, as in the source fixture.

## Recently modified
All files are new.

## Database migrations
None yet.

## Known bugs
None known.

## Tests performed
`npm run check` on Linux, Node 22.24: typecheck and build clean, 207 tests in 8 files passed. CI results are on the pull request.

## Unverified
Running on the Windows development PC. Game balance and playability with real people.

## Remaining risks
- If the GitHub repository is public, anyone can read the answers. Keep it private, or author unpublished decks before real play.
- Privacy depends on Phase 3 per-seat views; nothing enforces it over a network yet.

## Next task
Phase 2: add `apps/server` and the PostgreSQL schema. Acceptance test: two simultaneous close requests yield one result and five score rows, and a restart preserves assignments.
