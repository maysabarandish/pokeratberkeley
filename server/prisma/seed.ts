import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash('staffpassword', 12);
  const staff = await prisma.user.upsert({
    where: { berkeleyEmail: 'staff@berkeley.edu' },
    update: {},
    create: {
      berkeleyEmail: 'staff@berkeley.edu',
      sid: '000000000',
      firstName: 'Staff',
      lastName: 'Admin',
      displayName: 'Staff Admin',
      passwordHash: hash,
      accountType: 'staff',
      staffTitle: 'instructor',
      chipBalance: 0,
    },
  });

  for (let w = 1; w <= 12; w++) {
    await prisma.weeklyRequirement.upsert({
      where: { weekNumber: w },
      update: { requiredMinutes: 120, isRequired: true, notes: null },
      create: { weekNumber: w, requiredMinutes: 120, isRequired: true },
    });
  }

  const aliceHash = await bcrypt.hash('alicepass123', 12);
  const alice = await prisma.user.upsert({
    where: { berkeleyEmail: 'alice@berkeley.edu' },
    update: {},
    create: {
      berkeleyEmail: 'alice@berkeley.edu',
      sid: '111111111',
      firstName: 'Alice',
      lastName: 'Student',
      displayName: 'Alice Student',
      passwordHash: aliceHash,
      accountType: 'enrolled_student',
      chipBalance: 10000,
    },
  });

  const bobHash = await bcrypt.hash('bobpass123', 12);
  const bob = await prisma.user.upsert({
    where: { berkeleyEmail: 'bob@berkeley.edu' },
    update: {},
    create: {
      berkeleyEmail: 'bob@berkeley.edu',
      sid: '222222222',
      firstName: 'Bob',
      lastName: 'Student',
      displayName: 'Bob Student',
      passwordHash: bobHash,
      accountType: 'enrolled_student',
      chipBalance: 10000,
    },
  });

  console.log('Seeded:', staff.berkeleyEmail, alice.berkeleyEmail, bob.berkeleyEmail);
}

main().catch(console.error).finally(() => prisma.$disconnect());
