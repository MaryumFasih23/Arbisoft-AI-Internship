interface ActivityData {
  name?: string;
  displayName?: string;
  description?: string;
  from?: string;
  to?: string;
}

export interface Activity {
  id: string;
  groupId: string;
  groupName: string;
  actorName: string;
  entityType: string;
  action: string;
  beforeData: ActivityData | null;
  afterData: ActivityData | null;
  createdAt: string;
}

export function describeActivity({ entityType, action, beforeData, afterData }: Activity) {
  switch (`${entityType}.${action}`) {
    case 'group.created':
      return 'created the group';
    case 'group.renamed':
      return `renamed the group from “${beforeData?.name}” to “${afterData?.name}”`;
    case 'group.archived':
      return 'archived the group';
    case 'group.owner_changed':
      return `made ${afterData?.displayName} the owner`;
    case 'member.joined':
      return 'joined the group';
    case 'member.left':
      return 'left the group';
    case 'member.removed':
      return `removed ${beforeData?.displayName}`;
    case 'invitation.sent':
      return 'sent an invitation';
    case 'invitation.resent':
      return 'sent an invitation again';
    case 'invitation.revoked':
      return 'withdrew an invitation';
    case 'invitation.declined':
      return 'declined an invitation';
    case 'expense.created':
      return `added “${afterData?.description}”`;
    case 'expense.updated':
      return `changed “${afterData?.description}”`;
    case 'expense.voided':
      return `voided “${beforeData?.description}”`;
    case 'settlement.created':
      return `recorded a repayment from ${afterData?.from} to ${afterData?.to}`;
    case 'settlement.voided':
      return `voided the repayment from ${beforeData?.from} to ${beforeData?.to}`;
    default:
      return 'made a change';
  }
}
