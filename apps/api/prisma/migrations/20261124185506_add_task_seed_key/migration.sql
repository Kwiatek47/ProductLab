-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "seedKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Task_seedKey_key" ON "Task"("seedKey");
