-- CreateEnum
CREATE TYPE "Sentiment" AS ENUM ('POSITIVE', 'NEGATIVE');

-- CreateTable
CREATE TABLE "Observation" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "sessionPhaseId" TEXT NOT NULL,
    "criterionKey" TEXT NOT NULL,
    "sentiment" "Sentiment" NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Observation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Observation_seq_key" ON "Observation"("seq");

-- CreateIndex
CREATE INDEX "Observation_sessionPhaseId_seq_idx" ON "Observation"("sessionPhaseId", "seq");

-- AddForeignKey
ALTER TABLE "Observation" ADD CONSTRAINT "Observation_sessionPhaseId_fkey" FOREIGN KEY ("sessionPhaseId") REFERENCES "SessionPhase"("id") ON DELETE CASCADE ON UPDATE CASCADE;
