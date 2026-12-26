/** Waiting at sea: the ferry rides the swell while the three harbour lamps answer in turn. */
export function Loader() {
  return (
    <svg aria-hidden viewBox="0 0 120 56" className="mx-auto w-40 text-fog">
      {(['text-amber', 'text-blue', 'text-cedar'] as const).map((colour, index) => (
        <circle
          key={colour}
          cx={36 + index * 24}
          cy="8"
          r="4"
          fill="currentColor"
          className={`lamp-turn ${colour}`}
          style={{ animationDelay: `${index * 0.3}s` }}
        />
      ))}
      <g className="bob">
        <path d="M42 34h36l-7 10H49ZM50 34v-9h19v9M59 25v-7" fill="currentColor" stroke="currentColor" />
      </g>
      <path
        className="swell"
        d="M-24 46q6-5 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0"
        fill="none"
        stroke="#2b4b5f"
        strokeWidth="2"
      />
    </svg>
  );
}
