import { EasingType, Keyframe, KeyframeProperty, TimelineClip } from '../types/editor';

/**
 * Evaluates normalized easing functions for keyframe interpolation.
 */
export function applyEasing(t: number, easing: EasingType): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'easeIn':
      return x * x * x;
    case 'easeOut':
      return 1 - Math.pow(1 - x, 3);
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      let v = x;
      if (v < 1 / d1) return n1 * v * v;
      if (v < 2 / d1) {
        v -= 1.5 / d1;
        return n1 * v * v + 0.75;
      }
      if (v < 2.5 / d1) {
        v -= 2.25 / d1;
        return n1 * v * v + 0.9375;
      }
      v -= 2.625 / d1;
      return n1 * v * v + 0.984375;
    }
    case 'linear':
    default:
      return x;
  }
}

/**
 * Computes the interpolated value of a property at `clipLocalTime` (seconds from clip start).
 */
export function interpolateKeyframeProperty(
  keyframes: Keyframe[],
  property: KeyframeProperty,
  clipLocalTime: number,
  fallbackValue: number
): number {
  const list = keyframes
    .filter((k) => k.property === property)
    .sort((a, b) => a.time - b.time);

  if (list.length === 0) return fallbackValue;
  if (clipLocalTime <= list[0].time) return list[0].value;
  if (clipLocalTime >= list[list.length - 1].time) return list[list.length - 1].value;

  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    if (clipLocalTime >= a.time && clipLocalTime <= b.time) {
      const span = b.time - a.time;
      if (span <= 1e-6) return b.value;
      const rawT = (clipLocalTime - a.time) / span;
      const easedT = applyEasing(rawT, b.easing);
      return a.value + (b.value - a.value) * easedT;
    }
  }

  return fallbackValue;
}

export interface EvaluatedClipValues {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  blur: number;
  volume: number;
}

/**
 * Evaluates all animatable properties for a clip at `clipLocalTime`.
 */
export function evaluateClipAtTime(clip: TimelineClip, clipLocalTime: number): EvaluatedClipValues {
  const kf = clip.keyframes;
  return {
    x: interpolateKeyframeProperty(kf, 'x', clipLocalTime, clip.transform.x),
    y: interpolateKeyframeProperty(kf, 'y', clipLocalTime, clip.transform.y),
    scale: interpolateKeyframeProperty(kf, 'scale', clipLocalTime, clip.transform.scale),
    rotation: interpolateKeyframeProperty(kf, 'rotation', clipLocalTime, clip.transform.rotation),
    opacity: interpolateKeyframeProperty(kf, 'opacity', clipLocalTime, clip.transform.opacity),
    blur: interpolateKeyframeProperty(kf, 'blur', clipLocalTime, clip.effects.gaussianBlur),
    volume: interpolateKeyframeProperty(kf, 'volume', clipLocalTime, clip.volume),
  };
}
