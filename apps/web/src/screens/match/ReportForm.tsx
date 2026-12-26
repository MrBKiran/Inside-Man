import { report as reportSchema, ROUTES, type Report, type Route } from '@inside-man/contracts';
import { useState, type FormEvent } from 'react';

const TOPICS: Record<Report['kind'], string> = {
  radio: 'Radio prefix on a route',
  validity: 'Whether a prefix is valid',
  cost: 'Energy cost of a route',
  time: 'Travel time of a route',
  budget: 'Spendable budget',
  limit: 'Time limit',
};

interface Props {
  readonly disabled: boolean;
  onSend(report: Report): Promise<boolean>;
}

/** Structured claims only. Every player gets the same form, whatever they really know. */
export function ReportForm({ disabled, onSend }: Props) {
  const [kind, setKind] = useState<Report['kind']>('radio');
  const [route, setRoute] = useState<Route>('Amber');
  const [prefix, setPrefix] = useState('');
  const [value, setValue] = useState('');
  const [valid, setValid] = useState(true);

  const onRoute = kind === 'radio' || kind === 'cost' || kind === 'time';
  const onPrefix = kind === 'radio' || kind === 'validity';
  const onValue = !onPrefix;
  const draft = reportSchema.safeParse({
    kind,
    ...(onRoute ? { route } : {}),
    ...(onPrefix ? { prefix } : {}),
    ...(onValue ? { value: value === '' ? undefined : Number(value) } : {}),
    ...(kind === 'validity' ? { valid } : {}),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.success || !(await onSend(draft.data))) return;
    setPrefix('');
    setValue('');
  }

  return (
    <form onSubmit={submit} aria-label="Post a report" className="grid gap-3 bg-deck p-4 sm:grid-cols-2">
      <label className="sm:col-span-2">
        Report
        <select className="field mt-1" value={kind} onChange={(event) => setKind(event.target.value as Report['kind'])}>
          {Object.entries(TOPICS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {onRoute && (
        <label>
          Route
          <select className="field mt-1" value={route} onChange={(event) => setRoute(event.target.value as Route)}>
            {ROUTES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      )}
      {onPrefix && (
        <label>
          Prefix letter
          <input
            className="field mt-1"
            value={prefix}
            maxLength={1}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={(event) => setPrefix(event.target.value.toUpperCase())}
          />
        </label>
      )}
      {onValue && (
        <label>
          Number
          <input
            className="field mt-1"
            value={value}
            inputMode="numeric"
            maxLength={2}
            autoComplete="off"
            onChange={(event) => setValue(event.target.value.replace(/\D/g, ''))}
          />
        </label>
      )}
      {kind === 'validity' && (
        <label>
          Status
          <select className="field mt-1" value={String(valid)} onChange={(event) => setValid(event.target.value === 'true')}>
            <option value="true">Valid</option>
            <option value="false">Not valid</option>
          </select>
        </label>
      )}
      <button type="submit" className="button self-end sm:col-span-2" disabled={disabled || !draft.success}>
        Post report
      </button>
    </form>
  );
}
