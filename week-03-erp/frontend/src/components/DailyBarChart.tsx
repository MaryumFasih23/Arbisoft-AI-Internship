import { type PointerEvent, type ReactNode, useRef, useState } from "react";
import { axisMaximum } from "../utils/chart";
import { formatDay, formatNumber, formatShortDay } from "../utils/format";

interface DailyBarChartProps<Day extends { date: string }> {
  title: string;
  /** What is counted; the heading of the table column. */
  unit: string;
  days: Day[];
  valueOf: (day: Day) => number;
}

export function DailyBarChart<Day extends { date: string }>({
  title,
  unit,
  days,
  valueOf,
}: DailyBarChartProps<Day>) {
  const maximum = axisMaximum(Math.max(0, ...days.map(valueOf)));
  const first = days.at(0);
  const last = days.at(-1);

  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      {/* The table below carries the same data for keyboard and screen-reader users. */}
      <div className="chart-body" aria-hidden="true">
        <div className="chart-axis">
          <span>{formatNumber(maximum)}</span>
          <span>{formatNumber(maximum / 2)}</span>
          <span>0</span>
        </div>
        <HoverArea
          count={days.length}
          describe={(index) => {
            const day = days[index];
            return day && { value: formatNumber(valueOf(day)), date: formatDay(day.date) };
          }}
        >
          <div className="chart-bars" data-dense={days.length > 100 || undefined}>
            {days.map((day) => (
              <div key={day.date} style={{ height: `${(valueOf(day) / maximum) * 100}%` }} />
            ))}
          </div>
        </HoverArea>
        <div className="chart-dates">
          <span>{first && formatShortDay(first.date)}</span>
          <span>{last && last !== first && formatShortDay(last.date)}</span>
        </div>
      </div>
      <details>
        <summary>View as table</summary>
        <div className="table-region chart-table" role="region" aria-label={title} tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">{unit}</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.date}>
                  <th scope="row">{formatDay(day.date)}</th>
                  <td>{formatNumber(valueOf(day))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

interface HoverAreaProps {
  count: number;
  describe: (index: number) => { value: string; date: string } | undefined;
  children: ReactNode;
}

/** Keeps the pointer position in its own state, so moving the mouse never re-renders the bars. */
function HoverArea({ count, describe, children }: HoverAreaProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const label = hovered === null ? undefined : describe(hovered);

  // The day is found from the position, so even one-pixel bars are easy to hit.
  const handlePointerMove = (event: PointerEvent) => {
    const bounds = ref.current?.getBoundingClientRect();
    if (!bounds) return;
    const index = Math.floor(((event.clientX - bounds.left) / bounds.width) * count);
    setHovered(Math.min(Math.max(index, 0), count - 1));
  };

  return (
    <div
      ref={ref}
      className="chart-plot"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHovered(null)}
    >
      {children}
      {hovered !== null && label && (
        <div className="chart-cursor" style={{ left: `${((hovered + 0.5) / count) * 100}%` }}>
          <div className="chart-tooltip" data-align={hovered < count / 2 ? "start" : "end"}>
            <strong>{label.value}</strong> {label.date}
          </div>
        </div>
      )}
    </div>
  );
}
