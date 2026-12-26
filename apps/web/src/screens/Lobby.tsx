import type { LiveRoomView, Seat, SeatCredentials } from '@inside-man/contracts';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { createInvitation, invitationLink, leaveRoom } from '../api/http.js';
import { Problem } from '../components/ui.js';
import { forgetSeat } from '../lib/session.js';
import type { Send } from '../state/room.js';
import { useCommand } from './useCommand.js';

const SEAT_NUMBERS: readonly Seat[] = [1, 2, 3, 4, 5];

interface Props {
  readonly view: LiveRoomView;
  readonly seat: SeatCredentials;
  readonly send: Send;
  readonly offline: boolean;
}

export function Lobby({ view, seat, send, offline }: Props) {
  const navigate = useNavigate();
  const { run, busy, problem, setProblem } = useCommand(send);
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const me = view.players.find((player) => player.seat === view.seat);
  const readyCount = view.players.filter((player) => player.ready).length;
  const full = view.players.length === SEAT_NUMBERS.length;

  async function invite() {
    setProblem('');
    setCopied(false);
    try {
      const { invitationToken } = await createInvitation(seat);
      const created = invitationLink(window.location.origin, view.roomId, invitationToken);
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

  async function leave() {
    try {
      await leaveRoom(seat);
      forgetSeat(seat);
      void navigate('/');
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-8 px-4 pb-16">
      <div>
        <h1 className="text-5xl">Waiting to sail</h1>
        <p className="mt-2 text-haze">
          {view.untimed ? 'No time limits in this room. ' : ''}
          Five players must be seated and ready.
        </p>
      </div>

      <ol aria-label="Seats" className="divide-y divide-rail border-y border-rail">
        {SEAT_NUMBERS.map((number) => {
          const player = view.players.find((candidate) => candidate.seat === number);
          return (
            <li key={number} className="flex items-center gap-4 py-3">
              <span className="w-5 font-display text-2xl text-haze">{number}</span>
              {player ? (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">
                      {player.name}
                      {number === view.seat && <span className="font-normal text-haze"> (you)</span>}
                    </span>
                    <span className="block text-sm text-haze">
                      {player.host ? 'Host. ' : ''}
                      {view.connected.includes(number) ? 'Connected' : 'Not connected'}
                    </span>
                  </span>
                  <span className={player.ready ? 'text-cedar' : 'text-haze'}>
                    {player.ready ? 'Ready' : 'Not ready'}
                  </span>
                </>
              ) : (
                <span className="text-haze">Empty seat</span>
              )}
            </li>
          );
        })}
      </ol>

      {me?.host && !full && (
        <div className="space-y-3">
          <button type="button" className="button button-quiet w-full" onClick={invite} disabled={offline}>
            <Copy aria-hidden size={18} /> Create invitation link
          </button>
          {link && (
            <label className="block">
              <span role="status">{copied ? 'Link copied. ' : ''}</span>
              Send this to one person. It works once and lasts an hour.
              <input className="field mt-1" readOnly value={link} onFocus={(event) => event.target.select()} />
            </label>
          )}
        </div>
      )}

      <Problem>{problem}</Problem>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={`button flex-1 ${me?.ready ? 'button-quiet' : ''}`}
          disabled={offline || busy}
          onClick={() => run('room.ready', { ready: !me?.ready })}
        >
          {me?.ready ? 'Not ready yet' : "I'm ready"}
        </button>
        {me?.host && (
          <button
            type="button"
            className="button flex-1"
            disabled={offline || busy || !full || readyCount < SEAT_NUMBERS.length}
            onClick={() => run('match.start', {})}
          >
            Start the mission
          </button>
        )}
      </div>
      <p className="text-haze">
        {readyCount} of {SEAT_NUMBERS.length} ready.
        {me?.host ? '' : ' The host starts the mission.'}
      </p>
      <button type="button" className="text-haze underline" onClick={leave} disabled={offline}>
        Leave this room
      </button>
    </div>
  );
}
