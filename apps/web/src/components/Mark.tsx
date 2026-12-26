/**
 * The Inside Man mark: five arcs for the five players round one figure, which is also a keyhole.
 * One arc is the odd one out. Drawn here so nothing is downloaded.
 */
const ARCS = [0, 1, 2, 3, 4].map((index) => {
  const point = (degrees: number) => {
    const angle = ((degrees - 90) * Math.PI) / 180;
    return `${(32 + 28 * Math.cos(angle)).toFixed(2)} ${(32 + 28 * Math.sin(angle)).toFixed(2)}`;
  };
  return `M${point(index * 72 - 30)}A28 28 0 0 1 ${point(index * 72 + 30)}`;
});

interface Props {
  readonly size?: number;
  /** Counts players in: this many arcs light up and the rest stay dim. */
  readonly lit?: number;
  readonly className?: string;
}

export function Mark({ size = 32, lit, className = '' }: Props) {
  return (
    <svg aria-hidden viewBox="0 0 64 64" width={size} height={size} className={`flex-none ${className}`}>
      <g fill="none" strokeWidth="5.5" strokeLinecap="round">
        {ARCS.map((arc, index) => (
          <path
            key={arc}
            d={arc}
            className={
              lit === undefined
                ? index === 1
                  ? 'stroke-flare'
                  : 'stroke-current'
                : `transition-[stroke] duration-500 ${index < lit ? 'stroke-cedar' : 'stroke-rail'}`
            }
          />
        ))}
      </g>
      <path
        fill="currentColor"
        d="M32 15a9.5 9.5 0 0 1 5.2 17.450L42 49H22l4.8-16.550A9.500 9.500 0 0 1 32 15Z"
      />
    </svg>
  );
}
