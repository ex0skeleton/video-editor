import React, { useState } from 'react';
import { Cpu, Download, Film, Settings, SlidersHorizontal, Wrench } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';

interface TopBarProps {
  mobileView: 'preview' | 'tools' | 'inspector';
  setMobileView: (view: 'preview' | 'tools' | 'inspector') => void;
}

/**
 * Top Header Bar matching the reference screenshot:
 * Left: App emblem + editable Project Name
 * Right: Hardware/Proxy indicator, mobile view tabs, bright blue Export CTA, Settings button
 */
export function TopBar({ mobileView, setMobileView }: TopBarProps) {
  const {
    settings,
    updateSettings,
    hardware,
    selectedClip,
    setExportModalOpen,
    setSettingsModalOpen,
  } = useEditorStore();
  const [editingTitle, setEditingTitle] = useState(false);

  return (
    <header
      className="glass-panel topbar-header"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        padding: '0 12px',
        blockSize: 'var(--topbar-height)',
        minInlineSize: 0,
      }}
    >
      {/* Left: Brand Emblem + Editable Project Title */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: '1 1 auto' }}>
        <div
          aria-hidden="true"
          style={{
            display: 'grid',
            placeItems: 'center',
            inlineSize: '26px',
            blockSize: '26px',
            borderRadius: '7px',
            background: 'linear-gradient(145deg, #f8fafc, #cbd5e1)',
            color: '#090d16',
            fontWeight: 800,
            flexShrink: 0,
            boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
          }}
        >
          <span
            style={{
              inlineSize: '10px',
              blockSize: '10px',
              borderRadius: '999px',
              border: '2.5px solid #090d16',
            }}
          />
        </div>

        {editingTitle ? (
          <input
            type="text"
            className="fc-input"
            aria-label="Project name"
            value={settings.name}
            autoFocus
            style={{ inlineSize: '180px', padding: '3px 8px' }}
            onChange={(e) => updateSettings({ name: e.target.value })}
            onBlur={() => setEditingTitle(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false);
            }}
          />
        ) : (
          <button
            type="button"
            className="topbar-project-btn"
            title="Click to rename project"
            onClick={() => setEditingTitle(true)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-primary)',
              fontSize: '13.5px',
              fontWeight: 600,
              cursor: 'pointer',
              padding: '4px 6px',
              borderRadius: '6px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
            }}
          >
            {settings.name || 'New project'}
          </button>
        )}

        {/* Hardware / Proxy Status Pill */}
        {hardware && (
          <button
            type="button"
            className="hide-on-xs"
            onClick={() => setSettingsModalOpen(true)}
            title="Hardware & Performance Settings"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '3px 9px',
              borderRadius: '999px',
              border: '1px solid var(--border-subtle)',
              background: hardware.isLowEndDevice
                ? 'rgba(245, 158, 11, 0.14)'
                : 'rgba(56, 189, 248, 0.12)',
              color: hardware.isLowEndDevice ? '#fcd34d' : '#7dd3fc',
              fontSize: '11px',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            <Cpu size={12} />
            <span>
              {settings.previewQuality === 'potato-360p'
                ? 'Proxy 360p (Low-Stress)'
                : settings.previewQuality === 'proxy-540p'
                  ? 'Proxy 540p'
                  : hardware.hasWebGPU
                    ? 'WebGPU + WebGL2'
                    : hardware.hasWebGL2
                      ? 'WebGL2 GPU'
                      : 'CPU Safe'}
            </span>
          </button>
        )}
      </div>

      {/* Mobile View Switcher (visible < 860px) */}
      <div className="mobile-panel-switcher" role="tablist" aria-label="Workspace panels">
        <button
          type="button"
          role="tab"
          aria-selected={mobileView === 'tools'}
          className={`btn ${mobileView === 'tools' ? 'btn-primary' : ''}`}
          style={{ padding: '4px 8px', fontSize: '11px' }}
          onClick={() => setMobileView('tools')}
        >
          <Wrench size={12} />
          Tools
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileView === 'preview'}
          className={`btn ${mobileView === 'preview' ? 'btn-primary' : ''}`}
          style={{ padding: '4px 8px', fontSize: '11px' }}
          onClick={() => setMobileView('preview')}
        >
          <Film size={12} />
          Preview
        </button>
        {selectedClip && (
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === 'inspector'}
            className={`btn ${mobileView === 'inspector' ? 'btn-primary' : ''}`}
            style={{ padding: '4px 8px', fontSize: '11px' }}
            onClick={() => setMobileView('inspector')}
          >
            <SlidersHorizontal size={12} />
            Edit
          </button>
        )}
      </div>

      {/* Right: Export & Settings */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
        <button
          type="button"
          className="btn btn-primary topbar-export-btn"
          style={{ padding: '6px 14px', borderRadius: '8px' }}
          onClick={() => setExportModalOpen(true)}
        >
          <Download size={14} />
          <span>Export</span>
        </button>

        <button
          type="button"
          className="btn-icon"
          aria-label="Project and performance settings"
          title="Performance, GPU & Potato PC Settings"
          onClick={() => setSettingsModalOpen(true)}
        >
          <Settings size={16} />
        </button>
      </div>
    </header>
  );
}
