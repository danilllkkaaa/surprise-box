# Surprise Box Manager

Веб-приложение для управления сборкой сюрприз-боксов на основе остатков **МойСклад**. Полная спецификация — в [SPEC.md](SPEC.md).

Два модуля под одной авторизацией:

- **Админ + Дашборд** — конфигурация боксов, аналитика, пользователи, аудит. Доступ: `OWNER`, `ADMIN`, `VIEWER`.
- **Панель сборщика** — планшетный UI, подбор и сборка боксов. Доступ: `OWNER`, `ADMIN`, `PACKER` (PIN-логин).

---

## Стек

| Слой | Технологии |
|---|---|
| Фронтенд | React 18 + TS, Vite, Tailwind, TanStack Query, Zustand, Recharts |
| Бэкенд | NestJS 10, Prisma 5, BullMQ, Pino, Swagger |
| БД / кэш | PostgreSQL 15, Redis 7 |
| Деплой | Docker Compose, Nginx |

---

## Структура

```
box/
├── apps/
│   ├── api/         # NestJS бэкенд
│   └── web/         # React фронт
├── packages/
│   └── shared/      # Общие zod-схемы и типы
├── docker/
│   ├── compose.dev.yml
│   ├── compose.prod.yml
│   └── nginx/
├── SPEC.md
├── .env.example
└── package.json     # npm workspaces
```

---

## Быстрый старт (dev)

### Требования
- Node.js **20.10+**, npm 10+
- Docker Desktop (для PostgreSQL и Redis)

### Шаги

```bash
# 1. Установить зависимости
npm install

# 2. Скопировать переменные окружения
cp .env.example .env
# отредактируйте .env: токен МойСклад, пароль начального OWNER

# 3. Поднять PostgreSQL + Redis
npm run docker:dev

# В отдельном терминале:
# 4. Применить миграции и засеять начальные данные
npm run db:migrate
npm run db:seed

# 5. Запустить API + Web в режиме hot reload
npm run dev
```

После запуска:

- API: <http://localhost:3001/api/v1>
- Swagger: <http://localhost:3001/api/v1/docs>
- Health: <http://localhost:3001/health/ready>
- Web: <http://localhost:5173>

Войти с OWNER из `.env`:
- Email: `INITIAL_OWNER_EMAIL`
- Пароль: `INITIAL_OWNER_PASSWORD`
- PIN: `INITIAL_OWNER_PIN`

---

## Команды

```bash
# Сборка
npm run build           # все workspace
npm run build:api
npm run build:web

# Линт / тесты
npm run lint
npm run test            # api + shared (vitest)

# БД
npm run db:migrate       # новая миграция (dev)
npm run db:seed          # засеять (категории-заглушки + OWNER + settings)
npm run db:reset         # ⚠ полный сброс БД

# Docker
npm run docker:dev       # PG + Redis (dev)
npm run docker:prod      # полный стек: api, web, nginx, PG, Redis
```

---

## Деплой (prod)

```bash
# 1. На сервере: установить Docker + Compose
# 2. Скопировать проект, заполнить .env
# 3. Запустить
npm run docker:prod
```

Compose поднимает: `postgres`, `redis`, `api` (миграции применяются при старте), `web` (готовый билд за Nginx), `nginx` (reverse proxy, порт 80/443).

Для HTTPS положите сертификаты в `docker/nginx/certs/` и добавьте 443 server block в `docker/nginx/nginx.conf`.

---

## МойСклад

1. В МойСклад → Настройки → Доступ → создайте сервисное приложение, скопируйте Bearer-токен.
2. Поместите в `.env`: `MOYSKLAD_TOKEN=<токен>`.
3. (Опц.) Настройте вебхуки на `https://<домен>/api/v1/webhooks/moysklad` для событий `stock.UPDATE`, `entity.product.UPDATE`, `entity.productfolder.UPDATE`. Поместите общий секрет в `MOYSKLAD_WEBHOOK_SECRET`.
4. Запустите полную синхронизацию через UI («Аналитика → Обновить»), либо вручную:
   ```bash
   curl -X POST http://localhost:3001/api/v1/sync/moysklad -H "Authorization: Bearer <ACCESS_TOKEN>"
   ```

Лимит МойСклад — 45 запросов / 3 сек. Клиент использует token bucket на 40/3с, retry с экспоненциальным backoff (3 попытки), idempotency-key для POST `customerorder` — повторная отправка не создаёт дубль.

---

## Безопасность

- Пароли и PIN — **argon2id**.
- JWT: access 15 мин (Bearer), refresh 30 дней (httpOnly cookie).
- Brute-force защита: 5 попыток / 15 мин на `/auth/login`.
- HMAC-проверка вебхуков МойСклад + IP allowlist.
- Все изменения боксов/настроек/пользователей → `ConfigAudit` (диф через jsondiffpatch), просмотр на вкладке «Аудит».

---

## API

OpenAPI 3.1 — <http://localhost:3001/api/v1/docs>. Основные группы:

- `/auth/*` — login, pin-login, refresh, logout, me
- `/users` — управление сотрудниками (OWNER)
- `/categories` — список категорий
- `/boxes` — CRUD боксов, импорт/экспорт, availability
- `/settings` — настройки ротации
- `/products` — товары с остатками
- `/assemblies` — создание / завершение / отмена / replace-slot / mark-missing
- `/analytics` — summary, by-day, by-box, turnover, top/stale, forecast, packers-kpi, export
- `/sync` — статус и принудительная синхронизация
- `/webhooks/moysklad` — приём вебхуков

Стандарт ошибок: `{ code, message, details?, traceId }`.

---

## Алгоритм подбора (knapsack)

См. `apps/api/src/modules/assemblies/knapsack.ts`.

1. Кандидаты слота = товары категории с `available > 0`, в лимит, не в cooldown, не задвоенные.
2. **Bounded knapsack DP** по количеству и бюджету (тиыны). Целевая функция — `max(сумма)`, ограничения — `≤ limit` и `ровно quantity штук`.
3. Tie-breakers: `prioritize_old_stock` → старшая дата поступления / иначе → больший остаток.
4. Если оптимум < 95% лимита — `needs_review`, слот помечается ⚠ в UI.
5. Резерв накладывается атомарно: `SELECT FOR UPDATE` на `ProductCache` + Redlock на ключи товаров → защита от двойного резервирования.

Резерв живёт 15 минут (`reserveTtlMin`). Если сборщик ушёл — резерв снимается, BullMQ-воркер `sweep-reservations` чистит устаревшее ежеминутно.

---

## Состояния сборки

```
[create] → DRAFT → RESERVED ──complete──> COMPLETED
                       │
                       ├── TTL истёк ──> DRAFT
                       │
                       └── cancel ──> CANCELLED
```

Только из `RESERVED` можно вызвать `complete`. `COMPLETED` декрементит `ProductCache.stockQty`, пишет в `RotationLog` и отправляет заказ в МойСклад (с idempotency-key). Если МойСклад недоступен — заказ уходит в outbox (`SyncJob` тип `CREATE_ORDER`), ретраится воркером.

---

## Что дальше (v1.1+)

- 2FA для админа
- Сканер штрихкода (BarcodeDetector API)
- Печать упаковочного листа (PDF + термопринтер)
- Email-рассылка еженедельных отчётов
- Поддержка нескольких складов
- PWA / offline cache для планшетов сборщиков
