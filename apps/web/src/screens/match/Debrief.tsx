import { ROUTES, type DebriefView, type LiveRoomView, type Seat } from '@inside-man/contracts';
import type { ReactNode } from 'react';
import { RouteName } from '../../components/ui.js';
import { JOB_NAMES, REJECTIONS } from '../../lib/text.js';

interface Props {
  readonly view: LiveRoomView;
  readonly debrief: DebriefView;
  /** What to do next, shown under the last round. */
  readonly children?: ReactNode;
}

export function Debrief({ view, debrief, children }: Props) {
  const name = (seat: Seat) => view.players.find((player) => player.seat === seat)?.name ?? `Seat ${seat}`;
  const { team, insiders } = debrief;

  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 pb-16">
      <div>
        <h1 className={`text-6xl ${!team ? '' : team.rescued ? 'text-cedar' : 'text-flare'}`}>
          {!team ? 'Match abandoned' : team.rescued ? 'The crew is home' : 'The crew is still out there'}
        </h1>
        <p className="mt-3 text-lg">
          {team
            ? `Safe routes: ${team.correctRoutes} of 4. The crew needed three.`
            : 'Too few votes came in twice, so this match is not scored.'}
        </p>
      </div>

      <section aria-label="Insiders">
        <h2 className="text-3xl">Who was the insider</h2>
        <p className="mt-2 text-lg">
          Rounds 1 and 2: <strong>{name(insiders.first)}</strong>
        </p>
        {insiders.second !== null && (
          <p className="text-lg">
            Rounds 3 and 4: <strong>{name(insiders.second)}</strong>
          </p>
        )}
      </section>

      <section aria-label="Scores">
        <h2 className="text-3xl">Personal scores</h2>
        <table className="mt-2 w-full text-left">
          <thead className="text-haze">
            <tr className="border-b border-rail">
              <th className="py-2 font-normal">Player</th>
              <th className="font-normal">Job</th>
              <th className="text-right font-normal">Points</th>
              <th className="text-right font-normal">Share</th>
            </tr>
          </thead>
          <tbody>
            {[...debrief.players]
              .sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0))
              .map((player) => (
                <tr key={player.seat} className="border-b border-rail">
                  <th scope="row" className="py-2">
                    {name(player.seat)}
                  </th>
                  <td>{JOB_NAMES[debrief.jobs[player.seat]]}</td>
                  <td className="text-right tabular-nums">
                    {player.earned} of {player.available}
                  </td>
                  <td className="text-right tabular-nums">
                    {player.ratio === null ? 'None' : `${Math.round(player.ratio * 100)}%`}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      {debrief.rounds.map((round) => (
        <section key={`${round.round}-${round.attempt}`} aria-label={`Round ${round.round}`}>
          <h2 className="text-3xl">
            Round {round.round}: {round.success ? 'safe' : 'failed'}
          </h2>
          <p className="mt-1">
            The safe route was <RouteName route={round.correctRoute} className="font-bold" />. The table chose{' '}
            {round.chosenRoute}
            {round.tied ? ' on a tie' : ''}.
          </p>
          <p className="text-haze">
            Valid prefixes {round.validPrefixes.join(', ')}. Budget {round.budget}. Time limit {round.limit}{' '}
            minutes. Votes: {ROUTES.map((route) => `${route} ${round.tally[route]}`).join(', ')}.
          </p>
          <ul className="mt-2 divide-y divide-rail border-y border-rail">
            {round.evidence.map((entry) => (
              <li key={entry.route} className="grid grid-cols-[6rem_1fr] items-baseline gap-x-3 py-2 sm:grid-cols-[6rem_1fr_auto]">
                <RouteName route={entry.route} className="font-bold" />
                <span className="text-haze">
                  prefix {entry.prefix}, {entry.cost} energy, {entry.minutes} min
                </span>
                <span className={`col-start-2 sm:col-start-3 ${entry.rejections.length === 0 ? 'text-cedar' : 'text-flare'}`}>
                  {entry.rejections.length === 0 ? 'Safe' : entry.rejections.map((r) => REJECTIONS[r]).join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {children}
    </div>
  );
}
