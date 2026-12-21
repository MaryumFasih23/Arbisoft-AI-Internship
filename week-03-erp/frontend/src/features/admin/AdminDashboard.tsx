import { type KeyboardEvent, useState } from "react";
import { AttendanceSection } from "./AttendanceSection";
import { StatisticsSection } from "./StatisticsSection";
import { UsersSection } from "./UsersSection";

const TABS = [
  { id: "statistics", label: "Statistics", Section: StatisticsSection },
  { id: "users", label: "Users", Section: UsersSection },
  { id: "attendance", label: "Attendance", Section: AttendanceSection },
] as const;

/** Sections of one page. Only the visible one is mounted, so only its data is requested. */
export function AdminDashboard() {
  const [selected, setSelected] = useState(0);
  const { id, Section } = TABS[selected] ?? TABS[0];

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    const next = (selected + step + TABS.length) % TABS.length;
    setSelected(next);
    event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  };

  return (
    <>
      <h1 className="visually-hidden">Administration</h1>
      <div className="tabs" role="tablist" aria-label="Administration" onKeyDown={handleKeyDown}>
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={index === selected}
            aria-controls="admin-panel"
            tabIndex={index === selected ? 0 : -1}
            onClick={() => setSelected(index)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div id="admin-panel" role="tabpanel" aria-labelledby={`tab-${id}`}>
        <Section />
      </div>
    </>
  );
}
