import type { MatchView } from '@inside-man/contracts';
import { useEffect } from 'react';
import { useScene, type Mood } from '../../scene/store.js';

function moodFor(match: MatchView, urgent: boolean): Mood {
  if (match.phase === 'ended') return match.debrief?.team?.rescued ? 'dawn' : 'storm';
  if (match.paused || match.phase === 'handoff') return 'blackout';
  if (match.phase === 'result') return match.results.at(-1)?.success ? 'success' : 'failure';
  if (urgent) return 'urgent';
  return match.phase === 'ballot' ? 'tense' : 'calm';
}

/** Lets the sea tell the story of the match, using only what the table can already see. */
export function useMood(match: MatchView, urgent = false): void {
  const set = useScene((state) => state.set);
  const mood = moodFor(match, urgent);
  const route = match.phase === 'result' ? (match.results.at(-1)?.chosenRoute ?? null) : null;
  useEffect(() => set(mood, route), [set, mood, route]);
  useEffect(() => () => set('calm'), [set]);
}
