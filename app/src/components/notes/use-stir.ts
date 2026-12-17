import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

/** A section was touched, or let go of; a new object each time. */
export type Touch = {
  /** A card in it, or its first chunk. */
  id: string;
  by: number;
};

/** How much picking one up stirs the dots, and letting it go. */
export const PICK_UP = 0.6;
export const LET_GO = 0.4;
/** Dragged this far, in px on the canvas, they stir as much as they can. */
const FULL_DRAG = 100;
/** How quickly they settle, per second. */
const CALM = 3;
const LEAST = 0.01;

/**
 * How stirred up the dots around a touched section are: by the touch, and by
 * dragging (`dx`, `dy`). It settles by itself, and then no frame is asked for.
 */
export function useStir(
  touch: Touch | null,
  dx: number,
  dy: number
): { energy: number; time: number } {
  const still = useReducedMotion();
  const [stir, setStir] = useState({ energy: 0, time: 0 });
  const now = useRef({ energy: 0, time: 0, at: 0, frame: 0 });
  const add = useRef((by: number) => {
    const s = now.current;
    s.energy = Math.min(1, s.energy + by);
    if (s.frame) return;
    s.at = performance.now();
    const step = () => {
      const at = performance.now();
      const passed = Math.min(0.05, (at - s.at) / 1000);
      s.at = at;
      s.energy *= Math.exp(-passed * CALM);
      if (s.energy < LEAST) s.energy = 0;
      s.time += passed * s.energy * 1.6;
      s.frame = s.energy ? requestAnimationFrame(step) : 0;
      setStir({ energy: s.energy, time: s.time });
    };
    s.frame = requestAnimationFrame(step);
  });

  useEffect(() => {
    if (touch && !still) add.current(touch.by);
  }, [touch, still]);
  const dragged = useRef({ dx: 0, dy: 0 });
  useEffect(() => {
    const was = dragged.current;
    dragged.current = { dx, dy };
    // Back at nothing is the end of a drag.
    if (still || (dx === 0 && dy === 0)) return;
    add.current(Math.hypot(dx - was.dx, dy - was.dy) / FULL_DRAG);
  }, [dx, dy, still]);
  useEffect(() => {
    const s = now.current;
    return () => {
      cancelAnimationFrame(s.frame);
      s.frame = 0;
    };
  }, []);
  return stir;
}
