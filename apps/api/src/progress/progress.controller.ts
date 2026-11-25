import { Controller, Get } from '@nestjs/common';
import { CurrentAuth } from '../auth/auth.decorators';
import type { Authenticated } from '../auth/auth.service';
import { NoInput } from '../common/validation';
import type { Progress } from './progress';
import { ProgressService } from './progress.service';

/** Contract: docs/api.md, "Sessions and results". Spec 008/R4, R5. */
@Controller('progress')
export class ProgressController {
  constructor(private readonly progress: ProgressService) {}

  @Get()
  @NoInput('query')
  get(@CurrentAuth() auth: Authenticated): Promise<Progress> {
    return this.progress.progressOf(auth.user.id);
  }
}
