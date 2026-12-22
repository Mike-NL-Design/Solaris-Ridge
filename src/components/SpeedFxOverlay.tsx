import { useMemo } from 'react';
import type { GameMode } from '../game/types';
import { computeSpeedFxParams } from '../game/speedFx';

interface SpeedFxOverlayProps {
  mode: GameMode;
  speedKmh: number;
  boosting: boolean;
  verticalG: number;
}

/**
 * Lightweight screen-edge radial rush streaks & subtle chromatic prism fringe
 * that mirror the GPU GLSL SpeedFxShaderPass cleanly on both GPU and software WebGL.
 */
export function SpeedFxOverlay({ mode, speedKmh, boosting, verticalG }: SpeedFxOverlayProps) {
  const fx = computeSpeedFxParams(speedKmh, boosting, verticalG, mode);

  const rays = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => {
        const angle = (i / 24) * 360;
        const len = i % 3 === 0 ? 18 : i % 2 === 0 ? 13 : 9;
        return { angle, len, isCyan: i % 2 === 0 };
      }),
    []
  );

  if (fx.rush <= 0.08) return null;

  const alpha = Math.min(0.46, (fx.rush - 0.06) * 0.52);
  const caPx = Math.min(18, Math.round(fx.chromaticAberration * 1600));

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[5] pointer-events-none overflow-hidden"
      style={{
        boxShadow: `inset 0 0 ${Math.round(90 + fx.rush * 120)}px rgba(6, 12, 24, ${(
          fx.vignette * 1.15
        ).toFixed(3)}), inset ${caPx}px 0 ${caPx * 2}px rgba(244, 63, 94, ${(
          alpha * 0.28
        ).toFixed(3)}), inset -${caPx}px 0 ${caPx * 2}px rgba(34, 211, 238, ${(
          alpha * 0.3
        ).toFixed(3)})`,
      }}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="w-full h-full"
        style={{ opacity: (alpha * 0.72).toFixed(3) }}
      >
        {rays.map((ray) => {
          const rad = (ray.angle * Math.PI) / 180;
          const x1 = 50 + Math.cos(rad) * (54 - ray.len);
          const y1 = 50 + Math.sin(rad) * (54 - ray.len);
          const x2 = 50 + Math.cos(rad) * 76;
          const y2 = 50 + Math.sin(rad) * 76;
          return (
            <line
              key={ray.angle}
              x1={x1.toFixed(1)}
              y1={y1.toFixed(1)}
              x2={x2.toFixed(1)}
              y2={y2.toFixed(1)}
              stroke={ray.isCyan ? '#bae6fd' : '#fecdd3'}
              strokeWidth={boosting ? '0.26' : '0.16'}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
    </div>
  );
}
