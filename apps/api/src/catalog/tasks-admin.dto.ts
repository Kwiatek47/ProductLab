import { applyDecorators } from '@nestjs/common';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import type { Level } from '../generated/prisma/client';
import { LEVELS, MODES } from './definitions';

const modeKeys = MODES.map((mode) => mode.key);
const notBlank = /\S/;

/** A string of `min` to `max` characters that is not only spaces. */
const Text = (min: number, max: number) =>
  applyDecorators(
    IsString({ message: 'must be a string' }),
    Length(min, max, { message: `must have ${min} to ${max} characters` }),
    Matches(notBlank, { message: 'must not be blank' }),
  );

/** A list of `minItems` to `maxItems` strings, each `min` to `max` characters and not only spaces. */
const TextList = (minItems: number, maxItems: number, min: number, max: number) =>
  applyDecorators(
    IsArray({ message: 'must be a list' }),
    ArrayMinSize(minItems, { message: `must have ${minItems} to ${maxItems} items` }),
    ArrayMaxSize(maxItems, { message: `must have ${minItems} to ${maxItems} items` }),
    IsString({ each: true, message: 'must hold only strings' }),
    Length(min, max, { each: true, message: `each item must have ${min} to ${max} characters` }),
    Matches(notBlank, { each: true, message: 'each item must not be blank' }),
  );

const ModeList = () =>
  applyDecorators(
    IsArray({ message: 'must be a list' }),
    ArrayMinSize(1, { message: 'must have at least 1 mode' }),
    ArrayUnique({ message: 'must not repeat a mode' }),
    IsIn(modeKeys, { each: true, message: `must hold only ${modeKeys.join(', ')}` }),
  );

const LevelKey = () => IsIn(LEVELS, { message: `must be one of ${LEVELS.join(', ')}` });

/** Skips the rules only when the field is missing. Unlike IsOptional, null is still checked and rejected. */
const Optional = () => ValidateIf((_object: object, value: unknown) => value !== undefined);

/**
 * Body of POST /api/tasks (spec 002/R3). Hidden notes: expected topics and
 * planned requirements. The spec gives no length for one expected topic;
 * 1 to 100 characters is our limit.
 */
export class CreateTaskDto {
  @Text(3, 120)
  title!: string;

  @Text(10, 2000)
  text!: string;

  @ModeList()
  modes!: string[];

  @LevelKey()
  level!: Level;

  @TextList(1, 10, 1, 100)
  expectedTopics!: string[];

  @TextList(3, 4, 10, 300)
  plannedRequirements!: string[];
}

/**
 * Query of GET /api/tasks. Query values are strings. Without `archived` the
 * list has active and archived tasks. `search` matches the title, ignoring
 * letter case. Pages as in docs/api.md, "Common rules"; at most 100 per page.
 */
export class ListTasksQuery {
  @Optional()
  @IsIn(modeKeys, { message: `must be one of ${modeKeys.join(', ')}` })
  mode?: string;

  @Optional()
  @LevelKey()
  level?: Level;

  @Optional()
  @IsIn(['true', 'false'], { message: 'must be true or false' })
  archived?: 'true' | 'false';

  @Optional()
  @IsString({ message: 'must be a string' })
  @Length(0, 120, { message: 'must have at most 120 characters' })
  search?: string;

  @Optional()
  @Matches(/^([1-9]\d{0,3}|10000)$/, { message: 'must be a whole number from 1 to 10000' })
  page?: string;

  @Optional()
  @Matches(/^([1-9]\d?|100)$/, { message: 'must be a whole number from 1 to 100' })
  limit?: string;
}

/**
 * Body of PUT /api/tasks/:id. Every field is optional and has the rules of
 * CreateTaskDto. `archived: false` restores an archived task (spec 002/R7).
 */
export class UpdateTaskDto {
  @Optional()
  @Text(3, 120)
  title?: string;

  @Optional()
  @Text(10, 2000)
  text?: string;

  @Optional()
  @ModeList()
  modes?: string[];

  @Optional()
  @LevelKey()
  level?: Level;

  @Optional()
  @TextList(1, 10, 1, 100)
  expectedTopics?: string[];

  @Optional()
  @TextList(3, 4, 10, 300)
  plannedRequirements?: string[];

  @Optional()
  @IsBoolean({ message: 'must be a boolean' })
  archived?: boolean;
}
