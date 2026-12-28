import { PagedList } from '../../components/PagedList';
import { formatDateTime } from '../../lib/format';
import type { PagesQuery } from '../../lib/use-pages';
import { describeActivity, type Activity } from './describe-activity';

interface Props {
  query: PagesQuery<Activity>;
  showGroup?: boolean;
}

export function ActivityList({ query, showGroup = false }: Props) {
  return (
    <PagedList query={query} label="activity" empty="Nothing has happened yet.">
      {(activity) => (
        <div className="grid gap-0.5 px-4 py-3">
          <p className="wrap-anywhere">
            <strong className="font-semibold">{activity.actorName}</strong>{' '}
            {describeActivity(activity)}
          </p>
          <p className="text-muted text-sm wrap-anywhere">
            {showGroup && `${activity.groupName}, `}
            <time dateTime={activity.createdAt}>{formatDateTime(activity.createdAt)}</time>
          </p>
        </div>
      )}
    </PagedList>
  );
}
