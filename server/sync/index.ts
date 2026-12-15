/**
 * mitsume-sync — Yjs sync server for the notes canvas.
 *
 * Hocuspocus v4 on Node (its Server class is built on node:http + the crossws
 * node adapter, which refuses to run under Bun — verified 2026-07-11), with
 * whole-document state persisted into a single-table SQLite file via the
 * built-in node:sqlite (no native deps). Authless by design: the host Caddy
 * proxies /sync/* to this container and tailnet reachability is the auth
 * boundary (see docs/Deploy.md). Stores are
 * debounced (2s default) and flushed on SIGINT/SIGTERM by Hocuspocus itself.
 * It also looks up link previews for the app (GET /preview?url=…, see
 * preview.ts), being the one part of the backend that runs code.
 */
import { Database } from '@hocuspocus/extension-database';
import { Server } from '@hocuspocus/server';
import { DatabaseSync } from 'node:sqlite';

import { previewOf } from './preview.ts';

import type { IncomingMessage, ServerResponse } from 'node:http';

const PORT = Number(process.env.PORT ?? 1234);
const SQLITE_PATH = process.env.SQLITE_PATH ?? '/data/documents.sqlite';

const db = new DatabaseSync(SQLITE_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec(
  `CREATE TABLE IF NOT EXISTS documents (
     name TEXT PRIMARY KEY,
     state BLOB NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
);

const selectState = db.prepare('SELECT state FROM documents WHERE name = ?');
const upsertState = db.prepare(
  `INSERT INTO documents (name, state, updated_at) VALUES (?, ?, ?)
   ON CONFLICT(name) DO UPDATE SET
     state = excluded.state, updated_at = excluded.updated_at`,
);

/**
 * Whether a connection comes from mitsume's own page. A browser lets any site
 * open a websocket anywhere and says which site in `Origin`; with no login,
 * that is all that keeps other sites out. Android sends this server's own
 * address, and something that isn't a browser sends none.
 */
const fromOwnSite = ({ headers }: IncomingMessage): boolean => {
  if (!headers.origin) return true;
  const forwarded = headers['x-forwarded-host'];
  const host = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
    ?.split(',')[0]
    .trim();
  try {
    return new URL(headers.origin).host === (host ?? headers.host);
  } catch {
    return false;
  }
};

/** GET /preview?url=…: what a linked page says about itself, as JSON. */
const answerPreview = async (
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> => {
  const reply = (status: number, body: unknown, maxAge = 0) => {
    response.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': maxAge ? `private, max-age=${maxAge}` : 'no-store',
    });
    response.end(JSON.stringify(body));
  };
  // Other sites can't read the answer, but must not make us ask either. A
  // plain GET carries no Origin, so this goes by what the browser adds.
  const from = request.headers['sec-fetch-site'];
  if (!fromOwnSite(request) || (from && from !== 'same-origin'))
    return reply(403, { error: 'other site' });
  if (request.method !== 'GET') return reply(405, { error: 'GET only' });
  const url = new URL(request.url ?? '', 'http://sync').searchParams.get('url');
  if (!url || url.length > 2048) return reply(400, { error: 'bad url' });
  const preview = await previewOf(url);
  if (preview) reply(200, preview, 24 * 60 * 60);
  else reply(404, { error: 'no preview' });
};

const server = new Server({
  port: PORT,
  address: '0.0.0.0',
  extensions: [
    new Database({
      fetch: async ({ documentName }) => {
        const row = selectState.get(documentName) as
          | { state: Uint8Array }
          | undefined;
        return row ? new Uint8Array(row.state) : null;
      },
      store: async ({ documentName, state }) => {
        upsertState.run(documentName, state, Date.now());
      },
    }),
  ],
  onUpgrade: async ({ request, socket }) => {
    if (fromOwnSite(request)) return;
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    // As below: an empty error stops the upgrade without crashing.
    throw null;
  },
  onRequest: async ({ request, response }) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'Content-Type': 'text/plain' });
      response.end('ok');
      // A hook rejecting with an empty error stops the default handler.
      throw null;
    }
    if (request.url?.startsWith('/preview?')) {
      await answerPreview(request, response);
      throw null;
    }
  },
});

await server.listen();
console.log(`mitsume-sync listening on :${PORT}, sqlite at ${SQLITE_PATH}`);
