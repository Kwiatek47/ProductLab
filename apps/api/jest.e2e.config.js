/** Integration tests. They need PostgreSQL and Redis, see .env.example. */
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testRegex: '\\.e2e-spec\\.ts$',
  // One suite at a time. Every app instance rebuilds the session timers of all
  // sessions in progress at start (spec 005/R18), so parallel suites with
  // different clocks would end each other's sessions. Suites also share one
  // database, and some tests need global state, for example the only-admin test.
  maxWorkers: 1,
  transform: { '^.+\\.ts$': 'ts-jest' },
  // The generated Prisma client imports "./file.js". Jest must resolve it to "./file.ts".
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
};
