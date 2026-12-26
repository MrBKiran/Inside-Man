import type { Allegiance, EvidenceCard, Job } from '@inside-man/contracts';
import { Eye, Fingerprint } from 'lucide-react';
import { useState } from 'react';
import { JOB_ICONS } from '../../components/CrewRow.js';
import { RouteName } from '../../components/ui.js';
import { ALLEGIANCE_TEXT, JOB_DUTIES, JOB_NAMES } from '../../lib/text.js';

interface Props {
  readonly job: Job;
  readonly allegiance: Allegiance;
  readonly card: EvidenceCard | null;
}

const row = 'flex items-baseline justify-between gap-4 border-b border-dashed border-ink/35 py-2';

function Evidence({ card }: { card: EvidenceCard }) {
  switch (card.job) {
    case 'communications':
      return (
        <ul>
          {card.messages.map((message) => (
            <li key={message.route} className={row}>
              <RouteName route={message.route} className="font-bold" />
              <span>
                prefix <strong className="text-3xl">{message.prefix}</strong> at {message.receivedAt}
              </span>
            </li>
          ))}
        </ul>
      );
    case 'intelligence':
      return (
        <>
          <p>Window {card.window}. Valid prefixes:</p>
          <p className="text-6xl font-bold tracking-widest">{card.validPrefixes.join(', ')}</p>
        </>
      );
    case 'systems':
      return (
        <>
          <p className="border-b border-dashed border-ink/35 pb-2">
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
          <p className="border-b border-dashed border-ink/35 pb-2">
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
 * Everything private sits inside one sealed file, because players often share a room. It looks the
 * same closed whatever it holds, and open, both allegiances use the same colours.
 */
export function SealedOrders({ job, allegiance, card }: Props) {
  const [held, setHeld] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = held || pinned;
  const release = () => setHeld(false);
  const Icon = JOB_ICONS[job];

  return (
    <section aria-label="Your orders" className="drop-shadow-[0_18px_30px_rgba(0,0,0,0.55)]">
      {/* the folder's tab */}
      <div aria-hidden className="paper ml-4 h-4 w-28 [clip-path:polygon(8%_0,92%_0,100%_100%,0_100%)]" />
      <div className="paper">
        <div className="flex items-stretch">
          <button
            type="button"
            className="flex min-h-24 flex-1 touch-none select-none items-center gap-4 px-4 text-left"
            onPointerDown={() => setHeld(true)}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
            onKeyDown={(event) => (event.key === ' ' || event.key === 'Enter') && setHeld(true)}
            onKeyUp={release}
            onBlur={release}
            onContextMenu={(event) => event.preventDefault()}
          >
            {/* a wax seal that breaks while the file is open */}
            <span
              className={`grid size-16 flex-none place-items-center rounded-full bg-stamp text-paper shadow-[inset_0_0_0_4px_rgb(0_0_0/0.18),0_3px_6px_rgb(0_0_0/0.35)] transition-transform ${
                open ? 'scale-90' : ''
              }`}
            >
              {open ? <Eye aria-hidden size={28} /> : <Fingerprint aria-hidden size={32} />}
            </span>
            <span className="font-display text-2xl leading-none font-black">Hold to read your orders</span>
          </button>
          <button
            type="button"
            className="border-l border-dashed border-ink/40 px-3 text-sm font-bold"
            aria-pressed={pinned}
            onClick={() => setPinned(!pinned)}
          >
            {pinned ? 'Seal' : 'Keep open'}
          </button>
        </div>

        {open && (
          <div className="unfold border-t-2 border-ink/40 px-5 py-5 font-typed">
            <p className="stamp">{ALLEGIANCE_TEXT[allegiance].title}</p>
            <p className="mt-3">{ALLEGIANCE_TEXT[allegiance].detail}</p>
            <h2 className="mt-5 flex items-center gap-2 text-3xl">
              <Icon aria-hidden size={26} />
              {JOB_NAMES[job]}
            </h2>
            <p className="mb-3">{card ? JOB_DUTIES[job] : 'Your next evidence arrives with the next briefing.'}</p>
            {card && <Evidence card={card} />}
          </div>
        )}
      </div>
    </section>
  );
}
