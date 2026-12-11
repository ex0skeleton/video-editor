import { AspectRatioPreset } from '../types/editor';

/**
 * Formats seconds into SMPTE-style timecode `HH:MM:SS:FF` matching the reference UI (`00:00:00:00`).
 */
export function formatTimecode(seconds: number, fps = 30): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalFrames = Math.floor(safe * fps + 1e-6);
  const ff = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const ss = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mm = totalMinutes % 60;
  const hh = Math.floor(totalMinutes / 60);

  return [hh, mm, ss, ff].map((n) => String(n).padStart(2, '0')).join(':');
}

/**
 * Formats seconds into compact timeline ruler labels (`00:01`, `15f`).
 */
export function formatRulerTick(seconds: number, fps = 30): string {
  const whole = Math.floor(seconds + 1e-6);
  const frac = seconds - whole;
  const frame = Math.round(frac * fps);
  if (frame === 0 || frame === fps) {
    const mm = Math.floor(whole / 60);
    const ss = whole % 60;
    return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }
  return `${frame}f`;
}

/**
 * Formats seconds into SRT subtitle timestamp (`HH:MM:SS,mmm`).
 */
export function formatSrtTime(seconds: number): string {
  const safeMsTotal = Math.round(Math.max(0, seconds) * 1000);
  const ms = safeMsTotal % 1000;
  const totalSec = Math.floor(safeMsTotal / 1000);
  const ss = totalSec % 60;
  const mm = Math.floor(totalSec / 60) % 60;
  const hh = Math.floor(totalSec / 3600);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Returns canvas pixel dimensions for a given aspect ratio preset and target vertical resolution.
 */
export function getCanvasDimensions(
  aspectRatio: AspectRatioPreset,
  targetHeight = 1080
): { width: number; height: number } {
  const roundEven = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  switch (aspectRatio) {
    case '9:16':
      return { width: roundEven((targetHeight * 9) / 16), height: roundEven(targetHeight) };
    case '1:1':
      return { width: roundEven(targetHeight), height: roundEven(targetHeight) };
    case '4:5':
      return { width: roundEven((targetHeight * 4) / 5), height: roundEven(targetHeight) };
    case '16:9':
    default:
      return { width: roundEven((targetHeight * 16) / 9), height: roundEven(targetHeight) };
  }
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Computes authoritative 1.0x timeline playback position from a wall-clock anchor.
 * Ensures FPS throttling (e.g. Potato 24fps mode) never slows down or drifts the timeline clock.
 */
export function computePlaybackTime(
  anchorTimelineTime: number,
  anchorWallMs: number,
  nowMs: number,
  speed = 1
): number {
  const elapsedSec = Math.max(0, (nowMs - anchorWallMs) / 1000);
  return anchorTimelineTime + elapsedSec * speed;
}

/**
 * Cooperative main-thread yield helper (per Modern Web Guidance INP guide).
 */
export async function yieldToMain(): Promise<void> {
  const win = globalThis as unknown as { scheduler?: { yield?: () => Promise<void> } };
  if (win.scheduler && typeof win.scheduler.yield === 'function') {
    return win.scheduler.yield();
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}
