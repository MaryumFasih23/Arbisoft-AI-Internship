import { randomUUID } from 'node:crypto';
import { prisma } from '../src/lib/prisma';
import type { Client } from './client';
import type { Team } from './team';

export interface ExpenseBody {
  id: string;
  version: number;
  amountMinor: string;
  description: string;
  shares: { member: { id: string }; amountMinor: string }[];
}

export const expenseOf = ({ ownerMember, membership }: Team, changes: object = {}) => ({
  description: 'Dinner',
  amountMinor: '1001',
  category: 'Food',
  expenseDate: '2026-01-15',
  payerId: ownerMember.id,
  splitType: 'EQUAL',
  participants: [{ memberId: ownerMember.id }, { memberId: membership.id }],
  ...changes,
});

export const add = (as: Client, path: string, body: object, key: string = randomUUID()) =>
  as('post', `${path}/expenses`, body, { 'Idempotency-Key': key });

export async function addExpense(team: Team, changes: object = {}, as = team.asMember) {
  const response = await add(as, team.path, expenseOf(team, changes));
  expect(response.status).toBe(201);
  return response.body as ExpenseBody;
}

// Makes saving the history of one group fail, to see what happens to the rest of the change.
export async function withFailingHistory(groupId: string, work: () => Promise<void>) {
  await prisma.$executeRawUnsafe(
    `ALTER TABLE activity_logs ADD CONSTRAINT "fail_${groupId}" CHECK (group_id <> '${groupId}') NOT VALID`,
  );
  try {
    await work();
  } finally {
    await prisma.$executeRawUnsafe(`ALTER TABLE activity_logs DROP CONSTRAINT "fail_${groupId}"`);
  }
}
