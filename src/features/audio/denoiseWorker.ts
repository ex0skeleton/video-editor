/**
 * Off-Thread Spectral Audio AI Denoiser Worker
 * Performs:
 * 1) 1st-order Voice High-Pass Filter (~85 Hz) to remove rumble/AC hum
 * 2) Hann-windowed STFT Overlap-Add Spectral Subtraction + Wiener Soft Gate
 *    using quietest percentile frames as an adaptive noise floor profile
 * Runs completely in a Web Worker so potato laptops never stutter!
 */

function fftRadix2(re: Float32Array, im: Float32Array, inverse: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((2 * Math.PI) / len) * (inverse ? 1 : -1);
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

self.addEventListener('message', (event: MessageEvent) => {
  const { type, samples, sampleRate, strength } = event.data as {
    type: 'denoise';
    samples: Float32Array;
    sampleRate: number;
    strength: number; // 0..1
  };

  if (type !== 'denoise') return;

  try {
    const n = samples.length;
    const fftSize = 512;
    const hop = 256;

    self.postMessage({ type: 'progress', progress: 15, detail: 'Estimating ambient noise profile...' });

    // 1. High-pass filter (~85Hz)
    const hp = new Float32Array(n);
    const rc = 1 / (2 * Math.PI * 85);
    const dt = 1 / sampleRate;
    const alpha = rc / (rc + dt);
    let prevIn = 0;
    let prevOut = 0;
    for (let i = 0; i < n; i++) {
      const y = alpha * (prevOut + samples[i] - prevIn);
      hp[i] = y;
      prevIn = samples[i];
      prevOut = y;
    }

    // Hann window
    const win = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / fftSize));
    }

    const numFrames = Math.max(1, Math.floor((n - fftSize) / hop) + 1);
    const frameEnergies = new Float32Array(numFrames);
    const re = new Float32Array(fftSize);
    const im = new Float32Array(fftSize);

    // Estimate noise floor from quietest 15% of frames
    for (let f = 0; f < numFrames; f++) {
      const offset = f * hop;
      let energy = 0;
      for (let i = 0; i < fftSize; i++) {
        const s = hp[offset + i] || 0;
        energy += s * s;
      }
      frameEnergies[f] = energy;
    }

    const sortedIdx = Array.from({ length: numFrames }, (_, idx) => idx).sort(
      (a, b) => frameEnergies[a] - frameEnergies[b]
    );
    const noiseCount = Math.max(1, Math.floor(numFrames * 0.15));
    const noiseMag = new Float32Array(fftSize / 2 + 1);

    for (let k = 0; k < noiseCount; k++) {
      const offset = sortedIdx[k] * hop;
      for (let i = 0; i < fftSize; i++) {
        re[i] = (hp[offset + i] || 0) * win[i];
        im[i] = 0;
      }
      fftRadix2(re, im, false);
      for (let b = 0; b <= fftSize / 2; b++) {
        noiseMag[b] += Math.hypot(re[b], im[b]) / noiseCount;
      }
    }

    self.postMessage({ type: 'progress', progress: 55, detail: 'Applying spectral Wiener denoising...' });

    const out = new Float32Array(n);
    const norm = new Float32Array(n);
    const overSub = 1.0 + strength * 2.1;
    const spectralFloor = 0.08;

    for (let f = 0; f < numFrames; f++) {
      const offset = f * hop;
      for (let i = 0; i < fftSize; i++) {
        re[i] = (hp[offset + i] || 0) * win[i];
        im[i] = 0;
      }
      fftRadix2(re, im, false);

      for (let b = 0; b <= fftSize / 2; b++) {
        const mag = Math.hypot(re[b], im[b]);
        const cleanMag = Math.max(mag - overSub * noiseMag[b], spectralFloor * mag);
        const gain = mag > 1e-8 ? cleanMag / mag : 1;
        re[b] *= gain;
        im[b] *= gain;
        if (b > 0 && b < fftSize / 2) {
          re[fftSize - b] *= gain;
          im[fftSize - b] *= gain;
        }
      }

      fftRadix2(re, im, true);
      for (let i = 0; i < fftSize && offset + i < n; i++) {
        out[offset + i] += re[i] * win[i];
        norm[offset + i] += win[i] * win[i];
      }
    }

    for (let i = 0; i < n; i++) {
      out[i] = norm[i] > 1e-4 ? Math.max(-1, Math.min(1, out[i] / norm[i])) : hp[i];
    }

    (self as unknown as { postMessage: (msg: unknown, transfer?: Transferable[]) => void }).postMessage(
      { type: 'done', cleaned: out },
      [out.buffer]
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Spectral denoise failed.',
    });
  }
});
