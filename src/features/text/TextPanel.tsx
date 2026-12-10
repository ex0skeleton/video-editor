import React, { useState } from 'react';
import { Plus, Type } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import {
  TextAnimationType,
  TextConfig,
  createDefaultEffects,
  createDefaultTransform,
} from '../../core/types/editor';

const TEXT_ANIMATIONS: { id: TextAnimationType; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'fadeIn', label: 'Fade In' },
  { id: 'fadeOut', label: 'Fade Out' },
  { id: 'fadeInOut', label: 'Fade In & Out' },
  { id: 'bounceIn', label: 'Bounce In' },
  { id: 'bounceOut', label: 'Bounce Out' },
  { id: 'slideUp', label: 'Slide Up' },
  { id: 'slideDown', label: 'Slide Down' },
  { id: 'slideLeft', label: 'Slide Left' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'zoomPop', label: 'Zoom Pop' },
  { id: 'glitchFlicker', label: 'Glitch Flicker' },
];

const TEXT_PRESETS: { label: string; config: TextConfig; y?: number }[] = [
  {
    label: 'Bold Title',
    config: {
      content: 'FROSTCUT TITLE',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 56,
      fontWeight: 800,
      color: '#ffffff',
      backgroundColor: '#000000',
      backgroundOpacity: 0,
      strokeColor: '#0f172a',
      strokeWidth: 4,
      shadowBlur: 12,
      align: 'center',
      animation: 'zoomPop',
      animationDuration: 0.6,
    },
  },
  {
    label: 'Lower Third Pill',
    y: 28,
    config: {
      content: 'Speaker Name • Creator',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 32,
      fontWeight: 600,
      color: '#f8fafc',
      backgroundColor: '#0ea5e9',
      backgroundOpacity: 0.85,
      strokeColor: '#000000',
      strokeWidth: 0,
      shadowBlur: 6,
      align: 'center',
      animation: 'slideUp',
      animationDuration: 0.5,
    },
  },
  {
    label: 'Bounce Badge',
    config: {
      content: 'NEW DROP ✨',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 44,
      fontWeight: 800,
      color: '#fde047',
      backgroundColor: '#090d16',
      backgroundOpacity: 0.72,
      strokeColor: '#000000',
      strokeWidth: 2,
      shadowBlur: 8,
      align: 'center',
      animation: 'bounceIn',
      animationDuration: 0.7,
    },
  },
  {
    label: 'Typewriter Note',
    config: {
      content: 'Story begins here...',
      fontFamily: 'JetBrains Mono, monospace',
      fontSize: 36,
      fontWeight: 600,
      color: '#7dd3fc',
      backgroundColor: '#020617',
      backgroundOpacity: 0.65,
      strokeColor: '#000000',
      strokeWidth: 0,
      shadowBlur: 4,
      align: 'center',
      animation: 'typewriter',
      animationDuration: 1.2,
    },
  },
];

export default function TextPanel() {
  const { tracks, currentTime, addClip, selectedClip, updateClip } = useEditorStore();
  const [customText, setCustomText] = useState('Add Your Text');

  const isEditingText = selectedClip?.kind === 'text' && selectedClip.text;

  const insertTextPreset = (preset: { label: string; config: TextConfig; y?: number }) => {
    const textTrack = tracks.find((t) => t.kind === 'text') || tracks[0];
    addClip({
      trackId: textTrack.id,
      kind: 'text',
      name: preset.config.content.slice(0, 18) || preset.label,
      startTime: currentTime,
      duration: 4,
      sourceOffset: 0,
      speed: 1,
      volume: 1,
      fadeIn: 0,
      fadeOut: 0,
      transform: { ...createDefaultTransform(), y: preset.y ?? 0 },
      effects: createDefaultEffects(),
      transitionIn: { type: 'none', duration: 0.4 },
      transitionOut: { type: 'none', duration: 0.4 },
      keyframes: [],
      text: { ...preset.config },
    });
  };

  const patchSelectedText = (patch: Partial<TextConfig>) => {
    if (!isEditingText || !selectedClip) return;
    updateClip(selectedClip.id, {
      text: { ...selectedClip.text!, ...patch },
      ...(patch.content ? { name: patch.content.slice(0, 20) } : {}),
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
      <div className="drawer-header">
        <h2 className="drawer-title">Text & Animations</h2>
        <Type size={15} color="#38bdf8" />
      </div>

      <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Quick Custom Text Insert */}
        <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            New Text Layer
            <input
              type="text"
              className="fc-input"
              style={{ marginTop: '4px' }}
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              insertTextPreset({
                label: 'Custom Text',
                config: { ...TEXT_PRESETS[0].config, content: customText || 'Text' },
              })
            }
          >
            <Plus size={14} />
            Add Text at Playhead
          </button>
        </div>

        {/* Presets */}
        <div>
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
            Title & Motion Presets
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            {TEXT_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="btn"
                style={{ flexDirection: 'column', padding: '10px 6px', fontSize: '11.5px' }}
                onClick={() => insertTextPreset(p)}
              >
                <span style={{ fontWeight: 700, color: p.config.color }}>{p.label}</span>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{p.config.animation}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Selected Text Styling & Animation Controls */}
        {isEditingText && selectedClip?.text ? (
          <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#38bdf8' }}>
              Editing Selected Text
            </div>

            <label style={{ fontSize: '11.5px' }}>
              <span style={{ color: 'var(--text-muted)' }}>Animation</span>
              <select
                className="fc-select"
                style={{ marginTop: '3px' }}
                value={selectedClip.text.animation}
                onChange={(e) => patchSelectedText({ animation: e.target.value as TextAnimationType })}
              >
                {TEXT_ANIMATIONS.map((a) => (
                  <option key={a.id} value={a.id}>{a.label}</option>
                ))}
              </select>
            </label>

            <label style={{ fontSize: '11.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Anim Duration</span>
                <span>{selectedClip.text.animationDuration.toFixed(2)}s</span>
              </div>
              <input
                type="range"
                min="0.15"
                max="2.5"
                step="0.05"
                className="fc-range"
                value={selectedClip.text.animationDuration}
                onChange={(e) => patchSelectedText({ animationDuration: Number(e.target.value) })}
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '11.5px' }}>
              <label>
                <span style={{ color: 'var(--text-muted)' }}>Font Size</span>
                <input
                  type="number"
                  min="14"
                  max="180"
                  className="fc-input"
                  value={selectedClip.text.fontSize}
                  onChange={(e) => patchSelectedText({ fontSize: Number(e.target.value) || 36 })}
                />
              </label>
              <label>
                <span style={{ color: 'var(--text-muted)' }}>Text Color</span>
                <input
                  type="color"
                  className="fc-input"
                  style={{ blockSize: '31px', padding: '2px' }}
                  value={selectedClip.text.color}
                  onChange={(e) => patchSelectedText({ color: e.target.value })}
                />
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '11.5px' }}>
              <label>
                <span style={{ color: 'var(--text-muted)' }}>Pill BG</span>
                <input
                  type="color"
                  className="fc-input"
                  style={{ blockSize: '31px', padding: '2px' }}
                  value={selectedClip.text.backgroundColor}
                  onChange={(e) => patchSelectedText({ backgroundColor: e.target.value })}
                />
              </label>
              <label>
                <span style={{ color: 'var(--text-muted)' }}>BG Opacity</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  className="fc-range"
                  value={selectedClip.text.backgroundOpacity}
                  onChange={(e) => patchSelectedText({ backgroundOpacity: Number(e.target.value) })}
                />
              </label>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Select any text clip on the timeline to customize fonts, colors, and animations.
          </div>
        )}
      </div>
    </div>
  );
}
