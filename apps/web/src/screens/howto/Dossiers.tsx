/** The five jobs as files on a desk. Turning one over says what kind of thing that player knows. */
import { RotateCw } from 'lucide-react';
import { useState, type PointerEvent } from 'react';
import type { Job } from '@inside-man/contracts';
import { Emblem } from '../../components/Emblems.js';
import { JOB_DUTIES, JOB_NAMES } from '../../lib/text.js';

const JOBS: readonly Job[] = ['communications', 'intelligence', 'systems', 'navigation', 'commander'];

/** Leans the card towards a mouse. Touch screens and reduced motion leave it flat. */
function lean(event: PointerEvent<HTMLElement>): void {
  if (event.pointerType !== 'mouse' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const box = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width - 0.5;
  const y = (event.clientY - box.top) / box.height - 0.5;
  event.currentTarget.style.setProperty('--lean-x', `${(-y * 14).toFixed(1)}deg`);
  event.currentTarget.style.setProperty('--lean-y', `${(x * 18).toFixed(1)}deg`);
}

function settle(event: PointerEvent<HTMLElement>): void {
  event.currentTarget.style.removeProperty('--lean-x');
  event.currentTarget.style.removeProperty('--lean-y');
}

export function Dossiers() {
  const [turned, setTurned] = useState<Job | null>(null);
  return (
    <section aria-labelledby="jobs-title" className="space-y-6">
      <div className="max-w-xl">
        <h3 id="jobs-title" className="text-5xl">
          Five jobs, five pieces
        </h3>
        <p className="mt-3 text-lg text-haze">
          No one can pick the safe route alone. Turn a file over to see what its holder knows.
        </p>
      </div>
      <ul className="hand">
        {JOBS.map((job) => {
          const open = turned === job;
          return (
            <li key={job}>
              <button
                type="button"
                className={`card3d ${open ? 'is-turned' : ''}`}
                aria-pressed={open}
                onClick={() => setTurned(open ? null : job)}
                onPointerMove={lean}
                onPointerLeave={settle}
              >
                <span className="card-face card-front paper" aria-hidden={open}>
                  <span className="card-seal">
                    <Emblem job={job} size={60} />
                  </span>
                  <span className="font-display text-[1.65rem] leading-none font-black">{JOB_NAMES[job]}</span>
                  <span className="flex items-center gap-1.5 font-typed text-sm">
                    <RotateCw aria-hidden size={14} /> Turn over
                  </span>
                </span>
                <span className="card-face card-back" aria-hidden={!open}>
                  <Emblem job={job} size={30} />
                  <span className="sr-only">{JOB_NAMES[job]}.</span>
                  <span className="text-lg leading-snug">{JOB_DUTIES[job]}</span>
                  {/* what is on the file stays blacked out until a real match */}
                  <span aria-hidden className="space-y-2">
                    <span className="redacted w-full" />
                    <span className="redacted w-3/4" />
                    <span className="redacted w-5/6" />
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
