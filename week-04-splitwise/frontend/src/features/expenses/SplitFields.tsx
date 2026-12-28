import { fieldClass } from '../../components/field-props';
import { formatMoney, type Currency } from '../../lib/money';
import type { SplitType } from './split';

const splitTypes: { value: SplitType; label: string }[] = [
  { value: 'EQUAL', label: 'Equally' },
  { value: 'EXACT', label: 'Exact amounts' },
  { value: 'PERCENTAGE', label: 'Percentages' },
];

export interface Participant {
  id: string;
  displayName: string;
}

interface Props {
  people: Participant[];
  splitType: SplitType;
  selected: string[];
  entries: Record<string, string>;
  amounts: Map<string, bigint>;
  problem?: string;
  showProblem: boolean;
  currency: Currency;
  onSplitType: (splitType: SplitType) => void;
  onSelected: (selected: string[]) => void;
  onEntry: (memberId: string, entry: string) => void;
}

// Chooses the participants and shows the share of each before the expense is saved.
export function SplitFields(props: Props) {
  const { people, splitType, selected, entries, amounts, problem, showProblem, currency } = props;
  const unit = splitType === 'EXACT' ? currency.currency : '%';
  const toggle = (id: string) =>
    props.onSelected(
      selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id],
    );

  return (
    <>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 font-medium">Split</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {splitTypes.map(({ value, label }) => (
            <label
              key={value}
              className="border-line has-checked:border-brand has-checked:bg-brand-soft flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-white px-3"
            >
              <input
                type="radio"
                name="splitType"
                className="accent-brand size-4"
                checked={splitType === value}
                onChange={() => props.onSplitType(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-2" aria-describedby={problem && 'split-problem'}>
        <legend className="mb-1.5 font-medium">Participants</legend>
        <ul className="border-line divide-line divide-y rounded-xl border bg-white">
          {people.map(({ id, displayName }) => {
            const isSelected = selected.includes(id);
            const amount = amounts.get(id);
            return (
              <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
                <label className="flex min-h-11 min-w-0 flex-1 basis-32 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="accent-brand size-5 shrink-0"
                    checked={isSelected}
                    onChange={() => toggle(id)}
                  />
                  <span className="wrap-anywhere">{displayName}</span>
                </label>
                {isSelected && splitType !== 'EQUAL' && (
                  <span className="flex items-center gap-2">
                    <input
                      aria-label={`${displayName}, ${splitType === 'EXACT' ? 'amount' : 'percentage'}`}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0"
                      value={entries[id] ?? ''}
                      onChange={({ target }) => props.onEntry(id, target.value)}
                      className={`${fieldClass()} max-w-28 text-right`}
                    />
                    <span className="text-muted">{unit}</span>
                  </span>
                )}
                {isSelected && splitType !== 'EXACT' && (
                  <span className="text-muted ml-auto tabular-nums">
                    {amount === undefined ? '–' : formatMoney(amount, currency)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {problem && (
          <p
            id="split-problem"
            role={showProblem ? 'alert' : undefined}
            className={showProblem ? 'text-danger' : 'text-muted'}
          >
            {problem}
          </p>
        )}
      </fieldset>
    </>
  );
}
