import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Gauge,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import { AspectRatioPreset, PreviewQualityMode } from '../../core/types/editor';
import { computePlaybackTime, formatTimecode, getCanvasDimensions } from '../../core/utils/timecode';
import { MediaElementPool, renderFrame } from '../../core/engine/compositor';
import { WebGLEffectsProcessor } from '../../core/engine/webglEffects';
import { TimelineAudioPlayer } from '../../core/engine/audioEngine';

/**
 * Center Video Preview Stage matching the reference screenshot:
 * - Black 16:9 (or user-chosen aspect ratio) player canvas inside a dark frosted card
 * - Monospace cyan/muted timecode `00:00:00:00 / 00:00:00:00`
 * - Play / Pause + frame step + Proxy Low-Quality Preview selector + Fit/Zoom + Fullscreen
 */
export function PreviewStage() {
  const {
    settings,
    updateSettings,
    tracks,
    clips,
    assets,
    currentTime,
    setCurrentTime,
    isPlaying,
    setIsPlaying,
    totalDuration,
    selectedClipId,
    previewCanvasRef,
  } = useEditorStore();

  const [viewportScale, setViewportScale] = useState<'fit' | '50%' | '100%'>('fit');
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const unmountedRef = useRef(false);
  const renderInFlightRef = useRef(false);
  const renderDirtyRef = useRef(false);
  const lastLoopEmittedTimeRef = useRef(0);
  const poolRef = useRef<MediaElementPool | null>(null);
  const webglRef = useRef<WebGLEffectsProcessor | null>(null);
  const audioPlayerRef = useRef<TimelineAudioPlayer | null>(null);

  // Lazy-initialize heavy GPU/Media pools once
  if (!poolRef.current) poolRef.current = new MediaElementPool();
  if (!webglRef.current) webglRef.current = new WebGLEffectsProcessor();
  if (!audioPlayerRef.current) audioPlayerRef.current = new TimelineAudioPlayer();
  if (!offscreenRef.current && typeof document !== 'undefined') {
    offscreenRef.current = document.createElement('canvas');
  }

  // Compute preview internal pixel resolution based on Proxy / Potato quality setting
  const targetHeight = useMemo(() => {
    switch (settings.previewQuality) {
      case 'potato-360p':
        return 360;
      case 'proxy-540p':
        return 540;
      case 'full':
        return 1080;
      case 'auto':
      default:
        return 720;
    }
  }, [settings.previewQuality]);

  const canvasDims = useMemo(
    () => getCanvasDimensions(settings.aspectRatio, targetHeight),
    [settings.aspectRatio, targetHeight]
  );

  // Cleanup on unmount
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      audioPlayerRef.current?.stop();
      poolRef.current?.clear();
      webglRef.current?.dispose();
    };
  }, []);

  // Latest render snapshot for serialized double-buffered rendering (prevents black flicker)
  const renderParamsRef = useRef({
    currentTime,
    tracks,
    clips,
    assets,
    width: canvasDims.width,
    height: canvasDims.height,
    useWebGL: settings.useWebGL,
    previewQuality: settings.previewQuality,
    isPlaying,
    selectedClipId,
  });
  renderParamsRef.current = {
    currentTime,
    tracks,
    clips,
    assets,
    width: canvasDims.width,
    height: canvasDims.height,
    useWebGL: settings.useWebGL,
    previewQuality: settings.previewQuality,
    isPlaying,
    selectedClipId,
  };

  // Continuous DAW audio sync whenever playhead or timeline clips/tracks change
  useEffect(() => {
    audioPlayerRef.current?.sync(currentTime, isPlaying, tracks, clips, assets);
  }, [currentTime, isPlaying, tracks, clips, assets]);

  // Serialized double-buffered frame render: draws to offscreen canvas first, then blits atomically.
  // Never cancels mid-frame on currentTime updates (only checks unmountedRef), preventing dropped/repeated frames.
  useEffect(() => {
    const flushRender = async () => {
      if (renderInFlightRef.current) {
        renderDirtyRef.current = true;
        return;
      }
      renderInFlightRef.current = true;

      try {
        do {
          renderDirtyRef.current = false;
          const p = renderParamsRef.current;
          const visibleCanvas = previewCanvasRef.current;
          const offscreen = offscreenRef.current;
          if (!visibleCanvas || !offscreen || unmountedRef.current) break;

          if (offscreen.width !== p.width || offscreen.height !== p.height) {
            offscreen.width = p.width;
            offscreen.height = p.height;
          }
          const offCtx = offscreen.getContext('2d');
          const visCtx = visibleCanvas.getContext('2d');
          if (!offCtx || !visCtx) break;

          const preferProxy = p.previewQuality === 'potato-360p' || p.previewQuality === 'proxy-540p';
          await renderFrame({
            ctx: offCtx,
            width: p.width,
            height: p.height,
            time: p.currentTime,
            tracks: p.tracks,
            clips: p.clips,
            assets: p.assets,
            pool: poolRef.current!,
            webgl: webglRef.current,
            useWebGL: p.useWebGL,
            preferProxy,
            isPlaying: p.isPlaying,
            awaitSeek: !p.isPlaying,
            selectedClipId: p.selectedClipId,
          });

          if (!unmountedRef.current) {
            visCtx.drawImage(offscreen, 0, 0, p.width, p.height);
          }
        } while (renderDirtyRef.current && !unmountedRef.current);
      } finally {
        renderInFlightRef.current = false;
      }
    };

    void flushRender();
  }, [
    currentTime,
    tracks,
    clips,
    assets,
    canvasDims.width,
    canvasDims.height,
    settings.useWebGL,
    settings.previewQuality,
    isPlaying,
    selectedClipId,
    previewCanvasRef,
  ]);

  // Real-time master playback clock: always advances at 1.0x wall-clock time even when
  // Potato 360p throttles UI/canvas repaints to 24fps, preventing clock drift & double-played frames.
  const latestStateRef = useRef({ currentTime, totalDuration, tracks, clips, assets, settings });
  latestStateRef.current = { currentTime, totalDuration, tracks, clips, assets, settings };

  useEffect(() => {
    if (!isPlaying) {
      audioPlayerRef.current?.stop();
      poolRef.current?.pauseAll();
      return;
    }

    let rafId = 0;
    let anchorWallMs = performance.now();
    let anchorTimelineTime = latestStateRef.current.currentTime;
    lastLoopEmittedTimeRef.current = anchorTimelineTime;
    let prevTickMs = anchorWallMs;
    let lastFrameRender = 0;

    const tick = (now: number) => {
      // Detect tab-background pause (> 250ms gap) and preserve smooth time
      if (now - prevTickMs > 250) {
        anchorWallMs += (now - prevTickMs) - 16;
      }
      prevTickMs = now;

      // Detect external timeline scrub/jump while playing
      if (Math.abs(latestStateRef.current.currentTime - lastLoopEmittedTimeRef.current) > 0.12) {
        anchorTimelineTime = latestStateRef.current.currentTime;
        anchorWallMs = now;
        lastLoopEmittedTimeRef.current = anchorTimelineTime;
      }

      const minFrameMs =
        latestStateRef.current.settings.previewQuality === 'potato-360p' ? 1000 / 24 : 0;

      // Throttle only the repaint/React state commit in Potato mode — NEVER discard elapsed clock time!
      if (minFrameMs > 0 && now - lastFrameRender < minFrameMs) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      lastFrameRender = now;

      const nextTime = computePlaybackTime(anchorTimelineTime, anchorWallMs, now);
      const end = Math.max(0.1, latestStateRef.current.totalDuration);

      if (nextTime >= end) {
        lastLoopEmittedTimeRef.current = 0;
        setCurrentTime(0);
        setIsPlaying(false);
        return;
      }

      lastLoopEmittedTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioPlayerRef.current?.stop();
      poolRef.current?.pauseAll();
    };
  }, [isPlaying, setCurrentTime, setIsPlaying]);

  const handleToggleFullscreen = () => {
    const el = viewportRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen().catch(() => {});
    }
  };

  const stepFrame = (dir: -1 | 1) => {
    setIsPlaying(false);
    const frameStep = 1 / Math.max(1, settings.fps);
    setCurrentTime(Math.max(0, currentTime + dir * frameStep));
  };

  return (
    <section className="glass-panel preview-stage-card" aria-label="Video preview stage">
      {/* Main Canvas Stage */}
      <div ref={viewportRef} className="preview-viewport">
        <canvas
          ref={previewCanvasRef}
          width={canvasDims.width}
          height={canvasDims.height}
          className="preview-canvas"
          style={{
            aspectRatio: `${canvasDims.width} / ${canvasDims.height}`,
            inlineSize:
              viewportScale === 'fit'
                ? '100%'
                : viewportScale === '50%'
                  ? '50%'
                  : '100%',
            blockSize: viewportScale === 'fit' ? '100%' : 'auto',
            objectFit: 'contain',
          }}
        />

        {clips.length === 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              pointerEvents: 'none',
              color: 'rgba(148, 163, 184, 0.5)',
              fontSize: '12px',
              textAlign: 'center',
              padding: '16px',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, color: 'rgba(203, 213, 225, 0.7)' }}>
                Preview Stage ({settings.aspectRatio})
              </div>
              <div style={{ marginTop: '4px' }}>
                Import media or generate a demo clip in Assets to begin editing
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Transport & Quality Controls Bar */}
      <div className="preview-transport">
        {/* Left: Monospace Timecode (Matches screenshot cyan / muted style) */}
        <div className="timecode-readout" aria-live="off">
          <span className="timecode-current">{formatTimecode(currentTime, settings.fps)}</span>
          <span className="timecode-total">/</span>
          <span className="timecode-total">{formatTimecode(totalDuration, settings.fps)}</span>
        </div>

        {/* Center: Playback Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            className="btn-icon"
            title="Step back 1 frame"
            aria-label="Step back 1 frame"
            onClick={() => stepFrame(-1)}
          >
            <SkipBack size={14} />
          </button>

          <button
            type="button"
            className="btn-icon"
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            style={{
              inlineSize: '34px',
              blockSize: '34px',
              background: isPlaying ? 'var(--accent-soft)' : 'rgba(255,255,255,0.06)',
              color: isPlaying ? '#38bdf8' : 'var(--text-primary)',
              borderRadius: '999px',
            }}
            onClick={() => setIsPlaying(!isPlaying)}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} style={{ marginLeft: '2px' }} />}
          </button>

          <button
            type="button"
            className="btn-icon"
            title="Step forward 1 frame"
            aria-label="Step forward 1 frame"
            onClick={() => stepFrame(1)}
          >
            <SkipForward size={14} />
          </button>
        </div>

        {/* Right: Proxy Quality + Aspect Ratio + Fit + Fullscreen */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <label
            title="Preview quality (Use Low 360p Proxy for smooth editing on potato laptops; Export always uses full resolution)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '3px 7px',
              borderRadius: '6px',
              border: '1px solid var(--border-subtle)',
              background:
                settings.previewQuality === 'potato-360p'
                  ? 'rgba(245, 158, 11, 0.16)'
                  : 'rgba(255,255,255,0.04)',
              fontSize: '11.5px',
              color:
                settings.previewQuality === 'potato-360p'
                  ? '#fcd34d'
                  : 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <Gauge size={13} />
            <select
              aria-label="Preview quality mode"
              value={settings.previewQuality}
              onChange={(e) =>
                updateSettings({ previewQuality: e.target.value as PreviewQualityMode })
              }
              style={{
                background: 'transparent',
                border: 'none',
                color: 'inherit',
                fontSize: '11.5px',
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              <option value="auto" style={{ background: '#0f141e' }}>Auto (720p)</option>
              <option value="potato-360p" style={{ background: '#0f141e' }}>Proxy 360p (Low-Stress)</option>
              <option value="proxy-540p" style={{ background: '#0f141e' }}>Proxy 540p</option>
              <option value="full" style={{ background: '#0f141e' }}>Full 1080p</option>
            </select>
          </label>

          <select
            aria-label="Canvas aspect ratio"
            className="hide-on-xs"
            value={settings.aspectRatio}
            onChange={(e) => updateSettings({ aspectRatio: e.target.value as AspectRatioPreset })}
            style={{
              padding: '4px 6px',
              borderRadius: '6px',
              border: '1px solid var(--border-subtle)',
              background: 'rgba(255,255,255,0.04)',
              color: 'var(--text-secondary)',
              fontSize: '11.5px',
            }}
          >
            <option value="16:9" style={{ background: '#0f141e' }}>16:9</option>
            <option value="9:16" style={{ background: '#0f141e' }}>9:16</option>
            <option value="1:1" style={{ background: '#0f141e' }}>1:1</option>
            <option value="4:5" style={{ background: '#0f141e' }}>4:5</option>
          </select>

          <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
            <select
              aria-label="Preview zoom"
              value={viewportScale}
              onChange={(e) => setViewportScale(e.target.value as 'fit' | '50%' | '100%')}
              style={{
                appearance: 'none',
                padding: '4px 22px 4px 8px',
                borderRadius: '6px',
                border: '1px solid var(--border-subtle)',
                background: 'rgba(255,255,255,0.05)',
                color: 'var(--text-primary)',
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              <option value="fit" style={{ background: '#0f141e' }}>Fit</option>
              <option value="50%" style={{ background: '#0f141e' }}>50%</option>
              <option value="100%" style={{ background: '#0f141e' }}>100%</option>
            </select>
            <ChevronDown
              size={12}
              style={{ position: 'absolute', right: '6px', pointerEvents: 'none', color: 'var(--text-muted)' }}
            />
          </div>

          <button
            type="button"
            className="btn-icon"
            title="Toggle fullscreen preview"
            aria-label="Toggle fullscreen preview"
            onClick={handleToggleFullscreen}
          >
            <Maximize2 size={14} />
          </button>
        </div>
      </div>
    </section>
  );
}
