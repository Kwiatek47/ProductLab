import { Global, Module } from '@nestjs/common';
import { Clock, SystemClock } from './clock';
import { MathRandom, Random } from './random';

@Global()
@Module({
  providers: [
    { provide: Clock, useClass: SystemClock },
    { provide: Random, useClass: MathRandom },
  ],
  exports: [Clock, Random],
})
export class CommonModule {}
