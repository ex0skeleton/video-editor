import React from 'react';
import { Layers, Smile } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import { createDefaultEffects, createDefaultTransform } from '../../core/types/editor';

const STICKERS = ['🔥', '✨', '⚡', '🎬', '❤️', '👍', '⭐', '🚀', '💥', '🎯', '🎧', '💡'];

const BLEND_MODES: GlobalCompositeOperation[] = [
  'source-over',
  'screen',
  'multiply',
  'overlay',
  'lighten',
  'darken',
];

export default function OverlaysPanel() {
  const { tracks, currentTime, addClip, selectedClip, updateClip } = useEditorStore();

  const addSticker = (symbol: string) => {
    const overlayTrack = tracks.find((t) => t.kind === 'overlay') || tracks[0];
    addClip({
      trackId: overlayTrack.id,
      kind: 'sticker',
      name: `Sticker ${symbol}`,
      stickerSymbol: symbol,
      startTime: currentTime,
      duration: 3.5,
      sourceOffset: 0,
      speed: 1,
      volume: 1,
      fadeIn: 0,
      fadeOut: 0,
      transform: createDefaultTransform(),
      effects: createDefaultEffects(),
      transitionIn: { type: 'zoomIn', duration: 0.35 },
      transitionOut: { type: 'crossDissolve', duration: 0.35 },
      keyframes: [],
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
      <div className="drawer-header">
        <h2 className="drawer-title">Overlays & Stickers</h2>
        <Smile size={15} color="#c084fc" />
      </div>

      <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div className="glass-card" style={{ padding: '10px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
            Stickers & Badges
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
            {STICKERS.map((sym) => (
              <button
                key={sym}
                type="button"
                className="btn"
                style={{ fontSize: '20px', padding: '8px 4px' }}
                onClick={() => addSticker(sym)}
              >
                {sym}
              </button>
            ))}
          </div>
        </div>

        {selectedClip && selectedClip.kind !== 'audio' && (
          <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#c084fc', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Layers size={13} />
              Overlay Compositing ({selectedClip.name})
            </div>

            <label style={{ fontSize: '11.5px' }}>
              <span style={{ color: 'var(--text-muted)' }}>Blend Mode</span>
              <select
                className="fc-select"
                style={{ marginTop: '3px' }}
                value={selectedClip.transform.blendMode}
                onChange={(e) =>
                  updateClip(selectedClip.id, {
                    transform: {
                      ...selectedClip.transform,
                      blendMode: e.target.value as GlobalCompositeOperation,
                    },
                  })
                }
              >
                {BLEND_MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </label>

            <label style={{ fontSize: '11.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Corner Radius</span>
                <span>{selectedClip.transform.cornerRadius}px</span>
              </div>
              <input
                type="range"
                min="0"
                max="160"
                step="2"
                className="fc-range"
                value={selectedClip.transform.cornerRadius}
                onChange={(e) =>
                  updateClip(selectedClip.id, {
                    transform: { ...selectedClip.transform, cornerRadius: Number(e.target.value) },
                  })
                }
              />
            </label>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              <button
                type="button"
                className="btn"
                style={{ fontSize: '11px', flex: 1 }}
                onClick={() =>
                  updateClip(selectedClip.id, {
                    transform: { ...selectedClip.transform, x: 26, y: -22, scale: 0.36, cornerRadius: 24 },
                  })
                }
              >
                Top-Right PIP
              </button>
              <button
                type="button"
                className="btn"
                style={{ fontSize: '11px', flex: 1 }}
                onClick={() =>
                  updateClip(selectedClip.id, {
                    transform: { ...selectedClip.transform, x: -26, y: 22, scale: 0.36, cornerRadius: 24 },
                  })
                }
              >
                Bottom-Left PIP
              </button>
              <button
                type="button"
                className="btn"
                style={{ fontSize: '11px', flex: '1 1 100%' }}
                onClick={() =>
                  updateClip(selectedClip.id, {
                    transform: { ...selectedClip.transform, x: 0, y: 0, scale: 1, cornerRadius: 0 },
                  })
                }
              >
                Full Frame Reset
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
