import { Global, Module } from '@nestjs/common';
import { Clock, SystemClock } from './clock';
import { MathRandom, Random } from './random';
import { SystemTimers, Timers } from './timers';

@Global()
@Module({
  providers: [
    { provide: Clock, useClass: SystemClock },
    { provide: Random, useClass: MathRandom },
    { provide: Timers, useClass: SystemTimers },
  ],
  exports: [Clock, Random, Timers],
})
export class CommonModule {}
