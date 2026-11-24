// The environment the app works on. Same rule as the Functions (requireEnvironment) and sp_RegisterEntities.
export const ENVIRONMENTS = ['D', 'T', 'A', 'P'] as const;

export const ENVIRONMENT_LABEL: Record<string, string> = {
  D: 'Ontwikkeling (D)',
  T: 'Test (T)',
  A: 'Acceptatie (A)',
  P: 'Productie (P)',
};

const PATTERN = /^(?:[DTAP]|DEV_[A-Za-z0-9_-]+)$/;

export function parseEnvironment(input: string): string | null {
  const e = input.trim();
  return PATTERN.test(e) ? e : null;
}

export function isProduction(env: string): boolean {
  return env === 'P';
}
