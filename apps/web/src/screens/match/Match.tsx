import type { LiveRoomView, MatchView } from '@inside-man/contracts';
import { useEffect } from 'react';
import { Problem } from '../../components/ui.js';
import type { Send } from '../../state/room.js';
import { useCommand } from '../useCommand.js';
import { Ballot } from './Ballot.js';
import { Crew } from './Crew.js';
import { Outcome } from './Outcome.js';
import { PhaseBar } from './PhaseBar.js';
import { ReportBoard } from './ReportBoard.js';
import { ReportForm } from './ReportForm.js';
import { SealedOrders } from './SealedOrders.js';
import { Voyage } from './Voyage.js';

interface Props {
  readonly view: LiveRoomView;
  readonly match: MatchView;
  readonly offset: number;
  readonly send: Send;
  readonly offline: boolean;
}

export function Match({ view, match, offset, send, offline }: Props) {
  const { run, busy, problem, setProblem } = useCommand(send);
  // A refusal from the last phase no longer applies.
  useEffect(() => setProblem(''), [match.phaseId, setProblem]);
  const me = view.players.find((player) => player.seat === view.seat)!;
  const frozen = offline || match.paused !== null;
  const last = match.results.at(-1);
  const done = match.doneSeats.includes(view.seat);
  const mustVote = match.phase === 'ballot' && !match.you.ballot;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 pb-16">
      <PhaseBar
        match={match}
        offset={offset}
        host={me.host}
        disabled={offline || busy}
        onPause={(pause) => run(pause ? 'room.pause' : 'room.resume', {})}
      />

      {match.paused && (
        <p role="status" className="border-4 border-fog p-4 text-lg font-bold">
          {match.paused.reason === 'quorum'
            ? 'Fewer than three votes came in. This round will be replayed when the host resumes.'
            : 'The host paused the match.'}
        </p>
      )}
      <Problem>{problem}</Problem>

      <Voyage results={match.results} current={match.round} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          {me.job && (
            // A new phase seals the slip again, so a new allegiance never appears unasked.
            <SealedOrders key={match.phaseId} job={me.job} allegiance={match.you.allegiance} card={match.you.card} />
          )}
          <div className="hidden lg:block">
            <Crew view={view} />
          </div>
        </div>

        <div className="flex flex-col gap-6">
          {match.phase === 'briefing' && (
            <p className="text-lg">
              Read your orders without letting anyone see. Discussion starts
              {view.untimed ? ' when all five of you are ready.' : ' when the clock runs out.'}
            </p>
          )}
          {match.phase === 'handoff' && (
            <section aria-label="Handoff">
              <h2 className="text-4xl">The insider has changed</h2>
              <p className="mt-2 text-lg">
                Everyone, open your orders again, in private. One of you has just become the insider and the
                previous one is loyal from now on.
              </p>
            </section>
          )}
          {match.phase === 'ballot' && <Ballot key={match.phaseId} match={match} send={send} disabled={frozen} />}
          {match.phase === 'result' && last && <Outcome result={last} />}

          {view.untimed && match.phase !== 'ended' && (
            <button
              type="button"
              className="button w-full"
              disabled={frozen || busy || done || mustVote}
              onClick={() => run('phase.done', { phaseId: match.phaseId })}
            >
              {done ? 'Waiting for the others' : mustVote ? 'Vote to continue' : 'Ready to move on'} (
              {match.doneSeats.length} of 5)
            </button>
          )}

          {(match.phase === 'discussion' || match.phase === 'ballot') && (
            <ReportBoard reports={match.reports} players={view.players} />
          )}
          {match.phase === 'discussion' && (
            <ReportForm
              disabled={frozen || busy}
              onSend={async (report) => (await run('report.submit', { phaseId: match.phaseId, report })).ok}
            />
          )}
          <div className="lg:hidden">
            <Crew view={view} />
          </div>
        </div>
      </div>
    </div>
  );
}
