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
import { formatTimecode, getCanvasDimensions } from '../../core/utils/timecode';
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
  const poolRef = useRef<MediaElementPool | null>(null);
  const webglRef = useRef<WebGLEffectsProcessor | null>(null);
  const audioPlayerRef = useRef<TimelineAudioPlayer | null>(null);

  // Lazy-initialize heavy GPU/Media pools once
  if (!poolRef.current) poolRef.current = new MediaElementPool();
  if (!webglRef.current) webglRef.current = new WebGLEffectsProcessor();
  if (!audioPlayerRef.current) audioPlayerRef.current = new TimelineAudioPlayer();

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
    return () => {
      audioPlayerRef.current?.stop();
      poolRef.current?.clear();
      webglRef.current?.dispose();
    };
  }, []);

  // Render single frame whenever timeline state or currentTime changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const preferProxy = settings.previewQuality === 'potato-360p' || settings.previewQuality === 'proxy-540p';

    void renderFrame({
      ctx,
      width: canvasDims.width,
      height: canvasDims.height,
      time: currentTime,
      tracks,
      clips,
      assets,
      pool: poolRef.current!,
      webgl: webglRef.current,
      useWebGL: settings.useWebGL,
      preferProxy,
      isPlaying,
      awaitSeek: !isPlaying,
      selectedClipId,
    }).then(() => {
      if (cancelled) return;
    });

    return () => {
      cancelled = true;
    };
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

  // Real-time playback loop (throttled FPS in Potato mode to reduce CPU/GPU strain)
  const latestStateRef = useRef({ currentTime, totalDuration, tracks, clips, assets, settings });
  latestStateRef.current = { currentTime, totalDuration, tracks, clips, assets, settings };

  useEffect(() => {
    if (!isPlaying) {
      audioPlayerRef.current?.stop();
      return;
    }

    const { tracks: tr, clips: cl, assets: as } = latestStateRef.current;
    void audioPlayerRef.current?.startPlayback(latestStateRef.current.currentTime, tr, cl, as);

    let rafId = 0;
    let lastPerf = performance.now();
    let lastFrameRender = 0;
    const minFrameMs =
      latestStateRef.current.settings.previewQuality === 'potato-360p' ? 1000 / 24 : 0;

    const tick = (now: number) => {
      const dt = (now - lastPerf) / 1000;
      lastPerf = now;

      if (minFrameMs > 0 && now - lastFrameRender < minFrameMs) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      lastFrameRender = now;

      const end = Math.max(0.1, latestStateRef.current.totalDuration);
      const nextTime = latestStateRef.current.currentTime + dt;
      if (nextTime >= end) {
        setCurrentTime(0);
        setIsPlaying(false);
        return;
      }
      setCurrentTime(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioPlayerRef.current?.stop();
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
