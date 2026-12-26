import type { LiveRoomView } from '@inside-man/contracts';
import { Check } from 'lucide-react';
import { JOB_NAMES } from '../../lib/text.js';

export function Crew({ view }: { view: LiveRoomView }) {
  return (
    <section aria-label="Crew">
      <h2 className="text-2xl">Crew</h2>
      <ul className="mt-2 divide-y divide-rail border-y border-rail">
        {view.players.map((player) => (
          <li key={player.seat} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1 truncate">
              <span className="font-bold">{player.name}</span>
              {player.seat === view.seat && <span className="text-haze"> (you)</span>}
              {player.host && <span className="text-haze">, host</span>}
            </span>
            {view.match?.doneSeats.includes(player.seat) && <Check aria-label="Ready to move on" className="text-cedar" size={18} />}
            {!view.connected.includes(player.seat) && <span className="text-sm text-flare">Offline</span>}
            <span className="text-sm text-haze">{player.job ? JOB_NAMES[player.job] : ''}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
