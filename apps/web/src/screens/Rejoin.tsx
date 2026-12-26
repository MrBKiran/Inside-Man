import { secretToken } from '@inside-man/contracts';
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { recoverSeat } from '../api/http.js';
import { Message, Problem } from '../components/ui.js';
import { newId } from '../lib/ids.js';
import { saveSeat } from '../lib/session.js';

/** The same link must send the same ID, so a lost reply does not use it up. */
function rejoinCommandId(token: string): string {
  const key = `inside-man:rejoin:${token}`;
  const id = sessionStorage.getItem(key) ?? newId();
  sessionStorage.setItem(key, id);
  return id;
}

export function Rejoin() {
  const { roomId = '' } = useParams();
  const token = useLocation().hash.slice(1);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  if (!secretToken.safeParse(token).success) {
    return (
      <Message title="This link is incomplete">
        <p>Open the whole rejoin link you saved.</p>
      </Message>
    );
  }

  async function take() {
    setBusy(true);
    setProblem('');
    try {
      saveSeat(await recoverSeat(roomId, token, rejoinCommandId(token)));
      void navigate(`/room/${roomId}`, { replace: true });
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  }

  return (
    <Message title="Back aboard">
      <p>This brings your seat to this device and signs out the one that held it.</p>
      <Problem>{problem}</Problem>
      <button type="button" className="button w-full" onClick={take} disabled={busy}>
        {busy ? 'Rejoining…' : 'Take back my seat'}
      </button>
    </Message>
  );
}
