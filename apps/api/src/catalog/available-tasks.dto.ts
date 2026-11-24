import { IsIn, IsOptional } from 'class-validator';
import { PageQuery } from '../common/pagination';
import type { Level } from '../generated/prisma/client';
import { OWN_TASK_STATUSES, type OwnTaskStatus } from './available-tasks.service';
import { LEVELS, MODES } from './definitions';

const modeKeys = MODES.map((mode) => mode.key);

/** Query of GET /api/tasks/available (spec 002/R5). */
export class AvailableTasksQuery extends PageQuery {
  @IsOptional()
  @IsIn(modeKeys, { message: `must be one of ${modeKeys.join(', ')}` })
  mode?: string;

  @IsOptional()
  @IsIn(LEVELS, { message: `must be one of ${LEVELS.join(', ')}` })
  level?: Level;

  @IsOptional()
  @IsIn(OWN_TASK_STATUSES, { message: `must be one of ${OWN_TASK_STATUSES.join(', ')}` })
  status?: OwnTaskStatus;
}
