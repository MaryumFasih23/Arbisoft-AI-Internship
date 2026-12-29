import { Link, useOutletContext } from 'react-router';
import { buttonClass } from '../../components/button-class';
import { Filters } from '../../components/Filters';
import { PagedList } from '../../components/PagedList';
import { Section } from '../../components/Section';
import { SelectField } from '../../components/SelectField';
import { Tag } from '../../components/Tag';
import { formatDay } from '../../lib/format';
import { formatMoney } from '../../lib/money';
import { useFilters } from '../../lib/use-filters';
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

interface ListProps {
  group: Group;
  filters: Record<string, string>;
}

function ExpenseList({ group, filters }: ListProps) {
  const hasFilters = Object.keys(filters).length > 0;
  return (
    <PagedList
      query={useExpenses(group.id, filters)}
      label="expenses"
      empty={
        hasFilters ? 'No expenses match these filters.' : 'No expenses yet. Add the first one.'
      }
    >
      {(expense) => <ExpenseRow expense={expense} group={group} />}
    </PagedList>
  );
}

export function ExpensesPage() {
  const group = useOutletContext<Group>();
  const { filters, field, isValid } = useFilters(['from', 'to', 'category']);

  return (
    <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
      <Section
        title="Expenses"
        action={
          !group.archivedAt && (
            <Link to="expenses/new" className={buttonClass()}>
              Add expense
            </Link>
          )
        }
      >
        <Filters field={field}>
          <SelectField label="Category" {...field('category')}>
            <option value="">All</option>
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </SelectField>
        </Filters>
        {isValid && <ExpenseList group={group} filters={filters} />}
      </Section>
      <MembersSection group={group} />
    </div>
  );
}
