import { Link } from 'react-router';
import { linkClass } from '../../components/link-class';
import { PagedList } from '../../components/PagedList';
import { formatDateTime } from '../../lib/format';
import type { PagesQuery } from '../../lib/use-pages';
import { describeActivity, listChanges, type Activity } from './describe-activity';

interface Props {
  query: PagesQuery<Activity>;
  // The dashboard mixes groups and shows less about each entry.
  showGroup?: boolean;
}

function ActivityDetails({ activity }: { activity: Activity }) {
  const changes = listChanges(activity);
  return (
    <>
      {changes.length > 0 && (
        <dl className="mt-1 grid gap-1 text-sm">
          {changes.map(({ id, label, before, after }) => (
            <div key={id} className="flex flex-wrap gap-x-2">
              <dt className="text-muted">{label}</dt>
              <dd className="min-w-0 wrap-anywhere">
                {before} <span aria-hidden>→</span>
                <span className="sr-only">changed to</span> {after}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {activity.entityType === 'expense' && (
        <Link
          to={`/groups/${activity.groupId}/expenses/${activity.entityId}`}
          className={`${linkClass} justify-self-start text-sm`}
        >
          View expense
        </Link>
      )}
    </>
  );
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
          {!showGroup && <ActivityDetails activity={activity} />}
        </div>
      )}
    </PagedList>
  );
}
