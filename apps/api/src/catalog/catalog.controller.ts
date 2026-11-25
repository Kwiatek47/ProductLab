import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/auth.decorators';
import { NoInput } from '../common/validation';
import { Cache } from '../cache/cache';
import { modesCacheKey } from '../cache/cache-keys';
import { DEFINITION_VERSION, LEVELS, LevelKey, MODES, totalSeconds } from './definitions';

export interface ModesResponse {
  definitionVersion: string;
  modes: {
    key: string;
    name: string;
    phases: { key: string; name: string; timeLimitSeconds: number }[];
    totalSeconds: number;
  }[];
  levels: readonly LevelKey[];
}

/** Contract: docs/api.md, "Catalog". Spec 002/R2. Cached in Redis (spec 002/R9). */
@Controller()
export class CatalogController {
  constructor(private readonly cache: Cache) {}

  @Public()
  @Get('modes')
  @NoInput('query')
  modes(): Promise<ModesResponse> {
    return this.cache.remember(modesCacheKey(DEFINITION_VERSION), () => Promise.resolve(modesResponse()));
  }
}

/** The modes come from the definitions in code, so only a new version changes them. */
function modesResponse(): ModesResponse {
  return {
    definitionVersion: DEFINITION_VERSION,
    modes: MODES.map((mode) => ({
      key: mode.key,
      name: mode.name,
      phases: mode.phases.map(({ key, name, timeLimitSeconds }) => ({ key, name, timeLimitSeconds })),
      totalSeconds: totalSeconds(mode),
    })),
    levels: LEVELS,
  };
}
