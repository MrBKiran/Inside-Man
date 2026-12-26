import { ROUTES, type DebriefView, type LiveRoomView, type Seat } from '@inside-man/contracts';
import { useEffect, type ReactNode } from 'react';
import { Mark } from '../../components/Mark.js';
import { SeaChart } from '../../components/SeaChart.js';
import { RouteName } from '../../components/ui.js';
import { JOB_NAMES, REJECTIONS } from '../../lib/text.js';
import { useScene } from '../../scene/store.js';

interface Props {
  readonly view: LiveRoomView;
  readonly debrief: DebriefView;
  /** What to do next, shown under the last round. */
  readonly children?: ReactNode;
}

export function Debrief({ view, debrief, children }: Props) {
  const name = (seat: Seat) => view.players.find((player) => player.seat === seat)?.name ?? `Seat ${seat}`;
  const { team, insiders } = debrief;
  const setScene = useScene((state) => state.set);
  useEffect(() => {
    setScene(team?.rescued ? 'dawn' : 'storm');
    return () => setScene('calm');
  }, [setScene, team?.rescued]);

  /** Seats that were the insider during a round. */
  const insiderIn = (round: number) => (round <= 2 ? insiders.first : insiders.second);

  const halves = [
    { rounds: 'Rounds 1 and 2', seat: insiders.first },
    ...(insiders.second === null ? [] : [{ rounds: 'Rounds 3 and 4', seat: insiders.second }]),
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 pb-16">
      <div className="pt-6 pb-8 text-center [text-shadow:0_4px_24px_rgb(0_0_0/0.8)]">
        <h1 className="announce text-7xl sm:text-8xl">
          {!team ? 'Match abandoned' : team.rescued ? 'The crew is home' : 'The crew is still out there'}
        </h1>
        <p className="mt-4 text-xl">
          {team
            ? `Safe routes: ${team.correctRoutes} of 4. The crew needed three.`
            : 'Too few votes came in twice, so this match is not scored.'}
        </p>
      </div>

      <section aria-label="Insiders">
        <h2 className="mb-4 text-4xl">Who was the insider</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {halves.map((half, index) => (
            <div key={half.rounds} className="flip" style={{ animationDelay: `${0.8 + index * 1.1}s` }}>
              <div className="flip-front paper p-5">
                <p className="font-typed">{half.rounds}</p>
                <p className="font-display text-5xl font-black">{name(half.seat)}</p>
                <p className="stamp mt-2" style={{ animationDelay: `${1.7 + index * 1.1}s` }}>
                  Insider
                </p>
              </div>
              <div aria-hidden className="flip-back wax">
                <Mark size={72} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Scores" className="glass p-4">
        <h2 className="text-4xl">Personal scores</h2>
        <table className="mt-2 w-full text-left">
          <thead className="text-haze">
            <tr className="border-b border-rail">
              <th className="py-2 font-normal">Player</th>
              <th className="text-right font-normal">Points</th>
              <th className="w-2/5 pl-4 font-normal">Share</th>
            </tr>
          </thead>
          <tbody>
            {[...debrief.players]
              .sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0))
              .map((player) => (
                <tr key={player.seat} className="border-b border-rail/60">
                  <th scope="row" className="py-2">
                    <span className="block">{name(player.seat)}</span>
                    <span className="block text-sm font-normal text-haze">{JOB_NAMES[debrief.jobs[player.seat]]}</span>
                  </th>
                  <td className="text-right whitespace-nowrap tabular-nums">
                    {player.earned} of {player.available}
                  </td>
                  <td className="pl-4">
                    <span className="flex items-center gap-2 tabular-nums">
                      <span aria-hidden className="h-2 flex-1 bg-rail/60">
                        <span className="block h-full bg-fog" style={{ width: `${(player.ratio ?? 0) * 100}%` }} />
                      </span>
                      <span className="w-11 text-right">
                        {player.ratio === null ? 'None' : `${Math.round(player.ratio * 100)}%`}
                      </span>
                    </span>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      {debrief.rounds.map((round) => (
        <section key={`${round.round}-${round.attempt}`} aria-label={`Round ${round.round}`} className="glass p-4">
          <h2 className={`text-4xl ${round.success ? 'text-cedar' : 'text-flare'}`}>
            Round {round.round}: {round.success ? 'safe' : 'failed'}
          </h2>
          <p className="mt-2">
            The safe route was <RouteName route={round.correctRoute} className="font-bold" />. The table chose{' '}
            {round.chosenRoute}
            {round.tied ? ' on a tie' : ''}.
          </p>
          <p className="text-haze">
            Valid prefixes {round.validPrefixes.join(', ')}. Budget {round.budget}. Time limit {round.limit}{' '}
            minutes. Votes: {ROUTES.map((route) => `${route} ${round.tally[route]}`).join(', ')}.
          </p>
          <h3 className="mt-3 text-haze">Points this round</h3>
          <ul aria-label={`Points in round ${round.round}`} className="flex flex-wrap gap-x-5 gap-y-1">
            {round.scores.map((score) => (
              <li key={score.seat}>
                {name(score.seat)}
                {score.seat === insiderIn(round.round) ? ' (insider)' : ''}{' '}
                <span className="font-bold whitespace-nowrap tabular-nums">
                  {score.earned} of {score.available}
                </span>
              </li>
            ))}
          </ul>
          <SeaChart safe={round.correctRoute} className="mx-auto max-w-md" />
          <ul className="mt-2 divide-y divide-rail border-y border-rail">
            {round.evidence.map((entry) => (
              <li key={entry.route} className="grid grid-cols-[6rem_1fr] items-baseline gap-x-3 py-2 sm:grid-cols-[6rem_1fr_auto]">
                <RouteName route={entry.route} className="font-bold" />
                <span className="font-typed text-haze">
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
