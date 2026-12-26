-- Phase 2 schema. Secrets (allegiance, ballots, scores) live here and reach a client only through a view builder.

CREATE TABLE rooms (
  id          uuid PRIMARY KEY,
  status      text NOT NULL CHECK (status IN ('lobby', 'in-match', 'finished', 'closed')),
  untimed     boolean NOT NULL,
  host_seat   smallint NOT NULL CHECK (host_seat BETWEEN 1 AND 5),
  created_at  timestamptz NOT NULL,
  updated_at  timestamptz NOT NULL,
  closed_at   timestamptz,
  CHECK ((status = 'closed') = (closed_at IS NOT NULL))
);

CREATE TABLE seats (
  room_id    uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  seat       smallint NOT NULL CHECK (seat BETWEEN 1 AND 5),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 24),
  ready      boolean NOT NULL DEFAULT false,
  joined_at  timestamptz NOT NULL,
  PRIMARY KEY (room_id, seat)
);
CREATE UNIQUE INDEX seats_unique_name ON seats (room_id, lower(name));

-- Only a SHA-256 hash of each bearer token is stored.
CREATE TABLE sessions (
  id          uuid PRIMARY KEY,
  room_id     uuid NOT NULL,
  seat        smallint NOT NULL,
  token_hash  bytea NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  FOREIGN KEY (room_id, seat) REFERENCES seats ON DELETE CASCADE
);
CREATE UNIQUE INDEX sessions_one_live_per_seat ON sessions (room_id, seat) WHERE revoked_at IS NULL;

CREATE TABLE invitations (
  id               uuid PRIMARY KEY,
  room_id          uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  token_hash       bytea NOT NULL UNIQUE,
  created_at       timestamptz NOT NULL,
  expires_at       timestamptz NOT NULL,
  used_at          timestamptz,
  used_command_id  uuid,
  -- Becomes null if the seat is vacated, which ends the join retry window.
  used_session_id  uuid REFERENCES sessions ON DELETE SET NULL,
  CHECK ((used_at IS NULL) = (used_command_id IS NULL))
);
CREATE INDEX invitations_room ON invitations (room_id);

CREATE TABLE command_receipts (
  session_id    uuid NOT NULL REFERENCES sessions ON DELETE CASCADE,
  command_id    uuid NOT NULL,
  command_type  text NOT NULL,
  payload_hash  bytea NOT NULL,
  response      jsonb NOT NULL,
  created_at    timestamptz NOT NULL,
  PRIMARY KEY (session_id, command_id)
);

CREATE TABLE matches (
  id              uuid PRIMARY KEY,
  room_id         uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  number          smallint NOT NULL CHECK (number >= 1),
  variant         text NOT NULL CHECK (variant IN ('A', 'B', 'C')),
  status          text NOT NULL CHECK (status IN ('round-open', 'replay-pending', 'completed', 'unranked')),
  round_number    smallint NOT NULL CHECK (round_number BETWEEN 1 AND 4),
  attempt         smallint NOT NULL CHECK (attempt BETWEEN 1 AND 2),
  insider_first   smallint NOT NULL CHECK (insider_first BETWEEN 1 AND 5),
  insider_second  smallint CHECK (insider_second BETWEEN 1 AND 5),
  started_at      timestamptz NOT NULL,
  ended_at        timestamptz,
  UNIQUE (room_id, number),
  CHECK (insider_second <> insider_first),
  -- The second insider is stored in the same transaction that resolves round two.
  CHECK ((insider_second IS NOT NULL) = (round_number > 2)),
  CHECK ((status IN ('completed', 'unranked')) = (ended_at IS NOT NULL))
);
CREATE UNIQUE INDEX matches_one_live_per_room ON matches (room_id) WHERE ended_at IS NULL;

CREATE TABLE job_assignments (
  match_id  uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
  seat      smallint NOT NULL CHECK (seat BETWEEN 1 AND 5),
  job       text NOT NULL CHECK (job IN ('communications', 'intelligence', 'systems', 'navigation', 'commander')),
  PRIMARY KEY (match_id, seat),
  UNIQUE (match_id, job)
);

CREATE TABLE round_attempts (
  match_id         uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
  round_number     smallint NOT NULL CHECK (round_number BETWEEN 1 AND 4),
  attempt          smallint NOT NULL CHECK (attempt BETWEEN 1 AND 2),
  phase_id         uuid NOT NULL UNIQUE,
  opened_at        timestamptz NOT NULL,
  ballot_deadline  timestamptz,
  closed_at        timestamptz,
  PRIMARY KEY (match_id, round_number, attempt)
);
CREATE UNIQUE INDEX round_attempts_one_open ON round_attempts (match_id) WHERE closed_at IS NULL;

CREATE TABLE ballots (
  match_id      uuid NOT NULL,
  round_number  smallint NOT NULL,
  attempt       smallint NOT NULL,
  seat          smallint NOT NULL CHECK (seat BETWEEN 1 AND 5),
  route         text NOT NULL CHECK (route IN ('Amber', 'Blue', 'Cedar')),
  revision      integer NOT NULL CHECK (revision >= 1),
  accepted_at   timestamptz NOT NULL,
  PRIMARY KEY (match_id, round_number, attempt, seat),
  FOREIGN KEY (match_id, round_number, attempt) REFERENCES round_attempts ON DELETE CASCADE
);

CREATE TABLE round_results (
  match_id       uuid NOT NULL,
  round_number   smallint NOT NULL,
  attempt        smallint NOT NULL,
  chosen_route   text NOT NULL CHECK (chosen_route IN ('Amber', 'Blue', 'Cedar')),
  correct_route  text NOT NULL CHECK (correct_route IN ('Amber', 'Blue', 'Cedar')),
  success        boolean NOT NULL CHECK (success = (chosen_route = correct_route)),
  tally          jsonb NOT NULL,
  tied           boolean NOT NULL,
  resolved_at    timestamptz NOT NULL,
  PRIMARY KEY (match_id, round_number),
  FOREIGN KEY (match_id, round_number, attempt) REFERENCES round_attempts ON DELETE CASCADE
);

CREATE TABLE scores (
  match_id      uuid NOT NULL,
  round_number  smallint NOT NULL,
  seat          smallint NOT NULL CHECK (seat BETWEEN 1 AND 5),
  allegiance    text NOT NULL CHECK (allegiance IN ('loyal', 'insider')),
  earned        smallint NOT NULL CHECK (earned BETWEEN 0 AND 2),
  available     smallint NOT NULL CHECK (available BETWEEN 1 AND 2),
  reason        text NOT NULL CHECK (reason IN ('route-correct', 'route-wrong', 'team-misled', 'deception-failed')),
  PRIMARY KEY (match_id, round_number, seat),
  FOREIGN KEY (match_id, round_number) REFERENCES round_results ON DELETE CASCADE
);
