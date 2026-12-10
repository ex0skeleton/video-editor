import React, { useState } from 'react';
import { Diamond, Plus, Trash2 } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import { EasingType, KeyframeProperty } from '../../core/types/editor';
import { generateId } from '../../core/utils/timecode';

const PROPS: { id: KeyframeProperty; label: string; min: number; max: number; step: number }[] = [
  { id: 'scale', label: 'Scale', min: 0.1, max: 3, step: 0.05 },
  { id: 'x', label: 'Position X (%)', min: -100, max: 100, step: 1 },
  { id: 'y', label: 'Position Y (%)', min: -100, max: 100, step: 1 },
  { id: 'rotation', label: 'Rotation (°)', min: -180, max: 180, step: 1 },
  { id: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.05 },
  { id: 'blur', label: 'Gaussian Blur', min: 0, max: 40, step: 0.5 },
  { id: 'volume', label: 'Volume', min: 0, max: 2, step: 0.05 },
];

const EASINGS: EasingType[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'bounce'];

export default function KeyframesPanel() {
  const {
    selectedClip,
    currentTime,
    addKeyframeAtPlayhead,
    removeKeyframe,
    updateClip,
  } = useEditorStore();

  const [prop, setProp] = useState<KeyframeProperty>('scale');
  const [easing, setEasing] = useState<EasingType>('easeInOut');

  if (!selectedClip) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
        <div className="drawer-header">
          <h2 className="drawer-title">Keyframes</h2>
          <Diamond size={15} color="#38bdf8" />
        </div>
        <div className="drawer-body" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
          Select a clip on the timeline to animate position, scale, rotation, opacity, Gaussian blur, or volume over time.
        </div>
      </div>
    );
  }

  const currentVal =
    prop === 'x'
      ? selectedClip.transform.x
      : prop === 'y'
        ? selectedClip.transform.y
        : prop === 'scale'
          ? selectedClip.transform.scale
          : prop === 'rotation'
            ? selectedClip.transform.rotation
            : prop === 'opacity'
              ? selectedClip.transform.opacity
              : prop === 'blur'
                ? selectedClip.effects.gaussianBlur
                : selectedClip.volume;

  const applyMotionPreset = (preset: 'kenBurns' | 'fadeInOut' | 'blurReveal' | 'bouncePop') => {
    const d = selectedClip.duration;
    let next = [...selectedClip.keyframes];
    if (preset === 'kenBurns') {
      next = next.filter((k) => k.property !== 'scale');
      next.push(
        { id: generateId('kf'), time: 0, property: 'scale', value: 1.0, easing: 'easeInOut' },
        { id: generateId('kf'), time: d, property: 'scale', value: 1.18, easing: 'easeInOut' }
      );
    } else if (preset === 'fadeInOut') {
      next = next.filter((k) => k.property !== 'opacity');
      next.push(
        { id: generateId('kf'), time: 0, property: 'opacity', value: 0, easing: 'easeOut' },
        { id: generateId('kf'), time: Math.min(0.6, d * 0.3), property: 'opacity', value: 1, easing: 'easeOut' },
        { id: generateId('kf'), time: Math.max(0, d - Math.min(0.6, d * 0.3)), property: 'opacity', value: 1, easing: 'easeIn' },
        { id: generateId('kf'), time: d, property: 'opacity', value: 0, easing: 'easeIn' }
      );
    } else if (preset === 'blurReveal') {
      next = next.filter((k) => k.property !== 'blur');
      next.push(
        { id: generateId('kf'), time: 0, property: 'blur', value: 22, easing: 'easeOut' },
        { id: generateId('kf'), time: Math.min(1.0, d * 0.5), property: 'blur', value: 0, easing: 'easeOut' }
      );
    } else {
      next = next.filter((k) => k.property !== 'scale');
      next.push(
        { id: generateId('kf'), time: 0, property: 'scale', value: 0.4, easing: 'bounce' },
        { id: generateId('kf'), time: Math.min(0.8, d * 0.5), property: 'scale', value: 1, easing: 'bounce' }
      );
    }
    updateClip(selectedClip.id, { keyframes: next }, true);
  };

  const sortedKfs = [...selectedClip.keyframes].sort((a, b) => a.time - b.time);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
      <div className="drawer-header">
        <h2 className="drawer-title">Keyframes</h2>
        <Diamond size={15} color="#38bdf8" />
      </div>

      <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '11.5px' }}>
            <label>
              <span style={{ color: 'var(--text-muted)' }}>Property</span>
              <select className="fc-select" value={prop} onChange={(e) => setProp(e.target.value as KeyframeProperty)}>
                {PROPS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
            <label>
              <span style={{ color: 'var(--text-muted)' }}>Easing</span>
              <select className="fc-select" value={easing} onChange={(e) => setEasing(e.target.value as EasingType)}>
                {EASINGS.map((es) => (
                  <option key={es} value={es}>{es}</option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => addKeyframeAtPlayhead(selectedClip.id, prop, currentVal, easing)}
          >
            <Plus size={13} />
            Add Keyframe at {(Math.max(0, currentTime - selectedClip.startTime)).toFixed(2)}s
          </button>
        </div>

        {/* One-Click Motion Presets */}
        <div className="glass-card" style={{ padding: '10px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
            One-Click Keyframe Animations
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px' }}>
            <button type="button" className="btn" style={{ fontSize: '11px', padding: '5px' }} onClick={() => applyMotionPreset('kenBurns')}>Ken Burns Zoom</button>
            <button type="button" className="btn" style={{ fontSize: '11px', padding: '5px' }} onClick={() => applyMotionPreset('fadeInOut')}>Fade In & Out</button>
            <button type="button" className="btn" style={{ fontSize: '11px', padding: '5px' }} onClick={() => applyMotionPreset('blurReveal')}>Blur Reveal</button>
            <button type="button" className="btn" style={{ fontSize: '11px', padding: '5px' }} onClick={() => applyMotionPreset('bouncePop')}>Bounce Pop</button>
          </div>
        </div>

        {/* Keyframe List */}
        {sortedKfs.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            {sortedKfs.map((kf) => (
              <div
                key={kf.id}
                className="glass-card"
                style={{
                  padding: '6px 8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px',
                  fontSize: '11px',
                }}
              >
                <div>
                  <span style={{ fontWeight: 600, color: '#38bdf8' }}>{kf.property}</span>
                  <span style={{ color: 'var(--text-muted)', marginLeft: '6px' }}>
                    @{kf.time.toFixed(2)}s → {kf.value.toFixed(2)} ({kf.easing})
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  style={{ inlineSize: '22px', blockSize: '22px' }}
                  aria-label="Remove keyframe"
                  onClick={() => removeKeyframe(selectedClip.id, kf.id)}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            No keyframes yet on "{selectedClip.name}".
          </div>
        )}
      </div>
    </div>
  );
}
