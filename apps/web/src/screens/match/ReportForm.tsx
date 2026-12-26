import { report as reportSchema, ROUTES, type Report, type Route } from '@inside-man/contracts';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ROUTE_STYLES } from '../../lib/text.js';

const TOPICS: Record<Report['kind'], string> = {
  radio: 'Radio prefix',
  validity: 'Prefix validity',
  cost: 'Energy cost',
  time: 'Travel time',
  budget: 'Budget',
  limit: 'Time limit',
};

interface Props {
  readonly disabled: boolean;
  onSend(report: Report): Promise<boolean>;
}

function Choices<T extends string>(props: {
  legend: string;
  value: T;
  options: readonly (readonly [T, ReactNode])[];
  onChange(value: T): void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-haze">{props.legend}</legend>
      <div className="flex flex-wrap gap-2">
        {props.options.map(([value, label]) => (
          <label key={value} className="chip">
            <input
              type="radio"
              name={props.legend}
              checked={props.value === value}
              onChange={() => props.onChange(value)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Structured claims only. Every player gets the same form, whatever they really know. */
export function ReportForm({ disabled, onSend }: Props) {
  const [kind, setKind] = useState<Report['kind']>('radio');
  const [route, setRoute] = useState<Route>('Amber');
  const [prefix, setPrefix] = useState('');
  const [value, setValue] = useState('');
  const [valid, setValid] = useState<'yes' | 'no'>('yes');

  const onRoute = kind === 'radio' || kind === 'cost' || kind === 'time';
  const onPrefix = kind === 'radio' || kind === 'validity';
  const draft = reportSchema.safeParse({
    kind,
    ...(onRoute ? { route } : {}),
    ...(onPrefix ? { prefix } : { value: value === '' ? undefined : Number(value) }),
    ...(kind === 'validity' ? { valid: valid === 'yes' } : {}),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.success || !(await onSend(draft.data))) return;
    setPrefix('');
    setValue('');
  }

  return (
    <form onSubmit={submit} aria-label="Post a report" className="glass space-y-4 p-4">
      <Choices<Report['kind']>
        legend="What are you reporting?"
        value={kind}
        options={Object.entries(TOPICS) as [Report['kind'], string][]}
        onChange={setKind}
      />
      {onRoute && (
        <Choices<Route>
          legend="Which route?"
          value={route}
          options={ROUTES.map((option) => [
            option,
            <>
              <span aria-hidden className={`lamp ${ROUTE_STYLES[option].text}`} />
              {option}
            </>,
          ])}
          onChange={setRoute}
        />
      )}
      {kind === 'validity' && (
        <Choices<'yes' | 'no'>
          legend="Status"
          value={valid}
          options={[
            ['yes', 'Valid'],
            ['no', 'Not valid'],
          ]}
          onChange={setValid}
        />
      )}
      <div className="flex items-end gap-3">
        {onPrefix ? (
          <label className="w-28">
            Prefix letter
            <input
              className="field mt-1 text-center font-typed text-2xl"
              value={prefix}
              maxLength={1}
              autoCapitalize="characters"
              autoComplete="off"
              onChange={(event) => setPrefix(event.target.value.toUpperCase())}
            />
          </label>
        ) : (
          <label className="w-28">
            Number
            <input
              className="field mt-1 text-center font-typed text-2xl"
              value={value}
              inputMode="numeric"
              maxLength={2}
              autoComplete="off"
              onChange={(event) => setValue(event.target.value.replace(/\D/g, ''))}
            />
          </label>
        )}
        <button type="submit" className="button flex-1" disabled={disabled || !draft.success}>
          Post report
        </button>
      </div>
    </form>
  );
}
