import type { PastMatch, Seat, SeatCredentials } from '@inside-man/contracts';
import { useEffect, useState } from 'react';
import { fetchHistory } from '../api/http.js';
import { Problem } from '../components/ui.js';

function Entry({ match }: { match: PastMatch }) {
  const { debrief } = match;
  const name = (seat: Seat) => match.players.find((player) => player.seat === seat)?.name ?? `Seat ${seat}`;
  const headline = !debrief.team
    ? 'abandoned, not scored'
    : `${debrief.team.rescued ? 'crew rescued' : 'crew lost'}, ${debrief.team.correctRoutes} of 4 routes safe`;

  return (
    <details className="border-b border-rail py-2">
      <summary>
        Match {match.number}: {headline}
      </summary>
      <p className="mt-2">
        Insider, rounds 1 and 2: <strong>{name(debrief.insiders.first)}</strong>
        {debrief.insiders.second !== null && (
          <>
            . Rounds 3 and 4: <strong>{name(debrief.insiders.second)}</strong>
          </>
        )}
      </p>
      <ul className="mt-2 text-haze">
        {debrief.rounds.map((round) => (
          <li key={`${round.round}-${round.attempt}`}>
            Round {round.round}: the table chose {round.chosenRoute}, the safe route was {round.correctRoute}.
          </li>
        ))}
      </ul>
      <ul className="mt-2">
        {debrief.players.map((player) => (
          <li key={player.seat}>
            {name(player.seat)}: {player.earned} of {player.available} points
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Finished matches in this room. Renders nothing until there is one. */
export function PastMatches({ seat }: { seat: SeatCredentials }) {
  const [matches, setMatches] = useState<readonly PastMatch[]>([]);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let current = true;
    fetchHistory(seat).then(
      (history) => current && setMatches(history.matches),
      (error: Error) => current && setProblem(error.message),
    );
    return () => {
      current = false;
    };
  }, [seat]);

  if (matches.length === 0 && !problem) return null;
  return (
    <section aria-label="Past matches" className="mx-auto max-w-xl px-4 pb-8">
      <div className="glass p-4">
      <h2 className="text-3xl">Past matches</h2>
      <Problem>{problem}</Problem>
      <div className="mt-2 border-t border-rail">
        {matches.map((match) => (
          <Entry key={match.number} match={match} />
        ))}
      </div>
      </div>
    </section>
  );
}
