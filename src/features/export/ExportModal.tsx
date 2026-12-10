import React, { useRef, useState } from 'react';
import { Download, Film, Image as ImageIcon, Loader2, StopCircle } from 'lucide-react';
import { ModalDialog } from '../../components/common/ModalDialog';
import { useEditorStore } from '../../core/state/useEditorStore';
import { ExportFormat, exportTimeline } from './exportEngine';
import { ThumbnailStudio } from './ThumbnailStudio';

export default function ExportModal() {
  const {
    exportModalOpen,
    setExportModalOpen,
    settings,
    tracks,
    clips,
    assets,
    totalDuration,
    pushNotification,
  } = useEditorStore();

  const [tab, setTab] = useState<'video' | 'thumbnail'>('video');
  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [resolution, setResolution] = useState<480 | 720 | 1080 | 2160>(1080);
  const [fps, setFps] = useState<24 | 30 | 60>(30);
  const [bitrateMbps, setBitrateMbps] = useState(6);
  const [fileName, setFileName] = useState(settings.name || 'FrostCut_Export');

  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageText, setStageText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const startExport = async () => {
    if (clips.length === 0) {
      setErrorMsg('Your timeline is empty. Add at least one video, image, text, or audio clip before exporting.');
      return;
    }

    setErrorMsg(null);
    setExporting(true);
    setProgress(2);
    setStageText('Initializing offline render pipeline...');
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const { blob, ext } = await exportTimeline(tracks, clips, assets, totalDuration, {
        format,
        height: resolution,
        fps,
        bitrateMbps,
        aspectRatio: settings.aspectRatio,
        useWebGL: settings.useWebGL,
        fileName,
        signal: ac.signal,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageText(stage);
        },
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(fileName || 'export').replace(/[^a-z0-9_-]+/gi, '_')}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);

      pushNotification({
        type: 'success',
        title: `Exported ${ext.toUpperCase()} successfully`,
        detail: `${(blob.size / (1024 * 1024)).toFixed(2)} MB • ${resolution}p @ ${fps}fps`,
        autoDismissMs: 4000,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      setErrorMsg(msg);
      pushNotification({
        type: 'error',
        title: 'Export failed',
        detail: msg,
      });
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  return (
    <ModalDialog
      open={exportModalOpen}
      onClose={() => {
        if (!exporting) setExportModalOpen(false);
      }}
      title="Export & Thumbnail Studio"
      subtitle="Full-resolution frame-accurate export (safe on low-end PCs) & custom thumbnails"
      width="680px"
    >
      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
        <button
          type="button"
          className={`btn ${tab === 'video' ? 'btn-primary' : ''}`}
          style={{ flex: 1 }}
          onClick={() => setTab('video')}
        >
          <Film size={14} />
          Video / Audio Export
        </button>
        <button
          type="button"
          className={`btn ${tab === 'thumbnail' ? 'btn-primary' : ''}`}
          style={{ flex: 1 }}
          onClick={() => setTab('thumbnail')}
        >
          <ImageIcon size={14} />
          Thumbnail Options
        </button>
      </div>

      {tab === 'thumbnail' ? (
        <ThumbnailStudio />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
            <label>
              <span style={{ color: 'var(--text-muted)' }}>File Name</span>
              <input
                type="text"
                className="fc-input"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
              />
            </label>

            <label>
              <span style={{ color: 'var(--text-muted)' }}>Format</span>
              <select
                className="fc-select"
                value={format}
                onChange={(e) => setFormat(e.target.value as ExportFormat)}
              >
                <option value="mp4">MP4 (H.264 Hardware/WebCodecs)</option>
                <option value="webm">WebM (VP9/VP8 Universal)</option>
                <option value="wav">Audio Only (.WAV Lossless)</option>
              </select>
            </label>

            {format !== 'wav' && (
              <>
                <label>
                  <span style={{ color: 'var(--text-muted)' }}>Resolution</span>
                  <select
                    className="fc-select"
                    value={resolution}
                    onChange={(e) => setResolution(Number(e.target.value) as 480 | 720 | 1080 | 2160)}
                  >
                    <option value={480}>480p (Fast / Potato-Friendly)</option>
                    <option value={720}>720p HD</option>
                    <option value={1080}>1080p Full HD</option>
                    <option value={2160}>4K Ultra HD (2160p)</option>
                  </select>
                </label>

                <label>
                  <span style={{ color: 'var(--text-muted)' }}>Frame Rate</span>
                  <select
                    className="fc-select"
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)}
                  >
                    <option value={24}>24 fps (Cinematic)</option>
                    <option value={30}>30 fps (Standard)</option>
                    <option value={60}>60 fps (Smooth)</option>
                  </select>
                </label>
              </>
            )}
          </div>

          {format !== 'wav' && (
            <label style={{ fontSize: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Bitrate Quality</span>
                <span style={{ color: '#38bdf8' }}>{bitrateMbps} Mbps</span>
              </div>
              <input
                type="range"
                min="2"
                max="20"
                step="1"
                className="fc-range"
                value={bitrateMbps}
                onChange={(e) => setBitrateMbps(Number(e.target.value))}
              />
            </label>
          )}

          {errorMsg && (
            <div
              role="alert"
              style={{
                padding: '9px 12px',
                borderRadius: '8px',
                background: 'var(--status-error-bg)',
                border: '1px solid rgba(248, 113, 113, 0.45)',
                color: '#fecaca',
                fontSize: '12px',
              }}
            >
              {errorMsg}
            </div>
          )}

          {exporting && (
            <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                  {stageText}
                </span>
                <span style={{ color: '#38bdf8', fontWeight: 600 }}>{progress}%</span>
              </div>
              <div style={{ blockSize: '6px', borderRadius: '999px', background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                <div
                  style={{
                    inlineSize: `${progress}%`,
                    blockSize: '100%',
                    background: 'linear-gradient(90deg, #0ea5e9, #38bdf8)',
                    transition: 'width 0.15s ease',
                  }}
                />
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
            {exporting ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => abortRef.current?.abort()}
              >
                <StopCircle size={14} />
                Cancel Render
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => void startExport()}>
                <Download size={14} />
                Start Export
              </button>
            )}
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
