/**
 * Off-Thread AI Background Segmentation Worker
 * Follows Modern Web Guidance for custom ML inference:
 * - Only loads model weights on explicit user demand
 * - Probes WebGPU adapter first, falls back to WASM/CPU
 * - Reports download progress and explicit error details to main thread
 */

let segmenterPipeline: ((input: unknown) => Promise<unknown>) | null = null;

self.addEventListener('message', async (event: MessageEvent) => {
  const { type, imageDataUrl } = event.data as {
    type: 'load-and-segment';
    imageDataUrl?: string;
  };

  if (type !== 'load-and-segment') return;

  try {
    if (!segmenterPipeline) {
      self.postMessage({
        type: 'progress',
        progress: 12,
        detail: 'Checking WebGPU / WASM runtime for AI segmentation...',
      });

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
        progress: 28,
        detail: `Loading Transformers.js segmentation runtime (${device.toUpperCase()})...`,
      });

      const transformersUrl = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/+esm';
      const mod = await import(/* @vite-ignore */ transformersUrl);

      segmenterPipeline = await mod.pipeline('image-segmentation', 'briaai/RMBG-1.4', {
        device,
        progress_callback: (p: { progress?: number; status?: string }) => {
          if (typeof p.progress === 'number') {
            self.postMessage({
              type: 'progress',
              progress: Math.round(30 + p.progress * 0.65),
              detail: `Downloading AI Background Model (${Math.round(p.progress)}%)...`,
            });
          }
        },
      });
    }

    if (imageDataUrl && segmenterPipeline) {
      self.postMessage({
        type: 'progress',
        progress: 96,
        detail: 'Running foreground segmentation inference...',
      });
      await segmenterPipeline(imageDataUrl);
    }

    self.postMessage({ type: 'done' });
  } catch (err) {
    segmenterPipeline = null;
    self.postMessage({
      type: 'error',
      message:
        err instanceof Error
          ? err.message
          : 'Failed to load AI background removal model (network/CDN unavailable).',
    });
  }
});
