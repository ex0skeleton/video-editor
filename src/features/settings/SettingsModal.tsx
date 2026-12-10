import React from 'react';
import { Cpu, Gauge, Keyboard } from 'lucide-react';
import { ModalDialog } from '../../components/common/ModalDialog';
import { useEditorStore } from '../../core/state/useEditorStore';
import { AspectRatioPreset, PreviewQualityMode } from '../../core/types/editor';

export default function SettingsModal() {
  const {
    settingsModalOpen,
    setSettingsModalOpen,
    settings,
    updateSettings,
    hardware,
  } = useEditorStore();

  return (
    <ModalDialog
      open={settingsModalOpen}
      onClose={() => setSettingsModalOpen(false)}
      title="Performance, GPU & Project Settings"
      subtitle="Tune hardware acceleration & low-stress proxy playback for any laptop"
      width="580px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Hardware Profiler Readout */}
        {hardware && (
          <div className="glass-card" style={{ padding: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontWeight: 600, fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Cpu size={14} color="#38bdf8" />
                Detected Hardware Capabilities
              </span>
              <span
                style={{
                  fontSize: '11px',
                  padding: '2px 8px',
                  borderRadius: '999px',
                  background: hardware.isLowEndDevice ? 'var(--status-warning-bg)' : 'var(--status-info-bg)',
                  color: hardware.isLowEndDevice ? '#fcd34d' : '#7dd3fc',
                }}
              >
                {hardware.tierLabel}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '11.5px', color: 'var(--text-secondary)' }}>
              <div>CPU Threads: <strong>{hardware.cores}</strong></div>
              <div>Device RAM: <strong>{hardware.memoryGb ? `${hardware.memoryGb} GB` : 'Unknown'}</strong></div>
              <div>WebGPU: <strong>{hardware.hasWebGPU ? hardware.gpuAdapterName : 'Unavailable'}</strong></div>
              <div>WebGL2: <strong>{hardware.hasWebGL2 ? 'Available' : 'Fallback'}</strong></div>
              <div>WebCodecs HW: <strong>{hardware.hasHardwareVideoEncoder ? 'Yes' : 'Software'}</strong></div>
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                GPU: <strong>{hardware.webglRenderer}</strong>
              </div>
            </div>
          </div>
        )}

        {/* Potato / Proxy Settings */}
        <div className="glass-card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
          <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Gauge size={14} color="#fbbf24" />
            Potato PC & Proxy Optimization
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label>
              <span style={{ color: 'var(--text-muted)' }}>Preview Track Quality</span>
              <select
                className="fc-select"
                value={settings.previewQuality}
                onChange={(e) => updateSettings({ previewQuality: e.target.value as PreviewQualityMode })}
              >
                <option value="auto">Auto (720p)</option>
                <option value="potato-360p">Potato Safe (360p / 24fps cap)</option>
                <option value="proxy-540p">Balanced Proxy (540p)</option>
                <option value="full">Full 1080p Preview</option>
              </select>
            </label>

            <label>
              <span style={{ color: 'var(--text-muted)' }}>Project Aspect Ratio</span>
              <select
                className="fc-select"
                value={settings.aspectRatio}
                onChange={(e) => updateSettings({ aspectRatio: e.target.value as AspectRatioPreset })}
              >
                <option value="16:9">16:9 Widescreen (YouTube)</option>
                <option value="9:16">9:16 Vertical (TikTok / Reels)</option>
                <option value="1:1">1:1 Square (Instagram)</option>
                <option value="4:5">4:5 Portrait</option>
              </select>
            </label>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>GPU WebGL2 Effects Shader Pipeline</span>
            <input
              type="checkbox"
              checked={settings.useWebGL}
              onChange={(e) => updateSettings({ useWebGL: e.target.checked })}
            />
          </label>

          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>Reduce Frosted Glass Blur (Saves iGPU on weak laptops)</span>
            <input
              type="checkbox"
              checked={settings.lowFxGlass}
              onChange={(e) => updateSettings({ lowFxGlass: e.target.checked })}
            />
          </label>
        </div>

        {/* Keyboard Shortcuts */}
        <div className="glass-card" style={{ padding: '12px', fontSize: '11.5px', color: 'var(--text-secondary)' }}>
          <div style={{ fontWeight: 600, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Keyboard size={14} color="#38bdf8" />
            Keyboard Shortcuts
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px' }}>
            <div><kbd>Space</kbd> — Play / Pause</div>
            <div><kbd>Ctrl+B</kbd> or <kbd>S</kbd> — Split at Playhead</div>
            <div><kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd> — Undo / Redo</div>
            <div><kbd>Delete</kbd> — Remove Selected Clip</div>
            <div><kbd>←</kbd> / <kbd>→</kbd> — Step 1 Frame</div>
            <div><kbd>M</kbd> — Add Timeline Marker</div>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
