import type { LiveRoomView, MatchView } from '@inside-man/contracts';
import { useEffect, useState } from 'react';
import { CrewRow } from '../../components/CrewRow.js';
import { SeaChart } from '../../components/SeaChart.js';
import { Problem } from '../../components/ui.js';
import type { Send } from '../../state/room.js';
import { useCommand } from '../useCommand.js';
import { Ballot } from './Ballot.js';
import { Outcome } from './Outcome.js';
import { PhaseBar } from './PhaseBar.js';
import { ReportBoard } from './ReportBoard.js';
import { ReportForm } from './ReportForm.js';
import { SealedOrders } from './SealedOrders.js';
import { useMood } from './useMood.js';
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
  // A new phase starts at the top, and a refusal from the last one no longer applies.
  useEffect(() => {
    setProblem('');
    document.documentElement.scrollTop = 0;
  }, [match.phaseId, setProblem]);
  const [urgent, setUrgent] = useState(false);
  useMood(match, urgent);
  const me = view.players.find((player) => player.seat === view.seat)!;
  const frozen = offline || match.paused !== null;
  const last = match.results.at(-1);
  const done = match.doneSeats.includes(view.seat);
  const mustVote = match.phase === 'ballot' && !match.you.ballot;
  // On a phone the vote and the result go above the private file, so neither is missed.
  const stageFirst = match.phase === 'ballot' || match.phase === 'result';

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pb-16">
      <PhaseBar
        match={match}
        offset={offset}
        host={me.host}
        disabled={offline || busy}
        onPause={(pause) => run(pause ? 'room.pause' : 'room.resume', {})}
        onUrgent={setUrgent}
      />
      <Voyage results={match.results} current={match.round} />
      <CrewRow view={view} />

      {match.paused && (
        <p role="status" className="glass border-2 border-fog p-4 text-center text-lg font-bold">
          {match.paused.reason === 'quorum'
            ? 'Fewer than three votes came in. This round will be replayed when the host resumes.'
            : 'The host paused the match.'}
        </p>
      )}
      <Problem>{problem}</Problem>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <div className={`flex flex-col gap-6 ${stageFirst ? 'max-lg:order-2' : ''}`}>
          {me.job && (
            // A new phase seals the file again, so a new allegiance never appears unasked.
            <SealedOrders key={match.phaseId} job={me.job} allegiance={match.you.allegiance} card={match.you.card} />
          )}
        </div>

        <div className="flex flex-col gap-6">
          {match.phase === 'briefing' && (
            <section aria-label="Briefing" className="glass rise p-4">
              <h2 className="text-4xl">A crew is stranded out there</h2>
              <p className="mt-2 mb-3 text-lg">
                Read your orders without letting anyone see. Discussion starts
                {view.untimed ? ' when all five of you are ready.' : ' when the clock runs out.'}
              </p>
              <SeaChart />
            </section>
          )}
          {match.phase === 'handoff' && (
            <section aria-label="Handoff" className="rise py-6 text-center">
              <h2 className="announce text-6xl text-flare sm:text-7xl">The insider has changed</h2>
              <p className="mx-auto mt-4 max-w-md text-lg">
                Everyone, open your orders again, in private. One of you has just become the insider and the
                previous one is loyal from now on.
              </p>
            </section>
          )}
          {match.phase === 'ballot' && <Ballot key={match.phaseId} match={match} send={send} disabled={frozen} />}
          {match.phase === 'result' && last && <Outcome key={match.phaseId} result={last} />}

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
        </div>
      </div>
    </div>
  );
}
