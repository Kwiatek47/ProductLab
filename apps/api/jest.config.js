/** Unit tests. They need no database and no Redis. */
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testRegex: '\\.spec\\.ts$',
  transform: { '^.+\\.ts$': 'ts-jest' },
  // The generated Prisma client imports "./file.js". Jest must resolve it to "./file.ts".
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
};
