import { useEffect, useState } from 'react';

/** Titles asked for this session; a failed one is asked for again. */
const titles = new Map<string, Promise<string | null>>();

async function fetchTitle(id: string): Promise<string | null> {
  const video = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
  const res = await fetch(
    `https://www.youtube.com/oembed?format=json&url=${video}`
  );
  if (!res.ok) return null;
  const { title } = (await res.json()) as { title?: unknown };
  return typeof title === 'string' ? title : null;
}

function titleOf(id: string): Promise<string | null> {
  const known = titles.get(id);
  if (known) return known;
  const asked = fetchTitle(id)
    .catch(() => null)
    .then((title) => {
      if (title === null) titles.delete(id);
      return title;
    });
  titles.set(id, asked);
  return asked;
}

/** A YouTube video's title; null until it's here, or if it can't be had. */
export function useVideoTitle(id: string | null): string | null {
  const [found, setFound] = useState<{ id: string; title: string } | null>(
    null
  );
  useEffect(() => {
    if (id === null) return;
    let live = true;
    void titleOf(id).then((title) => {
      if (live && title !== null) setFound({ id, title });
    });
    return () => {
      live = false;
    };
  }, [id]);
  return found?.id === id ? found.title : null;
}

export const thumbnailUrl = (id: string): string =>
  `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

export const watchUrl = ({ id, start }: { id: string; start: number }) =>
  `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}` : ''}`;
