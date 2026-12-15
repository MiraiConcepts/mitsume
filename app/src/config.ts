import { Platform } from 'react-native';

// Notes backend (docs/Deploy.md): mitsume-sync (Yjs over websocket) and
// mitsume-blobs (image bytes by SHA-256), both authless behind the same origin.
// Functions, not consts: the web URLs derive from window.location at call time,
// and module scope also runs during static export (Node) where window doesn't
// exist.
//
// EXPO_PUBLIC_* env vars are Metro-inlined at build time; access must stay fully
// dotted (no destructuring / bracket access) or it won't be replaced.

// Every mitsume shares the production notes, a development build too: it asks
// the dev proxy, which passes /production on (tooling/dev-proxy/Caddyfile).
// The phone reaches the proxy through `adb reverse tcp:4100 tcp:4100`. Opened
// straight from Metro there is no proxy, so it stays on its own, as tests want.
const BACKEND = __DEV__
  ? `${Platform.OS === 'web' ? '' : 'http://localhost:4100'}/production`
  : '';
const WITHOUT_ENV = __DEV__ || Platform.OS === 'web';

/**
 * What the notes are kept under on this device. A development build's has its
 * own name, as the plain one held test notes from before it was shared.
 */
export const LOCAL_STORE = __DEV__ ? 'mitsume-production' : 'mitsume';

/** Absolute websocket URL of the sync server, or null when unconfigured. */
export function notesSyncUrl(): string | null {
  const raw =
    process.env.EXPO_PUBLIC_SYNC_URL ?? (WITHOUT_ENV ? `${BACKEND}/sync` : '');
  if (!raw) return null;
  if (/^(ws|http)/.test(raw)) return raw.replace(/^http/, 'ws');
  if (Platform.OS === 'web' && typeof window !== 'undefined')
    return window.location.origin.replace(/^http/, 'ws') + raw;
  return null;
}

/**
 * Where to ask for a link's preview (its page's title and picture): the sync
 * server looks it up. Null when unconfigured.
 */
export function linkPreviewUrl(link: string): string | null {
  const sync = notesSyncUrl();
  return (
    sync &&
    `${sync.replace(/^ws/, 'http')}/preview?url=${encodeURIComponent(link)}`
  );
}

/** Base URL for blob GET/HEAD/PUT/DELETE (trailing slash), or null. */
export function blobsBaseUrl(): string | null {
  const raw =
    process.env.EXPO_PUBLIC_BLOBS_URL ??
    (WITHOUT_ENV ? `${BACKEND}/blobs/` : '');
  if (!raw) return null;
  return raw.endsWith('/') ? raw : `${raw}/`;
}
