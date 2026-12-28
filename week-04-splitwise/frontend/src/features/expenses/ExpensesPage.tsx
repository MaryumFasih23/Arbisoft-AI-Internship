import { Link, useOutletContext, useSearchParams } from 'react-router';
import { buttonClass } from '../../components/button-class';
import { linkClass } from '../../components/link-class';
import { PagedList } from '../../components/PagedList';
import { Section } from '../../components/Section';
import { SelectField } from '../../components/SelectField';
import { Tag } from '../../components/Tag';
import { TextField } from '../../components/TextField';
import { formatDay } from '../../lib/format';
import { formatMoney } from '../../lib/money';
import type { Group } from '../groups/groups-api';
import { MembersSection } from '../groups/MembersSection';
import { categories, useExpenses, type ExpenseSummary } from './expenses-api';

function ExpenseRow({ expense, group }: { expense: ExpenseSummary; group: Group }) {
  const { description, payer, yourShareMinor, voidedAt } = expense;
  return (
    <Link
      to={`expenses/${expense.id}`}
      className="hover:bg-canvas flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 -outline-offset-2"
    >
      <span className="grid min-w-0 flex-1 basis-40">
        <span className="font-semibold wrap-anywhere">{description}</span>
        <span className="text-muted text-sm wrap-anywhere">
          {formatDay(expense.expenseDate)}, {expense.category}, paid by {payer.displayName}
        </span>
      </span>
      {voidedAt && <Tag>Voided</Tag>}
      <span className="grid sm:text-right">
        <span className={`font-semibold ${voidedAt ? 'text-muted line-through' : ''}`}>
          {formatMoney(expense.amountMinor, group)}
        </span>
        {!voidedAt && (
          <span className="text-muted text-sm">
            Your share {formatMoney(yourShareMinor, group)}
          </span>
        )}
      </span>
    </Link>
  );
}

export function ExpensesPage() {
  const group = useOutletContext<Group>();
  // Kept in the address, so the filters survive opening an expense and going back.
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(
    ['from', 'to', 'category'].flatMap((name) => {
      const value = params.get(name);
      return value ? [[name, value]] : [];
    }),
  );
  const hasFilters = Object.keys(filters).length > 0;
  const expenses = useExpenses(group.id, filters);

  const filter = (name: string) => ({
    id: name,
    value: params.get(name) ?? '',
    onChange: ({ target }: { target: { value: string } }) =>
      setParams(
        (current) => {
          if (target.value) current.set(name, target.value);
          else current.delete(name);
          return current;
        },
        { replace: true },
      ),
  });

  return (
    <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
      <Section title="Expenses">
        {!group.archivedAt && (
          <Link to="expenses/new" className={`${buttonClass()} sm:justify-self-start`}>
            Add expense
          </Link>
        )}
        <div role="group" aria-label="Filters" className="grid gap-3 sm:grid-cols-3">
          <TextField type="date" label="From" {...filter('from')} />
          <TextField type="date" label="To" {...filter('to')} />
          <SelectField label="Category" {...filter('category')}>
            <option value="">All</option>
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </SelectField>
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={() => setParams({}, { replace: true })}
            className={`${linkClass} min-h-11 justify-self-start`}
          >
            Clear filters
          </button>
        )}
        <PagedList
          query={expenses}
          label="expenses"
          empty={
            hasFilters ? 'No expenses match these filters.' : 'No expenses yet. Add the first one.'
          }
        >
          {(expense) => <ExpenseRow expense={expense} group={group} />}
        </PagedList>
      </Section>
      <MembersSection group={group} />
    </div>
  );
}
