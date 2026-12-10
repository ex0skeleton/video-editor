import { HardwareProfile } from '../types/editor';

/**
 * Probes available GPU, WebGPU, WebGL2, WebCodecs hardware encoding, CPU threads, and device RAM
 * so the editor can utilize full hardware acceleration on strong machines OR automatically
 * recommend Potato / Low-End Safe defaults on modest laptops.
 */
export async function detectHardwareProfile(): Promise<HardwareProfile> {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
    ? navigator.hardwareConcurrency
    : 2;

  const navWithMem = navigator as Navigator & { deviceMemory?: number };
  const memoryGb = typeof navWithMem.deviceMemory === 'number' ? navWithMem.deviceMemory : null;

  // 1. Probe WebGPU (iGPU / dGPU compute acceleration)
  let hasWebGPU = false;
  let gpuAdapterName = 'Unavailable';
  try {
    const navGpu = navigator as Navigator & {
      gpu?: { requestAdapter: (opts?: { powerPreference?: string }) => Promise<{ info?: { description?: string; vendor?: string; architecture?: string } } | null> };
    };
    if (navGpu.gpu) {
      const adapter = await navGpu.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (adapter) {
        hasWebGPU = true;
        const info = adapter.info;
        gpuAdapterName = info?.description || info?.architecture || info?.vendor || 'WebGPU Adapter';
      }
    }
  } catch {
    hasWebGPU = false;
  }

  // 2. Probe WebGL2 renderer
  let hasWebGL2 = false;
  let webglRenderer = 'Canvas2D Fallback';
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2', { powerPreference: 'high-performance' });
    if (gl) {
      hasWebGL2 = true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        webglRenderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || 'WebGL2 GPU');
      } else {
        webglRenderer = 'WebGL2 Accelerated';
      }
    }
  } catch {
    hasWebGL2 = false;
  }

  // 3. Probe WebCodecs VideoEncoder + Hardware preference
  const hasWebCodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
  let hasHardwareVideoEncoder = false;
  if (hasWebCodecs) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: 'avc1.42E01E',
        width: 1280,
        height: 720,
        bitrate: 2_500_000,
        framerate: 30,
        hardwareAcceleration: 'prefer-hardware',
      });
      hasHardwareVideoEncoder = Boolean(support.supported);
    } catch {
      hasHardwareVideoEncoder = false;
    }
  }

  const lowerRenderer = webglRenderer.toLowerCase();
  const isSoftwareGl =
    lowerRenderer.includes('swiftshader') ||
    lowerRenderer.includes('llvmpipe') ||
    lowerRenderer.includes('software');

  const isLowEndDevice =
    cores <= 4 ||
    (memoryGb !== null && memoryGb <= 4) ||
    !hasWebGL2 ||
    isSoftwareGl;

  let tierLabel: HardwareProfile['tierLabel'] = 'Balanced';
  if (isLowEndDevice) {
    tierLabel = 'Potato / Low-End Safe';
  } else if ((hasWebGPU || hasWebGL2) && cores >= 8 && (memoryGb === null || memoryGb >= 8)) {
    tierLabel = 'High Performance';
  }

  return {
    cores,
    memoryGb,
    hasWebGPU,
    gpuAdapterName,
    hasWebGL2,
    webglRenderer,
    hasWebCodecs,
    hasHardwareVideoEncoder,
    isLowEndDevice,
    tierLabel,
  };
}
