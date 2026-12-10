import { MediaAsset, TimelineClip, Track } from '../types/editor';
import { evaluateClipAtTime } from './keyframeEngine';

/**
 * Web Audio API Engine
 * Handles waveform peak extraction, multi-track real-time audio scheduling,
 * audio extraction from video clips, and PCM <-> WAV encoding for AI Denoise & Audio Export.
 */

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedAudioCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Decodes an audio or video file URL into an AudioBuffer and extracts normalized waveform peaks.
 */
export async function extractAudioAndWaveform(
  src: string,
  numPeaks = 120
): Promise<{ audioBuffer: AudioBuffer | null; waveform: number[]; hasAudio: boolean }> {
  try {
    const response = await fetch(src);
    const arrayBuffer = await response.arrayBuffer();
    const ctx = getAudioContext();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const waveform = computeWaveformPeaks(audioBuffer, numPeaks);
    return { audioBuffer, waveform, hasAudio: true };
  } catch {
    return { audioBuffer: null, waveform: [], hasAudio: false };
  }
}

export function computeWaveformPeaks(buffer: AudioBuffer, numPeaks = 120): number[] {
  const channel = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channel.length / numPeaks));
  const peaks: number[] = [];
  for (let i = 0; i < numPeaks; i++) {
    const start = i * blockSize;
    const end = Math.min(channel.length, start + blockSize);
    let max = 0;
    for (let j = start; j < end; j += Math.max(1, Math.floor(blockSize / 32))) {
      const abs = Math.abs(channel[j]);
      if (abs > max) max = abs;
    }
    peaks.push(Math.min(1, max));
  }
  return peaks;
}

/**
 * Encodes an AudioBuffer (or Float32Array mono/stereo) into a standard 16-bit PCM WAV Blob.
 */
export function encodeWavBlob(channels: Float32Array[], sampleRate: number): Blob {
  const numChannels = channels.length;
  const length = channels[0].length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Manages scheduled Web Audio sources during timeline playback so audio tracks,
 * extracted audio, AI-denoised clips, and volume/fade envelopes stay in sync.
 */
export class TimelineAudioPlayer {
  private activeNodes: AudioBufferSourceNode[] = [];
  private decodedCache = new Map<string, AudioBuffer>();

  private async getBuffer(src: string, assetBuffer?: AudioBuffer): Promise<AudioBuffer | null> {
    if (assetBuffer && !this.decodedCache.has(src)) {
      this.decodedCache.set(src, assetBuffer);
    }
    const cached = this.decodedCache.get(src);
    if (cached) return cached;
    try {
      const res = await fetch(src);
      const ab = await res.arrayBuffer();
      const ctx = getAudioContext();
      const decoded = await ctx.decodeAudioData(ab);
      this.decodedCache.set(src, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  public async startPlayback(
    currentTime: number,
    tracks: Track[],
    clips: TimelineClip[],
    assets: Record<string, MediaAsset>
  ): Promise<void> {
    this.stop();
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const now = ctx.currentTime;

    for (const clip of clips) {
      if (clip.audioMuted) continue;
      const track = trackMap.get(clip.trackId);
      if (!track || track.muted) continue;
      if (clip.kind !== 'audio' && clip.kind !== 'video') continue;

      const clipEnd = clip.startTime + clip.duration;
      if (clipEnd <= currentTime) continue;

      const asset = clip.assetId ? assets[clip.assetId] : undefined;
      const src = clip.denoisedActive && clip.denoisedAudioSrc ? clip.denoisedAudioSrc : asset?.src;
      if (!src) continue;

      const buffer = await this.getBuffer(src, clip.denoisedActive ? undefined : asset?.audioBuffer);
      if (!buffer) continue;

      const sourceNode = ctx.createBufferSource();
      sourceNode.buffer = buffer;
      sourceNode.playbackRate.value = clip.speed;

      const gainNode = ctx.createGain();
      const localStart = Math.max(0, currentTime - clip.startTime);
      const delay = Math.max(0, clip.startTime - currentTime);
      const offsetInSource = clip.sourceOffset + localStart * clip.speed;
      const remainingDuration = Math.max(0.01, clip.duration - localStart);

      const evalVol = evaluateClipAtTime(clip, localStart).volume;
      const startAt = now + delay;

      gainNode.gain.setValueAtTime(Math.max(0, evalVol), startAt);
      if (clip.fadeIn > 0 && localStart < clip.fadeIn) {
        gainNode.gain.setValueAtTime(0.001, startAt);
        gainNode.gain.linearRampToValueAtTime(Math.max(0.001, evalVol), startAt + (clip.fadeIn - localStart));
      }
      if (clip.fadeOut > 0 && remainingDuration > 0.05) {
        const fadeStart = startAt + Math.max(0, remainingDuration - clip.fadeOut);
        gainNode.gain.setValueAtTime(Math.max(0.001, evalVol), fadeStart);
        gainNode.gain.linearRampToValueAtTime(0.0001, startAt + remainingDuration);
      }

      sourceNode.connect(gainNode);
      gainNode.connect(ctx.destination);

      if (offsetInSource < buffer.duration) {
        sourceNode.start(startAt, offsetInSource, remainingDuration * clip.speed);
        this.activeNodes.push(sourceNode);
      }
    }
  }

  public stop(): void {
    for (const node of this.activeNodes) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeNodes = [];
  }
}
