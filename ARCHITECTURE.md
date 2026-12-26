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
- Tokens are random 256-bit values; only SHA-256 hashes are stored. Sessions are bearer tokens rather than cookies, so there is no cross-site request forgery surface; script injection is guarded against by the content security policy.

## Live play

- `services/phases.ts` owns the phase order. Each step names the phase it leaves, so a repeat does nothing.
- The scheduler asks the database four times a second for phases past their deadline. No timer lives only in memory, so a restart loses none. It stops asking two minutes after the last connection and API request, by when every match left alone has paused, so a database that sleeps when unused can sleep.
- `/ping` answers without the database, for host health checks; `/health` also checks the database.
- `services/analytics.ts` sends anonymous events from the server after a change commits. Properties are a closed set, checked by a test.
- After a commit, services publish the room ID on `RoomEvents`. The gateway then reads one snapshot and sends each socket its own view. Nothing secret is ever broadcast to a room.
- Pushes for one room run one at a time, so an older view cannot arrive after a newer one.
- A push re-checks each session, which disconnects replaced, departed and expired sign-ins.
- `RoomEvents` and the rate limits are in memory, so live play needs a single server process.

## Dropouts and recovery

- The gateway records on each seat when its last connection went away (`absent_since`). It reads the live sockets at the moment it writes, so a quick drop and return cannot be stored out of order.
- The scheduler acts once when the 30-second grace ends: it pauses a running match and hands a missing host's role to the lowest connected seat. Jobs, allegiances, ballots and scores are not touched.
- On start-up the server pauses timed matches and gives every seat a fresh grace. Like the event bus, this assumes one server process.
- Only a seat's own holder can create its rejoin link. A host-issued link would let the host read another player's orders.
- A rematch returns the room to the lobby. Finished matches stay in the database with the names of who played them.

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
- The backdrop (`scene/`) is one WebGL fragment shader. `screens/match/useMood.ts` picks its mood from public view fields only, so the picture can never leak a secret. It draws at most about a million pixels at 30 frames a second, holds still for reduced motion or a machine that cannot keep up, and falls back to a CSS gradient without WebGL.
- `components/SeaChart.tsx` draws the three routes for the ballot, the result and the debrief. It is decoration: the route buttons and text carry the same information.

## Production

```
browser --HTTPS--> Caddy --> app (API, live play, built client) --> PostgreSQL
```

- One image holds the server and the built client (`Dockerfile`); `docker-compose.prod.yml` adds the database and Caddy. Only Caddy publishes ports.
- `http/client.ts` reads the client into memory at start-up and serves exact names only. Other non-server addresses get `index.html`.
- `http/security.ts` sets a content security policy that allows only this origin, plus `data:` images. The client must not add inline scripts, injected style elements or third-party files.
- With `TRUST_PROXY`, only the connecting proxy is believed about the visitor's address, so a forged `X-Forwarded-For` does not avoid rate limits.
- `services/retention.ts` deletes a room, with everything in it, once no sign-in, invitation or rejoin link can open it. The scheduler runs it hourly.

## Toolchain

TypeScript 7.1 (strict), Vitest 5, npm workspaces, Node 24 LTS in CI on Ubuntu and Windows. A separate CI job runs the database tests on PostgreSQL 18.

Migrations are plain SQL files in `apps/server/migrations`, applied by a small runner that refuses a file edited after it was applied.
