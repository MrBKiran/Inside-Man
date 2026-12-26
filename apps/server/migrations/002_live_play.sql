-- Phase 3: phase timers, pause, untimed "continue" marks and public reports.

-- A match started under Phase 2 had no timers and no way to vote, so it cannot be resumed.
UPDATE round_attempts SET closed_at = now() WHERE closed_at IS NULL;
UPDATE rooms SET status = 'finished', updated_at = now() WHERE status = 'in-match';
UPDATE matches SET status = 'unranked', ended_at = now() WHERE ended_at IS NULL;

ALTER TABLE matches
  ADD COLUMN phase text NOT NULL DEFAULT 'ended'
    CHECK (phase IN ('briefing', 'discussion', 'ballot', 'result', 'handoff', 'ended')),
  -- Changes with every phase and after every resume; commands must quote it.
  ADD COLUMN phase_id uuid NOT NULL DEFAULT gen_random_uuid(),
  -- Null while paused, in untimed rooms and after the end.
  ADD COLUMN phase_ends_at timestamptz,
  ADD COLUMN pause_reason text CHECK (pause_reason IN ('host', 'quorum')),
  ADD COLUMN pause_remaining_ms integer CHECK (pause_remaining_ms >= 0),
  ADD CHECK (pause_reason IS NULL OR phase_ends_at IS NULL),
  ADD CHECK (pause_remaining_ms IS NULL OR pause_reason IS NOT NULL),
  ADD CHECK (phase <> 'ended' OR ended_at IS NOT NULL);
ALTER TABLE matches ALTER COLUMN phase DROP DEFAULT, ALTER COLUMN phase_id DROP DEFAULT;
CREATE INDEX matches_due ON matches (phase_ends_at) WHERE phase_ends_at IS NOT NULL;

-- The match's current phase replaces the single per-round deadline.
ALTER TABLE round_attempts DROP COLUMN phase_id, DROP COLUMN ballot_deadline;

-- Untimed rooms move on once all five seats have said they are ready to.
CREATE TABLE phase_done (
  match_id  uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
  phase_id  uuid NOT NULL,
  seat      smallint NOT NULL CHECK (seat BETWEEN 1 AND 5),
  PRIMARY KEY (match_id, phase_id, seat)
);

CREATE TABLE public_reports (
  id            uuid PRIMARY KEY,
  match_id      uuid NOT NULL,
  round_number  smallint NOT NULL,
  attempt       smallint NOT NULL,
  seat          smallint NOT NULL CHECK (seat BETWEEN 1 AND 5),
  body          jsonb NOT NULL,
  created_at    timestamptz NOT NULL,
  -- Keeps reports in the order they were made, even within one clock tick.
  position      bigint GENERATED ALWAYS AS IDENTITY,
  FOREIGN KEY (match_id, round_number, attempt) REFERENCES round_attempts ON DELETE CASCADE
);
CREATE INDEX public_reports_round ON public_reports (match_id, round_number);
