import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { LEVELS, MODES } from '../catalog/definitions';
import { PageQuery } from '../common/pagination';
import type { Language, Level, SessionStatus } from '../generated/prisma/client';

const modeKeys = MODES.map((mode) => mode.key);
const languages: Language[] = ['PL', 'EN'];
const sessionStatuses: SessionStatus[] = [
  'CREATED',
  'IN_PROGRESS',
  'EVALUATING',
  'COMPLETED',
  'EVALUATION_FAILED',
  'ABANDONED',
];

/** Query of GET /api/sessions: `status` is a comma-separated list, for example `CREATED,IN_PROGRESS`. */
export class SessionListQuery extends PageQuery {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.split(',') : value))
  @IsIn(sessionStatuses, { each: true, message: `must be a list of ${sessionStatuses.join(', ')}` })
  status?: SessionStatus[];
}

/**
 * Query of DELETE /api/sessions/:id. `status=CREATED` deletes only a session
 * that is still CREATED: "Wróć" in the brief must never delete a session that
 * started or ended in another tab.
 */
export class DeleteSessionQuery {
  @IsOptional()
  @IsIn(['CREATED'], { message: 'must be CREATED' })
  status?: 'CREATED';
}

/** Body of POST /api/sessions (spec 003/R1, R2). */
export class CreateSessionDto {
  @IsIn(modeKeys, { message: `must be one of ${modeKeys.join(', ')}` })
  mode!: string;

  @IsIn(LEVELS, { message: `must be one of ${LEVELS.join(', ')}` })
  level!: Level;

  @IsOptional()
  @IsIn(languages, { message: 'must be one of PL, EN' })
  language?: Language;

  @IsOptional()
  @IsBoolean({ message: 'must be a boolean' })
  liveNotes?: boolean;

  /** A task picked from the list (spec 003/R2). Without it the system draws a task. */
  @IsOptional()
  @IsUUID(undefined, { message: 'must be a UUID' })
  taskId?: string;
}
