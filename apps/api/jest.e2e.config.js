/** Integration tests. They need PostgreSQL and Redis, see .env.example. */
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testRegex: '\\.e2e-spec\\.ts$',
  // Suites share one database. Some tests need global state, for example the
  // only-admin test (account.e2e-spec.ts) while other suites create admins.
  // One suite at a time keeps them apart.
  maxWorkers: 1,
  transform: { '^.+\\.ts$': 'ts-jest' },
  // The generated Prisma client imports "./file.js". Jest must resolve it to "./file.ts".
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
};
