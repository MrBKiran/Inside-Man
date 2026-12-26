/**
 * One round, played out on a chart table in 3D as the reader scrolls. Everything on it is staged:
 * no evidence, route answer or role from a real match appears here.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Job } from '@inside-man/contracts';
import { Emblem } from '../../components/Emblems.js';
import { SeaChart } from '../../components/SeaChart.js';
import { JOB_NAMES } from '../../lib/text.js';

const STEPS = [
  {
    title: 'Read your orders',
    text: 'Each of you gets one piece of the evidence and a secret: loyal or insider. Your file only opens while you hold the seal, so the person beside you sees nothing.',
  },
  {
    title: 'Argue it out',
    text: 'Say what you know and post it to the table. The game never checks whether a report is true. That is your job.',
  },
  {
    title: 'Vote in secret',
    text: 'Amber, Blue or Cedar. You can change your mind until voting closes. At least three votes must come in, and the commander’s orders decide a tie.',
  },
  {
    title: 'Watch the ferry sail',
    text: 'The table learns which route won and whether it was safe. Who voted for what stays hidden until the match is over.',
  },
  {
    title: 'The insider changes',
    text: 'After round two the mark moves to someone else, and the old insider is loyal from then on. The friend you trusted may not be one any more.',
  },
] as const;

/** Where the five sit, in percent of the table. */
const SEATS: readonly { job: Job; x: number; y: number }[] = [
  { job: 'communications', x: 50, y: 8 },
  { job: 'intelligence', x: 93, y: 42 },
  { job: 'systems', x: 76, y: 94 },
  { job: 'navigation', x: 24, y: 94 },
  { job: 'commander', x: 7, y: 42 },
];

const VOYAGE = { route: 'Blue', success: true } as const;
const SLIP_COLOURS = ['text-amber', 'text-blue', 'text-cedar', 'text-blue', 'text-amber'];

/** A point part of the way from the middle of the table to a seat. */
const towards = (seat: { x: number; y: number }, share: number): CSSProperties => ({
  left: `${50 + (seat.x - 50) * share}%`,
  top: `${50 + (seat.y - 50) * share}%`,
});

/** The step nearest the reading line, or -1 before the reader arrives. */
function useStep(refs: React.RefObject<(HTMLElement | null)[]>): number {
  const [step, setStep] = useState(-1);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return setStep(0);
    // On a phone the table covers the top of the screen, so the reading line sits lower.
    const narrow = window.matchMedia?.('(max-width: 1023px)').matches;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setStep(refs.current.indexOf(entry.target as HTMLElement));
        }
      },
      { rootMargin: narrow ? '-70% 0px -29% 0px' : '-50% 0px -49% 0px' },
    );
    for (const element of refs.current) if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [refs]);
  return step;
}

function Stage({ step }: { step: number }) {
  return (
    <div className="stage" data-step={step} aria-hidden>
      <div className="table3d" style={{ '--turn': `${(Math.max(step, 0) - 2) * 4}deg` } as CSSProperties}>
        <div className="table-top">
          <SeaChart voyage={step === 3 ? VOYAGE : null} />
        </div>

        {SEATS.map((seat, index) => (
          <span
            key={`file-${seat.job}`}
            className="piece file paper"
            style={{ ...towards(seat, step < 0 ? 0 : 0.7), transitionDelay: `${index * 90}ms` }}
          />
        ))}

        {SEATS.map((seat, index) => (
          <span
            key={`slip-${seat.job}`}
            className={`piece slip paper ${step === 1 ? 'is-out' : ''}`}
            style={{ ...towards(seat, step === 1 ? 0.42 : 0.8), transitionDelay: `${index * 140}ms` }}
          >
            <span className={`lamp ${SLIP_COLOURS[index]}`} />
            <span className="redacted w-8" />
          </span>
        ))}

        {SEATS.map((seat, index) => (
          <span
            key={`vote-${seat.job}`}
            className={`piece vote ${step === 2 ? 'is-out' : ''} ${index === 4 ? 'vote-sealed' : ''}`}
            style={
              {
                ...towards(seat, step === 2 ? 0 : 0.6),
                '--stack': `${index * 7 + 4}px`,
                transitionDelay: `${index * 110}ms`,
              } as CSSProperties
            }
          />
        ))}

        {SEATS.map((seat, index) => (
          <span
            key={seat.job}
            className={`piece token ${step === 4 && index === 3 ? 'is-marked' : ''} ${step === 4 && index === 1 ? 'was-marked' : ''}`}
            style={towards(seat, 1)}
          >
            <span className="token-face">
              <Emblem job={seat.job} size={28} />
            </span>
            <span className="token-name">{JOB_NAMES[seat.job]}</span>
          </span>
        ))}

        {/* the insider's mark travels from one player to another */}
        <span className={`piece mark-ring ${step === 4 ? 'is-out' : ''}`} style={towards(SEATS[step === 4 ? 3 : 1]!, 1)} />
      </div>
    </div>
  );
}

export function RoundTable() {
  const refs = useRef<(HTMLElement | null)[]>([]);
  const step = useStep(refs);
  return (
    <section aria-labelledby="round-title" className="walk">
      <h3 id="round-title" className="sr-only">
        A round, step by step
      </h3>
      <div className="walk-stage">
        <Stage step={step} />
      </div>
      <ol className="walk-steps">
        {STEPS.map((entry, index) => (
          <li
            key={entry.title}
            ref={(element) => {
              refs.current[index] = element;
            }}
            className={`walk-step ${index === step ? 'is-here' : ''}`}
          >
            <div className="glass p-5">
              <p className="font-display text-2xl font-black text-haze">{index + 1} of 5</p>
              <h4 className="mt-1 font-display text-4xl font-black">{entry.title}</h4>
              <p className="mt-3 text-lg">{entry.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
