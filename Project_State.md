# Project state

Updated 2026-12-26.

**Phase:** 4, gameplay. **Milestone:** 04, web client (implemented and tested; pull request not yet merged).

## Completed
- Phase 1 (merged): rules engine for Night Ferry A, B and C.
- Phase 2 (merged): Fastify API, PostgreSQL persistence, invitations, sessions, lobby, contracts.
- Phase 3 (merged): Socket.IO gateway, per-seat views, phase clock, pause, quorum replay, debrief.
- Phase 4: React client for the whole journey from room creation to debrief.

## In progress
Nothing.

## Pending
Phases 5 and 6 (see TODO.md).

## Stack
Node 24 LTS (>= 22.22.2), TypeScript 7.1, Vitest 5, npm workspaces, Fastify 5, Socket.IO 4.8, pg 8, Zod 4, PostgreSQL 18 (16 also tested), React 19, Vite 8, Tailwind 4, React Router 8, Zustand 5, Lucide, Playwright 1.66.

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
- The client holds no game rules. Private orders are hidden until held, because players may share a room.
- Fonts are bundled, and sounds are synthesised, so the client makes no third-party requests.

## Recently modified
`apps/web/**`, `packages/contracts/src` (`PHASE_SECONDS`), CI, root scripts, docs.

## Database migrations
`001_init.sql`, `002_live_play.sql`. None added in Phase 4.

## Known bugs
None known.

## Tests performed
- Linux, Node 22.24, PostgreSQL 16: `npm run check`, 319 tests passed.
- `npm run e2e`: five isolated Chromium contexts (desktop and phone sizes) played four untimed rounds, the handoff and the debrief; a timed room counted down, paused and moved on by itself; leaving the lobby freed the seat.
- Manual script: play over the machine's network address on plain HTTP, and reconnection after the server was stopped and restarted.

## Unverified
Windows with Docker Desktop. Real phones, Safari and Firefox. Sound on real devices. Screen readers. The new CI browser job (runs first on the pull request). A quorum replay in a real browser (covered by server and component tests). Game balance with real people.

## Remaining risks
- If the GitHub repository is public, anyone can read the answers. Keep it private, or author unpublished decks before real play.
- Until Phase 5: a disconnect does not pause the match, a missing host cannot be replaced, an untimed room waits for an absent player, and a lost session token cannot be recovered.
- After a long outage an expired ballot closes with the votes already stored.
- Rate limits are per address and held in memory. Behind the development proxy all players share one address.
- No content security policy yet, and the development setup is plain HTTP (Phase 6).

## Next task
Phase 5: reconnect grace with automatic pause, then host migration. Acceptance test: duplicate, stale and interrupted commands preserve assignments and scores, and a match survives its host leaving.
