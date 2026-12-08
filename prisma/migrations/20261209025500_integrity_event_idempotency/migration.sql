-- AlterTable
ALTER TABLE "IntegrityEvent" ADD COLUMN     "clientEventId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "IntegrityEvent_attemptId_clientEventId_key" ON "IntegrityEvent"("attemptId", "clientEventId");
