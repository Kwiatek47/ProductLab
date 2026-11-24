/** Integration tests. They need PostgreSQL and Redis, see .env.example. */
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testRegex: '\\.e2e-spec\\.ts$',
  // One suite at a time: every app instance rebuilds the session timers of all
  // sessions in progress at start (spec 005/R18). Parallel suites with different
  // clocks would end each other's sessions. The core runs one API instance.
  maxWorkers: 1,
  transform: { '^.+\\.ts$': 'ts-jest' },
  // The generated Prisma client imports "./file.js". Jest must resolve it to "./file.ts".
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
};
