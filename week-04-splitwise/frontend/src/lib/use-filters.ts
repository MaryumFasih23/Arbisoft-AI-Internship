import { useSearchParams } from 'react-router';

// Filters are kept in the address, so they survive opening another page and going back.
export function useFilters(names: string[]) {
  const [params, setParams] = useSearchParams();
  const filters: Record<string, string> = {};
  for (const name of names) {
    const value = params.get(name);
    if (value) filters[name] = value;
  }
  const { from, to } = filters;
  const isValid = !from || !to || from <= to;

  const field = (name: string) => ({
    id: name,
    value: filters[name] ?? '',
    error:
      name === 'to' && !isValid ? 'The end date must not be before the start date.' : undefined,
    onChange: ({ target }: { target: { value: string } }) =>
      setParams(
        (current) => {
          if (target.value) current.set(name, target.value);
          else current.delete(name);
          return current;
        },
        { replace: true, preventScrollReset: true },
      ),
  });

  return { filters, field, isValid };
}

export type FilterField = ReturnType<typeof useFilters>['field'];
