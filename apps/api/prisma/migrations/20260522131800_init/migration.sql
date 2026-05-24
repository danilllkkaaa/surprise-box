-- CreateEnum
CREATE TYPE "Role" AS ENUM ('OWNER', 'ADMIN', 'PACKER', 'VIEWER');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('M', 'F', 'UNI');

-- CreateEnum
CREATE TYPE "AssemblyStatus" AS ENUM ('DRAFT', 'RESERVED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SyncJobType" AS ENUM ('PULL_STOCK', 'PULL_PRODUCTS', 'PULL_CATEGORIES', 'CREATE_ORDER', 'WEBHOOK_EVENT');

-- CreateEnum
CREATE TYPE "SyncJobStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "pin_hash" TEXT,
    "role" "Role" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL,
    "ms_group_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boxes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(14,2) NOT NULL,
    "margin_coef" DECIMAL(6,3) NOT NULL DEFAULT 1.0,
    "gender" "Gender" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "season_from" TIMESTAMP(3),
    "season_to" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "boxes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "slots" (
    "id" TEXT NOT NULL,
    "box_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "budget_share" DECIMAL(6,3) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_cache" (
    "id" TEXT NOT NULL,
    "ms_product_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category_id" TEXT,
    "cost_price" DECIMAL(14,2) NOT NULL,
    "image_url" TEXT,
    "barcode" TEXT,
    "stock_qty" INTEGER NOT NULL DEFAULT 0,
    "received_at" TIMESTAMP(3),
    "last_synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "product_cache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assemblies" (
    "id" TEXT NOT NULL,
    "box_id" TEXT NOT NULL,
    "box_snapshot" JSONB NOT NULL,
    "packer_id" TEXT,
    "status" "AssemblyStatus" NOT NULL DEFAULT 'DRAFT',
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,
    "cancel_note" TEXT,
    "ms_order_id" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3),
    "plan_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "fact_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "margin_pct" DECIMAL(6,2) NOT NULL DEFAULT 0,

    CONSTRAINT "assemblies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assembly_items" (
    "id" TEXT NOT NULL,
    "assembly_id" TEXT NOT NULL,
    "slot_id" TEXT NOT NULL,
    "ms_product_id" TEXT NOT NULL,
    "cost_price" DECIMAL(14,2) NOT NULL,
    "was_manual_replacement" BOOLEAN NOT NULL DEFAULT false,
    "replaced_reason" TEXT,

    CONSTRAINT "assembly_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rotation_logs" (
    "id" TEXT NOT NULL,
    "ms_product_id" TEXT NOT NULL,
    "box_id" TEXT NOT NULL,
    "assembly_id" TEXT NOT NULL,
    "used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rotation_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_reservations" (
    "id" TEXT NOT NULL,
    "ms_product_id" TEXT NOT NULL,
    "assembly_id" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "config_audit" (
    "id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "diff" JSONB NOT NULL,
    "actor_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "config_audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "sync_jobs" (
    "id" TEXT NOT NULL,
    "type" "SyncJobType" NOT NULL,
    "status" "SyncJobStatus" NOT NULL DEFAULT 'PENDING',
    "payload" JSONB,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "stats" JSONB,

    CONSTRAINT "sync_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "categories_ms_group_id_key" ON "categories"("ms_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "boxes_name_key" ON "boxes"("name");

-- CreateIndex
CREATE INDEX "boxes_is_active_is_archived_idx" ON "boxes"("is_active", "is_archived");

-- CreateIndex
CREATE INDEX "slots_box_id_idx" ON "slots"("box_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_cache_ms_product_id_key" ON "product_cache"("ms_product_id");

-- CreateIndex
CREATE INDEX "product_cache_category_id_stock_qty_idx" ON "product_cache"("category_id", "stock_qty");

-- CreateIndex
CREATE INDEX "product_cache_is_archived_idx" ON "product_cache"("is_archived");

-- CreateIndex
CREATE UNIQUE INDEX "assemblies_idempotency_key_key" ON "assemblies"("idempotency_key");

-- CreateIndex
CREATE INDEX "assemblies_status_idx" ON "assemblies"("status");

-- CreateIndex
CREATE INDEX "assemblies_box_id_completed_at_idx" ON "assemblies"("box_id", "completed_at");

-- CreateIndex
CREATE INDEX "assemblies_packer_id_started_at_idx" ON "assemblies"("packer_id", "started_at");

-- CreateIndex
CREATE INDEX "assemblies_expires_at_idx" ON "assemblies"("expires_at");

-- CreateIndex
CREATE INDEX "assembly_items_assembly_id_idx" ON "assembly_items"("assembly_id");

-- CreateIndex
CREATE INDEX "assembly_items_ms_product_id_idx" ON "assembly_items"("ms_product_id");

-- CreateIndex
CREATE INDEX "rotation_logs_box_id_used_at_idx" ON "rotation_logs"("box_id", "used_at");

-- CreateIndex
CREATE INDEX "rotation_logs_ms_product_id_used_at_idx" ON "rotation_logs"("ms_product_id", "used_at");

-- CreateIndex
CREATE INDEX "stock_reservations_ms_product_id_expires_at_idx" ON "stock_reservations"("ms_product_id", "expires_at");

-- CreateIndex
CREATE INDEX "stock_reservations_assembly_id_idx" ON "stock_reservations"("assembly_id");

-- CreateIndex
CREATE INDEX "config_audit_entity_type_entity_id_idx" ON "config_audit"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "config_audit_created_at_idx" ON "config_audit"("created_at");

-- CreateIndex
CREATE INDEX "sync_jobs_type_status_idx" ON "sync_jobs"("type", "status");

-- CreateIndex
CREATE INDEX "sync_jobs_started_at_idx" ON "sync_jobs"("started_at");

-- AddForeignKey
ALTER TABLE "slots" ADD CONSTRAINT "slots_box_id_fkey" FOREIGN KEY ("box_id") REFERENCES "boxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slots" ADD CONSTRAINT "slots_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_cache" ADD CONSTRAINT "product_cache_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assemblies" ADD CONSTRAINT "assemblies_box_id_fkey" FOREIGN KEY ("box_id") REFERENCES "boxes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assemblies" ADD CONSTRAINT "assemblies_packer_id_fkey" FOREIGN KEY ("packer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_items" ADD CONSTRAINT "assembly_items_assembly_id_fkey" FOREIGN KEY ("assembly_id") REFERENCES "assemblies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_items" ADD CONSTRAINT "assembly_items_slot_id_fkey" FOREIGN KEY ("slot_id") REFERENCES "slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_items" ADD CONSTRAINT "assembly_items_ms_product_id_fkey" FOREIGN KEY ("ms_product_id") REFERENCES "product_cache"("ms_product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rotation_logs" ADD CONSTRAINT "rotation_logs_ms_product_id_fkey" FOREIGN KEY ("ms_product_id") REFERENCES "product_cache"("ms_product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rotation_logs" ADD CONSTRAINT "rotation_logs_box_id_fkey" FOREIGN KEY ("box_id") REFERENCES "boxes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rotation_logs" ADD CONSTRAINT "rotation_logs_assembly_id_fkey" FOREIGN KEY ("assembly_id") REFERENCES "assemblies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_ms_product_id_fkey" FOREIGN KEY ("ms_product_id") REFERENCES "product_cache"("ms_product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_assembly_id_fkey" FOREIGN KEY ("assembly_id") REFERENCES "assemblies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "config_audit" ADD CONSTRAINT "config_audit_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
