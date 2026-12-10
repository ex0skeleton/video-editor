import React, { useState } from 'react';
import { Sliders, Sparkles, Unlink, Volume2 } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';
import {
  computeWaveformPeaks,
  encodeWavBlob,
  getAudioContext,
} from '../../core/engine/audioEngine';

export default function AudioPanel() {
  const {
    selectedClip,
    assets,
    updateClip,
    extractAudioFromClip,
    pushNotification,
    updateNotification,
  } = useEditorStore();

  const [denoiseStrength, setDenoiseStrength] = useState(72);
  const [busy, setBusy] = useState(false);

  const canAudio = selectedClip && (selectedClip.kind === 'audio' || selectedClip.kind === 'video');

  const runAiDenoise = async () => {
    if (!selectedClip || !selectedClip.assetId || busy) return;
    const asset = assets[selectedClip.assetId];
    if (!asset?.hasAudio) {
      pushNotification({
        type: 'warning',
        title: 'No audio in selected clip',
        autoDismissMs: 2600,
      });
      return;
    }

    setBusy(true);
    const nid = pushNotification({
      type: 'loading',
      title: 'Running AI Spectral Denoise...',
      detail: 'Analyzing noise floor off the main thread.',
      progress: 10,
    });

    try {
      let ab = asset.audioBuffer;
      if (!ab) {
        const res = await fetch(asset.src);
        const buf = await res.arrayBuffer();
        ab = await getAudioContext().decodeAudioData(buf);
      }

      const mono = new Float32Array(ab.getChannelData(0));
      const sr = ab.sampleRate;
      const worker = new Worker(new URL('./denoiseWorker.ts', import.meta.url), { type: 'module' });

      worker.onmessage = (e: MessageEvent) => {
        const data = e.data as {
          type: string;
          progress?: number;
          detail?: string;
          cleaned?: Float32Array;
          message?: string;
        };

        if (data.type === 'progress') {
          updateNotification(nid, { progress: data.progress, detail: data.detail });
        } else if (data.type === 'done' && data.cleaned) {
          const wavBlob = encodeWavBlob([data.cleaned], sr);
          const url = URL.createObjectURL(wavBlob);
          const tempBuf = getAudioContext().createBuffer(1, data.cleaned.length, sr);
          tempBuf.copyToChannel(new Float32Array(data.cleaned), 0);
          const peaks = computeWaveformPeaks(tempBuf, 90);

          updateClip(selectedClip.id, {
            denoisedAudioSrc: url,
            denoisedActive: true,
            denoisedWaveform: peaks,
          });

          updateNotification(nid, {
            type: 'success',
            title: 'AI Denoise Applied',
            detail: 'Background hiss & hum suppressed. Toggle A/B anytime.',
            progress: 100,
            autoDismissMs: 3000,
          });
          setBusy(false);
          worker.terminate();
        } else if (data.type === 'error') {
          updateNotification(nid, {
            type: 'error',
            title: 'AI Denoise Failed',
            detail: data.message || 'Audio worker error.',
            progress: undefined,
            retryAction: () => void runAiDenoise(),
          });
          setBusy(false);
          worker.terminate();
        }
      };

      worker.postMessage(
        {
          type: 'denoise',
          samples: mono,
          sampleRate: sr,
          strength: denoiseStrength / 100,
        },
        [mono.buffer]
      );
    } catch (err) {
      updateNotification(nid, {
        type: 'error',
        title: 'AI Denoise Failed',
        detail: err instanceof Error ? err.message : 'Failed to decode audio.',
        progress: undefined,
      });
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', blockSize: '100%' }}>
      <div className="drawer-header">
        <h2 className="drawer-title">Audio & AI Denoise</h2>
        <Sliders size={15} color="#34d399" />
      </div>

      <div className="drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {!canAudio ? (
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Select a video or audio clip on the timeline to adjust volume, fades, extract audio, or run AI Denoise.
          </div>
        ) : (
          <>
            {/* Audio Extraction */}
            {selectedClip.kind === 'video' && (
              <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ fontSize: '12px', fontWeight: 600 }}>Audio Extraction</div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => extractAudioFromClip(selectedClip.id)}
                >
                  <Unlink size={13} color="#34d399" />
                  Extract Audio to Audio Track
                </button>
              </div>
            )}

            {/* Gain & Fades */}
            <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Volume2 size={13} color="#34d399" />
                Levels & Fades
              </div>

              <label style={{ fontSize: '11.5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                  <span>Volume</span>
                  <span>{Math.round(selectedClip.volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.05"
                  className="fc-range"
                  value={selectedClip.volume}
                  onChange={(e) => updateClip(selectedClip.id, { volume: Number(e.target.value) })}
                />
              </label>

              <label style={{ fontSize: '11.5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                  <span>Fade In</span>
                  <span>{selectedClip.fadeIn.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="4"
                  step="0.1"
                  className="fc-range"
                  value={selectedClip.fadeIn}
                  onChange={(e) => updateClip(selectedClip.id, { fadeIn: Number(e.target.value) })}
                />
              </label>

              <label style={{ fontSize: '11.5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                  <span>Fade Out</span>
                  <span>{selectedClip.fadeOut.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="4"
                  step="0.1"
                  className="fc-range"
                  value={selectedClip.fadeOut}
                  onChange={(e) => updateClip(selectedClip.id, { fadeOut: Number(e.target.value) })}
                />
              </label>
            </div>

            {/* AI Denoise */}
            <div className="glass-card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={13} color="#38bdf8" />
                AI Voice / Spectral Denoise
              </div>

              <label style={{ fontSize: '11.5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                  <span>Suppression Strength</span>
                  <span>{denoiseStrength}%</span>
                </div>
                <input
                  type="range"
                  min="15"
                  max="100"
                  className="fc-range"
                  value={denoiseStrength}
                  onChange={(e) => setDenoiseStrength(Number(e.target.value))}
                />
              </label>

              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void runAiDenoise()}
              >
                <Sparkles size={13} />
                {busy ? 'Denoising...' : 'Denoise Audio with AI'}
              </button>

              {selectedClip.denoisedAudioSrc && (
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11.5px' }}>
                  <span>Use AI Denoised Audio (A/B)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedClip.denoisedActive)}
                    onChange={(e) => updateClip(selectedClip.id, { denoisedActive: e.target.checked })}
                  />
                </label>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
