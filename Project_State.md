# Project state

Updated 2026-12-26.

**Phase:** 3, multiplayer. **Milestone:** 03, live play on the server (implemented and tested; pull request not yet merged).

## Completed
- Phase 1 (merged): rules engine for Night Ferry A, B and C.
- Phase 2 (merged): Fastify API, PostgreSQL persistence, invitations, sessions, lobby, contracts.
- Phase 3: Socket.IO gateway with session sign-in and origin check, per-seat views, evidence cards, public reports, ballots, phase clock, pause and resume, quorum replay, untimed flow, debrief, migration `002_live_play.sql`.

## In progress
Nothing.

## Pending
Phases 4-6 (see TODO.md). There is no web client.

## Stack
Node 24 LTS (>= 22.12), TypeScript 7.1, Vitest 5, npm workspaces, Fastify 5, Socket.IO 4.8, pg 8, Zod 4, PostgreSQL 18 (16 also tested).

## Decisions
- Engine is pure and server-only; time and randomness are injected. Answers are derived by the solver, never stored.
- Jobs are shuffled onto seats at match start; the variant (A, B or C) is drawn at random.
- Each round gets one replay; a failed replay ends the match unranked. The replay starts paused until the host resumes.
- A timed ballot stays open the full 30 seconds, so votes can be changed until the deadline.
- Untimed rooms leave a phase only when all five seats say they are ready; in the ballot each must have voted.
- The result shows the chosen route, success and whether the tie order decided it. Tallies and correct routes wait for the debrief.
- Reports are structured claims (no free text), public, unchecked, at most 12 per seat per round.
- Only the host can pause or resume. A resume gets a new phase ID and keeps the time left.
- Every radio message is timed inside its round's window, so timing is flavour and never changes an answer.
- Rounds 2-4 use energy 9, reserve 2, matching the fixture's budget of 7.
- One server process: change notices and rate limits are in memory.
- Writes lock the room row; match state is rebuilt from relational rows. Sessions are hashed bearer tokens.

## Recently modified
`apps/server/**`, `packages/contracts/src`, `packages/engine` (briefing text, cards, power readings), docs.

## Database migrations
`001_init.sql`, `002_live_play.sql` (002 ends any match started under 001).

## Known bugs
None known.

## Tests performed
- Linux, Node 22.24, PostgreSQL 16: `npm run check`, 271 tests passed; without a database, 222 passed and 49 skipped.
- Five socket clients played a whole timed match on a test clock; every payload they received was checked for other seats' secrets.
- Built server with a real clock: a full untimed match over five sockets, a briefing ending by itself after 20 s, and a restart with all five reconnecting.
- A Phase 2 database with a live match upgraded cleanly with `002`.

## Unverified
Phase 2 and 3 on Windows with Docker Desktop. PostgreSQL 18 for Phase 3 (CI covers it). Play over a real network or phones. Game balance with real people.

## Remaining risks
- If the GitHub repository is public, anyone can read the answers. Keep it private, or author unpublished decks before real play.
- Until Phase 5: a disconnect does not pause the match, a missing host cannot be replaced, an untimed room waits for an absent player, and a lost session token cannot be recovered.
- After a long outage an expired ballot closes with the votes already stored.
- Rate limits are per address and held in memory.

## Next task
Phase 4: the web client. Acceptance test: five isolated browser contexts finish all four rounds and the debrief.
