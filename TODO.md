# TODO

## Next: Phase 3, multiplayer
- [ ] Socket.IO with session authentication; drop sockets when a session is replaced
- [ ] Phase timers (briefing, discussion, ballot, result, handoff) that call `closeRound` and `openNextRound`; recover them after a restart
- [ ] Ballots only during the ballot window; decide who closes an untimed round
- [ ] Per-seat evidence cards, public reports and debrief views; payload leak tests
- [ ] `room.pause` and `room.resume`

## Later
- [ ] Phase 4: web client, private evidence cards, public reports, debrief, untimed mode
- [ ] Phase 5: reconnect grace, host migration, restart recovery, rematch, seat recovery on a new device
- [ ] Phase 6: five-browser Playwright run, app container, hosting, content security policy, retention and deletion, pilot matches

## Content still to write (before Phase 4)
- [ ] Radio message timestamps (Communications card) and mission objective text (Commander card)
- [ ] Energy and reserve values for rounds 2-4 (the fixture gives only the budget)
