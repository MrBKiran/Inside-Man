import type { LiveRoomView } from '@inside-man/contracts';
import { useEffect, useRef } from 'react';
import { remainingMs } from '../../lib/clock.js';
import { playCue } from '../../lib/sound.js';
import { useSettings } from '../../state/settings.js';

/** Sound cues: a horn on each new phase, the result, and the last five seconds. */
export function useCues(view: LiveRoomView | null, offset: number): void {
  const sound = useSettings((state) => state.sound);
  const match = view?.match ?? null;
  const heard = useRef<string | null>(null);

  useEffect(() => {
    if (!match) return;
    const previous = heard.current;
    heard.current = match.phaseId;
    // Joining or reloading is not a change worth announcing.
    if (previous === null || previous === match.phaseId || !sound) return;
    const last = match.results.at(-1);
    if (match.phase === 'result' && last) playCue(last.success ? 'success' : 'failure');
    else playCue('phase');
  }, [match, sound]);

  const counting = match?.phase === 'discussion' || match?.phase === 'ballot';
  useEffect(() => {
    if (!match || !counting || match.paused || !match.endsAt || !sound) return;
    const left = remainingMs(match, offset) ?? 0;
    const timers = [5, 4, 3, 2, 1]
      .filter((second) => second * 1000 < left)
      .map((second) => setTimeout(() => playCue('tick'), left - second * 1000));
    return () => timers.forEach(clearTimeout);
  }, [match, counting, offset, sound]);
}
