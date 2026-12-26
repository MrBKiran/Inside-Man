import type { RoundOutcome } from '@inside-man/contracts';
import { Check, X } from 'lucide-react';
import { ROUTE_STYLES } from '../../lib/text.js';

/** Four crossings on one line, so the table can see how close it is to three safe ones. */
export function Voyage({ results, current }: { results: readonly RoundOutcome[]; current: number }) {
  return (
    <ol aria-label="Rounds" className="grid grid-cols-4 text-center text-sm">
      {[1, 2, 3, 4].map((round) => {
        const result = results.find((candidate) => candidate.round === round);
        const here = round === current && !result;
        return (
          <li key={round} aria-current={round === current ? 'step' : undefined} className="relative">
            {round > 1 && <span aria-hidden className="absolute top-3.5 right-[calc(50%+1.25rem)] h-px w-[calc(100%-2.5rem)] bg-rail" />}
            <span
              aria-hidden
              className={`relative mx-auto grid size-7 rotate-45 place-items-center border-2 ${
                result
                  ? result.success
                    ? 'border-cedar bg-cedar text-sea'
                    : 'border-flare bg-flare text-sea'
                  : here
                    ? 'border-fog bg-sea shadow-[0_0_16px_var(--color-fog)]'
                    : 'border-rail bg-sea'
              }`}
            >
              <span className="-rotate-45">
                {result && (result.success ? <Check size={16} strokeWidth={4} /> : <X size={16} strokeWidth={4} />)}
              </span>
            </span>
            <span className={`mt-2 block ${here ? 'font-bold' : 'text-haze'}`}>Round {round}</span>
            {result && (
              <span className={`block ${ROUTE_STYLES[result.chosenRoute].text}`}>
                {result.chosenRoute}
                <span className="sr-only">, {result.success ? 'safe' : 'failed'}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
