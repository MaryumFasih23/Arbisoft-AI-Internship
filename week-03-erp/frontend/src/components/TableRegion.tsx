import type { ReactNode } from "react";

/** Lets wide tables scroll sideways on small screens, also with the keyboard. */
export function TableRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="table-region" role="region" aria-label={label} tabIndex={0}>
      <table>{children}</table>
    </div>
  );
}
