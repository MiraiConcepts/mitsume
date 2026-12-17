import { backoffDelayMs } from './backoff';

/** Not in the notes for this long, it was deleted, and not just moved. */
const GONE_MS = 50_000;

type InUse = { shown: string[]; behind: string[]; rest: string[] };

export type KeeperDeps = {
  /** The notes' blobs, in the order to get them. */
  inUse: () => InUse;
  stored: () => Promise<string[]>;
  /** Stores one; false, or an error, if it can't be had now. */
  keep: (hash: string) => Promise<boolean>;
  /** Deletes one, unless it has yet to be uploaded. */
  forget: (hash: string) => Promise<void>;
  /** Takes back one that was deleted on its way here; Undo can need it. */
  remove: (hash: string) => Promise<void>;
  /** Whether what is here is what the server has: only then is one deleted. */
  inSync: () => boolean;
  /** Added just now, and maybe not in the notes yet. */
  isNew: (hash: string) => boolean;
  now?: () => number;
};

/**
 * Returns a function that makes this device's blobs those of the notes: it
 * gets the missing ones, one at a time, what is shown first; and deletes what
 * was deleted elsewhere. One it can't get it tries again later: added on
 * another device, it can still be uploading.
 */
export function createKeeper(deps: KeeperDeps): () => Promise<void> {
  const now = deps.now ?? Date.now;
  const backoff = new Map<string, { attempt: number; until: number }>();
  /** Since when each has been seen not to be in use. */
  const gone = new Map<string, number>();
  let running = false;
  const used = () => {
    const { shown, behind, rest } = deps.inUse();
    return new Set([...shown, ...behind, ...rest]);
  };

  const fetchMissing = async () => {
    const { shown, behind } = deps.inUse();
    const here = new Set(await deps.stored());
    for (const hash of new Set([...shown, ...behind])) {
      const state = backoff.get(hash);
      if (here.has(hash) || (state && now() < state.until)) continue;
      if (await deps.keep(hash).catch(() => false)) backoff.delete(hash);
      else {
        const attempt = state ? state.attempt + 1 : 0;
        backoff.set(hash, {
          attempt,
          until: now() + backoffDelayMs(attempt),
        });
      }
      if (!used().has(hash)) await deps.remove(hash);
    }
  };

  const dropGone = async () => {
    if (!deps.inSync()) return gone.clear();
    const inUse = used();
    for (const hash of gone.keys()) if (inUse.has(hash)) gone.delete(hash);
    for (const hash of await deps.stored()) {
      if (inUse.has(hash) || deps.isNew(hash)) continue;
      const since = gone.get(hash);
      if (since === undefined) gone.set(hash, now());
      else if (now() - since >= GONE_MS) {
        await deps.forget(hash);
        gone.delete(hash);
      }
    }
  };

  return async () => {
    if (running) return;
    running = true;
    try {
      await fetchMissing();
      await dropGone();
    } finally {
      running = false;
    }
  };
}
