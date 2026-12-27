# Project state

Updated 2026-12-27.

**Phase:** 6, release. **Milestone:** 08, audit gaps, on `release-gaps` (pull request not yet merged). Phases 1-6, the cinematic start page and free hosting are merged. The game is live at https://inside-man.onrender.com.

## Completed
- Phase 1 (merged): rules engine for Night Ferry A, B and C.
- Phase 2 (merged): Fastify API, PostgreSQL persistence, invitations, sessions, lobby, contracts.
- Phase 3 (merged): Socket.IO gateway, per-seat views, phase clock, pause, quorum replay, debrief.
- Phase 4 (merged): React client for the whole journey from room creation to debrief.
- Phase 5 (merged): reconnect grace and pause, host migration, restart recovery, rejoin links, rematch, match history, client error screen.
- Phase 6 (merged): the server serves the client with security headers, Docker image and production compose with HTTPS, room deletion, backup and restore, deployment and playtest guides, container CI job.
- Hosting (merged): Render free, Neon and PostHog usage counts. A scripted five-player untimed match finished on the live site.
- Audit gaps: round-by-round points in the debrief, a two-rooms-at-once test, update, backup, restore and rollback steps for Render and Neon.

## In progress
Nothing.

## Pending
Pilot matches (docs/PLAYTEST.md) and checks on real devices. See TODO.md.

## Stack
Node 24 LTS (>= 22.22.2), TypeScript 7.1, Vitest 5, npm workspaces, Fastify 5, Socket.IO 4.8, pg 8, Zod 4, PostgreSQL 18 (16 also tested), React 19, Vite 8, Tailwind 4, React Router 8, Zustand 5, Lucide, Playwright 1.66.

## Decisions
- Engine is pure and server-only; time and randomness are injected. Answers are derived by the solver, never stored.
- Jobs are shuffled onto seats at match start; the variant (A, B or C) is drawn at random, avoiding ones this room has played.
- Each round gets one replay; a failed replay ends the match unranked. The replay starts paused until the host resumes.
- A timed ballot stays open the full 30 seconds, so votes can be changed until the deadline.
- Untimed rooms leave a phase when every player who has not dropped says they are ready; in the ballot each must have voted.
- The result shows the chosen route, success and whether the tie order decided it. Tallies and correct routes wait for the debrief.
- Reports are structured claims (no free text), public, unchecked, at most 12 per seat per round.
- Only the host can pause or resume. A resume gets a new phase ID and keeps the time left.
- A dropout pauses once, 30 seconds after the last connection closed. The host may play on without the player. Nothing resumes by itself.
- An untimed room never moves on with fewer than three ready players.
- A restart pauses timed matches with the full phase length, rather than closing an expired ballot.
- Rejoin links are made only by the seat's holder, so the host can never read another player's orders.
- A rematch picks a deck the room has not seen while one is left. History is per room and only for matches that seat played.
- Every radio message is timed inside its round's window, so timing is flavour and never changes an answer.
- Rounds 2-4 use energy 9, reserve 2, matching the fixture's budget of 7.
- One server process: change notices and rate limits are in memory.
- Writes lock the room row; match state is rebuilt from relational rows. Sessions are hashed bearer tokens.
- The client holds no game rules. Private orders are hidden until held, because players may share a room.
- Fonts are bundled, and sounds are synthesised, so the client makes no third-party requests.
- Logo, emblems, textures and effects are original SVG and CSS; nothing was copied from component libraries.
- Zod runs with `jitless`, because its `new Function` probe breaks the content security policy.
- Hosted on Render, the visitor's address comes from `CF-Connecting-IP`, and health checks use `/ping` so Neon can sleep.
- Usage counts come from the server only, so no third-party code or secret reaches the browser.
- Self-hosted production is one app container behind Caddy. The policy allows only same-origin files and `data:` images.
- A room is deleted once nothing can open it, about 24 hours after the last join or match start. History goes with it.
- Only the directly connected proxy is trusted for the client address (Fastify 5 rejects hop counts).

## Recently modified
`packages/contracts`, `apps/server/src/services/views.ts`, `apps/web/src/screens/match/Debrief.tsx`, tests, `scripts/restore-database.sh`, docs.

## Database migrations
`001_init.sql`, `002_live_play.sql`, `003_recovery.sql`. Run `npm run db:migrate` after pulling. 003 was applied over a Phase 4 database with a match in progress.

## Known bugs
None known.

## Tests performed
2026-12-27 IST, Linux container:
- `npm run check` and `npm run e2e` on `release-gaps`: 396 tests and 4 five-browser tests passed.
- Hosted backup and restore commands against a local PostgreSQL 18: rows came back, a later table was removed, and a damaged backup changed nothing.
- Earlier: production containers over HTTPS passed the five-browser tests, backup and restore.
- Live site: a scripted five-player untimed match reached the debrief.

## Unverified
On the live site: a timed match, dropping out and rejoining. Backup and restore against Neon itself, and a Render rollback. The PowerShell forms of the hosted commands on Windows. Production containers on Windows Docker Desktop. Real phones, Safari and Firefox. Sound on real devices. Screen readers and colour contrast. A quorum replay in a real browser (covered by server and component tests). The animated sea, the 3D table and cards on real hardware (frame rate, battery). Game balance with real people.

## Remaining risks
- The answers are in the repository. Keep it private, or write unpublished decks before making it public.
- A player who loses their device without having saved a rejoin link cannot get the seat back; the others can play on.
- A host who leaves the browser in the background for about a minute hands the role to the next connected player.
- There are only three decks. A fourth match in one room repeats one.
- Rate limits are per address and held in memory, so one server process only.

## Next task
Merge `release-gaps`, then record three pilot matches with real groups on the live site.
