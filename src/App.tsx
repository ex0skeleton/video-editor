import React, { Component, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { EditorProvider, useEditorStore } from './core/state/useEditorStore';
import { SectionId } from './core/types/editor';
import { loadSectionWithNotice } from './core/utils/lazyLoader';
import { TopBar } from './components/layout/TopBar';
import { ToolRail } from './components/layout/ToolRail';
import { NotificationCenter } from './components/layout/NotificationCenter';
import { PreviewStage } from './components/preview/PreviewStage';
import { InspectorPanel } from './components/preview/InspectorPanel';
import { TimelineDock } from './components/timeline/TimelineDock';

/**
 * Error Boundary for lazy-loaded feature sections & modals so any chunk or runtime
 * failure displays a clear recovery message instead of breaking the workspace.
 */
class SectionErrorBoundary extends Component<
  { label: string; children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { label: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Module failed to load.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#f87171', fontWeight: 600 }}>
            <AlertTriangle size={15} />
            Failed to load {this.props.label}
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>{this.state.message}</div>
          <button
            type="button"
            className="btn"
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            <RefreshCw size={13} />
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function DrawerLoadingFallback({ label }: { label: string }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        blockSize: '100%',
        padding: '20px',
        gap: '8px',
        color: 'var(--text-secondary)',
        fontSize: '12px',
      }}
    >
      <Loader2 size={20} color="#38bdf8" style={{ animation: 'spin 1s linear infinite' }} />
      <span>Loading {label} assets...</span>
    </div>
  );
}

const SECTION_LABELS: Record<SectionId, string> = {
  assets: 'Assets',
  text: 'Text & Animations',
  overlays: 'Overlays & Stickers',
  effects: 'Effects & Keying',
  transitions: 'Transitions',
  captions: 'AI Captions',
  audio: 'Audio & AI Denoise',
  keyframes: 'Keyframes',
};

function EditorShell() {
  const {
    activeSection,
    selectedClip,
    selectedClipId,
    isPlaying,
    setIsPlaying,
    currentTime,
    setCurrentTime,
    settings,
    splitClipAtPlayhead,
    removeClip,
    undo,
    redo,
    addMarkerAtPlayhead,
    exportModalOpen,
    settingsModalOpen,
    pushNotification,
    updateNotification,
    dismissNotification,
  } = useEditorStore();

  const [mobileView, setMobileView] = useState<'preview' | 'tools' | 'inspector'>('preview');

  const notifyApi = useMemo(
    () => ({
      push: pushNotification,
      update: updateNotification,
      dismiss: dismissNotification,
    }),
    [pushNotification, updateNotification, dismissNotification]
  );

  // Lazy-loaded feature drawers (only essential Assets loads first; others load on section visit)
  const lazySections = useMemo(
    () => ({
      assets: lazy(() =>
        loadSectionWithNotice('assets', 'Assets', () => import('./features/assets/AssetsPanel'), notifyApi)
      ),
      text: lazy(() =>
        loadSectionWithNotice('text', 'Text & Animations', () => import('./features/text/TextPanel'), notifyApi)
      ),
      overlays: lazy(() =>
        loadSectionWithNotice('overlays', 'Overlays & Stickers', () => import('./features/overlays/OverlaysPanel'), notifyApi)
      ),
      effects: lazy(() =>
        loadSectionWithNotice('effects', 'Effects & Keying', () => import('./features/effects/EffectsPanel'), notifyApi)
      ),
      transitions: lazy(() =>
        loadSectionWithNotice('transitions', 'Transitions', () => import('./features/transitions/TransitionsPanel'), notifyApi)
      ),
      captions: lazy(() =>
        loadSectionWithNotice('captions', 'AI Captions', () => import('./features/captions/CaptionsPanel'), notifyApi)
      ),
      audio: lazy(() =>
        loadSectionWithNotice('audio', 'Audio & AI Denoise', () => import('./features/audio/AudioPanel'), notifyApi)
      ),
      keyframes: lazy(() =>
        loadSectionWithNotice('keyframes', 'Keyframes', () => import('./features/keyframes/KeyframesPanel'), notifyApi)
      ),
    }),
    [notifyApi]
  );

  const LazyExportModal = useMemo(
    () =>
      lazy(() =>
        loadSectionWithNotice('export', 'Export & Thumbnail Studio', () => import('./features/export/ExportModal'), notifyApi)
      ),
    [notifyApi]
  );

  const LazySettingsModal = useMemo(
    () =>
      lazy(() =>
        loadSectionWithNotice('settings', 'Performance Settings', () => import('./features/settings/SettingsModal'), notifyApi)
      ),
    [notifyApi]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying(!isPlaying);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        splitClipAtPlayhead();
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        splitClipAtPlayhead();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClipId) {
        e.preventDefault();
        removeClip(selectedClipId);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentTime(Math.max(0, currentTime - 1 / Math.max(1, settings.fps)));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentTime(currentTime + 1 / Math.max(1, settings.fps));
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        addMarkerAtPlayhead();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isPlaying,
    setIsPlaying,
    splitClipAtPlayhead,
    undo,
    redo,
    selectedClipId,
    removeClip,
    currentTime,
    setCurrentTime,
    settings.fps,
    addMarkerAtPlayhead,
  ]);

  const ActivePanel = lazySections[activeSection];

  return (
    <div className="app-shell">
      <TopBar mobileView={mobileView} setMobileView={setMobileView} />

      <main
        className={`workspace-main ${selectedClip ? 'has-inspector' : ''}`}
        data-mobile-view={mobileView}
      >
        {/* Left Sidebar: Vertical Icon Rail + Active Lazy Feature Drawer */}
        <aside className="glass-panel left-workbench" aria-label="Editor tools and assets">
          <ToolRail />
          <div className="feature-drawer">
            <SectionErrorBoundary label={SECTION_LABELS[activeSection]} key={activeSection}>
              <Suspense fallback={<DrawerLoadingFallback label={SECTION_LABELS[activeSection]} />}>
                <ActivePanel />
              </Suspense>
            </SectionErrorBoundary>
          </div>
        </aside>

        {/* Center Video Preview Stage */}
        <PreviewStage />

        {/* Contextual Right Inspector (only when a clip is selected) */}
        <InspectorPanel />
      </main>

      {/* Bottom Multi-Track Timeline */}
      <TimelineDock />

      {/* Highlighted Floating Asset Loading / Error Toasts */}
      <NotificationCenter />

      {/* Lazy-Loaded Modals */}
      {exportModalOpen && (
        <SectionErrorBoundary label="Export Studio">
          <Suspense fallback={null}>
            <LazyExportModal />
          </Suspense>
        </SectionErrorBoundary>
      )}

      {settingsModalOpen && (
        <SectionErrorBoundary label="Settings">
          <Suspense fallback={null}>
            <LazySettingsModal />
          </Suspense>
        </SectionErrorBoundary>
      )}
    </div>
  );
}

export default function App() {
  return (
    <EditorProvider>
      <EditorShell />
    </EditorProvider>
  );
}
