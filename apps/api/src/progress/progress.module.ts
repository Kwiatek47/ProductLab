import { Module } from '@nestjs/common';
import { ProgressController } from './progress.controller';
import { ProgressService } from './progress.service';

/** Progress statistics of the current user (spec 008/R4, R5; architecture.md, "Backend modules"). */
@Module({
  controllers: [ProgressController],
  providers: [ProgressService],
})
export class ProgressModule {}
