# Changelog

## 0.1.0 (unreleased)

- Web client: start page, invitation join, lobby, sealed private orders, public reports, sealed vote, result, handoff and debrief.
- Sound cues with a mute control, three text sizes, reduced-motion support and keyboard access.
- Component tests and a five-browser Playwright run, added to CI. Minimum Node.js is now 22.22.2.
- Live play over Socket.IO with per-seat views, evidence cards, public reports, secret ballots and the debrief.
- Server phase timers, host pause and resume, a paused replay after a failed quorum, and an untimed mode that moves on when all five are ready.
- Migration `002_live_play.sql`. It ends any match started under the previous version.
- Server: rooms, single-use invitations, seat sessions, readiness and match start over HTTP.
- PostgreSQL persistence with migrations, command receipts and per-room transaction locking.
- Client-safe contracts package.
- Repository, strict TypeScript, Vitest and CI.
- Rules engine: Night Ferry variants A, B and C, mission validation, route solver, job and insider assignment, handoff, sealed ballots, tie and quorum handling, scoring, match state machine and debrief.
