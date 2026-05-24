const { PrismaClient, Prisma, Role, Gender, AssemblyStatus, SyncJobType, SyncJobStatus } = require('@prisma/client');
const argon2 = require('argon2');

const prisma = new PrismaClient();

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1,
};

const MS_PREFIX = 'demo-ms-';

function requireDemoSecret(name, minLength = 1) {
  const value = process.env[name];
  if (!value || value.length < minLength) {
    throw new Error(`${name} is required for demo seed and must be at least ${minLength} chars`);
  }
  return value;
}

function requireDemoPin(name) {
  const value = requireDemoSecret(name, 4);
  if (!/^\d{4,8}$/.test(value)) {
    throw new Error(`${name} must be 4-8 digits`);
  }
  return value;
}

const categories = [
  { slug: 'gadgets', name: 'Гаджеты и электроника' },
  { slug: 'toys', name: 'Игрушки и сувениры' },
  { slug: 'accessories', name: 'Аксессуары' },
  { slug: 'cosmetics', name: 'Косметика и уход' },
  { slug: 'tools', name: 'Инструменты и авто' },
  { slug: 'jewelry', name: 'Украшения и бижутерия' },
];

const productSpecs = {
  gadgets: [
    ['power-bank-compact', 'Power Bank Compact 10 000 mAh', 1450, 18],
    ['wireless-earbuds-lite', 'Беспроводные наушники Lite', 990, 26],
    ['bluetooth-speaker-mini', 'Bluetooth-колонка Mini', 1290, 14],
    ['phone-stand-metal', 'Металлическая подставка для телефона', 380, 42],
    ['usb-lamp-flex', 'USB-лампа Flex', 450, 31],
    ['smart-tracker-tag', 'Bluetooth-трекер для ключей', 790, 12],
    ['fast-charge-cable', 'Кабель FastCharge 2 м', 290, 55],
    ['car-charger-duo', 'Автозарядка Duo USB-C', 650, 22],
  ],
  toys: [
    ['desk-puzzle', 'Антистресс-пазл Desk Puzzle', 420, 33],
    ['mini-plush-bear', 'Мини-плюш Bear', 390, 27],
    ['card-game-party', 'Карточная игра Party', 690, 16],
    ['collectible-figure', 'Коллекционная фигурка Urban', 890, 11],
    ['wooden-brain-teaser', 'Деревянная головоломка', 540, 21],
    ['sticker-pack', 'Набор стикеров Mood', 180, 64],
    ['yo-yo-metal', 'Металлическое йо-йо', 510, 18],
    ['mini-arcade-keychain', 'Брелок Mini Arcade', 760, 9],
  ],
  accessories: [
    ['thermal-mug', 'Термокружка Soft Touch', 890, 24],
    ['passport-cover', 'Обложка для паспорта Graphite', 530, 37],
    ['canvas-shopper', 'Шоппер Canvas', 620, 29],
    ['travel-organizer', 'Органайзер для поездок', 1180, 15],
    ['sleep-mask', 'Маска для сна Cloud', 350, 46],
    ['key-holder', 'Ключница Slim', 470, 38],
    ['umbrella-compact', 'Зонт Compact', 1300, 8],
    ['water-bottle', 'Бутылка для воды 650 мл', 740, 20],
  ],
  cosmetics: [
    ['hand-cream-aloe', 'Крем для рук Aloe', 280, 58],
    ['lip-balm-berry', 'Бальзам для губ Berry', 230, 62],
    ['sheet-mask-vitamin', 'Тканевая маска Vitamin C', 190, 74],
    ['body-mist-fresh', 'Мист для тела Fresh', 860, 23],
    ['bath-bomb-lavender', 'Бомбочка для ванны Lavender', 310, 41],
    ['mini-perfume', 'Мини-парфюм Bloom', 1450, 10],
    ['hair-serum', 'Сыворотка для волос Shine', 990, 19],
    ['spa-salt', 'SPA-соль с эвкалиптом', 430, 36],
  ],
  tools: [
    ['multitool-card', 'Мультитул Card 11-в-1', 720, 19],
    ['magnetic-holder', 'Магнитный держатель в авто', 590, 28],
    ['tire-pressure-gauge', 'Манометр для шин Compact', 830, 17],
    ['microfiber-kit', 'Набор микрофибры Auto Care', 450, 35],
    ['led-flashlight', 'Фонарь LED Pocket', 980, 14],
    ['folding-knife', 'Складной нож Outdoor', 1680, 7],
    ['mini-compressor', 'Мини-компрессор 12V', 2600, 3],
    ['tool-roll', 'Органайзер для инструментов Roll', 1240, 12],
  ],
  jewelry: [
    ['bracelet-silver', 'Браслет Silver Line', 980, 16],
    ['earrings-pearl', 'Серьги Pearl Mini', 1120, 13],
    ['ring-minimal', 'Кольцо Minimal', 760, 22],
    ['chain-steel', 'Цепочка Steel', 690, 24],
    ['brooch-star', 'Брошь Star', 540, 17],
    ['hairpin-gold', 'Заколка Gold Accent', 320, 34],
    ['pendant-moon', 'Кулон Moon', 1450, 6],
    ['beads-color', 'Бусы Color Pop', 880, 9],
  ],
};

const boxSpecs = [
  {
    key: 'mini-mix',
    name: 'Demo: Mini Mix 5 предметов',
    price: 9900,
    marginCoef: 1.1,
    gender: Gender.UNI,
    slots: [
      ['gadgets', 1, 28],
      ['accessories', 1, 22],
      ['toys', 1, 20],
      ['cosmetics', 1, 18],
      ['jewelry', 1, 12],
    ],
  },
  {
    key: 'premium',
    name: 'Demo: Premium Surprise 8 предметов',
    price: 24900,
    marginCoef: 1.0,
    gender: Gender.UNI,
    slots: [
      ['gadgets', 2, 30],
      ['cosmetics', 2, 20],
      ['accessories', 2, 20],
      ['jewelry', 1, 15],
      ['toys', 1, 15],
    ],
  },
  {
    key: 'beauty',
    name: 'Demo: Beauty Care',
    price: 15900,
    marginCoef: 1.2,
    gender: Gender.F,
    slots: [
      ['cosmetics', 3, 45],
      ['jewelry', 1, 20],
      ['accessories', 1, 20],
      ['gadgets', 1, 15],
    ],
  },
  {
    key: 'auto-gadget',
    name: 'Demo: Auto & Gadget',
    price: 18900,
    marginCoef: 1.15,
    gender: Gender.M,
    slots: [
      ['tools', 2, 35],
      ['gadgets', 2, 30],
      ['accessories', 1, 20],
      ['toys', 1, 15],
    ],
  },
];

const demoUsers = [
  { email: 'admin.demo@box.local', role: Role.ADMIN, pinEnv: 'DEMO_ADMIN_PIN' },
  { email: 'packer.alina@box.local', role: Role.PACKER, pinEnv: 'DEMO_PACKER_ALINA_PIN' },
  { email: 'packer.timur@box.local', role: Role.PACKER, pinEnv: 'DEMO_PACKER_TIMUR_PIN' },
  { email: 'viewer.demo@box.local', role: Role.VIEWER },
];

function daysAgo(days, hour = 12, minute = 0) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, minute, 0, 0);
  return date;
}

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60_000);
}

function calculateBoxCost(price, marginCoef) {
  return price / (1 + marginCoef);
}

function calculateSlotLimit(boxCost, budgetShare) {
  return (boxCost * budgetShare) / 100;
}

function marginPct(price, cost) {
  return Number((((price - cost) / price) * 100).toFixed(2));
}

function productId(slug) {
  return `${MS_PREFIX}${slug}`;
}

async function cleanupDemoRows() {
  const demoAssemblies = await prisma.assembly.findMany({
    where: { idempotencyKey: { startsWith: 'demo-' } },
    select: { id: true },
  });
  const assemblyIds = demoAssemblies.map((a) => a.id);
  if (assemblyIds.length > 0) {
    await prisma.stockReservation.deleteMany({ where: { assemblyId: { in: assemblyIds } } });
    await prisma.rotationLog.deleteMany({ where: { assemblyId: { in: assemblyIds } } });
    await prisma.assemblyItem.deleteMany({ where: { assemblyId: { in: assemblyIds } } });
    await prisma.assembly.deleteMany({ where: { id: { in: assemblyIds } } });
  }

  await prisma.configAudit.deleteMany({ where: { entityId: { startsWith: 'demo-audit-' } } });
  await prisma.$executeRawUnsafe("DELETE FROM sync_jobs WHERE payload->>'demo' = 'true'");
}

async function upsertCategories() {
  const result = {};
  for (let i = 0; i < categories.length; i += 1) {
    const spec = categories[i];
    result[spec.slug] = await prisma.category.upsert({
      where: { slug: spec.slug },
      create: {
        msGroupId: `demo-category-${spec.slug}`,
        slug: spec.slug,
        name: spec.name,
        sortOrder: i,
      },
      update: {
        name: spec.name,
        sortOrder: i,
      },
    });
  }
  return result;
}

async function upsertProducts(categoryMap) {
  const productsByCategory = {};
  const now = new Date();
  for (const [categorySlug, specs] of Object.entries(productSpecs)) {
    productsByCategory[categorySlug] = [];
    for (let i = 0; i < specs.length; i += 1) {
      const [slug, name, costPrice, stockQty] = specs[i];
      const msProductId = productId(slug);
      const product = await prisma.productCache.upsert({
        where: { msProductId },
        create: {
          msProductId,
          name,
          categoryId: categoryMap[categorySlug].id,
          costPrice: new Prisma.Decimal(costPrice),
          imageUrl: `https://picsum.photos/seed/${msProductId}/240/240`,
          barcode: `4607${String(i + 1).padStart(2, '0')}${String(costPrice).padStart(5, '0')}`,
          stockQty,
          receivedAt: daysAgo(7 + i * 5, 9, 0),
          lastSyncedAt: now,
          isArchived: false,
        },
        update: {
          name,
          categoryId: categoryMap[categorySlug].id,
          costPrice: new Prisma.Decimal(costPrice),
          imageUrl: `https://picsum.photos/seed/${msProductId}/240/240`,
          barcode: `4607${String(i + 1).padStart(2, '0')}${String(costPrice).padStart(5, '0')}`,
          stockQty,
          receivedAt: daysAgo(7 + i * 5, 9, 0),
          lastSyncedAt: now,
          isArchived: false,
        },
      });
      productsByCategory[categorySlug].push(product);
    }
  }

  await prisma.productCache.upsert({
    where: { msProductId: productId('stale-wire-organizer') },
    create: {
      msProductId: productId('stale-wire-organizer'),
      name: 'Органайзер проводов Old Stock',
      categoryId: categoryMap.accessories.id,
      costPrice: new Prisma.Decimal(390),
      imageUrl: `https://picsum.photos/seed/${productId('stale-wire-organizer')}/240/240`,
      barcode: '46079990001',
      stockQty: 47,
      receivedAt: daysAgo(120, 9, 0),
      lastSyncedAt: now,
      isArchived: false,
    },
    update: {
      name: 'Органайзер проводов Old Stock',
      categoryId: categoryMap.accessories.id,
      costPrice: new Prisma.Decimal(390),
      stockQty: 47,
      receivedAt: daysAgo(120, 9, 0),
      lastSyncedAt: now,
      isArchived: false,
    },
  });

  await prisma.productCache.upsert({
    where: { msProductId: productId('limited-pendant') },
    create: {
      msProductId: productId('limited-pendant'),
      name: 'Кулон Limited Edition',
      categoryId: categoryMap.jewelry.id,
      costPrice: new Prisma.Decimal(1590),
      imageUrl: `https://picsum.photos/seed/${productId('limited-pendant')}/240/240`,
      barcode: '46079990002',
      stockQty: 1,
      receivedAt: daysAgo(4, 9, 0),
      lastSyncedAt: now,
      isArchived: false,
    },
    update: {
      name: 'Кулон Limited Edition',
      categoryId: categoryMap.jewelry.id,
      costPrice: new Prisma.Decimal(1590),
      stockQty: 1,
      receivedAt: daysAgo(4, 9, 0),
      lastSyncedAt: now,
      isArchived: false,
    },
  });

  return productsByCategory;
}

async function upsertUsers() {
  const passwordHash = await argon2.hash(requireDemoSecret('DEMO_PASSWORD', 12), ARGON2_OPTIONS);
  const result = {};
  for (const user of demoUsers) {
    const pin = user.pinEnv ? requireDemoPin(user.pinEnv) : null;
    const pinHash = pin ? await argon2.hash(pin, ARGON2_OPTIONS) : null;
    result[user.email] = await prisma.user.upsert({
      where: { email: user.email },
      create: {
        email: user.email,
        passwordHash,
        pinHash,
        role: user.role,
        isActive: true,
        lastLoginAt: daysAgo(1, 11, 15),
      },
      update: {
        passwordHash,
        pinHash,
        role: user.role,
        isActive: true,
      },
    });
  }

  const owner = await prisma.user.findUnique({ where: { email: 'owner@box.local' } });
  if (owner) result[owner.email] = owner;
  return result;
}

async function upsertBoxes(categoryMap) {
  const result = {};
  for (const spec of boxSpecs) {
    const existing = await prisma.box.findUnique({ where: { name: spec.name } });
    const boxData = {
      name: spec.name,
      price: new Prisma.Decimal(spec.price),
      marginCoef: new Prisma.Decimal(spec.marginCoef),
      gender: spec.gender,
      isActive: true,
      isArchived: false,
      seasonFrom: daysAgo(30, 0, 0),
      seasonTo: daysAgo(-45, 23, 59),
    };

    let box;
    if (existing) {
      await prisma.slot.deleteMany({ where: { boxId: existing.id } });
      box = await prisma.box.update({
        where: { id: existing.id },
        data: {
          ...boxData,
          version: { increment: 1 },
          slots: {
            create: spec.slots.map(([slug, quantity, budgetShare], position) => ({
              categoryId: categoryMap[slug].id,
              quantity,
              budgetShare: new Prisma.Decimal(budgetShare),
              position,
            })),
          },
        },
        include: { slots: { include: { category: true } } },
      });
    } else {
      box = await prisma.box.create({
        data: {
          ...boxData,
          slots: {
            create: spec.slots.map(([slug, quantity, budgetShare], position) => ({
              categoryId: categoryMap[slug].id,
              quantity,
              budgetShare: new Prisma.Decimal(budgetShare),
              position,
            })),
          },
        },
        include: { slots: { include: { category: true } } },
      });
    }
    result[spec.key] = box;
  }
  return result;
}

function pickProductsForBox(box, productsByCategory, seed) {
  const boxCost = calculateBoxCost(Number(box.price), Number(box.marginCoef));
  const items = [];
  const slots = [...box.slots].sort((a, b) => a.position - b.position);

  for (const slot of slots) {
    const limit = calculateSlotLimit(boxCost, Number(slot.budgetShare));
    const categorySlug = slot.category.slug;
    const candidates = productsByCategory[categorySlug]
      .filter((p) => Number(p.costPrice) <= limit)
      .sort((a, b) => Number(b.costPrice) - Number(a.costPrice));
    if (candidates.length < slot.quantity) {
      throw new Error(`Not enough candidates for ${box.name}/${categorySlug}; limit ${limit}`);
    }
    for (let i = 0; i < slot.quantity; i += 1) {
      const product = candidates[(seed + slot.position + i) % candidates.length];
      items.push({
        slotId: slot.id,
        msProductId: product.msProductId,
        costPrice: Number(product.costPrice),
        manual: (seed + i + slot.position) % 11 === 0,
      });
    }
  }

  return items;
}

async function createAssembly({ key, box, packer, status, startedAt, completedAt, cancelledAt, cancelReason, cancelNote, seed, msOrderId }) {
  const items = pickProductsForBox(box, productCacheByCategory, seed);
  const factCost = items.reduce((sum, item) => sum + item.costPrice, 0);
  const planCost = calculateBoxCost(Number(box.price), Number(box.marginCoef));
  const expiresAt = status === AssemblyStatus.RESERVED ? addMinutes(new Date(), 90 + seed) : null;

  const assembly = await prisma.assembly.create({
    data: {
      boxId: box.id,
      boxSnapshot: {
        name: box.name,
        price: Number(box.price),
        marginCoef: Number(box.marginCoef),
        planCost: Number(planCost.toFixed(2)),
        factCost,
      },
      packerId: packer?.id ?? null,
      status,
      startedAt,
      completedAt,
      cancelledAt,
      cancelReason: cancelReason ?? null,
      cancelNote: cancelNote ?? null,
      msOrderId: msOrderId ?? null,
      idempotencyKey: `demo-${key}`,
      expiresAt,
      planCost: new Prisma.Decimal(planCost.toFixed(2)),
      factCost: new Prisma.Decimal(factCost.toFixed(2)),
      marginPct: new Prisma.Decimal(marginPct(Number(box.price), factCost)),
    },
  });

  await prisma.assemblyItem.createMany({
    data: items.map((item) => ({
      assemblyId: assembly.id,
      slotId: item.slotId,
      msProductId: item.msProductId,
      costPrice: new Prisma.Decimal(item.costPrice),
      wasManualReplacement: item.manual,
      replacedReason: item.manual ? 'demo: витринная замена для проверки UI' : null,
    })),
  });

  if (status === AssemblyStatus.COMPLETED) {
    await prisma.rotationLog.createMany({
      data: items.map((item, index) => ({
        assemblyId: assembly.id,
        boxId: box.id,
        msProductId: item.msProductId,
        usedAt: addMinutes(completedAt, index),
      })),
    });
  }

  if (status === AssemblyStatus.RESERVED) {
    const grouped = new Map();
    for (const item of items) grouped.set(item.msProductId, (grouped.get(item.msProductId) ?? 0) + 1);
    await prisma.stockReservation.createMany({
      data: Array.from(grouped.entries()).map(([msProductId, qty]) => ({
        assemblyId: assembly.id,
        msProductId,
        qty,
        expiresAt,
      })),
    });
  }

  return assembly;
}

async function createAssemblies(boxMap, userMap) {
  const packers = [
    userMap['packer.alina@box.local'],
    userMap['packer.timur@box.local'],
    userMap['owner@box.local'],
  ].filter(Boolean);
  const boxes = [boxMap['mini-mix'], boxMap.premium, boxMap.beauty, boxMap['auto-gadget']];

  for (let i = 0; i < 48; i += 1) {
    const day = 1 + ((i * 3) % 28);
    const hour = 9 + (i % 9);
    const startedAt = daysAgo(day, hour, (i * 7) % 60);
    const duration = 16 + ((i * 5) % 38);
    const completedAt = addMinutes(startedAt, duration);
    await createAssembly({
      key: `completed-${String(i + 1).padStart(2, '0')}`,
      box: boxes[i % boxes.length],
      packer: packers[i % packers.length],
      status: AssemblyStatus.COMPLETED,
      startedAt,
      completedAt,
      seed: i,
      msOrderId: `DEMO-ORDER-${String(2400 + i)}`,
    });
  }

  const cancelReasons = [
    ['DAMAGED', 'Повреждена упаковка при финальной проверке'],
    ['NO_STOCK', 'Товар не найден на полке, сборка отменена'],
    ['CUSTOMER_CANCELLED', 'Клиент отменил заказ до передачи'],
    ['OTHER', 'Демо-отмена для проверки аналитики'],
  ];
  for (let i = 0; i < 8; i += 1) {
    const startedAt = daysAgo(2 + i * 3, 10 + (i % 6), 20);
    const [reason, note] = cancelReasons[i % cancelReasons.length];
    await createAssembly({
      key: `cancelled-${String(i + 1).padStart(2, '0')}`,
      box: boxes[(i + 1) % boxes.length],
      packer: packers[i % packers.length],
      status: AssemblyStatus.CANCELLED,
      startedAt,
      cancelledAt: addMinutes(startedAt, 9 + i),
      cancelReason: reason,
      cancelNote: note,
      seed: 100 + i,
    });
  }

  await createAssembly({
    key: 'reserved-owner-preview',
    box: boxMap.premium,
    packer: userMap['owner@box.local'] ?? packers[0],
    status: AssemblyStatus.RESERVED,
    startedAt: addMinutes(new Date(), -14),
    seed: 210,
  });

  await createAssembly({
    key: 'reserved-packer-alina',
    box: boxMap.beauty,
    packer: userMap['packer.alina@box.local'],
    status: AssemblyStatus.RESERVED,
    startedAt: addMinutes(new Date(), -7),
    seed: 211,
  });
}

async function createOpsRows(userMap) {
  const actorId = userMap['admin.demo@box.local']?.id ?? null;
  const auditRows = [
    ['demo-audit-001', 'Box', 'IMPORT', { imported: 4, source: 'demo seed', note: 'Боксы и слоты для витрины' }],
    ['demo-audit-002', 'ProductCache', 'IMPORT', { imported: 50, stock: 'filled', source: 'demo seed' }],
    ['demo-audit-003', 'Settings', 'UPDATE', { rotationSkipCount: [5, 3], reserveTtlMin: [15, 45] }],
    ['demo-audit-004', 'User', 'CREATE', { roles: ['ADMIN', 'PACKER', 'VIEWER'], password: '<redacted>' }],
    ['demo-audit-005', 'Assembly', 'CREATE', { completed: 48, cancelled: 8, reserved: 2 }],
  ];

  for (let i = 0; i < auditRows.length; i += 1) {
    const [entityId, entityType, action, diff] = auditRows[i];
    await prisma.configAudit.create({
      data: {
        entityType,
        entityId,
        action,
        diff,
        actorId,
        createdAt: daysAgo(i, 16, 10 + i),
      },
    });
  }

  await prisma.syncJob.createMany({
    data: [
      {
        type: SyncJobType.PULL_STOCK,
        status: SyncJobStatus.SUCCESS,
        payload: { demo: true, source: 'demo seed' },
        startedAt: addMinutes(new Date(), -42),
        finishedAt: addMinutes(new Date(), -41),
        attempts: 1,
        stats: { cats: { count: 6 }, prods: { count: 50 }, stock: { count: 50 } },
      },
      {
        type: SyncJobType.WEBHOOK_EVENT,
        status: SyncJobStatus.SUCCESS,
        payload: { demo: true, event: 'stock.updated' },
        startedAt: addMinutes(new Date(), -28),
        finishedAt: addMinutes(new Date(), -28),
        attempts: 1,
        stats: { updatedProducts: 12 },
      },
      {
        type: SyncJobType.CREATE_ORDER,
        status: SyncJobStatus.FAILED,
        payload: { demo: true, assemblyId: 'demo-preview' },
        startedAt: addMinutes(new Date(), -15),
        finishedAt: addMinutes(new Date(), -14),
        attempts: 3,
        error: 'Demo: MoySklad token is not configured',
      },
    ],
  });

  await prisma.settings.upsert({
    where: { key: 'app' },
    create: {
      key: 'app',
      value: {
        rotationSkipCount: 3,
        prioritizeOldStock: true,
        reserveTtlMin: 45,
        syncIntervalMin: 10,
        offlineGraceMin: 20,
      },
    },
    update: {
      value: {
        rotationSkipCount: 3,
        prioritizeOldStock: true,
        reserveTtlMin: 45,
        syncIntervalMin: 10,
        offlineGraceMin: 20,
      },
    },
  });
}

let productCacheByCategory = {};

async function main() {
  await cleanupDemoRows();
  const categoryMap = await upsertCategories();
  productCacheByCategory = await upsertProducts(categoryMap);
  const userMap = await upsertUsers();
  const boxMap = await upsertBoxes(categoryMap);
  await createAssemblies(boxMap, userMap);
  await createOpsRows(userMap);

  const [boxes, products, completed, cancelled, reserved, users] = await Promise.all([
    prisma.box.count({ where: { name: { startsWith: 'Demo:' } } }),
    prisma.productCache.count({ where: { msProductId: { startsWith: MS_PREFIX } } }),
    prisma.assembly.count({ where: { idempotencyKey: { startsWith: 'demo-' }, status: AssemblyStatus.COMPLETED } }),
    prisma.assembly.count({ where: { idempotencyKey: { startsWith: 'demo-' }, status: AssemblyStatus.CANCELLED } }),
    prisma.assembly.count({ where: { idempotencyKey: { startsWith: 'demo-' }, status: AssemblyStatus.RESERVED } }),
    prisma.user.count({ where: { email: { endsWith: '@box.local' } } }),
  ]);

  console.log(JSON.stringify({
    ok: true,
    boxes,
    products,
    assemblies: { completed, cancelled, reserved },
    users,
    demoLogin: {
      admin: 'admin.demo@box.local',
      packerAlina: 'packer.alina@box.local',
      packerTimur: 'packer.timur@box.local',
      passwordSource: 'DEMO_PASSWORD',
      pinSources: ['DEMO_ADMIN_PIN', 'DEMO_PACKER_ALINA_PIN', 'DEMO_PACKER_TIMUR_PIN'],
    },
  }, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
