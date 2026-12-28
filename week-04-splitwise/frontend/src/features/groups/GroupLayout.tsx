import { Link, Outlet, useParams } from 'react-router';
import { ErrorState } from '../../components/ErrorState';
import { linkClass } from '../../components/link-class';
import { PageHeader } from '../../components/PageHeader';
import { PageLoader } from '../../components/PageLoader';
import { ApiError } from '../../lib/api-error';
import { useGroup } from './groups-api';

// Loads the group once for all of its pages.
export function GroupLayout() {
  const { groupId = '' } = useParams();
  const { data: group, error, refetch } = useGroup(groupId);

  if (error instanceof ApiError && [400, 404].includes(error.status)) {
    return (
      <PageHeader
        title="Group not found"
        description={
          <>
            It does not exist, or you are no longer a member.{' '}
            <Link to="/" className={linkClass}>
              See your groups
            </Link>
          </>
        }
      />
    );
  }
  if (group) return <Outlet context={group} />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return <PageLoader />;
}
