import './env';
import { execSync } from 'node:child_process';
import { prisma } from '../src/lib/prisma';

// Applies the migrations and starts every run with empty tables.
export default async function globalSetup() {
  execSync('npx prisma migrate deploy', { stdio: 'pipe' });
  await prisma.$executeRaw`TRUNCATE users, groups CASCADE`;
  await prisma.$disconnect();
}
