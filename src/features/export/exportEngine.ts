import { AspectRatioPreset, MediaAsset, TimelineClip, Track } from '../../core/types/editor';
import { getCanvasDimensions, yieldToMain } from '../../core/utils/timecode';
import { MediaElementPool, renderFrame } from '../../core/engine/compositor';
import { WebGLEffectsProcessor } from '../../core/engine/webglEffects';
import { encodeWavBlob, getAudioContext } from '../../core/engine/audioEngine';
import { evaluateClipAtTime } from '../../core/engine/keyframeEngine';

export type ExportFormat = 'mp4' | 'webm' | 'wav';

export interface ExportOptions {
  format: ExportFormat;
  height: 480 | 720 | 1080 | 2160;
  fps: 24 | 30 | 60;
  bitrateMbps: number;
  aspectRatio: AspectRatioPreset;
  useWebGL: boolean;
  fileName: string;
  onProgress: (pct: number, stage: string) => void;
  signal: AbortSignal;
}

/**
 * Mixes all unmuted timeline audio tracks offline using OfflineAudioContext.
 * Returns null if there are no audio clips or total duration is 0.
 */
async function renderMixedAudioOffline(
  duration: number,
  tracks: Track[],
  clips: TimelineClip[],
  assets: Record<string, MediaAsset>
): Promise<AudioBuffer | null> {
  if (duration <= 0) return null;
  const sampleRate = 48000;
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const audioClips = clips.filter((c) => {
    if (c.audioMuted) return false;
    const tr = trackMap.get(c.trackId);
    if (!tr || tr.muted) return false;
    return (c.kind === 'audio' || c.kind === 'video') && Boolean(c.assetId);
  });

  if (audioClips.length === 0) return null;

  const offline = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate);
  const ctx = getAudioContext();

  for (const clip of audioClips) {
    const asset = clip.assetId ? assets[clip.assetId] : undefined;
    const src = clip.denoisedActive && clip.denoisedAudioSrc ? clip.denoisedAudioSrc : asset?.src;
    if (!src) continue;

    let buffer: AudioBuffer | null = !clip.denoisedActive && asset?.audioBuffer ? asset.audioBuffer : null;
    if (!buffer) {
      try {
        const res = await fetch(src);
        const ab = await res.arrayBuffer();
        buffer = await ctx.decodeAudioData(ab);
      } catch {
        continue;
      }
    }

    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = clip.speed;

    const gain = offline.createGain();
    const vol = evaluateClipAtTime(clip, 0).volume;
    gain.gain.setValueAtTime(Math.max(0, vol), clip.startTime);

    if (clip.fadeIn > 0) {
      gain.gain.setValueAtTime(0.0001, clip.startTime);
      gain.gain.linearRampToValueAtTime(Math.max(0.001, vol), clip.startTime + clip.fadeIn);
    }
    if (clip.fadeOut > 0 && clip.duration > clip.fadeOut) {
      const fadeAt = clip.startTime + clip.duration - clip.fadeOut;
      gain.gain.setValueAtTime(Math.max(0.001, vol), fadeAt);
      gain.gain.linearRampToValueAtTime(0.0001, clip.startTime + clip.duration);
    }

    source.connect(gain);
    gain.connect(offline.destination);
    if (clip.sourceOffset < buffer.duration) {
      source.start(clip.startTime, clip.sourceOffset, clip.duration * clip.speed);
    }
  }

  return offline.startRendering();
}

/**
 * Offline frame-by-frame video/audio exporter.
 * Uses WebCodecs + mp4-muxer for crisp MP4 (hardware-accelerated when available),
 * or falls back cleanly to WebM MediaRecorder / WAV audio export.
 */
export async function exportTimeline(
  tracks: Track[],
  clips: TimelineClip[],
  assets: Record<string, MediaAsset>,
  totalDuration: number,
  options: ExportOptions
): Promise<{ blob: Blob; ext: string }> {
  const duration = Math.max(0.5, totalDuration);
  const { width, height } = getCanvasDimensions(options.aspectRatio, options.height);

  // Audio-only WAV export
  if (options.format === 'wav') {
    options.onProgress(20, 'Mixing multi-track audio offline...');
    const mixed = await renderMixedAudioOffline(duration, tracks, clips, assets);
    if (!mixed) {
      throw new Error('No playable audio tracks found on the timeline.');
    }
    options.onProgress(85, 'Encoding 16-bit PCM WAV...');
    const channels = [mixed.getChannelData(0), mixed.numberOfChannels > 1 ? mixed.getChannelData(1) : mixed.getChannelData(0)];
    const blob = encodeWavBlob(channels, mixed.sampleRate);
    options.onProgress(100, 'Done');
    return { blob, ext: 'wav' };
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D export canvas.');

  const pool = new MediaElementPool();
  const webgl = options.useWebGL ? new WebGLEffectsProcessor() : null;

  try {
    // 1. MP4 via WebCodecs + mp4-muxer (lazy imported)
    if (options.format === 'mp4' && typeof VideoEncoder !== 'undefined') {
      options.onProgress(5, 'Loading MP4 muxer & probing H.264 encoder...');
      const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');

      const encoderConfig: VideoEncoderConfig = {
        codec: 'avc1.4d002a', // H.264 Main Profile Level 4.2
        width,
        height,
        bitrate: options.bitrateMbps * 1_000_000,
        framerate: options.fps,
        hardwareAcceleration: 'prefer-hardware',
      };

      let support = await VideoEncoder.isConfigSupported(encoderConfig);
      if (!support.supported) {
        encoderConfig.codec = 'avc1.42001f';
        encoderConfig.hardwareAcceleration = 'no-preference';
        support = await VideoEncoder.isConfigSupported(encoderConfig);
      }

      if (!support.supported) {
        throw new Error('H.264 WebCodecs encoding is unavailable in this browser. Select WebM format instead.');
      }

      options.onProgress(10, 'Mixing timeline audio...');
      const mixedAudio = await renderMixedAudioOffline(duration, tracks, clips, assets);
      let hasEncodedAudio = false;
      if (mixedAudio && typeof AudioEncoder !== 'undefined') {
        const audioSupport = await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          sampleRate: mixedAudio.sampleRate,
          numberOfChannels: 2,
          bitrate: 128_000,
        });
        hasEncodedAudio = Boolean(audioSupport.supported);
      }

      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: { codec: 'avc', width, height },
        audio: hasEncodedAudio && mixedAudio
          ? { codec: 'aac', numberOfChannels: 2, sampleRate: mixedAudio.sampleRate }
          : undefined,
        fastStart: 'in-memory',
      });

      let encodeError: Error | null = null;
      const videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => {
          encodeError = e instanceof Error ? e : new Error('VideoEncoder error');
        },
      });
      videoEncoder.configure(encoderConfig);

      // Encode audio track if supported
      if (hasEncodedAudio && mixedAudio) {
        const audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => {
            encodeError = e instanceof Error ? e : new Error('AudioEncoder error');
          },
        });
        audioEncoder.configure({
          codec: 'mp4a.40.2',
          sampleRate: mixedAudio.sampleRate,
          numberOfChannels: 2,
          bitrate: 128_000,
        });

        const ch0 = mixedAudio.getChannelData(0);
        const ch1 = mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : ch0;
        const planar = new Float32Array(ch0.length * 2);
        planar.set(ch0, 0);
        planar.set(ch1, ch0.length);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: mixedAudio.sampleRate,
          numberOfFrames: ch0.length,
          numberOfChannels: 2,
          timestamp: 0,
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
        await audioEncoder.flush();
        audioEncoder.close();
      }

      // Render every frame offline accurately (even on potato PCs!)
      const totalFrames = Math.max(1, Math.ceil(duration * options.fps));
      const frameDurationUs = Math.round(1_000_000 / options.fps);

      for (let f = 0; f < totalFrames; f++) {
        if (options.signal.aborted) {
          videoEncoder.close();
          throw new Error('Export cancelled by user.');
        }
        if (encodeError) throw encodeError;

        const t = f / options.fps;
        await renderFrame({
          ctx,
          width,
          height,
          time: t,
          tracks,
          clips,
          assets,
          pool,
          webgl,
          useWebGL: options.useWebGL,
          preferProxy: false, // Export ALWAYS uses original full-quality sources
          isPlaying: false,
          awaitSeek: true,
        });

        const vf = new VideoFrame(canvas, {
          timestamp: f * frameDurationUs,
          duration: frameDurationUs,
        });
        videoEncoder.encode(vf, { keyFrame: f % (options.fps * 2) === 0 });
        vf.close();

        if (f % 3 === 0) {
          options.onProgress(
            15 + Math.round((f / totalFrames) * 80),
            `Rendering frame ${f + 1} / ${totalFrames} (${width}x${height})`
          );
          await yieldToMain();
        }
      }

      options.onProgress(96, 'Finalizing MP4 container...');
      await videoEncoder.flush();
      videoEncoder.close();
      muxer.finalize();
      options.onProgress(100, 'Export complete!');
      return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
    }

    // 2. WebM MediaRecorder Fallback (works universally without H.264 WebCodecs)
    options.onProgress(10, 'Starting WebM real-time canvas export...');
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';

    const stream = canvas.captureStream(options.fps);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: options.bitrateMbps * 1_000_000,
    });

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const totalFrames = Math.max(1, Math.ceil(duration * options.fps));
    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      recorder.onerror = () => reject(new Error('WebM MediaRecorder encoding error'));
      recorder.start(250);

      let f = 0;
      const stepMs = 1000 / options.fps;
      const runStep = async () => {
        if (options.signal.aborted) {
          recorder.stop();
          reject(new Error('Export cancelled by user.'));
          return;
        }
        if (f >= totalFrames) {
          recorder.stop();
          return;
        }
        const t = f / options.fps;
        await renderFrame({
          ctx,
          width,
          height,
          time: t,
          tracks,
          clips,
          assets,
          pool,
          webgl,
          useWebGL: options.useWebGL,
          preferProxy: false,
          isPlaying: false,
          awaitSeek: true,
        });
        options.onProgress(
          12 + Math.round((f / totalFrames) * 85),
          `Encoding WebM frame ${f + 1} / ${totalFrames}`
        );
        f++;
        setTimeout(() => void runStep(), Math.max(4, stepMs * 0.6));
      };
      void runStep();
    });

    options.onProgress(100, 'Export complete!');
    return { blob, ext: 'webm' };
  } finally {
    pool.clear();
    webgl?.dispose();
  }
}
