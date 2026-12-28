import type { RouteObject } from 'react-router';
import { StatusPage } from '../components/StatusPage';
import { ErrorPage } from './ErrorPage';
import { NotFoundPage } from './NotFoundPage';

export const routes: RouteObject[] = [
  {
    errorElement: <ErrorPage />,
    children: [
      {
        index: true,
        element: (
          <StatusPage
            title="Shared costs, clearly recorded"
            message="Create a group, add what you spend and see who owes whom."
          />
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
