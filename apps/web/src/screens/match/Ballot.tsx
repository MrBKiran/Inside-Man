import { ROUTES, type MatchView, type Route } from '@inside-man/contracts';
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { SeaChart } from '../../components/SeaChart.js';
import { Problem } from '../../components/ui.js';
import { ROUTE_STYLES } from '../../lib/text.js';
import type { Send } from '../../state/room.js';

const REFUSALS = {
  'invalid-seat': 'This seat cannot vote.',
  'stale-phase': 'Voting has closed.',
  'deadline-passed': 'Too late. Voting has closed.',
  'invalid-route': 'That route does not exist.',
  'revision-conflict': 'Your vote changed on another screen. Choose again.',
} as const;

interface Props {
  readonly match: MatchView;
  readonly send: Send;
  readonly disabled: boolean;
}

export function Ballot({ match, send, disabled }: Props) {
  const [sending, setSending] = useState<Route | null>(null);
  const [problem, setProblem] = useState('');
  /** The server may confirm a vote before the next view arrives. */
  const [confirmed, setConfirmed] = useState<{ phaseId: string; route: Route | null; revision: number } | null>(null);
  const stored = match.you.ballot;
  const newer = confirmed?.phaseId === match.phaseId && confirmed.revision > (stored?.revision ?? 0) ? confirmed : null;
  const chosen = newer ? newer.route : (stored?.route ?? null);
  const revision = newer ? newer.revision : (stored?.revision ?? 0);
  const closed = disabled || sending !== null;

  async function vote(route: Route) {
    setSending(route);
    setProblem('');
    const reply = await send('ballot.put', { phaseId: match.phaseId, route, expectedRevision: revision });
    setSending(null);
    if (!reply.ok) return setProblem(reply.error.message);
    if (reply.data.accepted) {
      setConfirmed({ phaseId: match.phaseId, route, revision: reply.data.revision });
    } else {
      setProblem(REFUSALS[reply.data.reason]);
    }
  }

  return (
    <section aria-label="Your vote" className="glass space-y-3 p-4">
      <h2 className="text-4xl">Which route?</h2>
      <div className="grid grid-cols-3 gap-2">
        {ROUTES.map((route) => (
          <button
            key={route}
            type="button"
            aria-pressed={chosen === route}
            disabled={closed}
            onClick={() => vote(route)}
            className={`flex min-h-18 flex-col items-center justify-center gap-2 border-2 transition-[background-color,translate] ${ROUTE_STYLES[route].border} ${
              chosen === route ? `${ROUTE_STYLES[route].bg} -translate-y-1 text-sea` : 'bg-sea/70'
            }`}
          >
            <span aria-hidden className={`lamp text-xl ${chosen === route ? 'text-sea' : ROUTE_STYLES[route].text}`} />
            <span className="font-display text-3xl font-black">{route}</span>
          </button>
        ))}
      </div>
      <SeaChart selected={chosen} onPick={closed ? undefined : vote} />
      <p role="status" className="flex items-start gap-2 text-haze">
        {chosen && <Lock aria-hidden size={18} className="mt-0.5 flex-none" />}
        {chosen
          ? `Your vote is sealed: ${chosen}. You can change it until voting closes.`
          : 'Nobody sees your vote. Three votes are needed for the round to count.'}
      </p>
      <Problem>{problem}</Problem>
    </section>
  );
}
