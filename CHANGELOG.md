# Changelog

## 0.1.0 (unreleased)

- The debrief shows each player's points round by round and marks who was the insider.
- A test plays two rooms at once.
- Update, backup, restore, rollback and room deletion steps for the hosted setup, with `scripts/restore-database.sh`.
- Free hosting on Render with a Neon database: no address settings needed, rate limits per real visitor, a `/ping` check, and no database reads while nobody is there.
- Optional anonymous usage counts, sent from the server to PostHog.
- Visuals: a "How it works" section on the start page with a 3D chart table and turnable job files, a logo, original job emblems, paper, sailcloth and wax textures, and new animations in the lobby, briefing, vote, handoff and debrief.
- Production release: one Docker image for server and client, PostgreSQL and HTTPS with Caddy, plus backup, restore and room deletion commands (`docs/DEPLOYMENT.md`).
- Content security policy and other security headers.
- Rooms and all their records are deleted once nobody can sign back in.
- Behind a proxy, rate limits now use the address the proxy saw; a forged header no longer avoids them.
- CI builds the containers and checks HTTPS, backup and restore. The browser test now runs against the production server.
- New look for the web client: a moving night sea that follows the match, a sea chart for voting and results, a sealed dossier for private orders, and new start page, lobby and debrief.
- Dropouts: after 30 seconds away the match pauses once, and a missing host is replaced by the lowest connected seat. Untimed rooms stop waiting for the missing player.
- A restarted server pauses timed matches and gives the interrupted phase its full length back.
- Rejoin links bring a player back to their own seat on another device.
- Rematch with the same five seats on a deck they have not seen, with the room's past matches listed in the lobby.
- A reload screen instead of a blank page if the client fails to draw.
- Migration `003_recovery.sql`.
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
