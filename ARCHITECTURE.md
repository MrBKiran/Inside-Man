# Architecture

One authoritative Node.js service decides everything. Browsers receive an explicit per-seat view and never the mission data, other seats' cards, ballots or allegiance.

## Packages

| Path | Contents | Added in |
| --- | --- | --- |
| `packages/engine` | Pure rules. No React, HTTP, Socket.IO, database, clock or ambient randomness. Server-only. | Phase 1 (done) |
| `packages/contracts` | Client-safe types and Zod schemas | Phase 2 (started) |
| `apps/server` | Fastify, PostgreSQL, sessions, view builders; Socket.IO and timers in Phase 3 | Phase 2 (done) |
| `apps/web` | React and Vite client. May import `contracts`, never `engine`. | Phase 4 |

## Engine

- `parseMission` turns untrusted data into a frozen `ValidatedMission`. A match can only start from one.
- `solveRound` derives the correct route from the constraints. No answer is stored.
- `match.ts` is the state machine. Each call returns a new state:

```
startMatch -> round-open --closeRound--> round-open | handoff | completed
                  |                              handoff --performHandoff--> round-open
                  +--closeRound (< 3 ballots)--> replay-pending --startReplay--> round-open
                                             or unranked (second failure)
```

- `ballots.ts` handles sealed ballots: revisions, phase and deadline checks. `closeRound` takes only the final route per seat.
- Randomness is injected (`RandomSource`); the server uses `crypto.randomInt`. Time is passed in as `now`.
- Player mistakes return a result with a reason. Broken rules (bad deck, double close) throw `EngineError`.

## Server

```
http/routes.ts  ->  services/*  ->  engine (rules)  +  matchStore.ts  ->  PostgreSQL
```

- Transport code only parses and replies. Socket.IO will call the same services.
- Every write runs in one transaction that first locks the room row, so changes to a room are serial across processes. Database constraints back this up: one ballot per round attempt and seat, one result per round, one score row per seat per result, one live session per seat, one live match per room.
- No game state is held in memory. `loadMatch` rebuilds the engine's `MatchState` from rows, so a restart changes nothing.
- Player commands are saved as receipts keyed by session and command ID. A retry gets the stored response; the same ID with another payload is refused.
- `closeRound` and `openNextRound` are server-only commands, each safe to repeat. Nothing calls them outside tests until Phase 3 adds timers.
- Resolving round two draws and stores the second insider in the same transaction.
- `views.ts` builds each seat's view field by field. A test fixes the exact list of fields.
- Tokens are random 256-bit values; only SHA-256 hashes are stored. Sessions are bearer tokens rather than cookies, so there is no cross-site request forgery surface; the web client must therefore guard against script injection (content security policy, Phase 6).

## What later phases must add

- Socket.IO with authentication, per-seat evidence cards, public reports and the debrief, with socket payload tests.
- Server timers for briefing, discussion, ballot, result and handoff. Until then one deadline covers a whole round, and ballots are accepted from the moment it opens.
- Require five connected seats at each briefing, pause and resume, reconnect grace, host migration during a match, rematch.
- Deletion of expired secret records.

## Toolchain

TypeScript 7.1 (strict), Vitest 5, npm workspaces, Node 24 LTS in CI on Ubuntu and Windows. A separate CI job runs the database tests on PostgreSQL 18.

Migrations are plain SQL files in `apps/server/migrations`, applied by a small runner that refuses a file edited after it was applied.
