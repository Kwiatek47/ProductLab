import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/auth.decorators';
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

/** Contract: docs/api.md, "Catalog". Spec 002/R2. */
@Controller()
export class CatalogController {
  @Public()
  @Get('modes')
  modes(): ModesResponse {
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
}
