import type { SeatCredentials } from '@inside-man/contracts';
import { useState } from 'react';
import { createRecovery, rejoinLink } from '../api/http.js';
import { Problem } from '../components/ui.js';

/** A link that brings this player, and only this player, back on another device. */
export function SeatLink({ seat }: { seat: SeatCredentials }) {
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState('');

  async function create() {
    setProblem('');
    setCopied(false);
    try {
      const { recoveryToken } = await createRecovery(seat);
      const created = rejoinLink(window.location.origin, seat.roomId, recoveryToken);
      setLink(created);
      // The clipboard is only available on HTTPS and localhost.
      await navigator.clipboard?.writeText(created).then(
        () => setCopied(true),
        () => undefined,
      );
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  return (
    <section aria-label="Your seat" className="mx-auto max-w-xl space-y-3 px-4 pb-10 text-center [text-shadow:0_2px_12px_rgb(0_0_0/0.9)]">
      <button type="button" className="text-haze underline" onClick={create}>
        Get my rejoin link
      </button>
      {link && (
        <label className="block">
          <span role="status">{copied ? 'Link copied. ' : ''}</span>
          Keep this to yourself: whoever opens it takes your seat. It works once, within a day.
          <input className="field mt-1" readOnly value={link} onFocus={(event) => event.target.select()} />
        </label>
      )}
      <Problem>{problem}</Problem>
    </section>
  );
}
