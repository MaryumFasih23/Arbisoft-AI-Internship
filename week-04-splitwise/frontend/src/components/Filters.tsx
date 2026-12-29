import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import type { FilterField } from '../lib/use-filters';
import { Button } from './Button';
import { textButtonClass } from './link-class';
import { TextField } from './TextField';

// The date fields, together with the other filters of a page.
export function Filters({ field, children }: { field: FilterField; children?: ReactNode }) {
  const [params, setParams] = useSearchParams();
  // Phones show the fields only on request, so that they do not push the content down.
  const [open, setOpen] = useState(params.size > 0);

  return (
    <>
      <Button
        variant="secondary"
        aria-expanded={open}
        aria-controls="filters"
        onClick={() => setOpen(!open)}
        className="justify-self-start sm:hidden"
      >
        {open ? 'Hide filters' : 'Filter'}
      </Button>
      <div
        id="filters"
        role="group"
        aria-label="Filters"
        className={`items-start gap-3 sm:grid sm:grid-cols-3 ${open ? 'grid' : 'hidden'}`}
      >
        <TextField type="date" label="From" {...field('from')} />
        <TextField type="date" label="To" {...field('to')} />
        {children}
      </div>
      {params.size > 0 && (
        <button
          type="button"
          onClick={() => setParams({}, { replace: true, preventScrollReset: true })}
          className={textButtonClass}
        >
          Clear filters
        </button>
      )}
    </>
  );
}
