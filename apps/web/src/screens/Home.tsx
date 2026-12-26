import { MAX_NAME_LENGTH, playerName, ROUTES } from '@inside-man/contracts';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { createRoom } from '../api/http.js';
import { Problem } from '../components/ui.js';
import { saveSeat } from '../lib/session.js';
import { ROUTE_STYLES } from '../lib/text.js';

export function Home() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [untimed, setUntimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = playerName.safeParse(name);
    if (!parsed.success) return setProblem('Enter a name of 1 to 24 ordinary characters.');
    setBusy(true);
    setProblem('');
    try {
      const seat = await createRoom(parsed.data, untimed);
      saveSeat(seat);
      void navigate(`/room/${seat.roomId}`);
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16">
      <div aria-hidden className="harbour mt-6 flex max-w-md justify-between px-6 text-2xl">
        {ROUTES.map((route) => (
          <span key={route} className={`beacon flex flex-col items-center gap-3 ${ROUTE_STYLES[route].text}`}>
            <span className="lamp" />
            <span className="reflection" />
          </span>
        ))}
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div>
          <h1 className="max-w-2xl text-5xl sm:text-7xl">
            Five of you hold the way home. One wants you lost.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-haze">
            A research crew is stranded and the night ferry can take one of three routes. Each player sees one
            piece of the evidence. Talk it over, vote in secret, and watch for the person who gains when you
            choose wrong.
          </p>
          <ul className="mt-6 max-w-xl space-y-2 text-haze">
            <li>Five players, each on a phone or computer, in one room or on a call.</li>
            <li>Four rounds, about 15 minutes. Three safe routes rescue the crew.</li>
            <li>A new insider takes over after round two.</li>
          </ul>
        </div>

        <form onSubmit={submit} className="space-y-4 self-start border-t-4 border-fog bg-deck p-5" noValidate>
          <h2 className="text-3xl">Start a room</h2>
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
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1.5"
              checked={untimed}
              onChange={(event) => setUntimed(event.target.checked)}
            />
            <span>
              No time limits
              <span className="block text-sm text-haze">Each step ends when all five players are ready.</span>
            </span>
          </label>
          <Problem>{problem}</Problem>
          <button type="submit" className="button w-full" disabled={busy}>
            {busy ? 'Creating room…' : 'Create room'}
          </button>
          <p className="text-sm text-haze">Joining someone else? Open the invitation link they sent you.</p>
        </form>
      </div>
    </div>
  );
}
