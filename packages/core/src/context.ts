import type { ContentEdgeCache, D1Queryable } from "../../storage/src/index";
import { createDefaultWorkspaceActor, type ActorContext } from "./authz";
import {
  resolveEntitlements,
  type WorkspaceEntitlements,
} from "./entitlements";

export interface CoreContext {
  db: D1Queryable;
  bucket: R2Bucket;
  cache?: ContentEdgeCache;
  actor: ActorContext;
  entitlements: WorkspaceEntitlements;
  contentBaseUrl: string;
  appBaseUrl?: string;
  waitUntil?: (promise: Promise<unknown>) => void;
  now?: () => string;
}

export interface CreateCoreContextInput {
  db: D1Queryable;
  bucket: R2Bucket;
  cache?: ContentEdgeCache;
  actor?: ActorContext;
  entitlements?: WorkspaceEntitlements;
  contentBaseUrl: string;
  appBaseUrl?: string;
  waitUntil?: (promise: Promise<unknown>) => void;
  now?: () => string;
}

export function createCoreContext(input: CreateCoreContextInput): CoreContext {
  return {
    db: input.db,
    bucket: input.bucket,
    cache: input.cache,
    actor: input.actor ?? createDefaultWorkspaceActor(),
    entitlements: input.entitlements ?? resolveEntitlements("free"),
    contentBaseUrl: input.contentBaseUrl,
    appBaseUrl: input.appBaseUrl,
    waitUntil: input.waitUntil,
    now: input.now,
  };
}

export function currentTimestamp(ctx: CoreContext): string {
  return ctx.now ? ctx.now() : new Date().toISOString();
}
