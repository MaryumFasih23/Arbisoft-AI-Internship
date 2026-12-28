import { useOutletContext } from 'react-router';
import { Section } from '../../components/Section';
import { useGroupActivity, type Group } from '../groups/groups-api';
import { ActivityList } from './ActivityList';

export function ActivityPage() {
  const group = useOutletContext<Group>();
  const activity = useGroupActivity(group.id);

  return (
    <Section title="Activity">
      <ActivityList query={activity} />
    </Section>
  );
}
