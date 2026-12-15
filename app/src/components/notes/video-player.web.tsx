import type { Video } from '@/notes/links';

/** Whether a video can play on its card. */
export const PLAYS_HERE = true;

/**
 * The player's own size. YouTube lays itself out (and picks its quality) for
 * the size it's given, so it gets a proper one and is scaled to the card.
 */
const PLAYER_W = 640;
const PLAYER_H = 360;

/** YouTube's player, `width` wide, starting by itself. */
export function VideoPlayer({ video, width }: { video: Video; width: number }) {
  return (
    <iframe
      title="YouTube video"
      src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1&start=${video.start}`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      // YouTube refuses to play without knowing which site is asking.
      referrerPolicy="strict-origin-when-cross-origin"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: PLAYER_W,
        height: PLAYER_H,
        border: 0,
        transform: `scale(${width / PLAYER_W})`,
        transformOrigin: 'top left',
      }}
    />
  );
}
