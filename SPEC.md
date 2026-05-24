# Surprise Box Manager — Техническое задание

> Версия: 1.0 · Дата: 2026-05-22

Веб-приложение для управления сборкой сюрприз-боксов на основе остатков в МойСклад. Двухмодульная архитектура: админ-панель с дашбордом (для руководителя) и панель сборщика (для сотрудников склада).

---

## 1. Контекст и ограничения

- 300 SKU, 6 категорий в МойСклад: "Гаджеты и электроника", "Игрушки и сувениры", "Аксессуары (унисекс)", "Косметика и уход", "Инструменты и авто", "Украшения и бижутерия".
- Себестоимость ведётся в МойСклад, наценка по умолчанию 100% (коэффициент 1.0).
- Цены в тенге (₸), часовой пояс Asia/Almaty.
- До 20 одновременных сборщиков, до 5 параллельных сборок.
- Боксы собираются с привязкой к МойСклад как **Заказ покупателя** (резерв через локальный механизм + customerorder).

---

## 2. Архитектура

### 2.1 Стек

| Слой | Технология |
|---|---|
| Фронтенд | React 18 + TypeScript, Vite, TailwindCSS, TanStack Query v5, Zustand, React Router v6, react-hook-form + zod, Recharts |
| Бэкенд | NestJS 10 + TypeScript, Prisma ORM, BullMQ, Pino |
| БД | PostgreSQL 15 |
| Кэш / очереди | Redis 7 (Redlock, BullMQ, кэш остатков) |
| Инфраструктура | Docker Compose, Nginx (reverse proxy + TLS) |
| Наблюдаемость | Pino → файлы/Loki, Sentry, /health/* |
| Тесты | Vitest, Supertest, Playwright (smoke) |

### 2.2 Структура монорепо

```
box/
├── apps/
│   ├── api/        # NestJS
│   └── web/        # React
├── packages/
│   └── shared/     # zod-схемы и типы, общие для api и web
├── docker/
│   ├── nginx/
│   └── compose.dev.yml
│   └── compose.prod.yml
├── .env.example
├── package.json    # workspaces
└── SPEC.md
```

---

## 3. Доменная модель

### 3.1 Сущности

```
User              id, email, password_hash, pin_hash?, role, is_active, last_login_at, created_at, updated_at
Role              ENUM: OWNER, ADMIN, PACKER, VIEWER

Category          id, ms_group_id (unique), name, sort_order

Box               id, name (unique), price, margin_coef, gender (M/F/UNI),
                  is_active, season_from?, season_to?, version, created_at, updated_at
Slot              id, box_id, category_id, quantity, budget_share, position

ProductCache      id, ms_product_id (unique), name, category_id, cost_price,
                  image_url?, barcode?, stock_qty, received_at, last_synced_at, is_archived

Assembly          id, box_id, box_snapshot JSONB, packer_id, status,
                  started_at, completed_at?, cancelled_at?, cancel_reason?,
                  ms_order_id?, idempotency_key, plan_cost, fact_cost, margin_pct
AssemblyStatus    ENUM: DRAFT, RESERVED, COMPLETED, CANCELLED

AssemblyItem      id, assembly_id, slot_id, ms_product_id, cost_price,
                  was_manual_replacement, replaced_reason?

RotationLog       id, ms_product_id, box_id, assembly_id, used_at
StockReservation  id, ms_product_id, assembly_id, qty, expires_at

ConfigAudit       id, entity_type, entity_id, action, diff JSONB,
                  actor_id, created_at

Settings          key (PK), value JSONB
                  -- rotation_skip_count (5), prioritize_old_stock (false),
                  -- reserve_ttl_min (15), sync_interval_min (5),
                  -- offline_grace_min (15)

SyncJob           id, type, status, started_at, finished_at?, error?, stats JSONB
```

### 3.2 Производные значения

- `Box.calculated_cost = price / (1 + margin_coef)` (для коэф. 1.0 → price/2).
- `Slot.calculated_limit = box.calculated_cost * budget_share / 100`.
- `Box.available_assemblies = min(по слотам)` `floor(сумма доступных шт по категории / slot.quantity)` — с учётом cooldown.

### 3.3 State machine сборки

```
            создаётся
[create] -----------> DRAFT
                       │   ↓ резерв успешен
                       │  RESERVED ──[complete]──> COMPLETED
                       │   │                       │ (терминал)
                       │   ↓ TTL истёк
                       │  DRAFT (вернулась)
                       │
                       └──[cancel]──> CANCELLED (терминал)
```

- DRAFT: подбор готов, но резерв не наложен.
- RESERVED: товары забронированы (TTL 15 мин). При истечении задание возвращается в DRAFT, резерв снимается.
- COMPLETED: создан заказ в МойСклад, история зафиксирована.
- CANCELLED: причина обязательна.

---

## 4. Алгоритм подбора

Двухфазный, выполняется в памяти бэкенда (< 500мс на 300 SKU).

### Фаза 1 — кандидаты по слоту
1. Товары категории слота с `available_qty > 0` (available = stock − активные резервы).
2. Отсечь те, что в cooldown (последние `rotation_skip_count` сборок этого бокса).
3. Отсечь `cost_price > slot.calculated_limit` (одна единица не помещается).
4. Опционально отсечь SKU, уже выбранные в других слотах этой же сборки.

### Фаза 2 — knapsack под лимит слота
Цель: подобрать `quantity` шт, сумма себестоимостей `≤ limit`, **максимизируя сумму**.

Реализация: DP на расширенных предметах (каждый товар развёрнут до `min(stock, slot.quantity)` копий) с дискретизацией стоимости до тиынов (×100). Сложность ≤ `O(N * Q * L)` где N ≤ 200, Q ≤ 10, L ≤ 50000 — < 100мс.

Tie-breakers при равной сумме:
- `prioritize_old_stock=true` → более старая `received_at`;
- иначе → больший остаток на складе (балансировка).

Если оптимум < `0.95 * limit` → `needs_review = true`, слот помечается ⚠.

### Фаза 3 — атомарное резервирование
- Транзакция PostgreSQL: `INSERT INTO StockReservation ... RETURNING *` с проверкой `stock - SUM(active_reservations) >= qty` через `SELECT ... FOR UPDATE` на `ProductCache`.
- Дополнительно distributed lock через Redlock на ключ `lock:product:{ms_product_id}` на время транзакции (защита от нескольких нод API).
- Если хоть один товар не зарезервировался → rollback всей сборки, новый прогон с обновлёнными данными.

---

## 5. Интеграция с МойСклад

### 5.1 API
- Base URL: `https://api.moysklad.ru/api/remap/1.2`
- Аутентификация: `Authorization: Bearer <token>`
- Эндпоинты:
  - `GET /entity/productfolder` — категории
  - `GET /entity/product?expand=productFolder,images` — товары
  - `GET /report/stock/all?stockType=quantity` — остатки и себестоимость
  - `POST /entity/customerorder` — создание заказа (резервирование на стороне МС)
  - `GET /entity/webhook` — управление вебхуками

### 5.2 Клиент `MoyskladClient`
- Token Bucket: 40 req / 3 сек (запас от лимита 45).
- Retry: 3 попытки с экспоненциальным backoff (500мс, 1.5с, 4.5с) + jitter, на коды 429/502/503/504.
- На `POST /customerorder` — `X-Idempotency-Key` (UUID), хранится в `Assembly.idempotency_key`. При повторе тот же ключ — дубль не создаётся.
- Логирование запроса/ответа в Pino с маскированием токена.

### 5.3 Синхронизация
- **Pull-задача** в BullMQ раз в `settings.sync_interval_min` (5 мин): full stock report → upsert в ProductCache.
- **Webhook** `/api/v1/webhooks/moysklad`:
  - Верификация HMAC-SHA256 заголовка `X-Signature` по `MOYSKLAD_WEBHOOK_SECRET`.
  - События: `stock.UPDATE`, `entity.product.UPDATE`, `entity.productfolder.UPDATE`.
  - Точечный апдейт ProductCache.
- **Full resync** раз в сутки в 04:00 Asia/Almaty (cron в BullMQ) — самовосстановление.

### 5.4 Offline-режим
- Если последний успешный sync был > `offline_grace_min` (15 мин) назад → баннер в UI: «МойСклад недоступен, кэш устарел на N минут».
- Сборка остаётся возможной до тех пор, пока разница < 60 мин (жёсткий лимит).
- Заказы в МойСклад уходят в **outbox** (таблица `SyncJob` тип `CREATE_ORDER`), BullMQ ретраит до успеха с idempotency-key.

---

## 6. Безопасность

- **Хеширование паролей и PIN:** argon2id (memoryCost=19MiB, timeCost=2, parallelism=1).
- **JWT:** access 15 мин (RS256), refresh 30 дней в httpOnly+Secure+SameSite=Strict cookie.
- **Roles:** RolesGuard на каждом контроллере.
  - OWNER — всё + управление пользователями.
  - ADMIN — конфигурация + аналитика.
  - PACKER — только сборка (read боксы, write assemblies).
  - VIEWER — только дашборд (read-only analytics).
- **Brute-force:** Nest Throttler — 5 попыток / 15 мин по комбинации IP + login.
- **CSRF:** double-submit cookie для мутаций админки.
- **Webhook:** HMAC + IP allowlist (МойСклад ranges) + replay protection через nonce.
- **Headers:** Helmet (CSP, HSTS, X-Frame-Options DENY).
- **Аудит:** все мутации Box/Slot/Settings/User → ConfigAudit с дифом (jsondiffpatch).

---

## 7. API (REST v1)

База: `/api/v1`. Формат ошибок: `{ code, message, details?, traceId }`.

### Auth
```
POST   /auth/login              { email, password } -> { user, accessToken }; refresh в cookie
POST   /auth/refresh            -> { accessToken }
POST   /auth/pin-login          { pin } -> { user, accessToken }
POST   /auth/logout
GET    /auth/me
```

### Users (OWNER)
```
GET    /users
POST   /users                   { email, password, role, pin? }
PATCH  /users/:id
DELETE /users/:id
```

### Categories
```
GET    /categories
```

### Boxes
```
GET    /boxes?active=true
GET    /boxes/:id
POST   /boxes                   (ADMIN+)
PATCH  /boxes/:id               (ADMIN+)
DELETE /boxes/:id               (ADMIN+) -- soft delete
GET    /boxes/:id/availability  -> { available, by_slot: [...] }
POST   /boxes/import            (ADMIN+)
GET    /boxes/export            (ADMIN+)
```

### Settings
```
GET    /settings                (ADMIN+)
PATCH  /settings                (ADMIN+)
```

### Products / Stock
```
GET    /products?category=&search=&inStock=
GET    /products/:msId
```

### Assemblies
```
POST   /assemblies              { boxId } -> создаёт DRAFT + резерв (RESERVED)
GET    /assemblies/:id
POST   /assemblies/:id/replace-slot   { slotId, productIds: [] }
POST   /assemblies/:id/mark-missing   { itemId, reason }
POST   /assemblies/:id/complete       -> COMPLETED + customerorder
POST   /assemblies/:id/cancel         { reason }
GET    /assemblies              ?from&to&packerId&boxId&status
GET    /assemblies/mine/draft   -- для сборщика: незавершённые
```

### Analytics
```
GET    /analytics/summary       ?from&to&boxId
GET    /analytics/by-day        ?from&to
GET    /analytics/by-box        ?from&to
GET    /analytics/turnover      ?from&to       -- по категориям
GET    /analytics/top-products  ?from&to&limit
GET    /analytics/stale-products ?limit
GET    /analytics/forecast      -- дни до out-of-stock
GET    /analytics/packers-kpi   ?from&to
GET    /analytics/export?format=xlsx|pdf
```

### Sync / Webhooks
```
POST   /sync/moysklad           (ADMIN+) -- forced full sync
POST   /webhooks/moysklad       (HMAC verified)
GET    /sync/status
```

### Audit
```
GET    /audit?entity=&from=&to=&actorId=
```

### Health
```
GET    /health/live
GET    /health/ready
```

OpenAPI спецификация на `/api/v1/docs` (закрыт авторизацией на проде).

---

## 8. UX

### 8.1 Дизайн-токены
- primary `#4f46e5`, bg `#f0f2f5`, surface `#ffffff`
- success `#10b981`, warning `#f59e0b`, danger `#ef4444`
- Радиусы: cards `12px`, кнопки `10px`
- Тень: `0 1px 3px rgba(0,0,0,0.04), 0 2px 8px rgba(0,0,0,0.06)`
- Шрифт: Inter, минимум 16px

### 8.2 Админ-панель
- Верхняя навигация: переключатель «Админ / Сборщик», профиль, выход.
- Вкладки: «Конфигурация», «Аналитика», «Пользователи» (OWNER), «Аудит».
- **Конфигурация:** двухпанельный layout, список боксов слева, форма справа, нижний блок настроек ротации.
- **Аналитика:** фильтр периода (today / 7d / 30d / custom) + boxId, KPI-карточки, графики, две таблицы (top/stale), прогноз.

### 8.3 Панель сборщика (планшет)
- Главная: плитка карточек активных боксов (3 колонки на 1024px).
- Карточка: цвет фона по полу (мужской — синяя полоса, женский — розовая, унисекс — серая), название, цена, ♂/♀/⚥, «доступно X».
- Затемнение карточек с available=0.
- Экран подбора: список слотов, итоговый блок, большая зелёная «Собрать бокс» в фиксированном футере.
- Модал замены слота: список альтернатив, чекбоксы, итоговая сумма по выбору.
- Модал «нет на полке»: причина из списка + Enter.

### 8.4 Тач-таргеты
- Минимум 48×48 px.
- Без hover-only взаимодействий.

---

## 9. Аналитика (детально)

### KPI
- Собрано боксов (period)
- Выручка (Σ price)
- Себестоимость (Σ fact_cost)
- Прибыль (выручка − себестоимость)
- Средняя маржинальность %
- Доступно полных сборок прямо сейчас (Σ по активным боксам)

### Графики
- Bar chart: сборки по дням
- Pie chart: распределение по типам боксов
- Horizontal bars: оборачиваемость по категориям (units used / units in stock)

### Таблицы
- Top-10 used (qty + revenue contribution)
- Top-10 stale (last_used_at, days_idle, подсветка >30 дней)
- KPI сборщиков (boxes/час, manual replacements %, cancellations %)

### Прогноз
- Скользящее среднее за 14 дней daily usage по SKU
- `days_left = stock / avg_daily_usage`
- Алерт: «Хватит на X дней при текущем темпе»
- Критические: stock < 3

### ABC/XYZ
- ABC: A — top 80% оборота, B — 15%, C — 5%
- XYZ: коэф. вариации <10% / 10-25% / >25%

### Экспорт
- XLSX через exceljs (несколько листов)
- PDF через pdfkit (опционально)
- Email-рассылка раз в неделю — опционально (v1.1)

---

## 10. Производительность и надёжность

- Подбор: ≤ 500мс
- API p95: ≤ 200мс на 80% ручек
- БД: индексы на `(category_id, stock_qty)`, `(assembly_id, used_at)`, `(box_id, completed_at)`
- Бэкапы: `pg_dump` ежедневно, retention 30 дней, в S3-совместимое хранилище
- Health: `/health/live` (процесс жив), `/health/ready` (PG+Redis+МС reachable)
- Graceful shutdown: SIGTERM → drain HTTP + BullMQ
- Логи: Pino JSON, traceId на каждый запрос

---

## 11. Развёртывание

- Контейнеры: `api`, `web`, `postgres`, `redis`, `nginx`
- `compose.dev.yml` — hot reload, прокидываются исходники
- `compose.prod.yml` — multi-stage build, `NODE_ENV=production`
- Миграции: `prisma migrate deploy` при старте api
- Seed: первичный OWNER, 6 категорий, дефолтные настройки

---

## 12. Переменные окружения

См. `.env.example`. Ключевые:
- `DATABASE_URL`, `REDIS_URL`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`
- `MOYSKLAD_TOKEN`, `MOYSKLAD_WEBHOOK_SECRET`, `MOYSKLAD_BASE_URL`
- `INITIAL_OWNER_EMAIL`, `INITIAL_OWNER_PASSWORD`
- `SENTRY_DSN` (опц.)
- `TZ=Asia/Almaty`

---

## 13. Что не входит в v1.0

- Мобильное приложение (PWA достаточно для планшета).
- Мультискладность (один склад МС).
- Возвраты, обмены, CRM.
- Фискализация РК (ОФД) — товары уходят через МойСклад, фискализация настраивается там.
- Программа лояльности, промокоды.
- 2FA для админа (вынесено в v1.1).

---

## 14. Критерии приёмки

- [ ] OWNER может создать, отредактировать, удалить бокс с валидацией суммы долей = 100%.
- [ ] Импорт/экспорт конфигурации работает через JSON.
- [ ] Подбор: алгоритм укладывается в 500мс на 300 SKU; помечает «needs_review» при отклонении > 5%.
- [ ] Два сборщика одновременно не могут зарезервировать одну и ту же единицу товара.
- [ ] При истечении TTL резерв возвращается в общий пул автоматически.
- [ ] Завершение сборки создаёт заказ в МойСклад с idempotency; повтор не создаёт дубль.
- [ ] При недоступности МойСклад заказы уходят в очередь и отправляются после восстановления.
- [ ] Аналитика собирается за выбранный период; экспорт XLSX содержит все ключевые таблицы.
- [ ] Все изменения конфигурации фиксируются в `ConfigAudit`.
- [ ] Сборщик может пометить товар «нет на полке» и получить мгновенную замену.
- [ ] Сборщик может приостановить сборку и вернуться к ней в течение TTL.

---
