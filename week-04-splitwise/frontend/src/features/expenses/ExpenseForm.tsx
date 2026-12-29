import { useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { buttonClass } from '../../components/button-class';
import { NoteField } from '../../components/NoteField';
import { SelectField } from '../../components/SelectField';
import { TextField } from '../../components/TextField';
import { today } from '../../lib/format';
import { parseDecimal, toDecimal } from '../../lib/money';
import { useForm } from '../../lib/use-form';
import type { Group, Member } from '../groups/groups-api';
import { expenseDetailsSchema } from './expense-schema';
import { categories, type Expense } from './expenses-api';
import { previewSplit, type SplitType } from './split';
import { SplitFields, type Participant } from './SplitFields';

interface Props {
  group: Group;
  members: Member[];
  expense?: Expense;
  cancelTo: string;
  onSave: (body: object) => Promise<unknown>;
}

// Former members stay available in an expense that already includes them.
function listPeople(members: Member[], expense?: Expense): Participant[] {
  const people = members.map(({ id, displayName, isYou }) => ({
    id,
    displayName: isYou ? `${displayName} (you)` : displayName,
  }));
  const known = new Set(people.map(({ id }) => id));
  for (const { id, displayName } of [
    ...(expense ? [expense.payer] : []),
    ...(expense?.shares ?? []).map(({ member }) => member),
  ]) {
    if (!known.has(id)) people.push({ id, displayName: `${displayName} (left)` });
    known.add(id);
  }
  return people;
}

function initialEntries({ splitType, shares }: Expense, minorDigits: number) {
  if (splitType === 'EQUAL') return {};
  return Object.fromEntries(
    shares.map(({ member, amountMinor, basisPoints }) => [
      member.id,
      splitType === 'EXACT'
        ? toDecimal(BigInt(amountMinor), minorDigits)
        : toDecimal(BigInt(basisPoints ?? 0), 2),
    ]),
  );
}

export function ExpenseForm({ group, members, expense, cancelTo, onSave }: Props) {
  const people = listPeople(members, expense);
  const form = useForm(expenseDetailsSchema(group.minorDigits), {
    description: expense?.description ?? '',
    amountMinor: expense ? toDecimal(BigInt(expense.amountMinor), group.minorDigits) : '',
    payerId: expense?.payer.id ?? members.find(({ isYou }) => isYou)?.id ?? '',
    category: expense?.category ?? '',
    expenseDate: expense?.expenseDate ?? today(),
    note: expense?.note ?? '',
  });
  const [splitType, setSplitType] = useState<SplitType>(expense?.splitType ?? 'EQUAL');
  const [selected, setSelected] = useState(
    () => expense?.shares.map(({ member }) => member.id) ?? members.map(({ id }) => id),
  );
  const [entries, setEntries] = useState<Record<string, string>>(() =>
    expense ? initialEntries(expense, group.minorDigits) : {},
  );
  const [submitted, setSubmitted] = useState(false);

  const { participants, amounts, problem } = previewSplit({
    total: parseDecimal(form.values.amountMinor, group.minorDigits),
    splitType,
    memberIds: selected,
    entries,
    currency: group,
  });

  const submit = form.handleSubmit(async (details) => {
    if (!problem) await onSave({ ...details, splitType, participants });
  });

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        setSubmitted(true);
        void submit(event);
      }}
    >
      {form.formError && <Alert>{form.formError}</Alert>}
      <TextField label="Description" autoComplete="off" {...form.field('description')} />
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <TextField
          label={`Amount (${group.currency})`}
          inputMode="decimal"
          autoComplete="off"
          {...form.field('amountMinor')}
        />
        <TextField type="date" label="Date" max={today()} {...form.field('expenseDate')} />
        <SelectField label="Paid by" {...form.field('payerId')}>
          {people.map(({ id, displayName }) => (
            <option key={id} value={id}>
              {displayName}
            </option>
          ))}
        </SelectField>
        <SelectField label="Category" {...form.field('category')}>
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </SelectField>
      </div>
      <SplitFields
        people={people}
        splitType={splitType}
        selected={selected}
        entries={entries}
        amounts={amounts}
        problem={problem}
        showProblem={submitted}
        currency={group}
        onSplitType={(next) => {
          setSplitType(next);
          setEntries({});
          setSubmitted(false);
        }}
        onSelected={setSelected}
        onEntry={(id, entry) => setEntries((current) => ({ ...current, [id]: entry }))}
      />
      <NoteField {...form.field('note')} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={form.submitting}>
          {expense ? 'Save changes' : 'Add expense'}
        </Button>
        <Link to={cancelTo} className={buttonClass('secondary')}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
