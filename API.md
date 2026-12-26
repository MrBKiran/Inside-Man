# API

JSON over HTTP. Request and response types live in `packages/contracts`. Live game events arrive with Socket.IO in Phase 3.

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
| `GET /health` | anyone | | 200 `{ status: "ok" }` or 503 |

- An invitation works once and expires after 60 minutes. Retrying a join with the same invitation, name and `commandId` returns a new token for the same seat and revokes the earlier one.
- Names are 1 to 24 characters and unique in the room, ignoring case.
- `RoomView` contains the lobby, everyone's public job, and only the caller's own allegiance and ballot.

## Errors

`{ "error": { "code", "message" } }`

| Status | Codes |
| --- | --- |
| 400 | `invalid-request` |
| 401 | `unauthorized` |
| 403 | `forbidden`, `forbidden-origin`, `invalid-invitation` |
| 404 | `not-found` |
| 409 | `room-full`, `name-taken`, `wrong-state`, `not-ready`, `command-reused` |
| 429 | `rate-limited`, `too-many-invitations` |
| 500, 503 | `server-error`, `unavailable` |

Limits per client address per minute: 10 room creations, 20 joins, 30 invitations, 300 requests overall.
