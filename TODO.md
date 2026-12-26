# TODO

## Next: Phase 2, backend and database
- [ ] `apps/server` with Fastify, config validation and structured logging that excludes secrets
- [ ] PostgreSQL via Docker Compose; SQL migrations for room, seat, assignment, round_state, ballot, round_result, personal_score, command receipts
- [ ] Persist and restore `MatchState`; one transaction per phase change
- [ ] Idempotent commands (command ID and payload hash)
- [ ] Fake-clock tests: two concurrent closes give one result and five score rows; restart keeps assignments

## Later
- [ ] Phase 3: invitations, sessions, Socket.IO, per-seat views, server timers, payload leak tests
- [ ] Phase 4: web client, private evidence cards, public reports, debrief, untimed mode
- [ ] Phase 5: reconnect grace, pause and resume, host migration, restart recovery, rematch
- [ ] Phase 6: five-browser Playwright run, Docker, hosting, retention, pilot matches

## Content still to write (before Phase 4)
- [ ] Radio message timestamps (Communications card) and mission objective text (Commander card)
- [ ] Energy and reserve values for rounds 2-4 (the fixture gives only the budget)
