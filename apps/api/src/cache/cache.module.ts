import { Global, Module } from '@nestjs/common';
import { Cache, RedisCache } from './cache';

/** The cache in Redis (architecture.md, "Redis"). Global: the modules that change cached data delete entries. */
@Global()
@Module({
  providers: [{ provide: Cache, useClass: RedisCache }],
  exports: [Cache],
})
export class CacheModule {}
