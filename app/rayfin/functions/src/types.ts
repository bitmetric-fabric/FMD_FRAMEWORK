/**
 * Function schema types for RayfinClient. The rayfin CLI regenerates this file from the udf.func() registrations
 * (`rayfin dev functions apply`, `rayfin up`); the hand-written contract is api-types.ts, which the frontend uses.
 *
 * IMPORTANT: This file must NOT import any Node.js packages: it is resolved by the frontend's TypeScript compiler.
 */
export type { FunctionsSchema as AppFunctionsSchema } from './api-types.js';
