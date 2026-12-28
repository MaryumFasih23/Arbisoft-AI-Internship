import { formatDay } from '../../lib/format';
import { formatMoney, toDecimal, type Currency } from '../../lib/money';

interface Share {
  memberId: string;
  name: string;
  amountMinor: string;
  basisPoints?: number | null;
}

// Which values are present depends on the kind of record.
interface ActivityData {
  name?: string;
  displayName?: string;
  description?: string;
  amountMinor?: string;
  category?: string;
  expenseDate?: string;
  note?: string | null;
  payer?: string;
  splitType?: string;
  shares?: Share[];
  from?: string;
  to?: string;
}

export interface Activity extends Currency {
  id: string;
  groupId: string;
  groupName: string;
  actorName: string;
  entityType: string;
  entityId: string;
  action: string;
  beforeData: ActivityData | null;
  afterData: ActivityData | null;
  createdAt: string;
}

export function describeActivity(activity: Activity) {
  const { entityType, action, beforeData, afterData } = activity;
  const data = afterData ?? beforeData ?? {};
  const amount = data.amountMinor && formatMoney(data.amountMinor, activity);

  switch (`${entityType}.${action}`) {
    case 'group.created':
      return 'created the group';
    case 'group.renamed':
      return `renamed the group from “${beforeData?.name}” to “${afterData?.name}”`;
    case 'group.archived':
      return 'archived the group';
    case 'group.owner_changed':
      return `made ${data.displayName} the owner`;
    case 'member.joined':
      return 'joined the group';
    case 'member.left':
      return 'left the group';
    case 'member.removed':
      return `removed ${data.displayName}`;
    case 'invitation.sent':
      return 'sent an invitation';
    case 'invitation.resent':
      return 'sent an invitation again';
    case 'invitation.revoked':
      return 'withdrew an invitation';
    case 'invitation.declined':
      return 'declined an invitation';
    case 'expense.created':
      return `added “${data.description}” for ${amount}`;
    case 'expense.updated':
      return `changed “${data.description}”`;
    case 'expense.voided':
      return `voided “${data.description}” for ${amount}`;
    case 'settlement.created':
      return `recorded a repayment of ${amount} from ${data.from} to ${data.to}`;
    case 'settlement.voided':
      return `voided the repayment of ${amount} from ${data.from} to ${data.to}`;
    default:
      return 'made a change';
  }
}

export interface Change {
  id: string;
  label: string;
  before: string;
  after: string;
}

const splitLabels: Record<string, string> = {
  EQUAL: 'Equally',
  EXACT: 'Exact amounts',
  PERCENTAGE: 'Percentages',
};
const NONE = 'None';

// Shares are identified by member, because two members can have the same name.
function toFields(data: ActivityData, currency: Currency) {
  const fields = Object.entries({
    Description: data.description,
    Amount: data.amountMinor && formatMoney(data.amountMinor, currency),
    'Paid by': data.payer,
    Date: data.expenseDate && formatDay(data.expenseDate),
    Category: data.category,
    Split: splitLabels[data.splitType ?? ''],
    Note: data.note,
  }).map(([label, text]) => ({ id: label, label, text: text || NONE }));

  const shares = (data.shares ?? []).map(({ memberId, name, amountMinor, basisPoints }) => ({
    id: memberId,
    label: `Share of ${name}`,
    text:
      formatMoney(amountMinor, currency) +
      (basisPoints == null ? '' : ` (${toDecimal(BigInt(basisPoints), 2)}%)`),
  }));
  return new Map([...fields, ...shares].map((field) => [field.id, field]));
}

// Lists the fields of an edited expense that are different from before.
export function listChanges(activity: Activity): Change[] {
  const { entityType, action, beforeData, afterData } = activity;
  if (entityType !== 'expense' || action !== 'updated' || !beforeData || !afterData) return [];

  const before = toFields(beforeData, activity);
  const after = toFields(afterData, activity);
  return [...new Map([...before, ...after]).values()]
    .map(({ id, label }) => ({
      id,
      label,
      before: before.get(id)?.text ?? NONE,
      after: after.get(id)?.text ?? NONE,
    }))
    .filter((change) => change.before !== change.after);
}
