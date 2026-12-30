import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpus } from 'node:os';
import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
import { createSession } from '../src/modules/auth/session.service';

// Measures the production build. Only adds data, but should run on a separate, migrated database:
// DATABASE_URL=... npm run build && npm run load-test
const SECONDS = 5;
const PORT = 4300;
const GROUPS = 40;
const MEMBERS = 10;
const LARGE_GROUP_EXPENSES = 2_000;
const API = `http://localhost:${PORT}/api`;

interface Person {
  token: string;
  groupId: string;
  members: string[];
}

// Every person belongs to one group. The first group has a long history.
async function createPeople() {
  const people: Person[] = [];
  for (let index = 0; index < GROUPS; index++) {
    const users = await prisma.user.createManyAndReturn({
      data: Array.from({ length: MEMBERS }, () => ({
        email: `${randomUUID()}@example.com`,
        displayName: 'Load test',
        passwordHash: 'none',
        verifiedAt: new Date(),
      })),
    });
    const owner = users[0]!.id;
    const group = await prisma.group.create({
      data: { name: `Load ${index}`, currency: 'PKR', ownerId: owner },
    });
    const members = await prisma.groupMember.createManyAndReturn({
      data: users.map(({ id }) => ({ groupId: group.id, userId: id })),
    });

    const expenses = await prisma.expense.createManyAndReturn({
      data: Array.from({ length: index === 0 ? LARGE_GROUP_EXPENSES : 50 }, (_, day) => ({
        groupId: group.id,
        payerId: members[day % MEMBERS]!.id,
        createdBy: owner,
        amountMinor: 1_000n,
        category: 'Food',
        expenseDate: new Date(Date.UTC(2025, 0, 1 + (day % 365))),
        description: `Expense ${day}`,
        splitType: 'EQUAL' as const,
        idempotencyKey: randomUUID(),
        requestHash: '0'.repeat(64),
      })),
    });
    await prisma.expenseSplit.createMany({
      data: expenses.flatMap((expense) =>
        members.map(({ id }) => ({ expenseId: expense.id, memberId: id, amountMinor: 100n })),
      ),
    });

    for (const { userId } of members) {
      const { accessToken } = await createSession(userId);
      people.push({ token: accessToken, groupId: group.id, members: members.map(({ id }) => id) });
    }
  }
  return people;
}

const request = (person: Person, path: string, body?: object) =>
  fetch(API + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${person.token}`,
      ...(body && { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() }),
    },
    body: body && JSON.stringify(body),
  });

const addExpense = (person: Person) =>
  request(person, `/groups/${person.groupId}/expenses`, {
    description: 'Load test',
    amountMinor: '1001',
    category: 'Food',
    expenseDate: '2026-01-15',
    payerId: person.members[0],
    splitType: 'EQUAL',
    participants: person.members.map((memberId) => ({ memberId })),
  });

// Each client sends its next request as soon as the previous one is answered.
async function measure(
  name: string,
  clients: Person[],
  send: (person: Person) => Promise<Response>,
) {
  const times: number[] = [];
  const statuses = new Map<number, number>();
  const start = performance.now();
  await Promise.all(
    clients.map(async (person) => {
      while (performance.now() - start < SECONDS * 1_000) {
        const sent = performance.now();
        const response = await send(person);
        await response.arrayBuffer();
        times.push(performance.now() - sent);
        statuses.set(response.status, (statuses.get(response.status) ?? 0) + 1);
      }
    }),
  );
  const seconds = (performance.now() - start) / 1_000;
  times.sort((a, b) => a - b);
  const percentile = (share: number) =>
    `${Math.round(times[Math.floor(times.length * share)]!)} ms`;
  console.log(
    [
      name.padEnd(38),
      `${clients.length} clients`.padEnd(12),
      `${Math.round(times.length / seconds)}/s`.padEnd(8),
      `p50 ${percentile(0.5)}, p95 ${percentile(0.95)}, p99 ${percentile(0.99)}`.padEnd(38),
      [...statuses].map(([status, count]) => `${status}: ${count}`).join(', '),
    ].join(' '),
  );
  return statuses.get(201) ?? 0;
}

async function waitForServer() {
  for (let attempt = 0; attempt < 50; attempt++) {
    const response = await fetch(`${API}/health`).catch(() => undefined);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('The server did not start. Run "npm run build" first.');
}

async function main() {
  const people = await createPeople();
  await prisma.$executeRaw`ANALYZE`;
  const before = await prisma.expense.count();

  const server = spawn(process.execPath, ['dist/server.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      LOG_LEVEL: 'fatal',
      RATE_LIMIT_FACTOR: '100000',
    },
    stdio: 'inherit',
  });
  try {
    await waitForServer();
    console.log(
      `Node ${process.version}, ${cpus()[0]?.model.trim()}, ${cpus().length} threads, ` +
        `pool of ${env.DATABASE_POOL_SIZE}. Client, API and database share this computer.`,
    );
    const large = people.slice(0, MEMBERS);
    const small = people.slice(MEMBERS);
    const spread = small.filter((_, index) => index % 7 === 0).slice(0, 50);

    await measure('Expense list', spread, (one) => request(one, `/groups/${one.groupId}/expenses`));
    await measure('Dashboard balances', spread, (one) => request(one, '/balances'));
    await measure('Recent activity', spread, (one) => request(one, '/activity'));
    await measure('Balances, group of 2,000 expenses', large, (one) =>
      request(one, `/groups/${one.groupId}/balances`),
    );
    await measure('Report, group of 2,000 expenses', large, (one) =>
      request(one, `/groups/${one.groupId}/reports`),
    );
    let saved = await measure('Add expenses, different groups', spread, addExpense);
    saved += await measure('Add expenses, all in one group', small.slice(0, MEMBERS), addExpense);
    saved += await measure('Add expenses, 2,000-expense group', large, addExpense);
    // More waiting writers than connections.
    const crowd = Array.from({ length: 100 }, (_, index) => small[index % MEMBERS]!);
    saved += await measure('Add expenses, overloaded group', crowd, addExpense);

    // Every confirmed expense must exist once, and its shares must add up to its amount.
    const added = (await prisma.expense.count()) - before;
    const [{ wrong } = { wrong: -1 }] = await prisma.$queryRaw<{ wrong: number }[]>`
      SELECT COUNT(*)::int AS wrong FROM (
        SELECT e.id FROM expenses e JOIN expense_splits s ON s.expense_id = e.id
        GROUP BY e.id HAVING SUM(s.amount_minor) <> e.amount_minor
      ) broken`;
    console.log(`Confirmed ${saved}, saved ${added}, expenses with wrong shares: ${wrong}`);
    if (saved !== added || wrong !== 0) process.exitCode = 1;
  } finally {
    server.kill();
    await prisma.$disconnect();
  }
}

void main();
