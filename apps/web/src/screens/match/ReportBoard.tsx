import { ROUTES, type PlayerView, type ReportView } from '@inside-man/contracts';
import { Radio } from 'lucide-react';
import { RouteName } from '../../components/ui.js';
import { describeReport, ROUTE_STYLES } from '../../lib/text.js';

interface Props {
  readonly reports: readonly ReportView[];
  readonly players: readonly PlayerView[];
}

/** What people have claimed this round, sorted by route so contradictions sit together. */
export function ReportBoard({ reports, players }: Props) {
  const name = (seat: number) => players.find((player) => player.seat === seat)?.name ?? `Seat ${seat}`;
  const groups = [
    ...ROUTES.map((route) => ({ route, items: reports.filter((r) => 'route' in r.report && r.report.route === route) })),
    { route: null, items: reports.filter((r) => !('route' in r.report)) },
  ].filter((group) => group.items.length > 0);

  return (
    <section aria-label="Public reports" className="glass p-4">
      <h2 className="flex items-center gap-2 text-3xl">
        <Radio aria-hidden size={24} /> Public reports
      </h2>
      <p className="text-sm text-haze">Claims are not checked. Anyone can bluff.</p>
      {groups.length === 0 ? (
        <p className="mt-3 font-typed text-haze">Nothing but static. Say it out loud, or post it here.</p>
      ) : (
        groups.map((group) => (
          <div key={group.route ?? 'general'} className={`mt-3 border-l-4 pl-3 ${group.route ? ROUTE_STYLES[group.route].border : 'border-rail'}`}>
            <h3 className="text-2xl">{group.route ? <RouteName route={group.route} /> : 'This window'}</h3>
            <ul className="font-typed">
              {group.items.map((item, index) => (
                <li key={`${item.at}-${index}`} className="rise py-0.5">
                  <span className="font-bold">{name(item.seat)}:</span> {describeReport(item.report)}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
