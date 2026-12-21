export const ROLES = ["admin", "staff", "customer"] as const;
export type Role = (typeof ROLES)[number];

export interface Page<Item> {
  items: Item[];
  total: number;
  limit: number;
  offset: number;
}

export interface PageParams {
  limit: number;
  offset: number;
}

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_expires_in: number;
}

export interface CurrentUser {
  id: string;
  email: string;
  full_name: string;
  role: Role;
}

export interface SessionTimes {
  started_at: string;
  last_refreshed_at: string;
  expires_at: string;
  absolute_expires_at: string;
}

export interface User extends CurrentUser {
  is_active: boolean;
  is_primary_admin: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewUser {
  email: string;
  full_name: string;
  password: string;
  role: Role;
}

export interface UserFilters {
  search?: string;
  role?: Role;
  is_active?: boolean;
}

export interface RoleAssignment {
  id: number;
  role: Role;
  previous_role: Role | null;
  assigned_by_email: string | null;
  assigned_at: string;
  deactivated_at: string | null;
}

export interface DateRange {
  date_from?: string;
  date_to?: string;
}

export interface AttendanceFilters extends DateRange {
  search?: string;
}

export interface AttendanceRecord {
  id: number;
  employee_id: string;
  employee_name: string;
  employee_email: string;
  attendance_date: string;
  marked_at: string;
}

export interface OwnAttendance {
  status: "recorded" | "in_progress" | "new_session_required";
  timezone: string;
  today: string;
  recorded_at: string | null;
  session_started_at: string;
  eligible_at: string;
  counts_for: string;
}

interface Report<Counts> {
  timezone: string;
  date_from: string;
  date_to: string;
  summary: Counts;
  days: (Counts & { date: string })[];
}

export type CustomerReport = Report<{
  total_logins: number;
  unique_customers: number;
  new_customers: number;
}>;

export type AttendanceReport = Report<{
  attendance_records: number;
  unique_employees: number;
}>;
