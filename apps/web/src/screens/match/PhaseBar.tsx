import { PHASE_SECONDS, type MatchView } from '@inside-man/contracts';
import { Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatClock, remainingMs } from '../../lib/clock.js';
import { PHASE_NAMES } from '../../lib/text.js';

interface Props {
  readonly match: MatchView;
  readonly offset: number;
  readonly host: boolean;
  readonly disabled: boolean;
  onPause(paused: boolean): void;
  /** Told when the last ten seconds begin and end. */
  onUrgent(urgent: boolean): void;
}

export function PhaseBar({ match, offset, host, disabled, onPause, onUrgent }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (match.paused || !match.endsAt) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [match.endsAt, match.paused, match.phaseId]);

  const left = remainingMs(match, offset, now);
  const total = match.phase === 'ended' ? 0 : PHASE_SECONDS[match.phase] * 1000;
  const urgent = left !== null && left <= 10_000 && !match.paused;
  const counting = match.phase === 'discussion' || match.phase === 'ballot';
  useEffect(() => onUrgent(urgent && counting), [urgent, counting, onUrgent]);

  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-haze">
          Round {match.round} of 4{match.attempt > 1 ? ', replay' : ''}
        </p>
        <h1 key={match.phaseId} className="announce text-5xl sm:text-7xl" aria-live="polite">
          {PHASE_NAMES[match.phase]}
        </h1>
      </div>
      <div className="flex flex-none items-center gap-3">
        {host && (
          <button
            type="button"
            className="button button-quiet px-3"
            disabled={disabled}
            onClick={() => onPause(!match.paused)}
          >
            {match.paused ? <Play aria-hidden size={18} /> : <Pause aria-hidden size={18} />}
            <span className="sr-only sm:not-sr-only">{match.paused ? 'Resume' : 'Pause'}</span>
          </button>
        )}
        {left === null ? (
          <span className="max-w-16 text-right text-sm text-haze">No time limit</span>
        ) : (
          <span className="relative grid size-24 place-items-center">
            {/* the ring drains as the phase runs out */}
            <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
              <circle cx="50" cy="50" r="45" fill="rgb(6 18 28 / 0.75)" stroke="#2b4b5f" strokeWidth="6" />
              <circle
                key={match.phaseId}
                cx="50"
                cy="50"
                r="45"
                fill="none"
                pathLength="1"
                stroke={urgent ? '#ff705c' : '#eaf0ee'}
                strokeWidth="6"
                strokeDasharray="1"
                strokeDashoffset={total > 0 ? 1 - Math.min(1, left / total) : 1}
                className="transition-[stroke-dashoffset] duration-300 ease-linear"
              />
            </svg>
            <span
              role="timer"
              aria-label="Time left"
              className={`relative font-display text-3xl font-black tabular-nums ${urgent ? 'pulse text-flare' : ''}`}
            >
              {formatClock(left)}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
