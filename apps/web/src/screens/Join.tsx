import { MAX_NAME_LENGTH, playerName, secretToken } from '@inside-man/contracts';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { joinRoom } from '../api/http.js';
import { Message, Problem } from '../components/ui.js';
import { newId } from '../lib/ids.js';
import { findSeat, saveSeat } from '../lib/session.js';

/** The same invitation and name must send the same ID, so a lost reply does not use it up. */
function joinCommandId(token: string): string {
  const key = `inside-man:join:${token}`;
  const id = sessionStorage.getItem(key) ?? newId();
  sessionStorage.setItem(key, id);
  return id;
}

export function Join() {
  const { roomId = '' } = useParams();
  const token = useLocation().hash.slice(1);
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const seated = findSeat(roomId);

  if (!secretToken.safeParse(token).success) {
    return (
      <Message title="This link is incomplete">
        <p>Ask the host to send the whole invitation link again.</p>
        {seated && (
          <Link to={`/room/${roomId}`} className="button">
            Return to your seat
          </Link>
        )}
      </Message>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = playerName.safeParse(name);
    if (!parsed.success) return setProblem('Enter a name of 1 to 24 ordinary characters.');
    setBusy(true);
    setProblem('');
    try {
      saveSeat(await joinRoom(roomId, token, parsed.data, joinCommandId(token)));
      // Replacing the history entry removes the used token from the address bar.
      void navigate(`/room/${roomId}`, { replace: true });
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  }

  return (
    <Message title="You're invited aboard">
      {seated && (
        <p>
          This device already holds seat {seated.seat} in this room.{' '}
          <Link to={`/room/${roomId}`} className="underline">
            Return to it
          </Link>
          , or join below as another player.
        </p>
      )}
      <form onSubmit={submit} className="space-y-4 text-fog" noValidate>
        <label className="block">
          Your name
          <input
            className="field mt-1"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="nickname"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <Problem>{problem}</Problem>
        <button type="submit" className="button w-full" disabled={busy}>
          {busy ? 'Joining…' : 'Take a seat'}
        </button>
      </form>
    </Message>
  );
}
