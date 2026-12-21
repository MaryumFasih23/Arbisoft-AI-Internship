import { session } from "../auth/session";
import type {
  AttendanceFilters,
  AttendanceRecord,
  AttendanceReport,
  CurrentUser,
  CustomerReport,
  DateRange,
  NewUser,
  OwnAttendance,
  Page,
  PageParams,
  Role,
  RoleAssignment,
  SessionTimes,
  User,
  UserFilters,
} from "../types/api";

export const accountApi = {
  me: (signal?: AbortSignal) => session.request<CurrentUser>("/auth/me", { signal }),
  session: (signal?: AbortSignal) => session.request<SessionTimes>("/auth/session", { signal }),
  attendance: (signal?: AbortSignal) =>
    session.request<OwnAttendance>("/attendance/me", { signal }),
};

export const usersApi = {
  list: (query: UserFilters & PageParams, signal?: AbortSignal) =>
    session.request<Page<User>>("/users", { query, signal }),
  create: (body: NewUser) => session.request<User>("/users", { method: "POST", body }),
  update: (id: string, body: Partial<Pick<User, "email" | "full_name">>) =>
    session.request<User>(`/users/${id}`, { method: "PATCH", body }),
  changeRole: (id: string, role: Role) =>
    session.request<User>(`/users/${id}/role`, { method: "PUT", body: { role } }),
  setActive: (id: string, isActive: boolean) =>
    session.request<User>(`/users/${id}/status`, { method: "PUT", body: { is_active: isActive } }),
  roleHistory: (id: string, query: PageParams, signal?: AbortSignal) =>
    session.request<Page<RoleAssignment>>(`/users/${id}/role-history`, { query, signal }),
};

export const attendanceApi = {
  list: (query: AttendanceFilters & PageParams, signal?: AbortSignal) =>
    session.request<Page<AttendanceRecord>>("/attendance", { query, signal }),
};

export const analyticsApi = {
  customers: (query: DateRange, signal?: AbortSignal) =>
    session.request<CustomerReport>("/analytics/customers", { query, signal }),
  attendance: (query: DateRange, signal?: AbortSignal) =>
    session.request<AttendanceReport>("/analytics/attendance", { query, signal }),
};
