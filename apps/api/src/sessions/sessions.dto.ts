import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { LEVELS, MODES } from '../catalog/definitions';
import type { Language, Level } from '../generated/prisma/client';

const modeKeys = MODES.map((mode) => mode.key);
const languages: Language[] = ['PL', 'EN'];

/** Body of POST /api/sessions (spec 003/R1). `taskId` comes with T09 (spec 003/R2). */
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
}
