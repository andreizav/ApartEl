-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "aiLocalOnly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "autoCleaning" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "autoIncome" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "checkInTime" TEXT NOT NULL DEFAULT '14:00',
ADD COLUMN     "checkOutTime" TEXT NOT NULL DEFAULT '11:00',
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "houseInfo" TEXT,
ADD COLUMN     "lastSyncAt" TIMESTAMP(3),
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'ru',
ADD COLUMN     "replyMode" TEXT NOT NULL DEFAULT 'draft',
ADD COLUMN     "syncMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tgBotName" TEXT,
ADD COLUMN     "tgEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tgError" TEXT,
ADD COLUMN     "tgLinkCode" TEXT,
ADD COLUMN     "timezone" TEXT NOT NULL DEFAULT 'Europe/Kyiv',
ADD COLUMN     "waCloudPhoneId" TEXT,
ADD COLUMN     "waCloudSecret" TEXT,
ADD COLUMN     "waCloudToken" TEXT,
ADD COLUMN     "waError" TEXT,
ADD COLUMN     "waMode" TEXT NOT NULL DEFAULT 'off',
ADD COLUMN     "waPhone" TEXT,
ADD COLUMN     "waVerifyToken" TEXT;

-- AlterTable
ALTER TABLE "Staff" ADD COLUMN     "access" TEXT NOT NULL DEFAULT 'staff',
ADD COLUMN     "inviteExpiresAt" TIMESTAMP(3),
ADD COLUMN     "inviteHash" TEXT,
ADD COLUMN     "language" TEXT NOT NULL DEFAULT 'ru',
ADD COLUMN     "linkCode" TEXT,
ADD COLUMN     "payRate" DOUBLE PRECISION,
ADD COLUMN     "telegramId" TEXT,
ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Unit" ADD COLUMN     "airbnbUrl" TEXT,
ADD COLUMN     "bedrooms" INTEGER,
ADD COLUMN     "bookingUrl" TEXT,
ADD COLUMN     "checkInInfo" TEXT,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "houseRules" TEXT,
ADD COLUMN     "icalToken" TEXT,
ADD COLUMN     "maxGuests" INTEGER,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "clientId" TEXT,
ADD COLUMN     "commission" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "currency" TEXT,
ADD COLUMN     "externalRef" TEXT,
ADD COLUMN     "externalUid" TEXT,
ADD COLUMN     "feedId" TEXT,
ADD COLUMN     "guests" INTEGER,
ADD COLUMN     "importId" TEXT,
ADD COLUMN     "paid" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "aiDraft" TEXT,
ADD COLUMN     "aiDraftAt" TIMESTAMP(3),
ADD COLUMN     "aiMuted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "importId" TEXT,
ADD COLUMN     "language" TEXT,
ADD COLUMN     "notes" TEXT;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "authorId" TEXT,
ADD COLUMN     "authorName" TEXT,
ADD COLUMN     "error" TEXT,
ADD COLUMN     "staffId" TEXT,
ADD COLUMN     "tenantId" TEXT,
ALTER COLUMN "clientId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ServiceRequest" ADD COLUMN     "autoKey" TEXT,
ADD COLUMN     "checklist" TEXT,
ADD COLUMN     "completedById" TEXT,
ADD COLUMN     "cost" DOUBLE PRECISION,
ADD COLUMN     "photos" TEXT,
ADD COLUMN     "result" TEXT,
ADD COLUMN     "startedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "fileId" TEXT,
ADD COLUMN     "importId" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'manual',
ADD COLUMN     "sourceRef" TEXT;

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "importId" TEXT,
ADD COLUMN     "measure" TEXT,
ADD COLUMN     "minQuantity" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "IcalConnection" ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'other',
ADD COLUMN     "lastCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastError" TEXT,
ADD COLUMN     "lastSyncAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "InventoryMovement" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "price" DOUBLE PRECISION,
    "note" TEXT,
    "staffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiProvider" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "apiKey" TEXT,
    "model" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "lastOkAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "providerName" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "ms" INTEGER NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantMessage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "actions" TEXT,
    "trace" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportJob" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "method" TEXT,
    "providerName" TEXT,
    "result" TEXT,
    "summary" TEXT,
    "error" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMP(3),

    CONSTRAINT "ImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoredFile" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "staffId" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsappKey" (
    "tenantId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "WhatsappKey_pkey" PRIMARY KEY ("tenantId","key")
);

-- CreateTable
CREATE TABLE "ExchangeRate" (
    "code" TEXT NOT NULL,
    "perUsd" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "InventoryMovement_tenantId_createdAt_idx" ON "InventoryMovement"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "InventoryMovement_itemId_idx" ON "InventoryMovement"("itemId");

-- CreateIndex
CREATE INDEX "AiProvider_tenantId_priority_idx" ON "AiProvider"("tenantId", "priority");

-- CreateIndex
CREATE INDEX "AiUsage_tenantId_createdAt_idx" ON "AiUsage"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantMessage_tenantId_staffId_createdAt_idx" ON "AssistantMessage"("tenantId", "staffId", "createdAt");

-- CreateIndex
CREATE INDEX "ImportJob_tenantId_createdAt_idx" ON "ImportJob"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "StoredFile_tenantId_idx" ON "StoredFile"("tenantId");

-- CreateIndex
CREATE INDEX "Notification_tenantId_createdAt_idx" ON "Notification"("tenantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_linkCode_key" ON "Staff"("linkCode");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_inviteHash_key" ON "Staff"("inviteHash");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_icalToken_key" ON "Unit"("icalToken");

-- CreateIndex
CREATE INDEX "Booking_clientId_idx" ON "Booking"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_feedId_externalUid_key" ON "Booking"("feedId", "externalUid");

-- CreateIndex
CREATE INDEX "Message_clientId_timestamp_idx" ON "Message"("clientId", "timestamp");

-- CreateIndex
CREATE INDEX "Message_staffId_timestamp_idx" ON "Message"("staffId", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceRequest_autoKey_key" ON "ServiceRequest"("autoKey");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_sourceRef_key" ON "Transaction"("sourceRef");

-- CreateIndex
CREATE INDEX "Transaction_tenantId_bookingId_idx" ON "Transaction"("tenantId", "bookingId");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiProvider" ADD CONSTRAINT "AiProvider_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data: carry existing workspaces over to the new model. Nothing is dropped.

-- The first member of a workspace who can sign in owns it; other sign-ins stay managers.
UPDATE "Staff" SET "access" = 'manager' WHERE "password" IS NOT NULL;
UPDATE "Staff" s SET "access" = 'owner'
FROM (SELECT DISTINCT ON ("tenantId") "id" FROM "Staff" WHERE "password" IS NOT NULL ORDER BY "tenantId", "id") f
WHERE s."id" = f."id";

-- Stays are whole nights: keep only the calendar day.
UPDATE "Booking" SET "startDate" = date_trunc('day', "startDate"), "endDate" = date_trunc('day', "endDate");

UPDATE "Message" m SET "tenantId" = c."tenantId" FROM "Client" c WHERE m."clientId" = c."id";

UPDATE "IcalConnection" SET "channel" = CASE
  WHEN "importUrl" ILIKE '%airbnb.%' THEN 'airbnb'
  WHEN "importUrl" ILIKE '%booking.com%' THEN 'booking'
  WHEN "importUrl" ILIKE '%vrbo.%' OR "importUrl" ILIKE '%homeaway.%' THEN 'vrbo'
  ELSE 'other' END;

UPDATE "Unit" u SET
  "airbnbListingId" = COALESCE(NULLIF(u."airbnbListingId", ''), m."airbnbId"),
  "bookingListingId" = COALESCE(NULLIF(u."bookingListingId", ''), m."bookingId")
FROM "ChannelMapping" m WHERE m."unitId" = u."id";
