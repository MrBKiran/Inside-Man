/** A wax seal turning in space: your loyalty on one face, the insider's mark on the other. */
import { Mark } from './Mark.js';

export function SealedCoin({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden className={`coin-space ${className}`}>
      <div className="coin">
        <span className="coin-face bg-stamp text-paper">
          <Mark size={96} />
        </span>
        <span className="coin-face coin-back bg-paper text-stamp">
          <Mark size={96} />
        </span>
      </div>
    </div>
  );
}
