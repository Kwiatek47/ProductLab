-- CreateIndex
CREATE INDEX "Requirement_sessionId_idx" ON "Requirement"("sessionId");

-- CreateIndex
CREATE INDEX "Requirement_sessionPhaseId_idx" ON "Requirement"("sessionPhaseId");

-- CreateIndex
CREATE INDEX "Session_userId_createdAt_idx" ON "Session"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Session_taskId_idx" ON "Session"("taskId");
