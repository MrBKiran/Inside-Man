import type { Allegiance, EvidenceCard, Job } from '@inside-man/contracts';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { RouteName } from '../../components/ui.js';
import { ALLEGIANCE_TEXT, JOB_DUTIES, JOB_NAMES } from '../../lib/text.js';

interface Props {
  readonly job: Job;
  readonly allegiance: Allegiance;
  readonly card: EvidenceCard | null;
}

const row = 'flex items-baseline justify-between gap-4 border-b border-ink/20 py-2';

function Evidence({ card }: { card: EvidenceCard }) {
  switch (card.job) {
    case 'communications':
      return (
        <ul>
          {card.messages.map((message) => (
            <li key={message.route} className={row}>
              <RouteName route={message.route} className="font-bold" />
              <span>
                prefix <strong className="font-display text-2xl">{message.prefix}</strong>, heard {message.receivedAt}
              </span>
            </li>
          ))}
        </ul>
      );
    case 'intelligence':
      return (
        <>
          <p>Window {card.window}. Valid prefixes:</p>
          <p className="font-display text-5xl font-extrabold">{card.validPrefixes.join(', ')}</p>
        </>
      );
    case 'systems':
      return (
        <>
          <p className="border-b border-ink/20 pb-2">
            {card.energy} energy available, {card.reserve} held in reserve. You can spend{' '}
            <strong>{card.energy - card.reserve}</strong>.
          </p>
          <ul>
            {card.costs.map((entry) => (
              <li key={entry.route} className={row}>
                <RouteName route={entry.route} className="font-bold" />
                <span>{entry.cost} energy</span>
              </li>
            ))}
          </ul>
        </>
      );
    case 'navigation':
      return (
        <>
          <p className="border-b border-ink/20 pb-2">
            Time limit: <strong>{card.limit} minutes</strong>.
          </p>
          <ul>
            {card.routes.map((entry) => (
              <li key={entry.route} className={row}>
                <RouteName route={entry.route} className="font-bold" />
                <span>{entry.minutes} minutes</span>
              </li>
            ))}
          </ul>
        </>
      );
    case 'commander':
      return (
        <>
          <p>{card.objective} A route is only safe if all of these hold:</p>
          <ul className="my-2 list-disc pl-5">
            {card.constraints.map((constraint) => (
              <li key={constraint}>{constraint}</li>
            ))}
          </ul>
          <p>If the vote is tied, the first of these wins: {card.tiePriority.join(', then ')}.</p>
        </>
      );
  }
}

/**
 * Everything private sits behind one sealed slip, because players often share a room.
 * It looks the same whatever it holds.
 */
export function SealedOrders({ job, allegiance, card }: Props) {
  const [held, setHeld] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = held || pinned;
  const release = () => setHeld(false);

  return (
    <section aria-label="Your orders" className="bg-slip text-ink">
      <div className="flex items-stretch">
        <button
          type="button"
          className="flex min-h-16 flex-1 touch-none select-none items-center gap-3 px-4 text-left"
          onPointerDown={() => setHeld(true)}
          onPointerUp={release}
          onPointerLeave={release}
          onPointerCancel={release}
          onKeyDown={(event) => (event.key === ' ' || event.key === 'Enter') && setHeld(true)}
          onKeyUp={release}
          onBlur={release}
          onContextMenu={(event) => event.preventDefault()}
        >
          {open ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
          <span className="font-display text-xl font-extrabold">Hold to read your orders</span>
        </button>
        <button
          type="button"
          className="border-l border-ink/30 px-4 text-sm font-bold"
          aria-pressed={pinned}
          onClick={() => setPinned(!pinned)}
        >
          {pinned ? 'Seal' : 'Keep open'}
        </button>
      </div>

      {open && (
        <div className="border-t-2 border-dashed border-ink/40 px-4 py-4">
          <p className="font-display text-3xl font-extrabold">{ALLEGIANCE_TEXT[allegiance].title}</p>
          <p>{ALLEGIANCE_TEXT[allegiance].detail}</p>
          <h2 className="mt-4 text-2xl">{JOB_NAMES[job]}</h2>
          <p className="mb-2">{card ? JOB_DUTIES[job] : 'Your next evidence arrives with the next briefing.'}</p>
          {card && <Evidence card={card} />}
        </div>
      )}
    </section>
  );
}
