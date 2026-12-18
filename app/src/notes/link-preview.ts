import { useEffect, useState } from 'react';

import { linkPreviewUrl } from '@/config';

/** What a linked page says about itself (server/sync/preview.ts finds out). */
export type LinkPreview = {
  title: string | null;
  site: string | null;
  image: string | null;
  /** The site's logo; a server from before it was sent doesn't. */
  icon?: string | null;
};

/** A link still being typed is a new address with every key: wait for it. */
const SETTLE_MS = 600;

/** Asked for this session; a failed one is asked for again. */
const previews = new Map<string, Promise<LinkPreview | null>>();

async function fetchPreview(url: string): Promise<LinkPreview | null> {
  const address = linkPreviewUrl(url);
  if (!address) return null;
  const res = await fetch(address);
  return res.ok ? ((await res.json()) as LinkPreview) : null;
}

function previewOf(url: string): Promise<LinkPreview | null> {
  const known = previews.get(url);
  if (known) return known;
  const asked = fetchPreview(url)
    .catch(() => null)
    .then((preview) => {
      if (!preview) previews.delete(url);
      return preview;
    });
  previews.set(url, asked);
  return asked;
}

/**
 * A link's preview; null until it's here, and for good where there's none
 * (an unreachable or private page, offline, or no server as on Android).
 */
export function useLinkPreview(url: string | null): LinkPreview | null {
  const [found, setFound] = useState<{
    url: string;
    preview: LinkPreview;
  } | null>(null);
  useEffect(() => {
    if (url === null) return;
    let live = true;
    const ask = () =>
      previewOf(url).then((preview) => {
        if (live && preview) setFound({ url, preview });
      });
    const timer = setTimeout(ask, previews.has(url) ? 0 : SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [url]);
  return found?.url === url ? found.preview : null;
}
