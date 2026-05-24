import { PrismaClient, Role } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const ARGON2_OPTIONS: argon2.Options & { raw?: false } = {
  type: argon2.argon2id,
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1,
};

const DEFAULT_CATEGORIES = [
  { slug: 'gadgets', name: 'Гаджеты и электроника' },
  { slug: 'toys', name: 'Игрушки и сувениры' },
  { slug: 'accessories', name: 'Аксессуары (унисекс)' },
  { slug: 'cosmetics', name: 'Косметика и уход' },
  { slug: 'tools', name: 'Инструменты и авто' },
  { slug: 'jewelry', name: 'Украшения и бижутерия' },
];

const DEFAULT_SETTINGS = {
  rotationSkipCount: 5,
  prioritizeOldStock: false,
  reserveTtlMin: 15,
  syncIntervalMin: 5,
  offlineGraceMin: 15,
};

async function main() {
  // ---- categories (placeholder ms_group_id; will be overwritten by sync) ----
  for (let i = 0; i < DEFAULT_CATEGORIES.length; i += 1) {
    const cat = DEFAULT_CATEGORIES[i];
    const placeholder = `placeholder-${cat.slug}`;
    const existing = await prisma.category.findUnique({ where: { msGroupId: placeholder } });
    if (!existing) {
      await prisma.category.create({
        data: { msGroupId: placeholder, name: cat.name, slug: cat.slug, sortOrder: i },
      });
    }
  }

  // ---- initial OWNER ----
  const email = (process.env.INITIAL_OWNER_EMAIL ?? 'owner@box.local').toLowerCase();
  const password = process.env.INITIAL_OWNER_PASSWORD ?? 'ChangeMe123!';
  const pin = process.env.INITIAL_OWNER_PIN ?? '1234';

  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) {
    await prisma.user.create({
      data: {
        email,
        passwordHash: await argon2.hash(password, ARGON2_OPTIONS),
        pinHash: await argon2.hash(pin, ARGON2_OPTIONS),
        role: Role.OWNER,
      },
    });
    console.log(`Initial OWNER created: ${email}`);
  }

  // ---- settings ----
  await prisma.settings.upsert({
    where: { key: 'app' },
    create: { key: 'app', value: DEFAULT_SETTINGS as object },
    update: {},
  });

  console.log('Seed complete');
}

main().finally(() => prisma.$disconnect());
