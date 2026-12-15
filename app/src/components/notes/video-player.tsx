import type { Video } from '@/notes/links';

/** Native twin of video-player.web.tsx: no player, so videos open outside. */
export const PLAYS_HERE = false;

export function VideoPlayer(_props: { video: Video; width: number }) {
  return null;
}
