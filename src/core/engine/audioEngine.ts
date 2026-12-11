import { MediaAsset, TimelineClip, Track } from '../types/editor';
import { evaluateClipAtTime } from './keyframeEngine';

/**
 * Web Audio API Engine
 * Handles waveform peak extraction, DAW-style continuous multi-track audio syncing
 * (so cut/deleted audio stops immediately and post-cut portions always start on cue),
 * audio extraction, and PCM <-> WAV encoding.
 */

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedAudioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
  view.setUint8(8, 87); // 'W'
  view.setUint8(9, 65); // 'A'
  view.setUint8(10, 86); // 'V'
  view.setUint8(11, 69); // 'E'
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

interface ActiveAudioEntry {
  node: AudioBufferSourceNode;
  gain: GainNode;
  src: string;
  clipStart: number;
  clipDuration: number;
  sourceOffset: number;
  speed: number;
  startedTimelineTime: number;
  startedCtxTime: number;
}

/**
 * Reconciles Web Audio playback continuously against the current timeline state & playhead:
 * - Immediately stops any clip that ended, was cut/deleted, muted, or entered a gap.
 * - Immediately starts any clip whose [startTime, startTime + duration) window covers `currentTime`.
 * - Handles playhead jumps/scrubs while playing without leaving stale audio running.
 */
export class TimelineAudioPlayer {
  private activeEntries = new Map<string, ActiveAudioEntry>();
  private loadingClips = new Set<string>();
  private decodedCache = new Map<string, AudioBuffer>();
  private playbackEpoch = 0;
  private latestTime = 0;

  private getCachedBuffer(src: string, assetBuffer?: AudioBuffer): AudioBuffer | null {
    if (assetBuffer && !this.decodedCache.has(src)) {
      this.decodedCache.set(src, assetBuffer);
    }
    return this.decodedCache.get(src) ?? null;
  }

  private async loadBuffer(src: string, assetBuffer?: AudioBuffer): Promise<AudioBuffer | null> {
    const syncCached = this.getCachedBuffer(src, assetBuffer);
    if (syncCached) return syncCached;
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

  private computeLiveGain(clip: TimelineClip, localTime: number): number {
    let vol = Math.max(0, evaluateClipAtTime(clip, localTime).volume);
    if (clip.fadeIn > 0 && localTime < clip.fadeIn) {
      vol *= Math.max(0, localTime / clip.fadeIn);
    }
    const rem = clip.duration - localTime;
    if (clip.fadeOut > 0 && rem < clip.fadeOut) {
      vol *= Math.max(0, rem / clip.fadeOut);
    }
    return vol;
  }

  private stopEntry(clipId: string): void {
    const entry = this.activeEntries.get(clipId);
    if (!entry) return;
    this.activeEntries.delete(clipId);
    try {
      entry.node.onended = null;
      entry.node.stop();
      entry.node.disconnect();
      entry.gain.disconnect();
    } catch {
      // Node already stopped
    }
  }

  /**
   * Synchronizes active audio nodes with the current playhead and clip list.
   * Safe to call on every animation frame during playback.
   */
  public sync(
    currentTime: number,
    isPlaying: boolean,
    tracks: Track[],
    clips: TimelineClip[],
    assets: Record<string, MediaAsset>
  ): void {
    this.latestTime = currentTime;

    if (!isPlaying) {
      this.stop();
      return;
    }

    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const desiredMap = new Map<string, { clip: TimelineClip; src: string; assetBuffer?: AudioBuffer }>();

    for (const clip of clips) {
      if (clip.audioMuted) continue;
      if (clip.kind !== 'audio' && clip.kind !== 'video') continue;
      const track = trackMap.get(clip.trackId);
      if (!track || track.muted) continue;

      if (currentTime < clip.startTime || currentTime >= clip.startTime + clip.duration) {
        continue;
      }

      const asset = clip.assetId ? assets[clip.assetId] : undefined;
      const src = clip.denoisedActive && clip.denoisedAudioSrc ? clip.denoisedAudioSrc : asset?.src;
      if (!src) continue;

      desiredMap.set(clip.id, {
        clip,
        src,
        assetBuffer: clip.denoisedActive ? undefined : asset?.audioBuffer,
      });
    }

    // 1. Stop any active node that is no longer in range, was cut/deleted/muted, changed, or drifted > 0.25s
    for (const [clipId, entry] of Array.from(this.activeEntries.entries())) {
      const desired = desiredMap.get(clipId);
      if (!desired) {
        this.stopEntry(clipId);
        continue;
      }

      const { clip, src } = desired;
      const paramsChanged =
        entry.src !== src ||
        Math.abs(entry.clipStart - clip.startTime) > 0.01 ||
        Math.abs(entry.clipDuration - clip.duration) > 0.01 ||
        Math.abs(entry.sourceOffset - clip.sourceOffset) > 0.01 ||
        Math.abs(entry.speed - clip.speed) > 0.01;

      const expectedTimelineTime =
        entry.startedTimelineTime + (ctx.currentTime - entry.startedCtxTime);
      const drifted = Math.abs(expectedTimelineTime - currentTime) > 0.28;

      if (paramsChanged || drifted) {
        this.stopEntry(clipId);
      } else {
        const localTime = Math.max(0, currentTime - clip.startTime);
        const liveGain = this.computeLiveGain(clip, localTime);
        entry.gain.gain.setTargetAtTime(liveGain, ctx.currentTime, 0.015);
      }
    }

    // 2. Start any desired clip that isn't currently playing
    const epoch = this.playbackEpoch;
    for (const [clipId, { clip, src, assetBuffer }] of desiredMap.entries()) {
      if (this.activeEntries.has(clipId) || this.loadingClips.has(clipId)) continue;

      const syncBuffer = this.getCachedBuffer(src, assetBuffer);
      if (syncBuffer) {
        this.startClipNode(clip, src, syncBuffer, currentTime);
      } else {
        this.loadingClips.add(clipId);
        void this.loadBuffer(src, assetBuffer).then((buffer) => {
          this.loadingClips.delete(clipId);
          if (!buffer || epoch !== this.playbackEpoch) return;
          const tNow = this.latestTime;
          if (tNow >= clip.startTime && tNow < clip.startTime + clip.duration) {
            this.startClipNode(clip, src, buffer, tNow);
          }
        });
      }
    }
  }

  private startClipNode(
    clip: TimelineClip,
    src: string,
    buffer: AudioBuffer,
    timelineTime: number
  ): void {
    const ctx = getAudioContext();
    const localTime = Math.max(0, timelineTime - clip.startTime);
    const offsetInSource = clip.sourceOffset + localTime * clip.speed;
    const remainingTimeline = Math.max(0.01, clip.duration - localTime);
    const sourcePlayDuration = remainingTimeline * clip.speed;

    if (offsetInSource >= buffer.duration - 0.005) return;

    const sourceNode = ctx.createBufferSource();
    sourceNode.buffer = buffer;
    sourceNode.playbackRate.value = clip.speed;

    const gainNode = ctx.createGain();
    const initialGain = this.computeLiveGain(clip, localTime);
    const startAt = ctx.currentTime;
    gainNode.gain.setValueAtTime(initialGain, startAt);

    sourceNode.connect(gainNode);
    gainNode.connect(ctx.destination);

    const clampedDuration = Math.min(sourcePlayDuration, buffer.duration - offsetInSource);
    if (clampedDuration <= 0.005) return;

    sourceNode.onended = () => {
      const current = this.activeEntries.get(clip.id);
      if (current && current.node === sourceNode) {
        this.activeEntries.delete(clip.id);
      }
    };

    sourceNode.start(startAt, offsetInSource, clampedDuration);
    this.activeEntries.set(clip.id, {
      node: sourceNode,
      gain: gainNode,
      src,
      clipStart: clip.startTime,
      clipDuration: clip.duration,
      sourceOffset: clip.sourceOffset,
      speed: clip.speed,
      startedTimelineTime: timelineTime,
      startedCtxTime: startAt,
    });
  }

  public stop(): void {
    this.playbackEpoch++;
    this.loadingClips.clear();
    for (const clipId of Array.from(this.activeEntries.keys())) {
      this.stopEntry(clipId);
    }
  }
}
