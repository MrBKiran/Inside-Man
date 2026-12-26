# Architecture

One authoritative Node.js service decides everything. Browsers receive an explicit per-seat view and never the mission data, other seats' cards, ballots or allegiance.

## Packages

| Path | Contents | Added in |
| --- | --- | --- |
| `packages/engine` | Pure rules. No React, HTTP, Socket.IO, database, clock or ambient randomness. Server-only. | Phase 1 (done) |
| `packages/contracts` | Client-safe types and Zod schemas | Phase 2 and 3 (done) |
| `apps/server` | Fastify, PostgreSQL, sessions, view builders, Socket.IO, phase clock | Phase 3 (done) |
| `apps/web` | React and Vite client. Imports `contracts`, never `engine` (a test checks). | Phase 4 (done) |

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
http/routes.ts       ->
realtime/gateway.ts  ->  services/*  ->  engine (rules)  +  matchStore.ts  ->  PostgreSQL
realtime/scheduler.ts->
```

- Transport code only authenticates, validates and replies.
- Every write runs in one transaction that first locks the room row, so changes to a room are serial across processes. Database constraints back this up: one ballot per round attempt and seat, one result per round, one score row per seat per result, one live session per seat, one live match per room.
- No game state is held in memory. `loadMatch` rebuilds the engine's `MatchState` from rows, so a restart changes nothing.
- Player commands are saved as receipts keyed by session and command ID. A retry gets the stored response; the same ID with another payload is refused.
- Resolving round two draws and stores the second insider in the same transaction. It is not shown until the handoff.
- `views.ts` builds each seat's view field by field. A test fixes the exact list of fields.
- Tokens are random 256-bit values; only SHA-256 hashes are stored. Sessions are bearer tokens rather than cookies, so there is no cross-site request forgery surface; the web client must therefore guard against script injection (content security policy, Phase 6).

## Live play

- `services/phases.ts` owns the phase order. Each step names the phase it leaves, so a repeat does nothing.
- The scheduler asks the database four times a second for phases past their deadline. No timer lives only in memory, so a restart loses none.
- After a commit, services publish the room ID on `RoomEvents`. The gateway then reads one snapshot and sends each socket its own view. Nothing secret is ever broadcast to a room.
- Pushes for one room run one at a time, so an older view cannot arrive after a newer one.
- A push re-checks each session, which disconnects replaced, departed and expired sign-ins.
- `RoomEvents` and the rate limits are in memory, so live play needs a single server process.

## Web client

```
screens/*  ->  state/room.ts (one socket per seat)  ->  server
           ->  api/http.ts (create, join, invite, leave)
```

- The last `room.view` from the server is the only game state. Screens derive everything from it and decide nothing.
- A command keeps its ID until the server answers, so pressing again after a lost reply cannot act twice. Nothing is queued while offline.
- Socket.IO does not reconnect after the server closes or refuses a connection, so `state/room.ts` retries itself. `unauthorized` and `session.ended` sign the seat out instead.
- Allegiance and evidence are not in the page until the player holds (or pins open) their orders, and each new phase seals them again.
- The seat's token is kept in the tab, with a per-device fallback, so five tabs can hold five seats.
- The invitation token travels after `#`, which is never sent to a server.
- The development server proxies `/v1` and `/socket.io`, so the browser talks to one origin.

## What later phases must add

- Reconnect grace with automatic pause, host migration during a match, rematch and seat recovery (Phase 5).
- Deletion of expired secret records (Phase 6).

## Toolchain

TypeScript 7.1 (strict), Vitest 5, npm workspaces, Node 24 LTS in CI on Ubuntu and Windows. A separate CI job runs the database tests on PostgreSQL 18.

Migrations are plain SQL files in `apps/server/migrations`, applied by a small runner that refuses a file edited after it was applied.
