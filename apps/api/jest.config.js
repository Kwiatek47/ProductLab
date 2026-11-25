/** Unit tests. They need no database and no Redis. */
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testRegex: '\\.spec\\.ts$',
  transform: { '^.+\\.ts$': 'ts-jest' },
  // The generated Prisma client imports "./file.js". Jest must resolve it to "./file.ts".
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  // NFR15, spec 005/A13: the harness keeps at least 80% coverage. Checked when Jest runs with --coverage (CI does).
  coverageThreshold: {
    './src/harness/board-translator.ts': { lines: 80, branches: 80 },
    './src/harness/interview-plan.ts': { lines: 80, branches: 80 },
  },
};
