import { prisma } from '../src/lib/prisma';

afterAll(() => prisma.$disconnect());
