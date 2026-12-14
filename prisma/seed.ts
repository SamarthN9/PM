import { Role } from '@prisma/client';
import { prisma } from '../src/db/prisma';
import { hashPassword } from '../src/lib/crypto';
import { recordAuditEvent } from '../src/services/audit.service';
import { ensureIntegrityRuleConfig } from '../src/services/integrity.service';

const SYNTHETIC_SEED_ACCOUNTS = [
  {
    email: 'admin@proctorx.local',
    name: 'ProctorX Local Admin',
    role: Role.ADMIN,
    password: 'AdminDevPass123!'
  },
  {
    email: 'candidate1@proctorx.local',
    name: 'Synthetic Candidate One',
    role: Role.CANDIDATE,
    password: 'CandidateDevPass123!'
  },
  {
    email: 'candidate2@proctorx.local',
    name: 'Synthetic Candidate Two',
    role: Role.CANDIDATE,
    password: 'CandidateDevPass123!'
  }
];

const PRACTICE_TITLE = 'Food Hygiene Certificate, Level 1';

const FOOD_QUESTIONS: Array<[string, string[], number]> = [
  ['What is the safest way to defrost a frozen chicken?', ['On the kitchen counter', 'In the fridge', 'In warm water', 'In direct sunlight'], 1],
  ['For how long should you wash your hands with soap?', ['About 5 seconds', 'About 10 seconds', 'At least 20 seconds', 'Only until they look clean'], 2],
  ['Where should raw meat be stored in a fridge?', ['On the top shelf', 'On the bottom shelf', 'In the door', 'Next to the salad'], 1],
  ['What does a "use by" date tell you?', ['When the food was packed', 'The last day the food is safe to eat', 'When the price will drop', 'When the food tastes best'], 1],
  ['What should you do if you feel sick before a shift?', ['Work as normal', 'Work, but wear gloves', 'Tell your manager and do not handle food', 'Only wash dishes'], 2]
];

const FIRST_AID_QUESTIONS: Array<[string, string[], number]> = [
  ['What should you do first when you find an injured person?', ['Check the area is safe', 'Give them water', 'Move them', 'Take a photo'], 0],
  ['How should you cool a minor burn?', ['With butter', 'With ice', 'Under cool running water', 'With a hot towel'], 2],
  ['Where do you press to slow heavy bleeding?', ['Directly on the wound', 'Below the wound', 'On the neck', 'Nowhere'], 0],
  ['Who should write in the accident book?', ['Nobody', 'Only the manager', 'Anyone who gave or received first aid', 'Only a doctor'], 2],
  ['What should you do for a person who has fainted?', ['Sit them up', 'Lay them down and raise their legs', 'Give them food', 'Leave them alone'], 1]
];

const MINUTE = 60_000;

/** Practice exams so a fresh install has something to open. Skipped while one is still running. */
async function seedPracticeExams() {
  const now = Date.now();
  const recent = await prisma.examination.findFirst({
    where: { title: PRACTICE_TITLE, startTime: { gt: new Date(now - 150 * MINUTE) } }
  });
  if (recent) return;

  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@proctorx.local' } });
  const candidates = await prisma.user.findMany({ where: { role: Role.CANDIDATE } });
  const instructions =
    'Read each question slowly. Choose one answer. Your answer is saved as soon as you choose it, and you can change it until you finish.';

  for (const exam of [
    { title: PRACTICE_TITLE, startTime: new Date(now - 5 * MINUTE), durationMinutes: 180 },
    { title: 'Workplace First Aid, Level 1', startTime: new Date(now + 20 * MINUTE), durationMinutes: 45 }
  ]) {
    const created = await prisma.examination.create({
      data: {
        ...exam,
        description: 'Practice exam with five questions',
        instructions,
        isPublished: true,
        createdById: admin.id,
        questions: {
          create: (exam.title === PRACTICE_TITLE ? FOOD_QUESTIONS : FIRST_AID_QUESTIONS).map(
            ([prompt, options, correctOptionIndex], i) => ({
              orderIndex: i + 1,
              prompt,
              options,
              correctOptionIndex,
              marks: 2
            })
          )
        },
        assignments: { create: candidates.map((c) => ({ candidateId: c.id, assignedById: admin.id })) }
      }
    });
    await recordAuditEvent({
      eventType: 'EXAM_CREATED',
      actorId: admin.id,
      relevantEntityIds: { examinationId: created.id },
      eventData: { title: created.title, source: 'development_seed' }
    });
  }
}

async function seed() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development seed in production environment');
  }

  await ensureIntegrityRuleConfig();

  for (const account of SYNTHETIC_SEED_ACCOUNTS) {
    await prisma.user.upsert({
      where: { email: account.email },
      update: {},
      create: {
        email: account.email,
        name: account.name,
        role: account.role,
        passwordHash: hashPassword(account.password)
      }
    });
  }

  await seedPracticeExams();

  console.log('Seeded synthetic local accounts, rule configuration and practice exams.');
  console.log('WARNING: Local dev credentials only — change or remove before any non-local environment.');
}

seed()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
