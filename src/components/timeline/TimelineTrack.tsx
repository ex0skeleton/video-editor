import React from 'react';
import { Eye, EyeOff, Film, Lock, Music, Sparkles, Type, Unlock, Volume2, VolumeX } from 'lucide-react';
import { TimelineClip as ClipModel, Track } from '../../core/types/editor';
import { useEditorStore } from '../../core/state/useEditorStore';
import { TimelineClip } from './TimelineClip';

interface TimelineTrackProps {
  track: Track;
  clips: ClipModel[];
  trackHeaderWidth: number;
  timelineZoom: number;
}

export function TimelineTrack({
  track,
  clips,
  trackHeaderWidth,
  timelineZoom,
}: TimelineTrackProps) {
  const { toggleTrackFlag, setSelectedClipId } = useEditorStore();

  const TrackIcon =
    track.kind === 'audio'
      ? Music
      : track.kind === 'text'
        ? Type
        : track.kind === 'overlay'
          ? Sparkles
          : Film;

  return (
    <div
      style={{
        display: 'flex',
        minBlockSize: '46px',
        borderBlockEnd: '1px solid rgba(255,255,255,0.055)',
        background: track.locked ? 'rgba(255,255,255,0.015)' : 'transparent',
      }}
    >
      {/* Sticky Left Track Controls (Mute / Hide / Lock matching screenshot) */}
      <div
        style={{
          inlineSize: `${trackHeaderWidth}px`,
          flexShrink: 0,
          position: 'sticky',
          left: 0,
          zIndex: 12,
          background: 'rgba(13, 17, 25, 0.96)',
          borderInlineEnd: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: '2px',
          padding: '4px 5px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10px', color: 'var(--text-secondary)', fontWeight: 600 }}>
          <TrackIcon size={11} color="#94a3b8" />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {track.name}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
          <button
            type="button"
            className="btn-icon"
            style={{ inlineSize: '20px', blockSize: '20px', color: track.muted ? '#f87171' : 'var(--text-muted)' }}
            title={track.muted ? 'Unmute track' : 'Mute track'}
            aria-label={`${track.muted ? 'Unmute' : 'Mute'} ${track.name}`}
            onClick={() => toggleTrackFlag(track.id, 'muted')}
          >
            {track.muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
          </button>

          {track.kind !== 'audio' && (
            <button
              type="button"
              className="btn-icon"
              style={{ inlineSize: '20px', blockSize: '20px', color: track.hidden ? '#fbbf24' : 'var(--text-muted)' }}
              title={track.hidden ? 'Show track' : 'Hide track'}
              aria-label={`${track.hidden ? 'Show' : 'Hide'} ${track.name}`}
              onClick={() => toggleTrackFlag(track.id, 'hidden')}
            >
              {track.hidden ? <EyeOff size={11} /> : <Eye size={11} />}
            </button>
          )}

          <button
            type="button"
            className="btn-icon"
            style={{ inlineSize: '20px', blockSize: '20px', color: track.locked ? '#38bdf8' : 'var(--text-muted)' }}
            title={track.locked ? 'Unlock track' : 'Lock track'}
            aria-label={`${track.locked ? 'Unlock' : 'Lock'} ${track.name}`}
            onClick={() => toggleTrackFlag(track.id, 'locked')}
          >
            {track.locked ? <Lock size={11} /> : <Unlock size={11} />}
          </button>
        </div>
      </div>

      {/* Lane Drop/Clip Canvas */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) setSelectedClipId(null);
        }}
        style={{
          position: 'relative',
          flex: 1,
          minBlockSize: '46px',
          opacity: track.hidden ? 0.45 : 1,
        }}
      >
        {clips.map((clip) => (
          <TimelineClip
            key={clip.id}
            clip={clip}
            locked={track.locked}
            timelineZoom={timelineZoom}
          />
        ))}
      </div>
    </div>
  );
}
