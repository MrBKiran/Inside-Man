import type { RoundOutcome } from '@inside-man/contracts';
import { RouteName } from '../../components/ui.js';

/** The four crossings in order, so the table can see how close it is to three safe ones. */
export function Voyage({ results, current }: { results: readonly RoundOutcome[]; current: number }) {
  return (
    <ol aria-label="Rounds" className="grid grid-cols-4 gap-1 text-sm">
      {[1, 2, 3, 4].map((round) => {
        const result = results.find((candidate) => candidate.round === round);
        return (
          <li
            key={round}
            aria-current={round === current ? 'step' : undefined}
            className={`border-t-4 pt-1 ${
              result ? (result.success ? 'border-cedar' : 'border-flare') : round === current ? 'border-fog' : 'border-rail'
            }`}
          >
            <span className="block text-haze">Round {round}</span>
            {result ? (
              <>
                <RouteName route={result.chosenRoute} />
                <span className={`block ${result.success ? 'text-cedar' : 'text-flare'}`}>
                  {result.success ? 'Safe' : 'Failed'}
                </span>
              </>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
