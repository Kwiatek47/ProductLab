/**
 * Asymmetric matchers typed as unknown, so tests can use them inside
 * object literals without `no-unsafe-assignment` lint errors.
 */
export const anyString: unknown = expect.any(String);
export const anyNumber: unknown = expect.any(Number);
