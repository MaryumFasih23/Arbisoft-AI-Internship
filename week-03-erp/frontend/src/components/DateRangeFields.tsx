import { EARLIEST_DATE } from "../config";
import type { DateRange } from "../types/api";
import { validateDateRange } from "../utils/validation";
import { TextField } from "./Fields";

export function DateRangeFields({
  value,
  onChange,
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
}) {
  return (
    <>
      <TextField
        label="From"
        type="date"
        min={EARLIEST_DATE}
        value={value.date_from ?? ""}
        error={validateDateRange(value.date_from, value.date_to)}
        onChange={(event) => onChange({ ...value, date_from: event.target.value || undefined })}
      />
      <TextField
        label="To"
        type="date"
        min={EARLIEST_DATE}
        value={value.date_to ?? ""}
        onChange={(event) => onChange({ ...value, date_to: event.target.value || undefined })}
      />
    </>
  );
}
