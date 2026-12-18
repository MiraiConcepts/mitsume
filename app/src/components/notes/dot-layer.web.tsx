import { useLayoutEffect, useRef } from 'react';

import { theme } from '@/constants/theme';
import { DOT_RADIUS } from '@/notes/canvas-dots';

import type { CSSProperties } from 'react';
import type { DotLayerProps } from './dot-layer';

/** Draws the canvas's dots on web, where an SVG of this many would be slow. */
export function DotLayer({ size, groups }: DotLayerProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const pen = canvas?.getContext('2d');
    if (!canvas || !pen) return;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(size.w * ratio), Math.round(size.h * ratio)];
    // Setting either, even to the same, makes a new one.
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, size.w, size.h);
    for (const { at, opacity } of groups) {
      pen.globalAlpha = opacity;
      pen.fillStyle = theme.dot;
      pen.beginPath();
      for (let i = 0; i < at.length; i += 2) {
        pen.moveTo(at[i] + DOT_RADIUS, at[i + 1]);
        pen.arc(at[i], at[i + 1], DOT_RADIUS, 0, 2 * Math.PI);
      }
      pen.fill();
    }
  }, [size, groups]);
  return (
    <canvas
      ref={ref}
      data-testid="canvas-dots"
      style={{ ...layer, width: size.w, height: size.h }}
    />
  );
}

const layer: CSSProperties = {
  position: 'absolute',
  top: 0,
  left: 0,
  pointerEvents: 'none',
};
