/**
 * The crossing as a chart: the ferry, the stranded crew and the three routes between them. It shows
 * only what the whole table already knows. The boat's position is computed here so that it behaves
 * the same in every browser.
 */
import { ROUTES, type Route } from '@inside-man/contracts';
import { useEffect, useState } from 'react';
import { ROUTE_STYLES } from '../lib/text.js';

type Point = readonly [number, number];
const START: Point = [44, 222];
const END: Point = [318, 46];
const BENDS: Record<Route, readonly [Point, Point]> = {
  Amber: [[18, 108], [132, 26]],
  Blue: [[140, 196], [190, 82]],
  Cedar: [[214, 258], [350, 180]],
};

/** A point along a route's curve, from 0 (the ferry) to 1 (the island). */
export function alongRoute(route: Route, t: number): Point {
  const [a, b] = BENDS[route];
  const u = 1 - t;
  const at = (axis: 0 | 1) =>
    u * u * u * START[axis] + 3 * u * u * t * a[axis] + 3 * u * t * t * b[axis] + t * t * t * END[axis];
  return [at(0), at(1)];
}

const path = (route: Route) => `M${START} C${BENDS[route][0]} ${BENDS[route][1]} ${END}`;
/** Where a failed crossing comes to grief. */
const WRECK = 0.62;
const SAIL_MS = 2600;

function useSailing(voyage: Props['voyage']): number {
  const goal = voyage ? (voyage.success ? 0.93 : WRECK) : 0;
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!voyage) return setProgress(0);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true) return setProgress(goal);
    let frame = 0;
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / SAIL_MS);
      setProgress(goal * (t * t * (3 - 2 * t)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [voyage?.route, voyage?.success, goal]);
  return progress;
}

interface Props {
  /** The route lit up, such as this player's own vote. */
  readonly selected?: Route | null;
  /** Sends the ferry along a route. */
  readonly voyage?: { readonly route: Route; readonly success: boolean } | null;
  /** After the match: the route that was safe. */
  readonly safe?: Route | null;
  /** A pointer shortcut only. The labelled buttons beside the chart do the same. */
  readonly onPick?: (route: Route) => void;
  readonly className?: string;
}

export function SeaChart({ selected = null, voyage = null, safe = null, onPick, className = '' }: Props) {
  const progress = useSailing(voyage);
  const lit = voyage?.route ?? safe ?? selected;
  const boat = voyage ? alongRoute(voyage.route, progress) : START;
  const arrived = voyage && progress >= (voyage.success ? 0.92 : WRECK - 0.01);
  const wrecked = arrived && !voyage.success;

  return (
    <svg viewBox="0 0 360 260" aria-hidden className={`w-full select-none ${className}`}>
      {/* soundings grid and depth contours */}
      <g stroke="#9fb8c2" fill="none" strokeWidth="0.5" opacity="0.14">
        {[40, 100, 160, 220, 280, 340].map((x) => (
          <line key={x} x1={x} y1="0" x2={x} y2="260" />
        ))}
        {[30, 90, 150, 210].map((y) => (
          <line key={y} x1="0" y1={y} x2="360" y2={y} />
        ))}
        <path d="M268 12c34-18 80-2 82 34s-38 62-70 46-40-62-12-80Z" />
        <path d="M250 2c48-28 108-4 108 46s-54 84-96 60-56-84-12-106Z" />
        <path d="M2 190c40-22 90 0 96 40s-20 36-40 30" />
        <path d="M92 118c22-20 54-14 58 6s-26 36-46 30-28-20-12-36Z" />
      </g>
      {/* compass */}
      <g transform="translate(326 222)" stroke="#9fb8c2" opacity="0.55" fill="none">
        <circle r="17" strokeWidth="0.7" />
        <path d="M0-24 4 0 0 24-4 0Z" fill="#9fb8c2" stroke="none" />
        <path d="M-24 0 0-4 24 0 0 4Z" strokeWidth="0.7" />
      </g>

      {ROUTES.map((route) => {
        const chosen = lit === route;
        const [x, y] = alongRoute(route, 0.5);
        const colour = wrecked && voyage.route === route ? 'text-flare' : ROUTE_STYLES[route].text;
        return (
          <g
            key={route}
            className={`${colour} ${onPick ? 'cursor-pointer' : ''}`}
            opacity={lit && !chosen ? 0.28 : 1}
            onClick={onPick && (() => onPick(route))}
          >
            {onPick && <path d={path(route)} fill="none" stroke="transparent" strokeWidth="30" />}
            {chosen && <path d={path(route)} fill="none" stroke="currentColor" strokeWidth="11" opacity="0.2" />}
            <path
              d={path(route)}
              fill="none"
              stroke="currentColor"
              strokeWidth={chosen ? 4 : 2.2}
              strokeDasharray={chosen ? undefined : '2 7'}
              strokeLinecap="round"
            />
            <g transform={`translate(${x} ${y})`}>
              <rect x="-31" y="-12" width="62" height="24" fill="#06121c" stroke="currentColor" strokeWidth="1.2" />
              <text textAnchor="middle" y="6" fill="currentColor" className="font-display text-[17px] font-extrabold">
                {route}
              </text>
            </g>
          </g>
        );
      })}

      {/* the island and the crew's signal fire */}
      <g transform={`translate(${END[0]} ${END[1]})`}>
        <path d="M-19 8c-4-10 6-22 18-20s22 8 20 17-15 14-24 11-12-3-14-8Z" fill="#1d3a3a" stroke="#9fb8c2" strokeWidth="1" />
        <circle r="10" fill="#ff705c" opacity="0.3" className="pulse" />
        <circle r="3.5" fill={arrived && voyage.success ? '#eaf0ee' : '#ff705c'} />
        {arrived && voyage.success && <circle r="20" fill="none" stroke="#5fce8e" strokeWidth="2" className="pulse" />}
      </g>

      {/* the ferry */}
      <g transform={`translate(${boat[0]} ${boat[1]})`}>
        <circle r="14" fill="#06121c" stroke="#eaf0ee" strokeWidth="1.4" />
        <path d="M-9 2h18l-4 6h-10ZM-5 2v-6h9v6M0-4v-5" fill="#eaf0ee" stroke="#eaf0ee" strokeWidth="1.2" />
        {wrecked && (
          <path d="M-13-13 13 13M13-13-13 13" stroke="#ff705c" strokeWidth="4" strokeLinecap="round" />
        )}
      </g>
    </svg>
  );
}
