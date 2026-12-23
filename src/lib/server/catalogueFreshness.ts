// Server-only. What the server remembers for a few seconds about the public catalogue, and
// the one switch that makes it forget. Kept on `global` for the same reason as db.ts's pool:
// every route must see the same copy.
import "server-only";

export interface CatalogueMemory {
  /** The public home feed (catalogue.ts), and when it was read. */
  feed: { value: Promise<unknown>; at: number; refreshing: boolean } | null;
  /** The last look for scheduled videos that are due (videoPublishing.ts). */
  scheduleCheck: { done: Promise<void>; at: number } | null;
}

declare global {
  var __nexusCatalogueMemory: CatalogueMemory | undefined;
}

export function catalogueMemory(): CatalogueMemory {
  return (global.__nexusCatalogueMemory ??= { feed: null, scheduleCheck: null });
}

/** Call after any change to what is published, scheduled, priced or rated: the next visitor
 * reads it fresh. syncVideoSearchIndex() calls it, so every publishing path already does. */
export function catalogueChanged(): void {
  const memory = catalogueMemory();
  memory.feed = null;
  memory.scheduleCheck = null;
}
