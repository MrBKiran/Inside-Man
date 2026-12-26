-- Phase 5: dropouts, seat recovery and match history.

ALTER TABLE seats
  -- When the seat's last live connection went away. Null while it is connected.
  ADD COLUMN absent_since timestamptz,
  -- Set once the reconnect grace has run out and been acted on.
  ADD COLUMN gone boolean NOT NULL DEFAULT false,
  ADD CHECK (NOT gone OR absent_since IS NOT NULL);
UPDATE seats SET absent_since = now();
CREATE INDEX seats_in_grace ON seats (absent_since) WHERE absent_since IS NOT NULL AND NOT gone;

ALTER TABLE matches
  DROP CONSTRAINT matches_pause_reason_check,
  ADD CONSTRAINT matches_pause_reason_check
    CHECK (pause_reason IN ('host', 'quorum', 'disconnect', 'restart'));

-- Who sat where when the match started. Seats can change hands between rematches.
CREATE TABLE match_players (
  match_id  uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
  seat      smallint NOT NULL CHECK (seat BETWEEN 1 AND 5),
  name      text NOT NULL,
  PRIMARY KEY (match_id, seat)
);
INSERT INTO match_players (match_id, seat, name)
SELECT m.id, s.seat, s.name FROM matches m JOIN seats s ON s.room_id = m.room_id;

-- A link a player keeps to get their own seat back on another device. Only its hash is stored.
CREATE TABLE seat_recoveries (
  id               uuid PRIMARY KEY,
  room_id          uuid NOT NULL,
  seat             smallint NOT NULL,
  token_hash       bytea NOT NULL UNIQUE,
  created_at       timestamptz NOT NULL,
  expires_at       timestamptz NOT NULL,
  used_at          timestamptz,
  used_command_id  uuid,
  used_session_id  uuid REFERENCES sessions ON DELETE SET NULL,
  CHECK ((used_at IS NULL) = (used_command_id IS NULL)),
  FOREIGN KEY (room_id, seat) REFERENCES seats ON DELETE CASCADE
);
CREATE UNIQUE INDEX seat_recoveries_one_unused ON seat_recoveries (room_id, seat) WHERE used_at IS NULL;
