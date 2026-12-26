/** The five players around the table, as tokens. */
import type { LiveRoomView, Seat } from '@inside-man/contracts';
import { Anchor, BatteryCharging, Check, Compass, RadioTower, ScanEye, type LucideIcon } from 'lucide-react';
import type { Job } from '@inside-man/contracts';
import { JOB_NAMES, JOB_SHORT } from '../lib/text.js';

export const JOB_ICONS: Record<Job, LucideIcon> = {
  communications: RadioTower,
  intelligence: ScanEye,
  systems: BatteryCharging,
  navigation: Compass,
  commander: Anchor,
};

const SEAT_NUMBERS: readonly Seat[] = [1, 2, 3, 4, 5];

export function CrewRow({ view }: { view: LiveRoomView }) {
  return (
    <ul aria-label="Crew" className="grid grid-cols-5 gap-1 text-center">
      {SEAT_NUMBERS.map((seat) => {
        const player = view.players.find((candidate) => candidate.seat === seat);
        if (!player) {
          return (
            <li key={seat} className="flex min-w-0 flex-col items-center gap-1">
              <span className="grid size-12 place-items-center rounded-full border-2 border-dashed sm:size-14 border-rail font-display text-2xl text-haze">
                {seat}
              </span>
              <span className="text-sm text-haze">Empty</span>
            </li>
          );
        }
        const Icon = player.job ? JOB_ICONS[player.job] : null;
        const online = view.connected.includes(seat);
        const ready = view.match ? view.match.doneSeats.includes(seat) : player.ready;
        const you = seat === view.seat;
        return (
          <li key={seat} className="rise flex min-w-0 flex-col items-center gap-1">
            <span
              className={`relative grid size-12 place-items-center sm:size-14 rounded-full border-2 bg-sea/80 ${
                !online ? 'border-flare' : ready ? 'border-cedar shadow-[0_0_18px_-2px_var(--color-cedar)]' : 'border-rail'
              } ${online ? '' : 'opacity-60'}`}
            >
              {Icon ? (
                <Icon aria-hidden size={26} />
              ) : (
                <span aria-hidden className="font-display text-2xl font-extrabold">
                  {[...player.name][0]!.toUpperCase()}
                </span>
              )}
              {ready && (
                <span className="absolute -right-1 -bottom-1 rounded-full bg-cedar p-0.5 text-sea">
                  <Check aria-hidden size={14} strokeWidth={4} />
                </span>
              )}
            </span>
            <span className={`w-full truncate text-sm font-bold ${you ? 'underline underline-offset-4' : ''}`}>
              {player.name}
            </span>
            <span className="w-full truncate text-xs text-haze">
              {!online ? (
                'Offline'
              ) : player.job ? (
                <abbr className="no-underline" title={JOB_NAMES[player.job]}>
                  {JOB_SHORT[player.job]}
                </abbr>
              ) : ready ? (
                'Ready'
              ) : (
                'Not ready'
              )}
            </span>
            <span className="sr-only">
              {you ? 'You. ' : ''}
              {player.host ? 'Host. ' : ''}
              {view.match && ready ? 'Ready to move on.' : ''}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
