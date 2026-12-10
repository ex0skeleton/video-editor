import React from 'react';
import { Diamond, RotateCcw, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import { KeyframeProperty } from '../../core/types/editor';

/**
 * Contextual Inspector Panel: appears when a clip is selected on the timeline,
 * offering quick Premiere/CapCut-style controls for Transform, Speed, Blur, Color, and Keyframing.
 */
export function InspectorPanel() {
  const {
    selectedClip,
    setSelectedClipId,
    updateClip,
    removeClip,
    addKeyframeAtPlayhead,
    currentTime,
  } = useEditorStore();

  if (!selectedClip) return null;

  const localTime = Math.max(0, currentTime - selectedClip.startTime);

  const patchTransform = (patch: Partial<typeof selectedClip.transform>) => {
    updateClip(selectedClip.id, {
      transform: { ...selectedClip.transform, ...patch },
    });
  };

  const patchEffects = (patch: Partial<typeof selectedClip.effects>) => {
    updateClip(selectedClip.id, {
      effects: { ...selectedClip.effects, ...patch },
    });
  };

  const keyframeBtn = (prop: KeyframeProperty, value: number) => {
    const hasNear = selectedClip.keyframes.some(
      (k) => k.property === prop && Math.abs(k.time - localTime) < 0.08
    );
    return (
      <button
        type="button"
        className={`btn-icon ${hasNear ? 'is-active' : ''}`}
        style={{ inlineSize: '22px', blockSize: '22px' }}
        title={`Add ${prop} keyframe at playhead`}
        aria-label={`Keyframe ${prop}`}
        onClick={() => addKeyframeAtPlayhead(selectedClip.id, prop, value)}
      >
        <Diamond size={11} />
      </button>
    );
  };

  return (
    <aside className="glass-panel inspector-panel" aria-label="Selected clip inspector">
      <div className="drawer-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
          <SlidersHorizontal size={14} color="#38bdf8" />
          <h2 className="drawer-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selectedClip.name}
          </h2>
        </div>
        <button
          type="button"
          className="btn-icon"
          style={{ inlineSize: '24px', blockSize: '24px' }}
          aria-label="Close inspector"
          onClick={() => setSelectedClipId(null)}
        >
          <X size={14} />
        </button>
      </div>

      <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Timing & Speed */}
        <div className="glass-card" style={{ padding: '10px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
            Timing & Playback
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '11.5px' }}>
            <label>
              <span style={{ color: 'var(--text-muted)' }}>Start (s)</span>
              <input
                type="number"
                step="0.1"
                min="0"
                className="fc-input"
                value={Number(selectedClip.startTime.toFixed(2))}
                onChange={(e) =>
                  updateClip(selectedClip.id, { startTime: Math.max(0, Number(e.target.value) || 0) })
                }
              />
            </label>
            <label>
              <span style={{ color: 'var(--text-muted)' }}>Duration (s)</span>
              <input
                type="number"
                step="0.1"
                min="0.2"
                className="fc-input"
                value={Number(selectedClip.duration.toFixed(2))}
                onChange={(e) =>
                  updateClip(selectedClip.id, { duration: Math.max(0.2, Number(e.target.value) || 0.2) })
                }
              />
            </label>
          </div>

          <label style={{ display: 'block', marginTop: '8px', fontSize: '11.5px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
              <span>Speed</span>
              <span>{selectedClip.speed.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min="0.25"
              max="3"
              step="0.05"
              className="fc-range"
              value={selectedClip.speed}
              onChange={(e) => updateClip(selectedClip.id, { speed: Number(e.target.value) })}
            />
          </label>
        </div>

        {/* Visual Transform (Video, Image, Overlay, Text, Sticker) */}
        {selectedClip.kind !== 'audio' && (
          <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Transform & Keyframes
              </span>
              <button
                type="button"
                className="btn-icon"
                style={{ inlineSize: '22px', blockSize: '22px' }}
                title="Reset transform"
                onClick={() =>
                  patchTransform({ x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, cornerRadius: 0 })
                }
              >
                <RotateCcw size={12} />
              </button>
            </div>

            <label style={{ fontSize: '11.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>Position X: {selectedClip.transform.x}%</span>
                {keyframeBtn('x', selectedClip.transform.x)}
              </div>
              <input
                type="range"
                min="-100"
                max="100"
                step="1"
                className="fc-range"
                value={selectedClip.transform.x}
                onChange={(e) => patchTransform({ x: Number(e.target.value) })}
              />
            </label>

            <label style={{ fontSize: '11.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>Position Y: {selectedClip.transform.y}%</span>
                {keyframeBtn('y', selectedClip.transform.y)}
              </div>
              <input
                type="range"
                min="-100"
                max="100"
                step="1"
                className="fc-range"
                value={selectedClip.transform.y}
                onChange={(e) => patchTransform({ y: Number(e.target.value) })}
              />
            </label>

            <label style={{ fontSize: '11.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>Scale: {Math.round(selectedClip.transform.scale * 100)}%</span>
                {keyframeBtn('scale', selectedClip.transform.scale)}
              </div>
              <input
                type="range"
                min="0.1"
                max="3"
                step="0.02"
                className="fc-range"
                value={selectedClip.transform.scale}
                onChange={(e) => patchTransform({ scale: Number(e.target.value) })}
              />
            </label>

            <label style={{ fontSize: '11.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>Rotation: {selectedClip.transform.rotation}°</span>
                {keyframeBtn('rotation', selectedClip.transform.rotation)}
              </div>
              <input
                type="range"
                min="-180"
                max="180"
                step="1"
                className="fc-range"
                value={selectedClip.transform.rotation}
                onChange={(e) => patchTransform({ rotation: Number(e.target.value) })}
              />
            </label>

            <label style={{ fontSize: '11.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>Opacity: {Math.round(selectedClip.transform.opacity * 100)}%</span>
                {keyframeBtn('opacity', selectedClip.transform.opacity)}
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                className="fc-range"
                value={selectedClip.transform.opacity}
                onChange={(e) => patchTransform({ opacity: Number(e.target.value) })}
              />
            </label>

            <label style={{ fontSize: '11.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>Gaussian Blur: {selectedClip.effects.gaussianBlur}px</span>
                {keyframeBtn('blur', selectedClip.effects.gaussianBlur)}
              </div>
              <input
                type="range"
                min="0"
                max="40"
                step="0.5"
                className="fc-range"
                value={selectedClip.effects.gaussianBlur}
                onChange={(e) => patchEffects({ gaussianBlur: Number(e.target.value) })}
              />
            </label>
          </div>
        )}

        {/* Quick Text Edit */}
        {selectedClip.kind === 'text' && selectedClip.text && (
          <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Text Content
            </div>
            <textarea
              rows={2}
              className="fc-textarea"
              value={selectedClip.text.content}
              onChange={(e) =>
                updateClip(selectedClip.id, {
                  text: { ...selectedClip.text!, content: e.target.value },
                  name: e.target.value.slice(0, 20) || 'Text',
                })
              }
            />
          </div>
        )}

        {/* Audio Volume */}
        {(selectedClip.kind === 'audio' || selectedClip.kind === 'video') && (
          <div className="glass-card" style={{ padding: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px' }}>
              <span style={{ color: 'var(--text-muted)' }}>
                Volume: {Math.round(selectedClip.volume * 100)}%
              </span>
              {keyframeBtn('volume', selectedClip.volume)}
            </div>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              className="fc-range"
              value={selectedClip.volume}
              onChange={(e) => updateClip(selectedClip.id, { volume: Number(e.target.value) })}
            />
          </div>
        )}

        <button
          type="button"
          className="btn btn-danger"
          onClick={() => removeClip(selectedClip.id)}
        >
          <Trash2 size={13} />
          Delete Clip
        </button>
      </div>
    </aside>
  );
}
