import type { Role } from "../types/api";

const LOCALE = "en-GB";
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeStyle: "short" });
const timeFormat = new Intl.DateTimeFormat(LOCALE, { timeStyle: "short" });
const numberFormat = new Intl.NumberFormat(LOCALE);
// Calendar days have no time zone; formatting them as UTC keeps the day unchanged.
const dayFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeZone: "UTC" });
const shortDayFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  staff: "Staff",
  customer: "Customer",
};

export const formatDateTime = (value: string | number) => dateTimeFormat.format(new Date(value));
export const formatTime = (value: string | number) => timeFormat.format(new Date(value));
export const formatDay = (isoDate: string) => dayFormat.format(new Date(isoDate));
export const formatShortDay = (isoDate: string) => shortDayFormat.format(new Date(isoDate));
export const formatNumber = (value: number) => numberFormat.format(value);
export const formatRole = (role: Role) => ROLE_LABELS[role];
