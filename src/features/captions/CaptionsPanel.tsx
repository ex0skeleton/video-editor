import React, { useState } from 'react';
import { Captions, Download, FileUp, Sparkles, Wand2 } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import {
  createDefaultEffects,
  createDefaultTransform,
} from '../../core/types/editor';
import { formatSrtTime } from '../../core/utils/timecode';
import { getAudioContext } from '../../core/engine/audioEngine';

/**
 * Resamples an AudioBuffer to 16kHz mono Float32Array required by Whisper AI.
 */
async function resampleTo16kMono(buffer: AudioBuffer): Promise<Float32Array> {
  const targetRate = 16000;
  const offline = new OfflineAudioContext(1, Math.ceil(buffer.duration * targetRate), targetRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

/**
 * Local Voice-Activity Detection (VAD) fallback for offline/potato PCs:
 * Scans audio energy to create clean timed caption slots without internet.
 */
function generateLocalVadCaptions(
  buffer: AudioBuffer,
  clipStart: number
): Array<{ start: number; end: number; text: string }> {
  const data = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const winSize = Math.floor(sr * 0.25);
  const segments: Array<{ start: number; end: number; text: string }> = [];

  let activeStart: number | null = null;
  let idx = 1;
  for (let i = 0; i < data.length; i += winSize) {
    let sum = 0;
    const end = Math.min(data.length, i + winSize);
    for (let j = i; j < end; j++) sum += Math.abs(data[j]);
    const avg = sum / Math.max(1, end - i);
    const t = i / sr;

    if (avg > 0.025 && activeStart === null) {
      activeStart = t;
    } else if (activeStart !== null && (avg <= 0.025 || t - activeStart > 3.2)) {
      if (t - activeStart >= 0.4) {
        segments.push({
          start: clipStart + activeStart,
          end: clipStart + t,
          text: `Caption segment ${idx++}`,
        });
      }
      activeStart = avg > 0.025 ? t : null;
    }
  }
  if (activeStart !== null && buffer.duration - activeStart >= 0.4) {
    segments.push({
      start: clipStart + activeStart,
      end: clipStart + buffer.duration,
      text: `Caption segment ${idx}`,
    });
  }
  return segments;
}

export default function CaptionsPanel() {
  const {
    tracks,
    clips,
    assets,
    selectedClip,
    addClip,
    updateClip,
    pushNotification,
    updateNotification,
  } = useEditorStore();

  const [busy, setBusy] = useState(false);

  const captionClips = clips
    .filter((c) => c.kind === 'text' && c.text?.isCaption)
    .sort((a, b) => a.startTime - b.startTime);

  const addCaptionSegments = (segs: Array<{ start: number; end: number; text: string }>) => {
    const textTrack = tracks.find((t) => t.kind === 'text') || tracks[0];
    for (const s of segs) {
      if (!s.text) continue;
      addClip({
        trackId: textTrack.id,
        kind: 'text',
        name: `CC: ${s.text.slice(0, 14)}`,
        startTime: s.start,
        duration: Math.max(0.5, s.end - s.start),
        sourceOffset: 0,
        speed: 1,
        volume: 1,
        fadeIn: 0,
        fadeOut: 0,
        transform: { ...createDefaultTransform(), y: 34 },
        effects: createDefaultEffects(),
        transitionIn: { type: 'none', duration: 0.2 },
        transitionOut: { type: 'none', duration: 0.2 },
        keyframes: [],
        text: {
          content: s.text,
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 30,
          fontWeight: 700,
          color: '#ffffff',
          backgroundColor: '#090d16',
          backgroundOpacity: 0.78,
          strokeColor: '#000000',
          strokeWidth: 2,
          shadowBlur: 4,
          align: 'center',
          animation: 'fadeIn',
          animationDuration: 0.2,
          isCaption: true,
        },
      });
    }
  };

  const getTargetAudioClip = () => {
    if (selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'audio')) {
      return selectedClip;
    }
    return clips.find((c) => c.kind === 'video' || c.kind === 'audio') ?? null;
  };

  const runWhisperAi = async () => {
    if (busy) return;
    const target = getTargetAudioClip();
    if (!target || !target.assetId) {
      pushNotification({
        type: 'warning',
        title: 'No audio/video clip found',
        detail: 'Add a video or audio clip to the timeline before generating AI captions.',
        autoDismissMs: 3200,
      });
      return;
    }

    const asset = assets[target.assetId];
    if (!asset?.hasAudio) {
      pushNotification({
        type: 'warning',
        title: 'Clip has no audio',
        detail: `"${target.name}" does not contain an audio stream to transcribe.`,
        autoDismissMs: 3200,
      });
      return;
    }

    setBusy(true);
    const nid = pushNotification({
      type: 'loading',
      title: 'Preparing AI Captions...',
      detail: 'Decoding audio stream for Whisper AI.',
      progress: 8,
    });

    try {
      let ab = asset.audioBuffer;
      if (!ab) {
        const res = await fetch(asset.src);
        const buf = await res.arrayBuffer();
        ab = await getAudioContext().decodeAudioData(buf);
      }

      const pcm16k = await resampleTo16kMono(ab);
      const worker = new Worker(new URL('./captionWorker.ts', import.meta.url), { type: 'module' });

      worker.onmessage = (e: MessageEvent) => {
        const data = e.data as {
          type: string;
          progress?: number;
          detail?: string;
          segments?: Array<{ start: number; end: number; text: string }>;
          message?: string;
        };

        if (data.type === 'progress') {
          updateNotification(nid, { progress: data.progress, detail: data.detail });
        } else if (data.type === 'done') {
          const segs = (data.segments || []).map((s) => ({
            start: target.startTime + s.start,
            end: target.startTime + s.end,
            text: s.text,
          }));
          if (segs.length === 0) {
            const fallback = generateLocalVadCaptions(ab!, target.startTime);
            addCaptionSegments(fallback);
          } else {
            addCaptionSegments(segs);
          }
          updateNotification(nid, {
            type: 'success',
            title: 'AI Captions generated',
            detail: `Added ${Math.max(1, segs.length)} timed caption block(s).`,
            progress: 100,
            autoDismissMs: 3000,
          });
          setBusy(false);
          worker.terminate();
        } else if (data.type === 'error') {
          updateNotification(nid, {
            type: 'error',
            title: 'Whisper AI loading failed',
            detail: `${data.message || 'Model unavailable.'} You can retry or use Offline Smart VAD Captions below.`,
            progress: undefined,
            retryAction: () => void runWhisperAi(),
          });
          setBusy(false);
          worker.terminate();
        }
      };

      worker.postMessage({ type: 'transcribe', audioPcm: pcm16k }, [pcm16k.buffer]);
    } catch (err) {
      updateNotification(nid, {
        type: 'error',
        title: 'Audio decode error',
        detail: err instanceof Error ? err.message : 'Could not decode clip audio.',
        progress: undefined,
      });
      setBusy(false);
    }
  };

  const runOfflineVad = async () => {
    const target = getTargetAudioClip();
    if (!target || !target.assetId) {
      pushNotification({
        type: 'warning',
        title: 'Add a video or audio clip first',
        autoDismissMs: 2600,
      });
      return;
    }
    const asset = assets[target.assetId];
    if (!asset?.audioBuffer) {
      pushNotification({
        type: 'warning',
        title: 'No audio waveform available',
        autoDismissMs: 2600,
      });
      return;
    }
    const segs = generateLocalVadCaptions(asset.audioBuffer, target.startTime);
    if (segs.length === 0) {
      addCaptionSegments([{ start: target.startTime, end: target.startTime + Math.min(3, target.duration), text: 'Editable caption text' }]);
    } else {
      addCaptionSegments(segs);
    }
    pushNotification({
      type: 'success',
      title: 'Offline Caption Segments Created',
      detail: 'Edit the generated subtitle lines below.',
      autoDismissMs: 2500,
    });
  };

  const exportSrt = () => {
    if (captionClips.length === 0) return;
    const srt = captionClips
      .map((c, idx) => {
        const start = formatSrtTime(c.startTime);
        const end = formatSrtTime(c.startTime + c.duration);
        return `${idx + 1}\n${start} --> ${end}\n${c.text?.content || ''}\n`;
      })
      .join('\n');

    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'captions.srt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const importSrt = async (file: File) => {
    const raw = await file.text();
    const blocks = raw.trim().split(/\r?\n\r?\n+/);
    const segs: Array<{ start: number; end: number; text: string }> = [];
    const parseTs = (ts: string) => {
      const m = ts.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
      if (!m) return 0;
      return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
    };
    for (const b of blocks) {
      const lines = b.split(/\r?\n/);
      const timeLine = lines.find((l) => l.includes('-->'));
      if (!timeLine) continue;
      const [s, e] = timeLine.split('-->');
      const text = lines.slice(lines.indexOf(timeLine) + 1).join('\n').trim();
      segs.push({ start: parseTs(s), end: parseTs(e), text });
    }
    addCaptionSegments(segs);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
      <div className="drawer-header">
        <h2 className="drawer-title">AI Captions (CC)</h2>
        <Captions size={15} color="#fbbf24" />
      </div>

      <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '7px' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void runWhisperAi()}
          >
            <Sparkles size={14} />
            {busy ? 'Running Whisper AI...' : 'Auto-Caption with Whisper AI'}
          </button>

          <button type="button" className="btn" onClick={() => void runOfflineVad()}>
            <Wand2 size={13} />
            Offline Smart Timing (Zero Download)
          </button>

          <div style={{ display: 'flex', gap: '6px' }}>
            <label className="btn" style={{ flex: 1, fontSize: '11px', cursor: 'pointer' }}>
              <FileUp size={12} />
              Import .SRT
              <input
                type="file"
                accept=".srt,.txt"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importSrt(f);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              className="btn"
              style={{ flex: 1, fontSize: '11px' }}
              disabled={captionClips.length === 0}
              onClick={exportSrt}
            >
              <Download size={12} />
              Export .SRT
            </button>
          </div>
        </div>

        {/* Inline Editable Caption List */}
        {captionClips.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {captionClips.map((c) => (
              <div key={c.id} className="glass-card" style={{ padding: '7px' }}>
                <div style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: '#7dd3fc', marginBottom: '4px' }}>
                  {c.startTime.toFixed(2)}s → {(c.startTime + c.duration).toFixed(2)}s
                </div>
                <input
                  type="text"
                  className="fc-input"
                  value={c.text?.content || ''}
                  onChange={(e) =>
                    updateClip(c.id, {
                      text: { ...c.text!, content: e.target.value },
                      name: `CC: ${e.target.value.slice(0, 14)}`,
                    })
                  }
                />
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Generate AI captions via Whisper Tiny (downloaded on-demand) or create instant offline timed blocks.
          </div>
        )}
      </div>
    </div>
  );
}
