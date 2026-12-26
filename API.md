# API

JSON over HTTP for joining, and Socket.IO for live play. Request and response types live in `packages/contracts`.

Authenticated calls send `Authorization: Bearer <sessionToken>`. A token belongs to one seat in one room, lasts 24 hours and is shown only once. The server stores its hash.

`commandId` is a UUID the client creates for an action and resends unchanged when retrying.

| Method and path | Who | Body | Success |
| --- | --- | --- | --- |
| `POST /v1/rooms` | anyone | `{ name, untimed? }` | 201 `{ roomId, seat: 1, sessionToken }` |
| `POST /v1/rooms/{roomId}/invitations` | host, in lobby | none | 201 `{ invitationToken, expiresAt }` |
| `POST /v1/rooms/{roomId}/join` | invitation holder | `{ invitationToken, name, commandId }` | 201 `{ roomId, seat, sessionToken }` |
| `GET /v1/rooms/{roomId}/me` | seat | | 200 `RoomView` |
| `PUT /v1/rooms/{roomId}/ready` | seat, in lobby | `{ ready, commandId }` | 200 `{ ready }` |
| `POST /v1/rooms/{roomId}/start` | host, five ready seats | `{ commandId }` | 200 `{ started: true }` |
| `DELETE /v1/rooms/{roomId}/me` | seat, in lobby | | 204 |
| `POST /v1/rooms/{roomId}/me/recovery` | seat | none | 201 `{ recoveryToken, expiresAt }` |
| `POST /v1/rooms/{roomId}/recover` | rejoin link holder | `{ recoveryToken, commandId }` | 201 `{ roomId, seat, sessionToken }` |
| `GET /v1/rooms/{roomId}/history` | seat | | 200 `{ matches }` |
| `GET /health` | anyone | | 200 `{ status: "ok" }` or 503 |
| `GET /ping` | anyone | | 200 `{ status: "ok" }`. Never reads the database, for host health checks. Not rate limited |

- An invitation works once and expires after 60 minutes. Retrying a join with the same invitation, name and `commandId` returns a new token for the same seat and revokes the earlier one.
- A rejoin link is made by the seat's own holder, works once within 24 hours, and replaces that holder's earlier unused link. Using it revokes the seat's previous sign-in. Retrying with the same `commandId` works only until something else replaces the sign-in.
- History lists up to 20 finished matches the caller's seat played since joining, newest first, each with its player names and debrief.
- Names are 1 to 24 characters and unique in the room, ignoring case.
- `RoomView` contains the lobby, everyone's public job, public results and reports, and only the caller's own allegiance, evidence card and ballot. The debrief appears once the match has ended. Each of its rounds lists `scores`, the points every seat earned and could have earned in that round.

## Live connection

Connect with `auth: { roomId, sessionToken }`. A refused connection raises `connect_error` with `data.code` (`unauthorized`, `rate-limited`). Browser origins must be listed in `ALLOWED_ORIGINS`.

Every command needs an acknowledgement callback and gets `{ ok: true, data }` or `{ ok: false, error: { code, message } }`.

| Client sends | Who and when | Body |
| --- | --- | --- |
| `room.ready` | seat, in lobby | `{ ready, commandId }` |
| `match.start` | host, five ready seats | `{ commandId }` |
| `report.submit` | seat, discussion | `{ phaseId, report, commandId }`, at most 12 per round |
| `ballot.put` | seat, ballot | `{ phaseId, route, expectedRevision, commandId }` |
| `phase.done` | seat, untimed rooms | `{ phaseId, commandId }` (vote first during the ballot) |
| `room.pause`, `room.resume` | host, during a match | `{ commandId }` |
| `room.rematch` | host, after a match | `{ commandId }` |

`ballot.put` answers `{ accepted, revision }`, with a `reason` when refused.

A `report` is one of `{kind:"radio",route,prefix}`, `{kind:"validity",prefix,valid}`, `{kind:"cost",route,value}`, `{kind:"time",route,value}`, `{kind:"budget",value}` or `{kind:"limit",value}`. The server does not check it against the evidence.

| Server sends | When |
| --- | --- |
| `room.view` | On connect and after every change: the caller's `RoomView` plus `connected` seats |
| `phase.changed` | A new phase, a pause or a resume |
| `debrief.ready` | The match ended |
| `session.ended` | The sign-in was replaced, left or expired; the server then disconnects |

One sign-in may hold three connections. A connection may send 30 commands per 10 seconds, and one address may connect 60 times per minute.

### Phases

`briefing` 20s, `discussion` 120s, `ballot` 30s, `result` 15s, then the next round. A 30s `handoff` follows round two's result, and `ended` follows round four's. Untimed rooms have no deadlines; `match.doneNeeded` says how many must send `phase.done`. Fewer than three ballots pauses the room before one replay.

### Pauses and dropouts

`paused.reason` is `host`, `quorum`, `disconnect` or `restart`. Only the host resumes, and a resume issues a new `phaseId`.

A seat with no live connection has 30 seconds to return. Then a running match pauses (once per absence) and, if the seat was the host's, the lowest connected seat becomes host. A dead network is noticed within about 20 seconds. After a server restart timed matches are paused with the full phase length remaining.

## Errors

`{ "error": { "code", "message" } }`

| Status | Codes |
| --- | --- |
| 400 | `invalid-request` |
| 401 | `unauthorized` |
| 403 | `forbidden`, `forbidden-origin`, `invalid-invitation`, `invalid-recovery` |
| 404 | `not-found` |
| 409 | `room-full`, `name-taken`, `wrong-state`, `not-ready`, `command-reused`, `stale-phase` |
| 429 | `rate-limited`, `too-many-invitations`, `too-many-reports` |
| 500, 503 | `server-error`, `unavailable` |

In production the same server serves the web client: any other `GET` address outside `/v1`, `/socket.io`, `/health`, `/ping` and `/assets` returns the page. These do not count towards the limits.

A room and all its records are deleted within an hour of the last sign-in, invitation and rejoin link expiring.

Limits per client address per minute: 10 room creations, 20 joins, 30 invitations, 300 requests overall.
