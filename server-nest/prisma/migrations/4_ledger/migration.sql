-- AlterTable
ALTER TABLE "ImportJob" ADD COLUMN     "notes" TEXT;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "account" TEXT,
ADD COLUMN     "groupId" TEXT,
ADD COLUMN     "internal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "oneOff" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "rate" DOUBLE PRECISION,
ADD COLUMN     "staffId" TEXT,
ADD COLUMN     "workerId" TEXT;

-- AlterTable
ALTER TABLE "TransactionCategory" ADD COLUMN     "importId" TEXT,
ADD COLUMN     "section" TEXT;

-- AlterTable
ALTER TABLE "Unit" ADD COLUMN     "aliases" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "month" TIMESTAMP(3) NOT NULL,
    "category" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "plan" DOUBLE PRECISION,
    "fact" DOUBLE PRECISION,
    "importId" TEXT,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DayRate" (
    "tenantId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "code" TEXT NOT NULL,
    "perUsd" DOUBLE PRECISION NOT NULL,
    "importId" TEXT,

    CONSTRAINT "DayRate_pkey" PRIMARY KEY ("tenantId","code","date")
);

-- CreateIndex
CREATE UNIQUE INDEX "Budget_tenantId_month_type_category_key" ON "Budget"("tenantId", "month", "type", "category");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PortfolioGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DayRate" ADD CONSTRAINT "DayRate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

