/** One original emblem for each job, all on the same 24-unit grid. */
import type { Job } from '@inside-man/contracts';
import type { ReactNode } from 'react';

const DRAWINGS: Record<Job, ReactNode> = {
  // A signal lamp on its mast, calling both ways.
  communications: (
    <>
      <circle cx="12" cy="7.5" r="2.2" fill="currentColor" />
      <path d="M12 10v11M8 21h8M9.5 21 12 13l2.5 8" />
      <path d="M7.6 11.2a5.6 5.6 0 0 1 0-7.4M16.4 3.8a5.6 5.6 0 0 1 0 7.4M4.6 13.4a9.4 9.4 0 0 1 0-11.8M19.4 1.6a9.4 9.4 0 0 1 0 11.8" />
    </>
  ),
  // A watching eye behind a keyhole pupil.
  intelligence: (
    <>
      <path d="M2 12c2.6-4.6 6-7 10-7s7.4 2.400 10 7c-2.6 4.600-6 7-10 7s-7.400-2.400-10-7Z" />
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 9.800a1.400 1.400 0 0 1 .7 2.600l.6 2.000h-2.600l.600-2.000a1.400 1.400 0 0 1 .7-2.600Z" fill="currentColor" stroke="none" />
    </>
  ),
  // An engine-room gauge.
  systems: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 12 16.500 8" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <path d="M5.6 12h1.6M7.5 7.500l1.100 1.100M12 5.600v1.600M18.400 12h-1.600M9 17h6" />
    </>
  ),
  // Chart dividers stepping off a distance.
  navigation: (
    <>
      <circle cx="12" cy="4.5" r="2.2" />
      <path d="M11 6.500 5.500 20M13 6.500 18.500 20M7.800 14.500a8 8 0 0 0 8.400 0" />
      <path d="M3 22h18" strokeDasharray="1.500 3" />
    </>
  ),
  // The wheel.
  commander: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <path d="M12 1.500v8.700M12 13.800v8.700M1.500 12h8.700M13.800 12h8.700M4.600 4.600l6.100 6.100M13.300 13.300l6.100 6.100M19.400 4.600l-6.100 6.100M10.700 13.300l-6.100 6.100" />
    </>
  ),
};

interface Props {
  readonly job: Job;
  readonly size?: number;
  readonly className?: string;
}

export function Emblem({ job, size = 24, className = '' }: Props) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {DRAWINGS[job]}
    </svg>
  );
}
