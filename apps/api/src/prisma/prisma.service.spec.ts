import { poolConfig } from './prisma.service';

describe('poolConfig', () => {
  it('limits the pool and never lets a request wait forever for a connection', () => {
    expect(poolConfig('postgresql://user:password@localhost:5432/db')).toEqual({
      connectionString: 'postgresql://user:password@localhost:5432/db',
      max: 10,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
    });
  });
});
