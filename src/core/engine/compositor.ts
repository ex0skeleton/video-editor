import { MediaAsset, TextAnimationType, TimelineClip, Track } from '../types/editor';
import { applyEasing, evaluateClipAtTime } from './keyframeEngine';
import { WebGLEffectsProcessor } from './webglEffects';

/**
 * Media Element Cache: keeps hidden <video> and <img> elements ready for frame-accurate
 * Canvas / WebGL compositing without re-creating DOM elements every frame.
 */
export class MediaElementPool {
  private videos = new Map<string, HTMLVideoElement>();
  private images = new Map<string, HTMLImageElement>();
  private lastFrames = new Map<string, HTMLCanvasElement>();
  private lastCacheMs = new Map<string, number>();

  public getVideo(asset: MediaAsset, preferProxy: boolean): HTMLVideoElement {
    const src = preferProxy && asset.proxySrc ? asset.proxySrc : asset.src;
    const key = `${asset.id}:${src}`;
    let el = this.videos.get(key);
    if (!el) {
      el = document.createElement('video');
      el.src = src;
      el.muted = true; // Audio is routed separately through Web Audio API / AudioEngine
      el.playsInline = true;
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      this.videos.set(key, el);
    }
    return el;
  }

  public getImage(asset: MediaAsset): HTMLImageElement {
    let el = this.images.get(asset.id);
    if (!el) {
      el = new Image();
      el.src = asset.src;
      el.crossOrigin = 'anonymous';
      this.images.set(asset.id, el);
    }
    return el;
  }

  /**
   * Snapshots the latest valid decoded video frame (throttled during playback to avoid GC/copy churn)
   * so temporary seeks never blink to black.
   */
  public cacheVideoFrame(assetId: string, video: HTMLVideoElement, force = false): void {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (w <= 0 || h <= 0 || video.readyState < 2 || video.seeking) return;

    const now = performance.now();
    const prev = this.lastCacheMs.get(assetId) ?? 0;
    if (!force && now - prev < 120) return;
    this.lastCacheMs.set(assetId, now);

    let buf = this.lastFrames.get(assetId);
    if (!buf) {
      buf = document.createElement('canvas');
      this.lastFrames.set(assetId, buf);
    }
    if (buf.width !== w || buf.height !== h) {
      buf.width = w;
      buf.height = h;
    }
    const ctx = buf.getContext('2d');
    ctx?.drawImage(video, 0, 0, w, h);
  }

  public getLastFrame(assetId: string): HTMLCanvasElement | null {
    return this.lastFrames.get(assetId) ?? null;
  }

  public pauseAll(activeVideos?: Set<HTMLVideoElement>): void {
    for (const v of this.videos.values()) {
      if (activeVideos && activeVideos.has(v)) continue;
      if (!v.paused) {
        v.pause();
      }
    }
  }

  public async seekVideoTo(video: HTMLVideoElement, targetTime: number): Promise<void> {
    if (video.readyState < 2) {
      await new Promise<void>((resolve) => {
        const done = () => {
          video.removeEventListener('loadeddata', done);
          resolve();
        };
        video.addEventListener('loadeddata', done, { once: true });
        setTimeout(done, 600);
      });
    }
    const maxDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetTime;
    const clamped = Math.max(0, Math.min(maxDur, targetTime));
    if (Math.abs(video.currentTime - clamped) < 0.025 && video.readyState >= 2) return;

    await new Promise<void>((resolve) => {
      let resolved = false;
      const onSeeked = () => {
        if (resolved) return;
        resolved = true;
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked, { once: true });
      video.currentTime = clamped;
      setTimeout(() => {
        if (!resolved) {
          resolved = true;
          video.removeEventListener('seeked', onSeeked);
          resolve();
        }
      }, 240);
    });
  }

  public clear(): void {
    for (const v of this.videos.values()) {
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    this.videos.clear();
    this.images.clear();
    this.lastFrames.clear();
    this.lastCacheMs.clear();
  }
}

export interface TextAnimationState {
  opacity: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  visibleCharsRatio: number;
}

/**
 * Evaluates text entrance/exit animations (Fade, Bounce, Slide, Typewriter, ZoomPop, GlitchFlicker).
 */
export function evaluateTextAnimation(
  animation: TextAnimationType,
  animDuration: number,
  localTime: number,
  clipDuration: number
): TextAnimationState {
  const state: TextAnimationState = {
    opacity: 1,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    rotation: 0,
    visibleCharsRatio: 1,
  };

  if (animation === 'none') return state;
  const dur = Math.max(0.1, Math.min(animDuration, clipDuration * 0.8));
  const inT = Math.min(1, localTime / dur);
  const outT = Math.min(1, Math.max(0, (clipDuration - localTime) / dur));

  switch (animation) {
    case 'fadeIn':
      state.opacity = inT;
      break;
    case 'fadeOut':
      state.opacity = outT;
      break;
    case 'fadeInOut':
      state.opacity = Math.min(inT, outT);
      break;
    case 'bounceIn': {
      const b = applyEasing(inT, 'bounce');
      state.scale = 0.25 + 0.75 * b;
      state.opacity = Math.min(1, inT * 2.5);
      break;
    }
    case 'bounceOut': {
      const b = applyEasing(outT, 'bounce');
      state.scale = 0.25 + 0.75 * b;
      state.opacity = Math.min(1, outT * 2.5);
      break;
    }
    case 'slideUp': {
      const e = applyEasing(inT, 'easeOut');
      state.offsetY = (1 - e) * 48;
      state.opacity = inT;
      break;
    }
    case 'slideDown': {
      const e = applyEasing(inT, 'easeOut');
      state.offsetY = -(1 - e) * 48;
      state.opacity = inT;
      break;
    }
    case 'slideLeft': {
      const e = applyEasing(inT, 'easeOut');
      state.offsetX = (1 - e) * 70;
      state.opacity = inT;
      break;
    }
    case 'typewriter':
      state.visibleCharsRatio = Math.min(1, localTime / Math.max(0.25, dur * 1.4));
      break;
    case 'zoomPop': {
      const e = applyEasing(inT, 'easeOut');
      state.scale = inT < 0.7 ? 0.4 + e * 0.75 : 1.15 - (inT - 0.7) * 0.5;
      state.opacity = Math.min(1, inT * 3);
      break;
    }
    case 'glitchFlicker': {
      if (inT < 1) {
        const flicker = Math.sin(localTime * 68);
        state.offsetX = flicker * 6 * (1 - inT);
        state.opacity = flicker > -0.35 ? 1 : 0.35;
      }
      break;
    }
  }
  return state;
}

/**
 * Evaluates clip entrance/exit transition transforms & overlay opacity.
 */
function computeTransitionValues(
  clip: TimelineClip,
  localTime: number,
  canvasW: number,
  canvasH: number
): {
  alphaMul: number;
  offsetX: number;
  offsetY: number;
  scaleMul: number;
  extraBlur: number;
  wipeProgress: number | null;
  wipeDir: 'left' | 'up' | null;
  dipColor: string | null;
  dipAlpha: number;
} {
  const result = {
    alphaMul: 1,
    offsetX: 0,
    offsetY: 0,
    scaleMul: 1,
    extraBlur: 0,
    wipeProgress: null as number | null,
    wipeDir: null as 'left' | 'up' | null,
    dipColor: null as string | null,
    dipAlpha: 0,
  };

  // Entrance transition
  if (clip.transitionIn.type !== 'none' && clip.transitionIn.duration > 0) {
    const t = Math.min(1, Math.max(0, localTime / clip.transitionIn.duration));
    if (t < 1) {
      const e = applyEasing(t, 'easeInOut');
      switch (clip.transitionIn.type) {
        case 'crossDissolve':
          result.alphaMul *= e;
          break;
        case 'dipToBlack':
          result.dipColor = '#000000';
          result.dipAlpha = Math.max(result.dipAlpha, 1 - e);
          break;
        case 'dipToWhite':
          result.dipColor = '#ffffff';
          result.dipAlpha = Math.max(result.dipAlpha, 1 - e);
          break;
        case 'slideLeft':
          result.offsetX += (1 - e) * canvasW;
          break;
        case 'slideRight':
          result.offsetX -= (1 - e) * canvasW;
          break;
        case 'wipeLeft':
          result.wipeProgress = e;
          result.wipeDir = 'left';
          break;
        case 'wipeUp':
          result.wipeProgress = e;
          result.wipeDir = 'up';
          break;
        case 'zoomIn':
          result.scaleMul *= 0.65 + 0.35 * e;
          result.alphaMul *= e;
          break;
        case 'spinBlur':
          result.scaleMul *= 0.8 + 0.2 * e;
          result.extraBlur += (1 - e) * 14;
          result.alphaMul *= e;
          break;
      }
    }
  }

  // Exit transition
  if (clip.transitionOut.type !== 'none' && clip.transitionOut.duration > 0) {
    const rem = clip.duration - localTime;
    const t = Math.min(1, Math.max(0, rem / clip.transitionOut.duration));
    if (t < 1) {
      const e = applyEasing(t, 'easeInOut');
      switch (clip.transitionOut.type) {
        case 'crossDissolve':
          result.alphaMul *= e;
          break;
        case 'dipToBlack':
          result.dipColor = '#000000';
          result.dipAlpha = Math.max(result.dipAlpha, 1 - e);
          break;
        case 'dipToWhite':
          result.dipColor = '#ffffff';
          result.dipAlpha = Math.max(result.dipAlpha, 1 - e);
          break;
        case 'slideLeft':
          result.offsetX -= (1 - e) * canvasW;
          break;
        case 'slideRight':
          result.offsetX += (1 - e) * canvasW;
          break;
        case 'zoomIn':
          result.scaleMul *= 1 + (1 - e) * 0.45;
          result.alphaMul *= e;
          break;
        case 'spinBlur':
          result.extraBlur += (1 - e) * 14;
          result.alphaMul *= e;
          break;
        default:
          result.alphaMul *= e;
          break;
      }
    }
  }

  return result;
}

export interface RenderFrameOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  time: number;
  tracks: Track[];
  clips: TimelineClip[];
  assets: Record<string, MediaAsset>;
  pool: MediaElementPool;
  webgl: WebGLEffectsProcessor | null;
  useWebGL: boolean;
  preferProxy: boolean;
  isPlaying: boolean;
  awaitSeek?: boolean;
  selectedClipId?: string | null;
}

/**
 * Composites a complete video frame at `time` across all visible tracks.
 * Track render order: bottom visual tracks first -> overlay tracks -> stickers -> text/captions on top.
 */
export async function renderFrame(opts: RenderFrameOptions): Promise<void> {
  const {
    ctx,
    width,
    height,
    time,
    tracks,
    clips,
    assets,
    pool,
    webgl,
    useWebGL,
    preferProxy,
    isPlaying,
    awaitSeek = false,
  } = opts;

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  // Order tracks so V1 (bottom) renders before V2 Overlay and T1 Text
  const trackOrder: Record<Track['kind'], number> = {
    audio: 0,
    video: 1,
    overlay: 2,
    text: 3,
  };

  const visibleTracks = tracks
    .filter((t) => !t.hidden && t.kind !== 'audio')
    .sort((a, b) => trackOrder[a.kind] - trackOrder[b.kind]);

  const activeVideosThisFrame = new Set<HTMLVideoElement>();

  for (const track of visibleTracks) {
    const activeClips = clips.filter(
      (c) =>
        c.trackId === track.id &&
        time >= c.startTime &&
        time < c.startTime + c.duration
    );

    for (const clip of activeClips) {
      const localTime = time - clip.startTime;
      const evalVals = evaluateClipAtTime(clip, localTime);
      const trans = computeTransitionValues(clip, localTime, width, height);
      const totalBlur = Math.max(0, evalVals.blur + trans.extraBlur);
      const finalOpacity = Math.max(0, Math.min(1, evalVals.opacity * trans.alphaMul));

      if (finalOpacity <= 0.005) continue;

      if (clip.kind === 'video' || clip.kind === 'image') {
        const asset = clip.assetId ? assets[clip.assetId] : undefined;
        if (!asset) continue;

        let sourceEl: CanvasImageSource | null = null;
        let srcW = asset.width || 1280;
        let srcH = asset.height || 720;

        if (clip.kind === 'video') {
          const videoEl = pool.getVideo(asset, preferProxy);
          activeVideosThisFrame.add(videoEl);
          const sourceTime = clip.sourceOffset + localTime * clip.speed;
          const maxDur = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : sourceTime;
          const targetSrcTime = Math.max(0, Math.min(maxDur, sourceTime));

          if (awaitSeek) {
            if (!videoEl.paused) videoEl.pause();
            await pool.seekVideoTo(videoEl, targetSrcTime);
          } else if (!isPlaying) {
            if (!videoEl.paused) videoEl.pause();
            if (!videoEl.seeking && Math.abs(videoEl.currentTime - targetSrcTime) > 0.04 && videoEl.readyState >= 1) {
              videoEl.currentTime = targetSrcTime;
            }
          } else {
            // During live playback: match video clock smoothly without snapping backward!
            // If video just entered playback or drifted wildly (> 1.0s, e.g. user clicked ruler), seek once.
            // For small drifts (0.12s..1.0s), micro-nudge playbackRate so frames never repeat or double-play.
            const drift = videoEl.currentTime - targetSrcTime;
            if (!videoEl.seeking && Math.abs(drift) > 1.0 && videoEl.readyState >= 1) {
              videoEl.currentTime = targetSrcTime;
            } else if (videoEl.paused && Math.abs(drift) > 0.12 && !videoEl.seeking && videoEl.readyState >= 1) {
              videoEl.currentTime = targetSrcTime;
            }

            if (Math.abs(drift) > 0.12 && Math.abs(drift) <= 1.0) {
              const nudge = drift > 0 ? 0.96 : 1.04;
              const targetRate = Number((clip.speed * nudge).toFixed(3));
              if (Math.abs(videoEl.playbackRate - targetRate) > 0.005) {
                videoEl.playbackRate = targetRate;
              }
            } else if (Math.abs(videoEl.playbackRate - clip.speed) > 0.005) {
              videoEl.playbackRate = clip.speed;
            }

            if (videoEl.paused && videoEl.readyState >= 2 && !videoEl.seeking) {
              void videoEl.play().catch(() => {});
            }
          }

          if (videoEl.readyState >= 2 && !videoEl.seeking && videoEl.videoWidth > 0) {
            pool.cacheVideoFrame(asset.id, videoEl, !isPlaying);
            sourceEl = videoEl;
            srcW = videoEl.videoWidth || srcW;
            srcH = videoEl.videoHeight || srcH;
          } else {
            // Prevent black blink while seeking by drawing the last valid decoded frame
            const cached = pool.getLastFrame(asset.id);
            if (cached) {
              sourceEl = cached;
              srcW = cached.width || srcW;
              srcH = cached.height || srcH;
            }
          }
        } else {
          const imgEl = pool.getImage(asset);
          if (imgEl.complete && imgEl.naturalWidth > 0) {
            sourceEl = imgEl;
            srcW = imgEl.naturalWidth;
            srcH = imgEl.naturalHeight;
          }
        }

        if (!sourceEl) continue;

        // Apply GPU WebGL2 effects if enabled and active
        let drawSource: CanvasImageSource = sourceEl;
        if (useWebGL && webgl && webgl.isAvailable() && webgl.hasActivePixelEffects(clip.effects)) {
          // Downscale GPU processing buffer in proxy mode for potato PCs
          const procW = Math.min(srcW, width);
          const procH = Math.min(srcH, height);
          const processed = webgl.process(sourceEl, procW, procH, clip.effects);
          if (processed) drawSource = processed;
        }

        // Aspect-fit base sizing
        const fitScale = Math.min(width / srcW, height / srcH);
        const drawW = srcW * fitScale;
        const drawH = srcH * fitScale;

        ctx.save();
        ctx.globalAlpha = finalOpacity;
        ctx.globalCompositeOperation = clip.transform.blendMode || 'source-over';

        // Wipe transition clipping
        if (trans.wipeProgress !== null) {
          ctx.beginPath();
          if (trans.wipeDir === 'left') {
            ctx.rect(0, 0, width * trans.wipeProgress, height);
          } else {
            ctx.rect(0, height * (1 - trans.wipeProgress), width, height * trans.wipeProgress);
          }
          ctx.clip();
        }

        const cx = width / 2 + (evalVals.x / 100) * width + trans.offsetX;
        const cy = height / 2 + (evalVals.y / 100) * height + trans.offsetY;
        ctx.translate(cx, cy);
        ctx.rotate((evalVals.rotation * Math.PI) / 180);
        const finalScale = evalVals.scale * trans.scaleMul;
        ctx.scale(finalScale, finalScale);

        // Gaussian blur & fallback CSS filter when WebGL is disabled
        const filterParts: string[] = [];
        if (totalBlur > 0.1) {
          filterParts.push(`blur(${totalBlur.toFixed(1)}px)`);
        }
        if ((!useWebGL || !webgl?.isAvailable()) && webgl?.hasActivePixelEffects(clip.effects)) {
          if (clip.effects.brightness !== 0) filterParts.push(`brightness(${100 + clip.effects.brightness}%)`);
          if (clip.effects.contrast !== 0) filterParts.push(`contrast(${100 + clip.effects.contrast}%)`);
          if (clip.effects.saturation !== 0) filterParts.push(`saturate(${100 + clip.effects.saturation}%)`);
          if (clip.effects.grayscale > 0) filterParts.push(`grayscale(${clip.effects.grayscale}%)`);
          if (clip.effects.sepia > 0) filterParts.push(`sepia(${clip.effects.sepia}%)`);
        }
        if (filterParts.length > 0) {
          ctx.filter = filterParts.join(' ');
        }

        // Optional rounded corners for PIP overlays
        if (clip.transform.cornerRadius > 0) {
          const r = Math.min(clip.transform.cornerRadius * (width / 1280), drawW / 2, drawH / 2);
          ctx.beginPath();
          ctx.roundRect(-drawW / 2, -drawH / 2, drawW, drawH, r);
          ctx.clip();
        }

        ctx.drawImage(drawSource, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();

        if (trans.dipColor && trans.dipAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = trans.dipAlpha;
          ctx.fillStyle = trans.dipColor;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      } else if (clip.kind === 'sticker' && clip.stickerSymbol) {
        ctx.save();
        ctx.globalAlpha = finalOpacity;
        const cx = width / 2 + (evalVals.x / 100) * width + trans.offsetX;
        const cy = height / 2 + (evalVals.y / 100) * height + trans.offsetY;
        ctx.translate(cx, cy);
        ctx.rotate((evalVals.rotation * Math.PI) / 180);
        ctx.scale(evalVals.scale * trans.scaleMul, evalVals.scale * trans.scaleMul);
        if (totalBlur > 0.1) ctx.filter = `blur(${totalBlur.toFixed(1)}px)`;
        const fontSize = Math.round(height * 0.16);
        ctx.font = `${fontSize}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(clip.stickerSymbol, 0, 0);
        ctx.restore();
      } else if (clip.kind === 'text' && clip.text) {
        const tc = clip.text;
        const anim = evaluateTextAnimation(tc.animation, tc.animationDuration, localTime, clip.duration);
        const textAlpha = finalOpacity * anim.opacity;
        if (textAlpha <= 0.01) continue;

        ctx.save();
        ctx.globalAlpha = textAlpha;
        const resScale = height / 720;
        const cx = width / 2 + (evalVals.x / 100) * width + anim.offsetX * resScale + trans.offsetX;
        const cy = height / 2 + (evalVals.y / 100) * height + anim.offsetY * resScale + trans.offsetY;
        ctx.translate(cx, cy);
        ctx.rotate(((evalVals.rotation + anim.rotation) * Math.PI) / 180);
        const s = evalVals.scale * anim.scale * trans.scaleMul;
        ctx.scale(s, s);
        if (totalBlur > 0.1) ctx.filter = `blur(${totalBlur.toFixed(1)}px)`;

        const fontPx = Math.max(12, Math.round(tc.fontSize * resScale));
        ctx.font = `${tc.fontWeight} ${fontPx}px ${tc.fontFamily}`;
        ctx.textAlign = tc.align;
        ctx.textBaseline = 'middle';

        const visibleLen = Math.max(1, Math.floor(tc.content.length * anim.visibleCharsRatio));
        const textStr = anim.visibleCharsRatio < 1 ? tc.content.slice(0, visibleLen) : tc.content;
        const lines = textStr.split('\n');
        const lineHeight = fontPx * 1.25;
        const totalH = lines.length * lineHeight;

        const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width), 40);
        if (tc.backgroundOpacity > 0) {
          const padX = fontPx * 0.45;
          const padY = fontPx * 0.22;
          ctx.save();
          ctx.globalAlpha = textAlpha * tc.backgroundOpacity;
          ctx.fillStyle = tc.backgroundColor;
          const boxX = tc.align === 'center' ? -maxLineW / 2 - padX : tc.align === 'left' ? -padX : -maxLineW - padX;
          ctx.beginPath();
          ctx.roundRect(boxX, -totalH / 2 - padY, maxLineW + padX * 2, totalH + padY * 2, 10 * resScale);
          ctx.fill();
          ctx.restore();
        }

        if (tc.shadowBlur > 0) {
          ctx.shadowColor = 'rgba(0,0,0,0.85)';
          ctx.shadowBlur = tc.shadowBlur * resScale;
          ctx.shadowOffsetY = 2 * resScale;
        }

        lines.forEach((line, idx) => {
          const ly = -totalH / 2 + lineHeight * (idx + 0.5);
          if (tc.strokeWidth > 0) {
            ctx.lineWidth = tc.strokeWidth * resScale;
            ctx.strokeStyle = tc.strokeColor;
            ctx.lineJoin = 'round';
            ctx.strokeText(line, 0, ly);
          }
          ctx.fillStyle = tc.color;
          ctx.fillText(line, 0, ly);
        });
        ctx.restore();
      }
    }
  }

  if (!isPlaying) {
    pool.pauseAll();
  } else {
    pool.pauseAll(activeVideosThisFrame);
  }

  ctx.restore();
}
