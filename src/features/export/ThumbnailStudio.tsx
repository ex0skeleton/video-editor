import React, { useEffect, useRef, useState } from 'react';
import { Camera, Download, Sparkles } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import { getCanvasDimensions } from '../../core/utils/timecode';
import { MediaElementPool, renderFrame } from '../../core/engine/compositor';
import { WebGLEffectsProcessor } from '../../core/engine/webglEffects';

/**
 * Thumbnail Studio:
 * Captures any timeline timestamp at high quality, lets users add punchy YouTube/Reels
 * overlay titles, badges, border glow, brightness/pop boost, and export as PNG, JPG, or WebP.
 */
export function ThumbnailStudio() {
  const {
    settings,
    tracks,
    clips,
    assets,
    currentTime,
    totalDuration,
    pushNotification,
  } = useEditorStore();

  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [captureTime, setCaptureTime] = useState(currentTime);
  const [headline, setHeadline] = useState('');
  const [badgeText, setBadgeText] = useState('NEW');
  const [showBadge, setShowBadge] = useState(false);
  const [popBoost, setPopBoost] = useState(12);
  const [borderFrame, setBorderFrame] = useState(false);
  const [imgFormat, setImgFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');

  const dims = getCanvasDimensions(settings.aspectRatio, 720);

  useEffect(() => {
    const canvas = thumbCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pool = new MediaElementPool();
    const webgl = settings.useWebGL ? new WebGLEffectsProcessor() : null;
    let cancelled = false;

    void renderFrame({
      ctx,
      width: dims.width,
      height: dims.height,
      time: captureTime,
      tracks,
      clips,
      assets,
      pool,
      webgl,
      useWebGL: settings.useWebGL,
      preferProxy: false,
      isPlaying: false,
      awaitSeek: true,
    }).then(() => {
      if (cancelled) return;

      // Apply thumbnail pop boost
      if (popBoost > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle = `rgba(255,255,255,${popBoost / 180})`;
        ctx.fillRect(0, 0, dims.width, dims.height);
        ctx.restore();
      }

      if (borderFrame) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 14;
        ctx.strokeRect(7, 7, dims.width - 14, dims.height - 14);
        ctx.restore();
      }

      if (showBadge && badgeText.trim()) {
        ctx.save();
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.roundRect(28, 28, Math.max(96, badgeText.length * 18 + 36), 46, 12);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 22px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText.toUpperCase(), 46, 52);
        ctx.restore();
      }

      if (headline.trim()) {
        ctx.save();
        const grad = ctx.createLinearGradient(0, dims.height * 0.55, 0, dims.height);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.82)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, dims.height * 0.55, dims.width, dims.height * 0.45);

        ctx.font = '900 58px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#020617';
        ctx.strokeText(headline, dims.width / 2, dims.height - 34);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(headline, dims.width / 2, dims.height - 34);
        ctx.restore();
      }

      pool.clear();
      webgl?.dispose();
    });

    return () => {
      cancelled = true;
      pool.clear();
      webgl?.dispose();
    };
  }, [captureTime, headline, badgeText, showBadge, popBoost, borderFrame, dims.width, dims.height, tracks, clips, assets, settings.useWebGL]);

  const downloadThumbnail = () => {
    const canvas = thumbCanvasRef.current;
    if (!canvas) return;
    const ext = imgFormat === 'image/png' ? 'png' : imgFormat === 'image/webp' ? 'webp' : 'jpg';
    const dataUrl = canvas.toDataURL(imgFormat, 0.94);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${(settings.name || 'thumbnail').replace(/\s+/g, '_')}_thumb.${ext}`;
    a.click();
    pushNotification({
      type: 'success',
      title: `Thumbnail saved (.${ext.toUpperCase()})`,
      autoDismissMs: 2500,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div
        style={{
          background: '#030509',
          borderRadius: '10px',
          border: '1px solid var(--border-subtle)',
          display: 'grid',
          placeItems: 'center',
          padding: '8px',
        }}
      >
        <canvas
          ref={thumbCanvasRef}
          width={dims.width}
          height={dims.height}
          style={{ maxInlineSize: '100%', maxBlockSize: '230px', borderRadius: '6px' }}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
        <label>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
            <span>Frame Timestamp</span>
            <span>{captureTime.toFixed(2)}s</span>
          </div>
          <input
            type="range"
            min="0"
            max={Math.max(1, totalDuration)}
            step="0.05"
            className="fc-range"
            value={captureTime}
            onChange={(e) => setCaptureTime(Number(e.target.value))}
          />
        </label>

        <label>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
            <span>Contrast Pop Boost</span>
            <span>{popBoost}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            className="fc-range"
            value={popBoost}
            onChange={(e) => setPopBoost(Number(e.target.value))}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px', fontSize: '12px' }}>
        <label>
          <span style={{ color: 'var(--text-muted)' }}>Thumbnail Headline</span>
          <input
            type="text"
            placeholder="e.g. HOW WE BUILT THIS"
            className="fc-input"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
          />
        </label>
        <label>
          <span style={{ color: 'var(--text-muted)' }}>Image Format</span>
          <select
            className="fc-select"
            value={imgFormat}
            onChange={(e) => setImgFormat(e.target.value as 'image/png' | 'image/jpeg' | 'image/webp')}
          >
            <option value="image/png">PNG (Lossless)</option>
            <option value="image/jpeg">JPG (Compact)</option>
            <option value="image/webp">WebP (Modern)</option>
          </select>
        </label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', fontSize: '12px' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
          <input type="checkbox" checked={showBadge} onChange={(e) => setShowBadge(e.target.checked)} />
          Corner Badge
        </label>
        {showBadge && (
          <input
            type="text"
            className="fc-input"
            style={{ inlineSize: '110px' }}
            value={badgeText}
            onChange={(e) => setBadgeText(e.target.value)}
          />
        )}
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
          <input type="checkbox" checked={borderFrame} onChange={(e) => setBorderFrame(e.target.checked)} />
          Cyan Frame Border
        </label>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
        <button
          type="button"
          className="btn"
          onClick={() => setCaptureTime(currentTime)}
        >
          <Camera size={14} />
          Use Playhead Frame
        </button>

        <button type="button" className="btn btn-primary" onClick={downloadThumbnail}>
          <Download size={14} />
          Download Thumbnail
        </button>
      </div>
    </div>
  );
}
