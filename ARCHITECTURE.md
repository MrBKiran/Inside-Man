# Architecture

One authoritative Node.js service decides everything. Browsers receive an explicit per-seat view and never the mission data, other seats' cards, ballots or allegiance.

## Packages

| Path | Contents | Added in |
| --- | --- | --- |
| `packages/engine` | Pure rules. No React, HTTP, Socket.IO, database, clock or ambient randomness. Server-only. | Phase 1 (done) |
| `packages/contracts` | Client-safe types and Zod schemas | Phase 2-3 |
| `apps/server` | Fastify, Socket.IO, PostgreSQL, sessions, timers, view builders | Phase 2-3 |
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
- Randomness is injected (`RandomSource`); the server will use `crypto.randomInt`. Time is passed in as `now`.
- Player mistakes return a result with a reason. Broken rules (bad deck, double close) throw `EngineError`.

## What later layers must add

- Authentication, seat sessions and superseded-session rejection.
- Command receipts so retries are safe, and one transaction per phase change.
- Database constraints for one ballot per round, attempt and seat, and one result per round.
- Persist `performHandoff`'s result before sending any briefing. Never redraw on restart.
- Require five occupied seats at each briefing.
- Per-seat projections built from an allowlist. `MatchState` is never serialized to a client.

## Toolchain

TypeScript 7.1 (strict), Vitest 5, npm workspaces, Node 24 LTS in CI on Ubuntu and Windows.
