import { pathToFileURL } from 'node:url';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { Plan } from '../models/Plan.js';
import { User } from '../models/User.js';

const DEFAULT_PLANS = [
  {
    name: 'Monthly Plan',
    slug: 'monthly',
    description:
      'Flexible month-to-month access ideal for trying out FitZone or short stays.',
    price: 999,
    currency: 'INR',
    durationMonths: 1,
    durationDays: 30,
    features: [
      'Standard gym access (5 AM – 11 PM)',
      'Strength floor & cardio deck',
      'Locker room & shower amenities',
      'QR digital member pass',
    ],
    isPopular: false,
    isActive: true,
  },
  {
    name: 'Half-Yearly Plan',
    slug: 'half-yearly',
    description:
      'Designed for 24-week transformation blocks with a baseline trainer evaluation.',
    price: 4999,
    currency: 'INR',
    durationMonths: 6,
    durationDays: 180,
    features: [
      'Full gym & cardio deck access',
      'Personal fitness assessment on Day 1',
      'Custom 6-month starter training split',
      '15-day membership freeze option',
    ],
    isPopular: false,
    isActive: true,
  },
  {
    name: 'Yearly Plan',
    slug: 'yearly',
    description:
      'Best value for committed members with full club privileges and quarterly assessments.',
    price: 8999,
    currency: 'INR',
    durationMonths: 12,
    durationDays: 365,
    features: [
      'Full gym access + Functional Turf Arena',
      'Quarterly fitness & InBody composition assessment',
      '2 complimentary guest passes every month',
      'Priority locker & 30-day membership freeze',
    ],
    isPopular: true,
    isActive: true,
  },
];

export async function seedPlans() {
  for (const plan of DEFAULT_PLANS) {
    await Plan.findOneAndUpdate(
      { slug: plan.slug },
      { $setOnInsert: plan },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );
  }
}

export async function ensureAdminSeeded() {
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const password = env.ADMIN_PASSWORD;

  if (!email || !password) {
    if (env.NODE_ENV !== 'test') {
      console.info(
        '[FitZone Seed] ADMIN_EMAIL / ADMIN_PASSWORD not set; skipping automatic admin seed.'
      );
    }
    return { seeded: false, reason: 'missing-env' };
  }

  if (password.length < 8) {
    console.warn(
      '[FitZone Seed] ADMIN_PASSWORD must be at least 8 characters; skipping admin seed.'
    );
    return { seeded: false, reason: 'weak-password' };
  }

  const existing = await User.findOne({ email }).lean();
  if (existing) {
    return { seeded: false, reason: 'already-exists' };
  }

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  await User.create({
    name: env.ADMIN_NAME.trim() || 'FitZone Admin',
    email,
    phone: '',
    passwordHash,
    role: 'admin',
    isActive: true,
  });

  if (env.NODE_ENV !== 'test') {
    console.info(`[FitZone Seed] Initial admin account created for ${email}.`);
  }
  return { seeded: true, email };
}

async function runSeedCli() {
  try {
    await connectDB();
    await seedPlans();
    const adminResult = await ensureAdminSeeded();
    console.info('[FitZone Seed] Plans verified/seeded successfully.', adminResult);
  } finally {
    await disconnectDB();
  }
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runSeedCli().catch((err) => {
    console.error('[FitZone Seed] Failed:', err.message);
    process.exit(1);
  });
}
