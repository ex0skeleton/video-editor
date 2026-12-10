import React, { useRef } from 'react';
import {
  Bookmark,
  Copy,
  Diamond,
  Layers,
  Magnet,
  Maximize,
  Redo2,
  Scissors,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Undo2,
  Unlink,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import { formatRulerTick } from '../../core/utils/timecode';
import { TimelineTrack } from './TimelineTrack';

/**
 * Bottom Multi-Track Timeline Dock matching the reference screenshot:
 * - Left tool cluster (Split, Extract Audio, Duplicate, Keyframe, Delete, Marker, Curve, Undo/Redo)
 * - Center `Main scene` indicator
 * - Right Snap toggle (blue magnet), Fit timeline, Zoom out / slider / Zoom in
 * - Time Ruler with draggable cyan playhead + Track lanes
 */
export function TimelineDock() {
  const {
    settings,
    updateSettings,
    tracks,
    clips,
    markers,
    selectedClip,
    selectedClipId,
    currentTime,
    setCurrentTime,
    setIsPlaying,
    timelineZoom,
    setTimelineZoom,
    totalDuration,
    canUndo,
    canRedo,
    undo,
    redo,
    splitClipAtPlayhead,
    extractAudioFromClip,
    duplicateClip,
    removeClip,
    addKeyframeAtPlayhead,
    addMarkerAtPlayhead,
    removeMarker,
    setActiveSection,
  } = useEditorStore();

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const trackHeaderWidth = 74;
  const viewDuration = Math.max(20, totalDuration + 8);
  const timelineWidthPx = Math.max(800, viewDuration * timelineZoom);

  // Ruler tick spacing adapts to zoom level
  const stepSec = timelineZoom >= 110 ? 0.5 : timelineZoom >= 55 ? 1 : 2;
  const ticks: number[] = [];
  for (let t = 0; t <= viewDuration; t += stepSec) {
    ticks.push(Number(t.toFixed(2)));
  }

  const scrubAtClientX = (clientX: number) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const xInside = clientX - rect.left + el.scrollLeft - trackHeaderWidth;
    const t = Math.max(0, xInside / timelineZoom);
    setIsPlaying(false);
    setCurrentTime(t);
  };

  const handleRulerPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    scrubAtClientX(e.clientX);
    const onMove = (ev: PointerEvent) => scrubAtClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const fitTimeline = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const usableW = Math.max(300, el.clientWidth - trackHeaderWidth - 40);
    const dur = Math.max(6, totalDuration + 1);
    setTimelineZoom(Math.max(24, Math.min(180, usableW / dur)));
  };

  return (
    <section className="glass-panel timeline-dock" aria-label="Multi-track timeline">
      {/* Timeline Toolbar */}
      <div className="timeline-toolbar">
        <div className="timeline-tool-group">
          <button
            type="button"
            className="btn-icon"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            disabled={!canUndo}
            onClick={undo}
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="btn-icon"
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            disabled={!canRedo}
            onClick={redo}
          >
            <Redo2 size={14} />
          </button>

          <span style={{ inlineSize: '1px', blockSize: '16px', background: 'var(--border-subtle)', marginInline: '3px' }} />

          <button
            type="button"
            className="btn-icon"
            title="Split / Cut clip at playhead (Ctrl+B)"
            aria-label="Split clip at playhead"
            onClick={() => splitClipAtPlayhead()}
          >
            <Scissors size={14} />
          </button>

          <button
            type="button"
            className="btn-icon"
            title="Extract Audio from selected video clip"
            aria-label="Extract audio from selected clip"
            disabled={!selectedClip || selectedClip.kind !== 'video'}
            onClick={() => selectedClip && extractAudioFromClip(selectedClip.id)}
          >
            <Unlink size={14} />
          </button>

          <button
            type="button"
            className="btn-icon"
            title="Duplicate selected clip"
            aria-label="Duplicate selected clip"
            disabled={!selectedClipId}
            onClick={() => selectedClipId && duplicateClip(selectedClipId)}
          >
            <Copy size={14} />
          </button>

          <button
            type="button"
            className="btn-icon"
            title="Add Opacity/Scale Keyframe at playhead"
            aria-label="Add keyframe at playhead"
            disabled={!selectedClip}
            onClick={() => {
              if (!selectedClip) return;
              addKeyframeAtPlayhead(selectedClip.id, 'opacity', selectedClip.transform.opacity);
              setActiveSection('keyframes');
            }}
          >
            <Diamond size={14} />
          </button>

          <button
            type="button"
            className="btn-icon"
            title="Delete selected clip (Delete)"
            aria-label="Delete selected clip"
            disabled={!selectedClipId}
            onClick={() => selectedClipId && removeClip(selectedClipId)}
          >
            <Trash2 size={14} />
          </button>

          <span style={{ inlineSize: '1px', blockSize: '16px', background: 'var(--border-subtle)', marginInline: '3px' }} />

          <button
            type="button"
            className="btn-icon"
            title="Add Marker at playhead"
            aria-label="Add marker at playhead"
            onClick={() => addMarkerAtPlayhead(`M${markers.length + 1}`)}
          >
            <Bookmark size={14} />
          </button>

          <button
            type="button"
            className={`btn-icon ${settings.showKeyframeCurve ? 'is-active' : ''}`}
            title="Toggle Keyframe Curve badges"
            aria-label="Toggle keyframe curve badges"
            onClick={() => updateSettings({ showKeyframeCurve: !settings.showKeyframeCurve })}
          >
            <TrendingUp size={14} />
          </button>
        </div>

        {/* Center Scene Pill */}
        <div className="scene-pill hide-on-xs">
          <span>Main scene</span>
          <Layers size={13} color="#94a3b8" />
        </div>

        {/* Right: Snap Magnet + Fit + Zoom */}
        <div className="timeline-tool-group">
          <button
            type="button"
            className={`btn-icon ${settings.snapEnabled ? 'is-active' : ''}`}
            title="Magnetic Snap"
            aria-label="Toggle magnetic snap"
            onClick={() => updateSettings({ snapEnabled: !settings.snapEnabled })}
          >
            <Magnet size={14} />
          </button>

          <button
            type="button"
            className="btn-icon"
            title="Fit timeline to screen"
            aria-label="Fit timeline to screen"
            onClick={fitTimeline}
          >
            <Maximize size={14} />
          </button>

          <button
            type="button"
            className="btn-icon"
            aria-label="Zoom out timeline"
            onClick={() => setTimelineZoom(Math.max(20, timelineZoom - 15))}
          >
            <ZoomOut size={14} />
          </button>

          <input
            type="range"
            aria-label="Timeline zoom"
            min="20"
            max="220"
            step="5"
            value={timelineZoom}
            onChange={(e) => setTimelineZoom(Number(e.target.value))}
            style={{ inlineSize: '78px', cursor: 'pointer' }}
          />

          <button
            type="button"
            className="btn-icon"
            aria-label="Zoom in timeline"
            onClick={() => setTimelineZoom(Math.min(220, timelineZoom + 15))}
          >
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      {/* Scrollable Ruler + Multi-Track Area */}
      <div
        ref={scrollContainerRef}
        style={{
          flex: '1 1 auto',
          overflow: 'auto',
          position: 'relative',
          overscrollBehavior: 'contain',
        }}
      >
        <div style={{ inlineSize: `${trackHeaderWidth + timelineWidthPx}px`, minInlineSize: '100%', position: 'relative' }}>
          {/* Ruler Row */}
          <div
            style={{
              display: 'flex',
              position: 'sticky',
              top: 0,
              zIndex: 15,
              blockSize: '26px',
              background: 'rgba(13, 17, 25, 0.94)',
              borderBlockEnd: '1px solid var(--border-subtle)',
            }}
          >
            <div
              style={{
                inlineSize: `${trackHeaderWidth}px`,
                flexShrink: 0,
                borderInlineEnd: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                fontSize: '10px',
                position: 'sticky',
                left: 0,
                background: 'rgba(13, 17, 25, 0.98)',
                zIndex: 16,
              }}
            >
              <SlidersHorizontal size={11} style={{ marginRight: '4px' }} />
              Tracks
            </div>

            <div
              onPointerDown={handleRulerPointerDown}
              style={{
                position: 'relative',
                flex: 1,
                cursor: 'ew-resize',
                userSelect: 'none',
              }}
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{
                    position: 'absolute',
                    left: `${t * timelineZoom}px`,
                    top: 0,
                    bottom: 0,
                    borderLeft: '1px solid rgba(255,255,255,0.12)',
                    paddingLeft: '4px',
                    fontSize: '10px',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  {formatRulerTick(t, settings.fps)}
                </div>
              ))}

              {/* Timeline Markers */}
              {markers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={`${m.label} (${m.time.toFixed(2)}s) — Click to jump, double-click to remove`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrentTime(m.time);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    removeMarker(m.id);
                  }}
                  style={{
                    position: 'absolute',
                    left: `${m.time * timelineZoom - 5}px`,
                    bottom: '2px',
                    inlineSize: '10px',
                    blockSize: '10px',
                    borderRadius: '2px',
                    border: 'none',
                    background: '#fbbf24',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Tracks */}
          <div>
            {tracks.map((track) => (
              <TimelineTrack
                key={track.id}
                track={track}
                clips={clips.filter((c) => c.trackId === track.id)}
                trackHeaderWidth={trackHeaderWidth}
                timelineZoom={timelineZoom}
              />
            ))}
          </div>

          {/* Playhead Needle spanning Ruler + Tracks */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${trackHeaderWidth + currentTime * timelineZoom}px`,
              width: '2px',
              background: '#38bdf8',
              pointerEvents: 'none',
              zIndex: 25,
              boxShadow: '0 0 8px rgba(56, 189, 248, 0.7)',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: '-5px',
                inlineSize: '12px',
                blockSize: '14px',
                background: '#38bdf8',
                clipPath: 'polygon(0 0, 100% 0, 100% 60%, 50% 100%, 0 60%)',
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
