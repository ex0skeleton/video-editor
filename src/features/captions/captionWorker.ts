/**
 * Off-Thread Whisper AI Transcription Worker
 * - Dynamically loads Transformers.js only when user triggers AI Captions
 * - Selects WebGPU when available, falling back to WASM CPU
 * - Reports download/inference progress and clear failure reasons
 */

let transcriber: ((audio: Float32Array, opts?: unknown) => Promise<{
  text?: string;
  chunks?: Array<{ text: string; timestamp: [number, number | null] }>;
}>) | null = null;

self.addEventListener('message', async (event: MessageEvent) => {
  const { type, audioPcm } = event.data as {
    type: 'transcribe';
    audioPcm: Float32Array;
  };

  if (type !== 'transcribe') return;

  try {
    if (!transcriber) {
      let device: 'webgpu' | 'wasm' = 'wasm';
      try {
        const navGpu = (self as unknown as { navigator?: { gpu?: { requestAdapter: () => Promise<unknown> } } }).navigator?.gpu;
        if (navGpu && (await navGpu.requestAdapter())) {
          device = 'webgpu';
        }
      } catch {
        device = 'wasm';
      }

      self.postMessage({
        type: 'progress',
        progress: 18,
        detail: `Loading Whisper AI runtime (${device.toUpperCase()})...`,
      });

      const transformersUrl = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/+esm';
      const mod = await import(/* @vite-ignore */ transformersUrl);

      transcriber = await mod.pipeline(
        'automatic-speech-recognition',
        'onnx-community/whisper-tiny.en',
        {
          device,
          progress_callback: (p: { progress?: number }) => {
            if (typeof p.progress === 'number') {
              self.postMessage({
                type: 'progress',
                progress: Math.round(20 + p.progress * 0.68),
                detail: `Downloading Whisper Tiny AI model (${Math.round(p.progress)}%)...`,
              });
            }
          },
        }
      );
    }

    self.postMessage({
      type: 'progress',
      progress: 92,
      detail: 'Transcribing audio stream into timed captions...',
    });

    const result = await transcriber!(audioPcm, {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
    });

    const segments =
      result.chunks && result.chunks.length > 0
        ? result.chunks.map((c) => ({
            start: c.timestamp?.[0] ?? 0,
            end: c.timestamp?.[1] ?? (c.timestamp?.[0] ?? 0) + 2.5,
            text: c.text.trim(),
          }))
        : result.text?.trim()
          ? [{ start: 0, end: Math.max(2, audioPcm.length / 16000), text: result.text.trim() }]
          : [];

    self.postMessage({ type: 'done', segments });
  } catch (err) {
    transcriber = null;
    self.postMessage({
      type: 'error',
      message:
        err instanceof Error
          ? err.message
          : 'Failed to download or run Whisper AI model.',
    });
  }
});
