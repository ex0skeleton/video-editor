import React, { useRef, useState } from 'react';
import {
  ArrowDownUp,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Music,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import {
  MediaAsset,
  createDefaultEffects,
  createDefaultTransform,
} from '../../core/types/editor';
import { extractAudioAndWaveform } from '../../core/engine/audioEngine';
import { generateId } from '../../core/utils/timecode';
import {
  createGreenScreenSampleImage,
  createNoisyAudioSample,
  createSampleDemoVideo,
} from '../../core/utils/sampleMedia';

/**
 * Assets Drawer matching the reference screenshot:
 * - Header: "Assets", view toggle (list/grid), sort button, "+ Import" button
 * - Drag & drop zone for videos, photos, and audio files
 * - Built-in sample media generators for instant testing
 */
export default function AssetsPanel() {
  const {
    assets,
    addAsset,
    removeAsset,
    addClip,
    tracks,
    clips,
    pushNotification,
    updateNotification,
    settings,
  } = useEditorStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortAsc, setSortAsc] = useState(true);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const assetList = Object.values(assets).sort((a, b) =>
    sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
  );

  const probeAndImportFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;

    const noticeId = pushNotification({
      type: 'loading',
      title: `Importing ${arr.length} media file(s)...`,
      detail: 'Analyzing metadata, thumbnails, and audio waveforms.',
      progress: 15,
    });

    try {
      for (let i = 0; i < arr.length; i++) {
        const file = arr[i];
        const mime = file.type || '';
        const src = URL.createObjectURL(file);

        let kind: MediaAsset['kind'] = 'video';
        if (mime.startsWith('image/')) kind = 'image';
        else if (mime.startsWith('audio/')) kind = 'audio';

        let duration = 5;
        let width = 1280;
        let height = 720;
        let thumbnailUrl: string | undefined;
        let hasAudio = kind === 'audio';
        let waveform: number[] = [];
        let audioBuffer: AudioBuffer | undefined;

        if (kind === 'image') {
          const img = new Image();
          img.src = src;
          await new Promise<void>((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(new Error(`Could not decode image "${file.name}"`));
          });
          width = img.naturalWidth || 1280;
          height = img.naturalHeight || 720;
          thumbnailUrl = src;
        } else if (kind === 'video') {
          const video = document.createElement('video');
          video.src = src;
          video.muted = true;
          video.preload = 'metadata';
          await new Promise<void>((res, rej) => {
            video.onloadeddata = () => res();
            video.onerror = () => rej(new Error(`Unsupported or corrupt video "${file.name}"`));
          });
          duration = Math.max(0.5, Number.isFinite(video.duration) ? video.duration : 5);
          width = video.videoWidth || 1280;
          height = video.videoHeight || 720;

          // Capture thumbnail frame
          try {
            video.currentTime = Math.min(0.5, duration / 2);
            await new Promise<void>((r) => {
              video.onseeked = () => r();
              setTimeout(r, 250);
            });
            const thumbCanvas = document.createElement('canvas');
            thumbCanvas.width = 240;
            thumbCanvas.height = Math.round((240 * height) / Math.max(1, width));
            const tCtx = thumbCanvas.getContext('2d');
            tCtx?.drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height);
            thumbnailUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);
          } catch {
            // Skip thumbnail if tainted
          }

          const audioInfo = await extractAudioAndWaveform(src, 90);
          hasAudio = audioInfo.hasAudio;
          waveform = audioInfo.waveform;
          audioBuffer = audioInfo.audioBuffer ?? undefined;
        } else {
          const audio = document.createElement('audio');
          audio.src = src;
          await new Promise<void>((res, rej) => {
            audio.onloadedmetadata = () => res();
            audio.onerror = () => rej(new Error(`Unsupported audio "${file.name}"`));
          });
          duration = Math.max(0.5, Number.isFinite(audio.duration) ? audio.duration : 5);
          const audioInfo = await extractAudioAndWaveform(src, 90);
          hasAudio = true;
          waveform = audioInfo.waveform;
          audioBuffer = audioInfo.audioBuffer ?? undefined;
        }

        const asset: MediaAsset = {
          id: generateId('asset'),
          name: file.name,
          kind,
          src,
          mimeType: mime || `${kind}/unknown`,
          duration,
          width,
          height,
          hasAudio,
          thumbnailUrl,
          waveform,
          fileSize: file.size,
          audioBuffer,
        };
        addAsset(asset);
        updateNotification(noticeId, {
          progress: Math.round(((i + 1) / arr.length) * 100),
        });
      }

      updateNotification(noticeId, {
        type: 'success',
        title: `Imported ${arr.length} file(s)`,
        detail: settings.previewQuality === 'potato-360p'
          ? 'Ready. Proxy 360p preview keeps playback light.'
          : 'Click + on any asset to add it to the timeline.',
        progress: 100,
        autoDismissMs: 2800,
      });
    } catch (err) {
      updateNotification(noticeId, {
        type: 'error',
        title: 'Media import failed',
        detail: err instanceof Error ? err.message : 'Unable to decode selected media file.',
        progress: undefined,
      });
    }
  };

  const addAssetToTimeline = (asset: MediaAsset, targetTrackKind?: 'video' | 'overlay' | 'audio') => {
    const desiredKind =
      targetTrackKind ?? (asset.kind === 'audio' ? 'audio' : 'video');
    const track = tracks.find((t) => t.kind === desiredKind) || tracks[0];

    // Place right after the last clip on that track
    const trackClips = clips.filter((c) => c.trackId === track.id);
    const startTime = trackClips.reduce(
      (max, c) => Math.max(max, c.startTime + c.duration),
      0
    );

    const isPipOverlay = desiredKind === 'overlay';

    addClip({
      trackId: track.id,
      assetId: asset.id,
      kind: asset.kind,
      name: asset.name,
      startTime,
      duration: asset.duration,
      sourceOffset: 0,
      speed: 1,
      volume: 1,
      fadeIn: 0,
      fadeOut: 0,
      transform: {
        ...createDefaultTransform(),
        scale: isPipOverlay ? 0.45 : 1,
        x: isPipOverlay ? 22 : 0,
        y: isPipOverlay ? -18 : 0,
        cornerRadius: isPipOverlay ? 18 : 0,
      },
      effects: createDefaultEffects(),
      transitionIn: { type: 'none', duration: 0.5 },
      transitionOut: { type: 'none', duration: 0.5 },
      keyframes: [],
    });
  };

  const handleLoadSample = async (which: 'video' | 'chroma' | 'audio') => {
    const nid = pushNotification({
      type: 'loading',
      title: 'Generating sample asset...',
      detail: 'Creating local procedural media without external network downloads.',
      progress: 45,
    });
    try {
      const asset =
        which === 'video'
          ? await createSampleDemoVideo()
          : which === 'chroma'
            ? await createGreenScreenSampleImage()
            : await createNoisyAudioSample();
      addAsset(asset);
      addAssetToTimeline(asset, which === 'chroma' ? 'overlay' : undefined);
      updateNotification(nid, {
        type: 'success',
        title: `Loaded "${asset.name}"`,
        detail: 'Added directly to your timeline.',
        progress: 100,
        autoDismissMs: 2500,
      });
    } catch (err) {
      updateNotification(nid, {
        type: 'error',
        title: 'Sample generation failed',
        detail: err instanceof Error ? err.message : 'Browser media recorder unavailable.',
        progress: undefined,
      });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
      {/* Drawer Header matching screenshot */}
      <div className="drawer-header">
        <h2 className="drawer-title">Assets</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            className="btn-icon"
            style={{ inlineSize: '26px', blockSize: '26px' }}
            title={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
            aria-label="Toggle asset view"
            onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
          >
            {viewMode === 'grid' ? <List size={14} /> : <LayoutGrid size={14} />}
          </button>
          <button
            type="button"
            className="btn-icon"
            style={{ inlineSize: '26px', blockSize: '26px' }}
            title="Sort assets"
            aria-label="Sort assets"
            onClick={() => setSortAsc(!sortAsc)}
          >
            <ArrowDownUp size={14} />
          </button>
          <button
            type="button"
            className="btn"
            style={{ padding: '4px 10px', fontSize: '12px' }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={13} />
            Import
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,image/*,audio/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files) void probeAndImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {/* Drag & Drop Dropzone matching screenshot */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingOver(false);
            if (e.dataTransfer.files) void probeAndImportFiles(e.dataTransfer.files);
          }}
          className="glass-card"
          style={{
            padding: '22px 14px',
            textAlign: 'center',
            cursor: 'pointer',
            borderColor: isDraggingOver ? '#38bdf8' : 'var(--border-subtle)',
            background: isDraggingOver ? 'rgba(14, 165, 233, 0.14)' : 'rgba(255,255,255,0.03)',
            transition: 'border-color 0.15s ease, background-color 0.15s ease',
          }}
        >
          <Upload size={26} color="#cbd5e1" style={{ marginBottom: '8px' }} />
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            Drag and drop videos, photos, and audio files here
          </div>
        </div>

        {/* Instant Sample Generators for rapid testing */}
        <div className="glass-card" style={{ padding: '9px 10px' }}>
          <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Sparkles size={12} color="#38bdf8" />
            Quick Demo Assets
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 8px', fontSize: '11px' }}
              onClick={() => void handleLoadSample('video')}
            >
              + Demo Video
            </button>
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 8px', fontSize: '11px' }}
              onClick={() => void handleLoadSample('chroma')}
            >
              + Green Screen
            </button>
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 8px', fontSize: '11px' }}
              onClick={() => void handleLoadSample('audio')}
            >
              + Noisy Audio
            </button>
          </div>
        </div>

        {/* Imported Media List / Grid */}
        {assetList.length > 0 && (
          <div
            style={{
              display: viewMode === 'grid' ? 'grid' : 'flex',
              gridTemplateColumns: viewMode === 'grid' ? 'repeat(2, minmax(0, 1fr))' : undefined,
              flexDirection: viewMode === 'list' ? 'column' : undefined,
              gap: '8px',
            }}
          >
            {assetList.map((asset) => (
              <div
                key={asset.id}
                className="glass-card"
                style={{
                  padding: '6px',
                  display: 'flex',
                  flexDirection: viewMode === 'grid' ? 'column' : 'row',
                  alignItems: viewMode === 'list' ? 'center' : 'stretch',
                  gap: '6px',
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    inlineSize: viewMode === 'grid' ? '100%' : '56px',
                    blockSize: viewMode === 'grid' ? '68px' : '40px',
                    borderRadius: '6px',
                    background: '#05070b',
                    overflow: 'hidden',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  {asset.thumbnailUrl ? (
                    <img
                      src={asset.thumbnailUrl}
                      alt={asset.name}
                      style={{ inlineSize: '100%', blockSize: '100%', objectFit: 'cover' }}
                    />
                  ) : asset.kind === 'audio' ? (
                    <Music size={18} color="#34d399" />
                  ) : asset.kind === 'image' ? (
                    <ImageIcon size={18} color="#38bdf8" />
                  ) : (
                    <Film size={18} color="#38bdf8" />
                  )}

                  <span
                    style={{
                      position: 'absolute',
                      bottom: '3px',
                      right: '4px',
                      fontSize: '9.5px',
                      fontFamily: 'var(--font-mono)',
                      background: 'rgba(0,0,0,0.75)',
                      color: '#f1f5f9',
                      padding: '1px 4px',
                      borderRadius: '4px',
                    }}
                  >
                    {asset.duration.toFixed(1)}s
                  </span>
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    title={asset.name}
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 500,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {asset.name}
                  </div>
                  <div style={{ display: 'flex', gap: '4px', marginTop: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1, padding: '3px 6px', fontSize: '10.5px' }}
                      onClick={() => addAssetToTimeline(asset)}
                    >
                      <Plus size={11} />
                      Add
                    </button>
                    {asset.kind !== 'audio' && (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '3px 6px', fontSize: '10.5px' }}
                        title="Add as Picture-in-Picture Overlay"
                        onClick={() => addAssetToTimeline(asset, 'overlay')}
                      >
                        PIP
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-icon"
                      style={{ inlineSize: '22px', blockSize: '22px' }}
                      aria-label={`Remove ${asset.name}`}
                      onClick={() => removeAsset(asset.id)}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
