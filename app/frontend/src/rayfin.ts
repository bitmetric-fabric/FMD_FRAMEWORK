import { RayfinClient } from '@microsoft/rayfin-client';
import { ensureSignedInWithFabric, initEmbeddedAuth } from '@microsoft/rayfin-auth-provider-fabric';
import type { FunctionsSchema } from '../../rayfin/functions/src/api-types.ts';

export const client = new RayfinClient<Record<string, never>, FunctionsSchema>({
  baseUrl: import.meta.env.VITE_RAYFIN_API_URL,
  publishableKey: import.meta.env.VITE_RAYFIN_PUBLISHABLE_KEY,
});

const fabricOptions = {
  workspaceId: import.meta.env.VITE_FABRIC_WORKSPACE_ID,
  projectId: import.meta.env.VITE_FABRIC_ITEM_ID,
  fabricPortalUrl: import.meta.env.VITE_FABRIC_PORTAL_URL,
  returnOrigin: window.location.origin,
};

export const startEmbedded = () => initEmbeddedAuth(client.auth, fabricOptions);
export const signIn = () => ensureSignedInWithFabric(client.auth, fabricOptions);

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
