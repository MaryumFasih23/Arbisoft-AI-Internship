import { Outlet, ScrollRestoration, type RouteObject } from 'react-router';
import { NoticeProvider } from '../components/NoticeProvider';
import { ActivityPage } from '../features/activity/ActivityPage';
import { AuthProvider } from '../features/auth/AuthProvider';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { GuestRoute } from '../features/auth/GuestRoute';
import { LoginPage } from '../features/auth/LoginPage';
import { ProtectedRoute } from '../features/auth/ProtectedRoute';
import { RegisterPage } from '../features/auth/RegisterPage';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage';
import { VerifyEmailPage } from '../features/auth/VerifyEmailPage';
import { BalancesPage } from '../features/balances/BalancesPage';
import { AddExpensePage } from '../features/expenses/AddExpensePage';
import { EditExpensePage } from '../features/expenses/EditExpensePage';
import { ExpensePage } from '../features/expenses/ExpensePage';
import { ExpensesPage } from '../features/expenses/ExpensesPage';
import { CreateGroupPage } from '../features/groups/CreateGroupPage';
import { GroupHome } from '../features/groups/GroupHome';
import { GroupLayout } from '../features/groups/GroupLayout';
import { GroupSettingsPage } from '../features/groups/GroupSettingsPage';
import { GroupsPage } from '../features/groups/GroupsPage';
import { InvitationPage } from '../features/invitations/InvitationPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { AddSettlementPage } from '../features/settlements/AddSettlementPage';
import { AppLayout } from './AppLayout';
import { ErrorPage } from './ErrorPage';
import { NotFoundPage } from './NotFoundPage';

export const routes: RouteObject[] = [
  {
    element: (
      <AuthProvider>
        <NoticeProvider>
          <Outlet />
        </NoticeProvider>
        <ScrollRestoration />
      </AuthProvider>
    ),
    errorElement: <ErrorPage />,
    children: [
      {
        element: <GuestRoute />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
        ],
      },
      { path: 'invitations', element: <InvitationPage /> },
      { path: 'verify-email', element: <VerifyEmailPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      {
        element: <ProtectedRoute />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { index: true, element: <GroupsPage /> },
              { path: 'groups/new', element: <CreateGroupPage /> },
              {
                path: 'groups/:groupId',
                element: <GroupLayout />,
                children: [
                  {
                    element: <GroupHome />,
                    children: [
                      { index: true, element: <ExpensesPage /> },
                      { path: 'balances', element: <BalancesPage /> },
                      { path: 'activity', element: <ActivityPage /> },
                      { path: 'reports', element: <ReportsPage /> },
                    ],
                  },
                  { path: 'settle', element: <AddSettlementPage /> },
                  { path: 'expenses/new', element: <AddExpensePage /> },
                  { path: 'expenses/:expenseId', element: <ExpensePage /> },
                  { path: 'expenses/:expenseId/edit', element: <EditExpensePage /> },
                  { path: 'settings', element: <GroupSettingsPage /> },
                ],
              },
              { path: 'profile', element: <ProfilePage /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
