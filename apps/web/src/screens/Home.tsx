import { MAX_NAME_LENGTH, playerName } from '@inside-man/contracts';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { createRoom } from '../api/http.js';
import { SeaChart } from '../components/SeaChart.js';
import { Problem } from '../components/ui.js';
import { saveSeat } from '../lib/session.js';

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
      <div className="grid gap-8 lg:min-h-[calc(100svh-6rem)] lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-center">
        <div className="rise pt-8 [text-shadow:0_4px_30px_rgb(0_0_0/0.9)] lg:self-start lg:pt-[8svh]">
          <h1 className="text-[clamp(4.5rem,20vw,9rem)] leading-[0.82] tracking-tight uppercase">Inside Man</h1>
          <p className="mt-4 max-w-lg font-display text-3xl leading-tight font-bold">
            Five of you hold the way home. One wants you lost.
          </p>
        </div>

        <form onSubmit={submit} className="glass space-y-4 p-5 max-lg:mt-16" noValidate>
          <h2 className="text-4xl">Start a room</h2>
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

      <div className="mt-12 grid items-center gap-8 lg:grid-cols-2">
        <SeaChart className="glass p-2" />
        <div className="space-y-4">
          <p className="text-lg">
            A research crew is stranded and the night ferry can take one of three routes. Each player sees one
            piece of the evidence. Talk it over, vote in secret, and watch for the person who gains when you
            choose wrong.
          </p>
          <ul className="space-y-2 text-haze">
            <li>Five players, each on a phone or computer, in one room or on a call.</li>
            <li>Four rounds, about 15 minutes. Three safe routes rescue the crew.</li>
            <li>A new insider takes over after round two.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
