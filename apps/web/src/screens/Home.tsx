import { MAX_NAME_LENGTH, playerName } from '@inside-man/contracts';
import { ChevronDown } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { createRoom } from '../api/http.js';
import { Mark } from '../components/Mark.js';
import { Problem } from '../components/ui.js';
import { saveSeat } from '../lib/session.js';
import { HowItWorks } from './howto/HowItWorks.js';

export function Home() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [untimed, setUntimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const nameField = useRef<HTMLInputElement>(null);

  /** Scrolls, without touching the address bar, and smoothly unless motion is unwelcome. */
  function scrollTo(element: Element | null) {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    element?.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }

  function start() {
    scrollTo(nameField.current?.closest('form') ?? null);
    nameField.current?.focus({ preventScroll: true });
  }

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
    <>
      <div className="mx-auto max-w-5xl px-4 pb-16">
        <div className="grid gap-8 lg:min-h-[calc(100svh-6rem)] lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-center">
          <div className="rise pt-4 [text-shadow:0_4px_30px_rgb(0_0_0/0.9)] lg:self-start lg:pt-[5svh]">
            <Mark size={76} className="mb-4 drop-shadow-[0_4px_20px_rgb(0_0_0/0.8)]" />
            <h1 className="text-[clamp(4.5rem,20vw,9rem)] leading-[0.82] tracking-tight uppercase">Inside Man</h1>
            <p className="mt-4 max-w-lg font-display text-3xl leading-tight font-bold">
              Five of you hold the way home. One wants you lost.
            </p>
            <button
              type="button"
              className="button button-quiet mt-6"
              onClick={() => scrollTo(document.getElementById('how'))}
            >
              How it works <ChevronDown aria-hidden size={20} />
            </button>
          </div>

          <form onSubmit={submit} className="glass space-y-4 p-5 max-lg:mt-10" noValidate>
            <h2 className="text-4xl">Start a room</h2>
            <label className="block">
              Your name
              <input
                ref={nameField}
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

      <HowItWorks onStart={start} />
    </>
  );
}
