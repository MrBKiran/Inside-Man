import type { RoundOutcome } from '@inside-man/contracts';
import { SeaChart } from '../../components/SeaChart.js';

export function Outcome({ result }: { result: RoundOutcome }) {
  return (
    <section aria-label="Result" className="glass p-4 text-center">
      <SeaChart voyage={{ route: result.chosenRoute, success: result.success }} />
      <p className="mt-2 text-haze">The crew took {result.chosenRoute}.</p>
      {/* The verdict lands as the ferry does. */}
      <h2
        className={`rise text-6xl [animation-delay:2.4s] ${result.success ? 'text-cedar' : 'text-flare'}`}
      >
        {result.success ? 'They made it through' : 'That route failed'}
      </h2>
      {result.tied && <p className="mt-2 text-haze">The vote was tied, so the priority order decided it.</p>}
    </section>
  );
}
