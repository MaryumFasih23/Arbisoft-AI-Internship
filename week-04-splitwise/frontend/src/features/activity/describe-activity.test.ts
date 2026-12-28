import { describeActivity, listChanges, type Activity } from './describe-activity';

const activity: Activity = {
  id: '1',
  groupId: 'g',
  groupName: 'Flat',
  actorName: 'Amna',
  currency: 'PKR',
  minorDigits: 2,
  entityType: 'group',
  entityId: 'e',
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
    [
      {
        entityType: 'expense',
        action: 'voided',
        beforeData: { description: 'Taxi', amountMinor: '1050' },
      },
      'voided “Taxi” for PKR 10.50',
    ],
    [
      {
        entityType: 'settlement',
        action: 'created',
        afterData: { from: 'Sara', to: 'Amna', amountMinor: '500' },
      },
      'recorded a repayment of PKR 5.00 from Sara to Amna',
    ],
    [{ entityType: 'other', action: 'unknown' }, 'made a change'],
  ])('describes %j', (change, expected) => {
    expect(describeActivity({ ...activity, ...change }).replace(/\s/g, ' ')).toBe(expected);
  });
});

describe('listChanges', () => {
  const before = {
    description: 'Dinner',
    amountMinor: '1000',
    payer: 'Amna',
    splitType: 'EQUAL',
    note: null,
    // Two different people with the same name.
    shares: [
      { memberId: 'm1', name: 'Ali', amountMinor: '500', basisPoints: null },
      { memberId: 'm2', name: 'Ali', amountMinor: '500', basisPoints: null },
    ],
  };
  const edited: Activity = { ...activity, entityType: 'expense', action: 'updated' };

  it('lists only the fields that are different', () => {
    const afterData = {
      ...before,
      note: 'Shared later',
      splitType: 'PERCENTAGE',
      shares: [
        { memberId: 'm1', name: 'Ali', amountMinor: '250', basisPoints: 2_500 },
        { memberId: 'm3', name: 'Sara', amountMinor: '750', basisPoints: 7_500 },
      ],
    };
    const changes = listChanges({ ...edited, beforeData: before, afterData });

    expect(
      changes.map(({ label, ...change }) =>
        `${label}: ${change.before} > ${change.after}`.replace(/\s/g, ' '),
      ),
    ).toEqual([
      'Split: Equally > Percentages',
      'Note: None > Shared later',
      'Share of Ali: PKR 5.00 > PKR 2.50 (25.00%)',
      'Share of Ali: PKR 5.00 > None',
      'Share of Sara: None > PKR 7.50 (75.00%)',
    ]);
  });

  it('is empty for other entries', () => {
    expect(listChanges(activity)).toEqual([]);
  });
});
