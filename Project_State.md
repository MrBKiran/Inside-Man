# Project state

Updated 2026-12-26.

**Phase:** 2, backend and database. **Milestone:** 02, persistence (implemented and tested; awaiting review).

## Completed
- Phase 1 (merged): rules engine for Night Ferry A, B and C.
- Phase 2: `apps/server` (Fastify, services, PostgreSQL), `packages/contracts`, migration `001_init.sql`, rooms, single-use invitations, seat sessions, lobby, match start, ballot, round close and advance services, command receipts, per-seat room view, Docker Compose database, CI database job.

## In progress
Nothing.

## Pending
Phases 3-6 (see TODO.md). No sockets, timers or web client exist.

## Stack
Node 24 LTS (>= 22.12), TypeScript 7.1, Vitest 5, npm workspaces, Fastify 5, pg 8, Zod 4, PostgreSQL 18 (16 also tested).

## Decisions
- Engine is pure and server-only; time and randomness are injected.
- Answers are derived by the solver, never stored.
- Jobs are shuffled onto seats at match start; the variant (A, B or C) is drawn at random.
- Variant B rotates each route's data to the next label; tie order stays fixed.
- Variant C is A with round 1 budget 8 and time limit 10.
- Each round gets one replay; a failed replay ends the match unranked.
- An unranked debrief keeps points from resolved rounds and has no team result.
- Only round 1 records energy and reserve, as in the source fixture.
- Writes lock the room row; match state is rebuilt from relational rows.
- Sessions are bearer tokens stored as hashes. A host cannot issue a new token for an occupied seat.
- Migrations use a small in-repo runner, not a library.
- A lobby can be left; an in-progress match cannot (Phase 5).

## Recently modified
`apps/server/**`, `packages/contracts/**`, `docker-compose.yml`, `.env.example`, `vitest.config.ts`, CI workflow, docs.

## Database migrations
`001_init.sql`.

## Known bugs
None known.

## Tests performed
- Linux, Node 22.24: `npm run check` against PostgreSQL 16.x and 18.7, 251 tests passed; without a database, 216 passed and 35 skipped.
- Race tests hold the room lock so requests overlap; they fail when the lock is removed.
- Windows PC, Node 26.15.1: `npm run check` passed for Phase 1 (207 tests). Phase 2 has not been run on Windows.

## Unverified
Phase 2 on Windows and Docker Desktop. Game balance and playability with real people.

## Remaining risks
- If the GitHub repository is public, anyone can read the answers. Keep it private, or author unpublished decks before real play.
- A player who loses their session token cannot return to their seat until Phase 5.
- Rate limits are per address and held in memory, which suits one server process.

## Next task
Phase 3: Socket.IO, phase timers and per-seat evidence views. Acceptance test: five authenticated sockets see only permitted data through a whole round, and a replaced session is disconnected.
