import { describeActivity, type Activity } from './describe-activity';

const activity: Activity = {
  id: '1',
  groupId: 'g',
  groupName: 'Flat',
  actorName: 'Amna',
  entityType: 'group',
  action: 'created',
  beforeData: null,
  afterData: null,
  createdAt: '2026-01-05T10:00:00.000Z',
};

describe('describeActivity', () => {
  it.each<[Partial<Activity>, string]>([
    [{}, 'created the group'],
    [
      { action: 'renamed', beforeData: { name: 'Flat' }, afterData: { name: 'House' } },
      'renamed the group from “Flat” to “House”',
    ],
    [{ action: 'owner_changed', afterData: { displayName: 'Sara' } }, 'made Sara the owner'],
    [
      { entityType: 'member', action: 'removed', beforeData: { displayName: 'Ali' } },
      'removed Ali',
    ],
    [{ entityType: 'invitation', action: 'declined' }, 'declined an invitation'],
    [{ entityType: 'other', action: 'unknown' }, 'made a change'],
  ])('describes %j', (change, expected) => {
    expect(describeActivity({ ...activity, ...change })).toBe(expected);
  });
});
