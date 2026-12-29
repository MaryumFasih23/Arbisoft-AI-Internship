import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import type { FilterField } from '../lib/use-filters';
import { linkClass } from './link-class';
import { TextField } from './TextField';

// The date fields, together with the other filters of a page.
export function Filters({ field, children }: { field: FilterField; children?: ReactNode }) {
  const [params, setParams] = useSearchParams();
  return (
    <>
      <div role="group" aria-label="Filters" className="grid items-start gap-3 sm:grid-cols-3">
        <TextField type="date" label="From" {...field('from')} />
        <TextField type="date" label="To" {...field('to')} />
        {children}
      </div>
      {params.size > 0 && (
        <button
          type="button"
          onClick={() => setParams({}, { replace: true })}
          className={`${linkClass} min-h-11 justify-self-start`}
        >
          Clear filters
        </button>
      )}
    </>
  );
}
