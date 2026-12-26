/** Small shared pieces. */
import type { Route } from '@inside-man/contracts';
import type { ReactNode } from 'react';
import { ROUTE_STYLES } from '../lib/text.js';

export function RouteName({ route, className = '' }: { route: Route; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span aria-hidden className={`lamp ${ROUTE_STYLES[route].text}`} />
      {route}
    </span>
  );
}

/** A full-screen state with one thing to say and, usually, one way out. */
export function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="glass rise mx-auto mt-16 max-w-md p-6 max-sm:mx-4">
      <h1 className="text-5xl">{title}</h1>
      <div className="mt-3 space-y-4 text-haze">{children}</div>
    </section>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="border-l-4 border-flare pl-3 text-flare">
      {children}
    </p>
  ) : null;
}
