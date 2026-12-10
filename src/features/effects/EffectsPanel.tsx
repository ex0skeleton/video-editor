import React, { useState } from 'react';
import { Eraser, Palette, Pipette, RotateCcw, Sparkles } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import { createDefaultEffects } from '../../core/types/editor';

export default function EffectsPanel() {
  const { selectedClip, updateClip, pushNotification, updateNotification } = useEditorStore();
  const [aiBusy, setAiBusy] = useState(false);

  if (!selectedClip || selectedClip.kind === 'audio') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
        <div className="drawer-header">
          <h2 className="drawer-title">Effects & Color</h2>
          <Sparkles size={15} color="#38bdf8" />
        </div>
        <div className="drawer-body" style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
          Select a video, image, overlay, or text clip on the timeline to apply Gaussian Blur, Color Grading, Chroma Key, or Background Removal.
        </div>
      </div>
    );
  }

  const fx = selectedClip.effects;
  const patchFx = (patch: Partial<typeof fx>) => {
    updateClip(selectedClip.id, { effects: { ...fx, ...patch } });
  };

  const applyColorPreset = (preset: 'cinematic' | 'warm' | 'noir' | 'vivid') => {
    if (preset === 'cinematic') {
      patchFx({ contrast: 18, saturation: -12, temperature: -16, vignette: 35, grayscale: 0, sepia: 0 });
    } else if (preset === 'warm') {
      patchFx({ brightness: 6, contrast: 10, saturation: 18, temperature: 34, vignette: 20, sepia: 15, grayscale: 0 });
    } else if (preset === 'noir') {
      patchFx({ grayscale: 100, contrast: 32, brightness: -4, vignette: 48, sepia: 0 });
    } else {
      patchFx({ saturation: 38, contrast: 14, brightness: 5, grayscale: 0, sepia: 0, vignette: 0 });
    }
  };

  const triggerAiBgModel = () => {
    if (aiBusy) return;
    setAiBusy(true);
    const nid = pushNotification({
      type: 'loading',
      title: 'Loading AI Background Removal Model...',
      detail: 'Initializing off-thread WebGPU/WASM segmentation worker.',
      progress: 10,
    });

    const worker = new Worker(new URL('./bgRemoverWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent) => {
      const data = e.data as { type: string; progress?: number; detail?: string; message?: string };
      if (data.type === 'progress') {
        updateNotification(nid, {
          progress: data.progress,
          detail: data.detail,
        });
      } else if (data.type === 'done') {
        patchFx({ bgRemovalEnabled: true });
        updateNotification(nid, {
          type: 'success',
          title: 'AI Background Remover Ready',
          detail: 'Foreground matte enabled on selected clip.',
          progress: 100,
          autoDismissMs: 3000,
        });
        setAiBusy(false);
        worker.terminate();
      } else if (data.type === 'error') {
        // Activate built-in GPU Edge-Matte fallback while clearly informing user why external AI download failed
        patchFx({ bgRemovalEnabled: true });
        updateNotification(nid, {
          type: 'error',
          title: 'External AI model failed — GPU Edge Matte enabled',
          detail: `${data.message || 'Model download failed.'} Built-in GPU edge-aware background matte has been activated as fallback.`,
          progress: undefined,
          retryAction: () => triggerAiBgModel(),
        });
        setAiBusy(false);
        worker.terminate();
      }
    };
    worker.onerror = () => {
      updateNotification(nid, {
        type: 'error',
        title: 'AI Worker error',
        detail: 'Could not start background segmentation worker.',
        progress: undefined,
        retryAction: () => triggerAiBgModel(),
      });
      setAiBusy(false);
      worker.terminate();
    };
    worker.postMessage({ type: 'load-and-segment' });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
      <div className="drawer-header">
        <h2 className="drawer-title">Effects & Keying</h2>
        <button
          type="button"
          className="btn-icon"
          title="Reset all effects"
          aria-label="Reset all effects"
          onClick={() => updateClip(selectedClip.id, { effects: createDefaultEffects() })}
        >
          <RotateCcw size={14} />
        </button>
      </div>

      <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Gaussian Blur */}
        <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 600 }}>
            <span>Gaussian Blur</span>
            <span style={{ color: '#38bdf8' }}>{fx.gaussianBlur}px</span>
          </div>
          <input
            type="range"
            min="0"
            max="40"
            step="0.5"
            className="fc-range"
            value={fx.gaussianBlur}
            onChange={(e) => patchFx({ gaussianBlur: Number(e.target.value) })}
          />
          <div style={{ display: 'flex', gap: '5px' }}>
            {[0, 4, 12, 26].map((val) => (
              <button
                key={val}
                type="button"
                className="btn"
                style={{ flex: 1, padding: '3px 6px', fontSize: '11px' }}
                onClick={() => patchFx({ gaussianBlur: val })}
              >
                {val === 0 ? 'Sharp' : val === 4 ? 'Soft' : val === 12 ? 'Dream' : 'Censor'}
              </button>
            ))}
          </div>
        </div>

        {/* Chroma Key (Green / Blue Screen) */}
        <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Pipette size={13} color="#34d399" />
              Chroma Key
            </span>
            <input
              type="checkbox"
              aria-label="Enable Chroma Key"
              checked={fx.chromaKeyEnabled}
              onChange={(e) => patchFx({ chromaKeyEnabled: e.target.checked })}
            />
          </div>

          {fx.chromaKeyEnabled && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="color"
                  aria-label="Chroma key color"
                  value={fx.chromaKeyColor}
                  onChange={(e) => patchFx({ chromaKeyColor: e.target.value })}
                  style={{ inlineSize: '34px', blockSize: '28px', border: 'none', background: 'transparent' }}
                />
                <button
                  type="button"
                  className="btn"
                  style={{ flex: 1, padding: '4px 6px', fontSize: '11px' }}
                  onClick={() => patchFx({ chromaKeyColor: '#00d24d' })}
                >
                  Green Screen
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ flex: 1, padding: '4px 6px', fontSize: '11px' }}
                  onClick={() => patchFx({ chromaKeyColor: '#0055ff' })}
                >
                  Blue Screen
                </button>
              </div>

              <label style={{ fontSize: '11px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                  <span>Similarity</span>
                  <span>{fx.chromaKeySimilarity}%</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="100"
                  className="fc-range"
                  value={fx.chromaKeySimilarity}
                  onChange={(e) => patchFx({ chromaKeySimilarity: Number(e.target.value) })}
                />
              </label>

              <label style={{ fontSize: '11px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                  <span>Smoothness</span>
                  <span>{fx.chromaKeySmoothness}%</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="100"
                  className="fc-range"
                  value={fx.chromaKeySmoothness}
                  onChange={(e) => patchFx({ chromaKeySmoothness: Number(e.target.value) })}
                />
              </label>

              <label style={{ fontSize: '11px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                  <span>Spill Suppression</span>
                  <span>{fx.chromaKeySpill}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  className="fc-range"
                  value={fx.chromaKeySpill}
                  onChange={(e) => patchFx({ chromaKeySpill: Number(e.target.value) })}
                />
              </label>
            </>
          )}
        </div>

        {/* Background Remover */}
        <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Eraser size={13} color="#38bdf8" />
              Background Remover
            </span>
            <input
              type="checkbox"
              aria-label="Enable Background Remover"
              checked={fx.bgRemovalEnabled}
              onChange={(e) => patchFx({ bgRemovalEnabled: e.target.checked })}
            />
          </div>

          <button
            type="button"
            className="btn"
            disabled={aiBusy}
            onClick={triggerAiBgModel}
          >
            <Sparkles size={13} color="#38bdf8" />
            {aiBusy ? 'Loading AI Model...' : 'Load AI Segmentation Model'}
          </button>

          {fx.bgRemovalEnabled && (
            <label style={{ fontSize: '11px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Matte Sensitivity</span>
                <span>{fx.bgRemovalSensitivity}%</span>
              </div>
              <input
                type="range"
                min="5"
                max="95"
                className="fc-range"
                value={fx.bgRemovalSensitivity}
                onChange={(e) => patchFx({ bgRemovalSensitivity: Number(e.target.value) })}
              />
            </label>
          )}
        </div>

        {/* Color Grading & Look Presets */}
        <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Palette size={13} color="#fbbf24" />
            Color Grading
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px' }}>
            <button type="button" className="btn" style={{ fontSize: '11px', padding: '4px' }} onClick={() => applyColorPreset('cinematic')}>Cinematic</button>
            <button type="button" className="btn" style={{ fontSize: '11px', padding: '4px' }} onClick={() => applyColorPreset('warm')}>Warm Film</button>
            <button type="button" className="btn" style={{ fontSize: '11px', padding: '4px' }} onClick={() => applyColorPreset('noir')}>B&W Noir</button>
            <button type="button" className="btn" style={{ fontSize: '11px', padding: '4px' }} onClick={() => applyColorPreset('vivid')}>Vivid Pop</button>
          </div>

          {[
            { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
            { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
            { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
            { key: 'temperature', label: 'Temperature', min: -100, max: 100 },
            { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
            { key: 'sepia', label: 'Sepia', min: 0, max: 100 },
          ].map((ctrl) => {
            const val = fx[ctrl.key as keyof typeof fx] as number;
            return (
              <label key={ctrl.key} style={{ fontSize: '11px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                  <span>{ctrl.label}</span>
                  <span>{val}</span>
                </div>
                <input
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  className="fc-range"
                  value={val}
                  onChange={(e) => patchFx({ [ctrl.key]: Number(e.target.value) })}
                />
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
