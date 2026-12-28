import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
import { hashPassword } from '../src/modules/auth/password';

const DEMO_PASSWORD = 'demo-password-123';

const people = [
  { email: 'amna@example.com', displayName: 'Amna' },
  { email: 'bilal@example.com', displayName: 'Bilal' },
  { email: 'sara@example.com', displayName: 'Sara' },
];

async function seed() {
  if (env.NODE_ENV === 'production') throw new Error('Demo data is for development only.');

  if (await prisma.user.findUnique({ where: { email: people[0]!.email } })) {
    console.log('Demo data already exists.');
    return;
  }

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const [owner, ...others] = await prisma.user.createManyAndReturn({
    data: people.map((person) => ({ ...person, passwordHash, verifiedAt: new Date() })),
  });

  const group = await prisma.group.create({
    data: {
      name: 'Apartment 12',
      currency: 'PKR',
      ownerId: owner!.id,
      members: { create: [owner!, ...others].map(({ id }) => ({ userId: id })) },
    },
  });
  await prisma.activityLog.create({
    data: {
      groupId: group.id,
      actorId: owner!.id,
      entityType: 'group',
      entityId: group.id,
      action: 'created',
      afterData: { name: group.name, currency: group.currency },
    },
  });
  console.log(`Demo accounts created with the password "${DEMO_PASSWORD}".`);
}

seed()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
