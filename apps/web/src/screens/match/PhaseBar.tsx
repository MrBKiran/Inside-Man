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
}

export function PhaseBar({ match, offset, host, disabled, onPause }: Props) {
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

  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl" aria-live="polite">
            {PHASE_NAMES[match.phase]}
          </h1>
          <p className="text-haze">
            Round {match.round} of 4{match.attempt > 1 ? ', replay' : ''}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {left === null ? (
            <span className="text-haze">No time limit</span>
          ) : (
            <span
              role="timer"
              aria-label="Time left"
              className={`font-display text-5xl font-extrabold tabular-nums ${urgent ? 'text-flare' : ''}`}
            >
              {formatClock(left)}
            </span>
          )}
          {host && (
            <button
              type="button"
              className="button button-quiet"
              disabled={disabled}
              onClick={() => onPause(!match.paused)}
            >
              {match.paused ? <Play aria-hidden size={18} /> : <Pause aria-hidden size={18} />}
              {match.paused ? 'Resume' : 'Pause'}
            </button>
          )}
        </div>
      </div>
      <div aria-hidden className={`mt-2 h-1 ${left === null ? '' : 'bg-rail'}`}>
        {left !== null && total > 0 && (
          <div
            // A new phase starts full instead of sliding back up.
            key={match.phaseId}
            className={`h-full origin-left transition-transform duration-300 ease-linear ${urgent ? 'bg-flare' : 'bg-fog'}`}
            style={{ transform: `scaleX(${Math.min(1, left / total)})` }}
          />
        )}
      </div>
    </div>
  );
}
