/** Integration tests. They need PostgreSQL and Redis, see .env.example. */
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testRegex: '\\.e2e-spec\\.ts$',
  transform: { '^.+\\.ts$': 'ts-jest' },
  // The generated Prisma client imports "./file.js". Jest must resolve it to "./file.ts".
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
};
