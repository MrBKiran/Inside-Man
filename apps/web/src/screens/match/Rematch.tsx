import type { LiveRoomView } from '@inside-man/contracts';
import { Link } from 'react-router';
import { Problem } from '../../components/ui.js';
import type { Send } from '../../state/room.js';
import { useCommand } from '../useCommand.js';

/** What happens after the debrief. */
export function Rematch({ view, send, offline }: { view: LiveRoomView; send: Send; offline: boolean }) {
  const { run, busy, problem } = useCommand(send);
  const host = view.players.some((player) => player.seat === view.seat && player.host);

  return (
    <div className="space-y-3">
      {host ? (
        <button type="button" className="button" disabled={offline || busy} onClick={() => run('room.rematch', {})}>
          Rematch with the same crew
        </button>
      ) : (
        <p className="text-haze">The host can start a rematch with the same crew.</p>
      )}
      <Problem>{problem}</Problem>
      <Link to="/" className="block underline">
        Start a new room instead
      </Link>
    </div>
  );
}
