import React from 'react';
import { TimelineClip as ClipModel } from '../../core/types/editor';
import { useEditorStore } from '../../core/state/useEditorStore';

interface TimelineClipProps {
  clip: ClipModel;
  locked: boolean;
  timelineZoom: number;
}

/**
 * Interactive Timeline Clip block:
 * - Drag body to move/rearrange in time
 * - Drag left/right handles to trim in/out points
 * - Displays thumbnail strip / audio waveform peaks / keyframe diamonds / transition badges
 */
export function TimelineClip({ clip, locked, timelineZoom }: TimelineClipProps) {
  const {
    assets,
    selectedClipId,
    setSelectedClipId,
    updateClip,
    snapTime,
    settings,
  } = useEditorStore();

  const isSelected = selectedClipId === clip.id;
  const asset = clip.assetId ? assets[clip.assetId] : undefined;

  const palette =
    clip.kind === 'audio'
      ? { bg: 'var(--track-audio)', border: 'var(--track-audio-border)' }
      : clip.kind === 'text'
        ? { bg: 'var(--track-text)', border: 'var(--track-text-border)' }
        : clip.trackId === 'track_overlay' || clip.kind === 'sticker'
          ? { bg: 'var(--track-overlay)', border: 'var(--track-overlay-border)' }
          : { bg: 'var(--track-video)', border: 'var(--track-video-border)' };

  const leftPx = clip.startTime * timelineZoom;
  const widthPx = Math.max(22, clip.duration * timelineZoom);

  const startDragMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    setSelectedClipId(clip.id);
    if (locked) return;

    const startX = e.clientX;
    const origStart = clip.startTime;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const rawStart = Math.max(0, origStart + dx / timelineZoom);
      const snappedStart = snapTime(rawStart, clip.id);
      updateClip(clip.id, { startTime: snappedStart });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startTrimLeft = (e: React.PointerEvent) => {
    e.stopPropagation();
    setSelectedClipId(clip.id);
    if (locked) return;

    const startX = e.clientX;
    const origStart = clip.startTime;
    const origDur = clip.duration;
    const origOffset = clip.sourceOffset;

    const onMove = (ev: PointerEvent) => {
      const deltaSec = (ev.clientX - startX) / timelineZoom;
      const maxAdvance = origDur - 0.25;
      const clampedDelta = Math.max(-origStart, Math.min(maxAdvance, deltaSec));
      const newStart = snapTime(origStart + clampedDelta, clip.id);
      const actualDelta = newStart - origStart;
      const newDur = Math.max(0.25, origDur - actualDelta);
      const newOffset = Math.max(0, origOffset + actualDelta * clip.speed);
      updateClip(clip.id, { startTime: newStart, duration: newDur, sourceOffset: newOffset });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startTrimRight = (e: React.PointerEvent) => {
    e.stopPropagation();
    setSelectedClipId(clip.id);
    if (locked) return;

    const startX = e.clientX;
    const origDur = clip.duration;

    const onMove = (ev: PointerEvent) => {
      const deltaSec = (ev.clientX - startX) / timelineZoom;
      const rawEnd = clip.startTime + Math.max(0.25, origDur + deltaSec);
      const snappedEnd = snapTime(rawEnd, clip.id);
      updateClip(clip.id, { duration: Math.max(0.25, snappedEnd - clip.startTime) });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const fullWaveform = clip.denoisedActive && clip.denoisedWaveform
    ? clip.denoisedWaveform
    : asset?.waveform;

  const assetDur = Math.max(0.1, asset?.duration || clip.duration);
  const waveform = fullWaveform && fullWaveform.length > 0
    ? (() => {
        const startRatio = Math.max(0, Math.min(1, clip.sourceOffset / assetDur));
        const endRatio = Math.max(startRatio + 0.02, Math.min(1, (clip.sourceOffset + clip.duration * clip.speed) / assetDur));
        const i0 = Math.floor(startRatio * fullWaveform.length);
        const i1 = Math.max(i0 + 1, Math.ceil(endRatio * fullWaveform.length));
        return fullWaveform.slice(i0, i1);
      })()
    : undefined;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${clip.name}, starts at ${clip.startTime.toFixed(1)}s, duration ${clip.duration.toFixed(1)}s`}
      onPointerDown={startDragMove}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setSelectedClipId(clip.id);
        }
      }}
      style={{
        position: 'absolute',
        left: `${leftPx}px`,
        top: '5px',
        bottom: '5px',
        width: `${widthPx}px`,
        borderRadius: '6px',
        background: palette.bg,
        border: isSelected ? '1.5px solid #38bdf8' : `1px solid ${palette.border}`,
        boxShadow: isSelected ? '0 0 0 1px rgba(56, 189, 248, 0.35)' : 'none',
        overflow: 'hidden',
        cursor: locked ? 'not-allowed' : 'grab',
        userSelect: 'none',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '2px 7px',
      }}
    >
      {/* Left Trim Handle */}
      <div
        onPointerDown={startTrimLeft}
        title="Drag to trim start"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: '6px',
          cursor: 'ew-resize',
          background: isSelected ? 'rgba(56, 189, 248, 0.55)' : 'transparent',
          zIndex: 3,
        }}
      />

      {/* Right Trim Handle */}
      <div
        onPointerDown={startTrimRight}
        title="Drag to trim end"
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          bottom: 0,
          width: '6px',
          cursor: 'ew-resize',
          background: isSelected ? 'rgba(56, 189, 248, 0.55)' : 'transparent',
          zIndex: 3,
        }}
      />

      {/* Clip Header & Badges */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px', zIndex: 2 }}>
        <span
          style={{
            fontSize: '11px',
            fontWeight: 600,
            color: '#f8fafc',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            textShadow: '0 1px 2px rgba(0,0,0,0.7)',
          }}
        >
          {clip.name}
        </span>

        {clip.transitionIn.type !== 'none' && (
          <span
            style={{
              fontSize: '9px',
              padding: '1px 4px',
              borderRadius: '4px',
              background: 'rgba(15, 23, 42, 0.78)',
              color: '#7dd3fc',
              flexShrink: 0,
            }}
          >
            {clip.transitionIn.type}
          </span>
        )}
      </div>

      {/* Inline Waveform Bars for audio/video */}
      {waveform && waveform.length > 0 && !clip.audioMuted && (
        <div
          aria-hidden="true"
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: '1px',
            blockSize: '14px',
            opacity: 0.75,
            overflow: 'hidden',
          }}
        >
          {waveform.slice(0, Math.max(8, Math.floor(widthPx / 3))).map((pk, idx) => (
            <span
              key={idx}
              style={{
                flex: '1 1 2px',
                blockSize: `${Math.max(15, pk * 100)}%`,
                background: clip.denoisedActive ? '#34d399' : '#cbd5e1',
                borderRadius: '1px',
              }}
            />
          ))}
        </div>
      )}

      {/* Keyframe Diamond Markers */}
      {clip.keyframes.length > 0 && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 4,
          }}
        >
          {clip.keyframes.map((kf) => (
            <span
              key={kf.id}
              title={`Keyframe: ${kf.property} = ${kf.value}`}
              style={{
                position: 'absolute',
                left: `${Math.max(4, Math.min(widthPx - 8, kf.time * timelineZoom))}px`,
                bottom: '3px',
                inlineSize: '7px',
                blockSize: '7px',
                background: settings.showKeyframeCurve ? '#fbbf24' : '#38bdf8',
                transform: 'rotate(45deg)',
                border: '1px solid #090d16',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
