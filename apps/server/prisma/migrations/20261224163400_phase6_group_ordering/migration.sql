-- CreateEnum
CREATE TYPE "GroupSessionStatus" AS ENUM ('ACTIVE', 'CHECKED_OUT', 'CANCELLED');

-- CreateEnum
CREATE TYPE "GroupMemberRole" AS ENUM ('HOST', 'PARTICIPANT');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "group_confirmation_id" UUID,
ALTER COLUMN "confirmation_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "group_order_sessions" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "host_user_id" UUID NOT NULL,
    "city" VARCHAR(60) NOT NULL,
    "delivery_label" VARCHAR(60) NOT NULL,
    "delivery_address_line" TEXT NOT NULL,
    "delivery_lat" DOUBLE PRECISION NOT NULL,
    "delivery_lng" DOUBLE PRECISION NOT NULL,
    "restaurant_id" VARCHAR(16),
    "total_budget_paise" INTEGER NOT NULL,
    "member_limit_paise" INTEGER,
    "status" "GroupSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "placed_order_id" VARCHAR(32),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "group_order_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_invitations" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "token" VARCHAR(80) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_members" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "GroupMemberRole" NOT NULL DEFAULT 'PARTICIPANT',
    "display_name" VARCHAR(120) NOT NULL,
    "diet" "DietType" NOT NULL DEFAULT 'veg',
    "allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "spending_limit_paise" INTEGER,
    "is_ready" BOOLEAN NOT NULL DEFAULT false,
    "joined_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "group_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_cart_items" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "dish_id" VARCHAR(16) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "is_shared" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "group_cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_confirmations" (
    "id" UUID NOT NULL,
    "confirmation_token" VARCHAR(96) NOT NULL,
    "group_id" UUID NOT NULL,
    "host_user_id" UUID NOT NULL,
    "restaurant_id" VARCHAR(16) NOT NULL,
    "status" "ConfirmationStatus" NOT NULL DEFAULT 'ACTIVE',
    "group_version" INTEGER NOT NULL,
    "snapshot_hash" VARCHAR(64) NOT NULL,
    "total_paise" INTEGER NOT NULL,
    "estimated_minutes" INTEGER NOT NULL,
    "requires_high_value_confirm" BOOLEAN NOT NULL DEFAULT false,
    "human_approved_at" TIMESTAMPTZ,
    "high_value_approved_at" TIMESTAMPTZ,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "used_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_order_sessions_host_user_id_updated_at_idx" ON "group_order_sessions"("host_user_id", "updated_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "group_invitations_token_key" ON "group_invitations"("token");

-- CreateIndex
CREATE INDEX "group_invitations_group_id_revoked_at_idx" ON "group_invitations"("group_id", "revoked_at");

-- CreateIndex
CREATE INDEX "group_members_user_id_idx" ON "group_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "group_members_group_id_user_id_key" ON "group_members"("group_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "group_cart_items_group_id_member_id_dish_id_key" ON "group_cart_items"("group_id", "member_id", "dish_id");

-- CreateIndex
CREATE UNIQUE INDEX "group_confirmations_confirmation_token_key" ON "group_confirmations"("confirmation_token");

-- CreateIndex
CREATE INDEX "group_confirmations_group_id_status_expires_at_idx" ON "group_confirmations"("group_id", "status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "orders_group_confirmation_id_key" ON "orders"("group_confirmation_id");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_group_confirmation_id_fkey" FOREIGN KEY ("group_confirmation_id") REFERENCES "group_confirmations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_order_sessions" ADD CONSTRAINT "group_order_sessions_host_user_id_fkey" FOREIGN KEY ("host_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_order_sessions" ADD CONSTRAINT "group_order_sessions_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_invitations" ADD CONSTRAINT "group_invitations_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group_order_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group_order_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_cart_items" ADD CONSTRAINT "group_cart_items_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group_order_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_cart_items" ADD CONSTRAINT "group_cart_items_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "group_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_cart_items" ADD CONSTRAINT "group_cart_items_dish_id_fkey" FOREIGN KEY ("dish_id") REFERENCES "dishes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_confirmations" ADD CONSTRAINT "group_confirmations_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group_order_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
