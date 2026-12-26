import type { RoundOutcome } from '@inside-man/contracts';
import { ROUTE_STYLES } from '../../lib/text.js';

export function Outcome({ result }: { result: RoundOutcome }) {
  return (
    <section aria-label="Result" className="py-6 text-center">
      <span aria-hidden className={`lamp outcome-lamp text-7xl ${ROUTE_STYLES[result.chosenRoute].text}`} />
      <p className="mt-6 text-haze">The crew took {result.chosenRoute}.</p>
      <h2 className={`text-5xl ${result.success ? 'text-cedar' : 'text-flare'}`}>
        {result.success ? 'They made it through' : 'That route failed'}
      </h2>
      {result.tied && <p className="mt-2 text-haze">The vote was tied, so the priority order decided it.</p>}
    </section>
  );
}
