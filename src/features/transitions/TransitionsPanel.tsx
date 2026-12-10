import React, { useState } from 'react';
import { ChevronsRight } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import { TransitionType } from '../../core/types/editor';

const TRANSITIONS: { id: TransitionType; label: string; desc: string }[] = [
  { id: 'none', label: 'None', desc: 'Hard cut' },
  { id: 'crossDissolve', label: 'Cross Dissolve', desc: 'Smooth opacity fade' },
  { id: 'dipToBlack', label: 'Dip to Black', desc: 'Fade through black' },
  { id: 'dipToWhite', label: 'Dip to White', desc: 'Flash white transition' },
  { id: 'slideLeft', label: 'Slide Left', desc: 'Push from right edge' },
  { id: 'slideRight', label: 'Slide Right', desc: 'Push from left edge' },
  { id: 'wipeLeft', label: 'Wipe Left', desc: 'Horizontal reveal wipe' },
  { id: 'wipeUp', label: 'Wipe Up', desc: 'Vertical reveal wipe' },
  { id: 'zoomIn', label: 'Zoom In', desc: 'Dynamic punch zoom' },
  { id: 'spinBlur', label: 'Motion Blur', desc: 'Zoom + Gaussian blur' },
];

export default function TransitionsPanel() {
  const { selectedClip, clips, updateClip, pushNotification } = useEditorStore();
  const [slot, setSlot] = useState<'in' | 'out'>('in');
  const [duration, setDuration] = useState(0.6);

  const applyTransition = (type: TransitionType) => {
    if (!selectedClip) return;
    if (slot === 'in') {
      updateClip(selectedClip.id, { transitionIn: { type, duration } }, true);
    } else {
      updateClip(selectedClip.id, { transitionOut: { type, duration } }, true);
    }
  };

  const applyToAllVideoClips = (type: TransitionType) => {
    const targets = clips.filter((c) => c.kind === 'video' || c.kind === 'image');
    for (const c of targets) {
      updateClip(c.id, {
        transitionIn: { type, duration },
        transitionOut: { type, duration },
      });
    }
    pushNotification({
      type: 'success',
      title: `Applied "${type}" to ${targets.length} clip(s)`,
      autoDismissMs: 2200,
    });
  };

  const activeType = selectedClip
    ? slot === 'in'
      ? selectedClip.transitionIn.type
      : selectedClip.transitionOut.type
    : 'none';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
      <div className="drawer-header">
        <h2 className="drawer-title">Transitions</h2>
        <ChevronsRight size={15} color="#38bdf8" />
      </div>

      <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            className={`btn ${slot === 'in' ? 'btn-primary' : ''}`}
            style={{ flex: 1 }}
            onClick={() => setSlot('in')}
          >
            Entrance (In)
          </button>
          <button
            type="button"
            className={`btn ${slot === 'out' ? 'btn-primary' : ''}`}
            style={{ flex: 1 }}
            onClick={() => setSlot('out')}
          >
            Exit (Out)
          </button>
        </div>

        <label className="glass-card" style={{ padding: '9px 10px', fontSize: '11.5px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
            <span>Transition Duration</span>
            <span style={{ color: '#38bdf8' }}>{duration.toFixed(2)}s</span>
          </div>
          <input
            type="range"
            min="0.15"
            max="2.5"
            step="0.05"
            className="fc-range"
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          />
        </label>

        {!selectedClip && (
          <div style={{ fontSize: '11.5px', color: 'var(--status-warning)' }}>
            Select any clip on the timeline to apply a transition.
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
          {TRANSITIONS.map((tr) => {
            const isActive = activeType === tr.id;
            return (
              <button
                key={tr.id}
                type="button"
                disabled={!selectedClip}
                className={`btn ${isActive ? 'btn-primary' : ''}`}
                style={{
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  padding: '8px',
                  textAlign: 'left',
                }}
                onClick={() => applyTransition(tr.id)}
              >
                <span style={{ fontWeight: 600, fontSize: '11.5px' }}>{tr.label}</span>
                <span style={{ fontSize: '10px', opacity: 0.75 }}>{tr.desc}</span>
              </button>
            );
          })}
        </div>

        {selectedClip && (
          <button
            type="button"
            className="btn"
            onClick={() => applyToAllVideoClips(activeType)}
          >
            Apply Current Transition to All Video Clips
          </button>
        )}
      </div>
    </div>
  );
}
