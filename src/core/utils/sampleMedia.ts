import { MediaAsset } from '../types/editor';
import { generateId } from './timecode';
import { computeWaveformPeaks, encodeWavBlob, getAudioContext } from '../engine/audioEngine';

/**
 * Generates a lightweight procedural demo video (with synthesized audio) OR image/audio sample
 * right inside the browser so users can test every editor feature immediately without local files.
 */
export async function createSampleDemoVideo(): Promise<MediaAsset> {
  const width = 640;
  const height = 360;
  const durationSec = 5;
  const fps = 24;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Synthesize gentle ambient synth chord + speech-like formant pulse for Audio/AI Denoise/Captions testing
  const audioCtx = getAudioContext();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {});
  }

  const dest = audioCtx.createMediaStreamDestination();
  const osc1 = audioCtx.createOscillator();
  const osc2 = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc1.type = 'sine';
  osc2.type = 'triangle';
  osc1.frequency.setValueAtTime(220, audioCtx.currentTime);
  osc2.frequency.setValueAtTime(329.63, audioCtx.currentTime);
  gain.gain.setValueAtTime(0.14, audioCtx.currentTime);
  osc1.connect(gain);
  osc2.connect(gain);
  gain.connect(dest);
  osc1.start();
  osc2.start();

  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : 'video/webm';

  const recorder = new MediaRecorder(combinedStream, { mimeType });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const renderFrameAt = (t: number) => {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    const hue1 = (200 + t * 28) % 360;
    const hue2 = (260 + t * 22) % 360;
    grad.addColorStop(0, `hsl(${hue1}, 65%, 18%)`);
    grad.addColorStop(1, `hsl(${hue2}, 70%, 10%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Animated floating glass orbs
    for (let i = 0; i < 4; i++) {
      const px = width * 0.5 + Math.cos(t * 1.4 + i * 1.6) * 180;
      const py = height * 0.5 + Math.sin(t * 1.1 + i * 2.1) * 90;
      const r = 42 + i * 14;
      const orb = ctx.createRadialGradient(px, py, 4, px, py, r);
      orb.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
      orb.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 28px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FrostCut Sample Clip', width / 2, height / 2 - 12);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '500 15px monospace';
    ctx.fillText(`Time: ${t.toFixed(2)}s • 640x360`, width / 2, height / 2 + 22);
  };

  renderFrameAt(0);
  const thumbnailUrl = canvas.toDataURL('image/jpeg', 0.75);

  const blob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.start(100);
    const startMs = performance.now();
    const timer = setInterval(() => {
      const elapsed = (performance.now() - startMs) / 1000;
      if (elapsed >= durationSec) {
        clearInterval(timer);
        osc1.stop();
        osc2.stop();
        recorder.stop();
        return;
      }
      renderFrameAt(elapsed);
    }, 1000 / fps);
  });

  const src = URL.createObjectURL(blob);

  // Build synthetic clean audio buffer for reliable waveform & AI Denoise demonstration
  const sampleRate = 22050;
  const totalSamples = sampleRate * durationSec;
  const pcm = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const envelope = Math.sin((t / durationSec) * Math.PI);
    const signal = 0.25 * Math.sin(2 * Math.PI * 220 * t) + 0.15 * Math.sin(2 * Math.PI * 330 * t);
    const subtleNoise = (Math.random() - 0.5) * 0.06;
    pcm[i] = (signal + subtleNoise) * envelope;
  }
  const ab = audioCtx.createBuffer(1, totalSamples, sampleRate);
  ab.copyToChannel(pcm, 0);
  const waveform = computeWaveformPeaks(ab, 90);

  return {
    id: generateId('asset'),
    name: 'FrostCut_Demo_Clip.webm',
    kind: 'video',
    src,
    mimeType: 'video/webm',
    duration: durationSec,
    width,
    height,
    hasAudio: true,
    thumbnailUrl,
    waveform,
    fileSize: blob.size,
    audioBuffer: ab,
  };
}

/**
 * Generates a Green-Screen sample overlay clip so users can test Chroma Key immediately.
 */
export async function createGreenScreenSampleImage(): Promise<MediaAsset> {
  const width = 640;
  const height = 360;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#00d24d';
  ctx.fillRect(0, 0, width, height);

  // Draw crisp foreground badge
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(width / 2 - 140, height / 2 - 55, 280, 110, 20);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 26px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CHROMA KEY TEST', width / 2, height / 2 - 10);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '500 14px Inter, system-ui, sans-serif';
  ctx.fillText('Enable Chroma Key to remove green', width / 2, height / 2 + 22);

  const dataUrl = canvas.toDataURL('image/png');
  return {
    id: generateId('asset'),
    name: 'Chroma_GreenScreen.png',
    kind: 'image',
    src: dataUrl,
    mimeType: 'image/png',
    duration: 4,
    width,
    height,
    hasAudio: false,
    thumbnailUrl: dataUrl,
    fileSize: dataUrl.length,
  };
}

/**
 * Generates a noisy audio sample clip so users can test AI Denoise immediately.
 */
export async function createNoisyAudioSample(): Promise<MediaAsset> {
  const durationSec = 4;
  const sampleRate = 22050;
  const length = durationSec * sampleRate;
  const pcm = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const tone =
      0.32 * Math.sin(2 * Math.PI * 261.63 * t) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 1.5 * t));
    const hiss = (Math.random() - 0.5) * 0.22;
    pcm[i] = Math.max(-1, Math.min(1, tone + hiss));
  }
  const wavBlob = encodeWavBlob([pcm], sampleRate);
  const src = URL.createObjectURL(wavBlob);
  const audioCtx = getAudioContext();
  const ab = audioCtx.createBuffer(1, length, sampleRate);
  ab.copyToChannel(pcm, 0);

  return {
    id: generateId('asset'),
    name: 'Noisy_Voice_Sample.wav',
    kind: 'audio',
    src,
    mimeType: 'audio/wav',
    duration: durationSec,
    width: 0,
    height: 0,
    hasAudio: true,
    waveform: computeWaveformPeaks(ab, 90),
    fileSize: wavBlob.size,
    audioBuffer: ab,
  };
}
