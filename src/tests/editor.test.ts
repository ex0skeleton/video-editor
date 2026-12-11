// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { evaluateClipAtTime, interpolateKeyframeProperty, applyEasing } from '../core/engine/keyframeEngine';
import { evaluateTextAnimation } from '../core/engine/compositor';
import { computePlaybackTime, formatRulerTick, formatSrtTime, formatTimecode, getCanvasDimensions } from '../core/utils/timecode';
import { encodeWavBlob, TimelineAudioPlayer } from '../core/engine/audioEngine';
import { loadSectionWithNotice } from '../core/utils/lazyLoader';
import { MediaAsset, TimelineClip, Track, createDefaultEffects, createDefaultTransform } from '../core/types/editor';

function makeDummyClip(): TimelineClip {
  return {
    id: 'clip_1',
    trackId: 'track_video',
    assetId: 'asset_1',
    kind: 'video',
    name: 'Test Clip',
    startTime: 0,
    duration: 4,
    sourceOffset: 0,
    speed: 1,
    volume: 1,
    fadeIn: 0,
    fadeOut: 0,
    transform: createDefaultTransform(),
    effects: createDefaultEffects(),
    transitionIn: { type: 'none', duration: 0.5 },
    transitionOut: { type: 'none', duration: 0.5 },
    keyframes: [
      { id: 'kf1', time: 0, property: 'scale', value: 1, easing: 'linear' },
      { id: 'kf2', time: 2, property: 'scale', value: 2, easing: 'linear' },
      { id: 'kf3', time: 0, property: 'blur', value: 0, easing: 'easeInOut' },
      { id: 'kf4', time: 2, property: 'blur', value: 20, easing: 'easeInOut' },
    ],
  };
}

describe('Timecode & Geometry Utilities', () => {
  it('formats SMPTE timecode accurately', () => {
    expect(formatTimecode(0, 30)).toBe('00:00:00:00');
    expect(formatTimecode(1.5, 30)).toBe('00:00:01:15');
    expect(formatTimecode(65, 30)).toBe('00:01:05:00');
  });

  it('formats ruler ticks and SRT timestamps', () => {
    expect(formatRulerTick(2, 30)).toBe('00:02');
    expect(formatRulerTick(1.5, 30)).toBe('15f');
    expect(formatSrtTime(62.345)).toBe('00:01:02,345');
  });

  it('computes even canvas dimensions for aspect presets', () => {
    expect(getCanvasDimensions('16:9', 1080)).toEqual({ width: 1920, height: 1080 });
    expect(getCanvasDimensions('9:16', 1080)).toEqual({ width: 608, height: 1080 });
    expect(getCanvasDimensions('1:1', 720)).toEqual({ width: 720, height: 720 });
    expect(getCanvasDimensions('4:5', 1000)).toEqual({ width: 800, height: 1000 });
  });

  it('keeps master playback clock at 1.0x even when frames are throttled to 24fps', () => {
    const anchorTimeline = 1.0;
    const anchorWall = 1000;
    const t1 = computePlaybackTime(anchorTimeline, anchorWall, 1042);
    const t2 = computePlaybackTime(anchorTimeline, anchorWall, 1084);
    const t3 = computePlaybackTime(anchorTimeline, anchorWall, 2000);
    expect(t1).toBeCloseTo(1.042, 4);
    expect(t2).toBeCloseTo(1.084, 4);
    expect(t3).toBeCloseTo(2.0, 4);
  });
});

describe('Keyframe Engine', () => {
  it('interpolates linear and eased keyframes accurately', () => {
    const clip = makeDummyClip();
    expect(interpolateKeyframeProperty(clip.keyframes, 'scale', 0, 1)).toBe(1);
    expect(interpolateKeyframeProperty(clip.keyframes, 'scale', 1, 1)).toBeCloseTo(1.5, 4);
    expect(interpolateKeyframeProperty(clip.keyframes, 'scale', 2, 1)).toBe(2);

    const evalMid = evaluateClipAtTime(clip, 1);
    expect(evalMid.scale).toBeCloseTo(1.5, 4);
    expect(evalMid.blur).toBeCloseTo(10, 4);
  });

  it('bounds bounce easing within [0, 1]', () => {
    for (let t = 0; t <= 1; t += 0.1) {
      const val = applyEasing(t, 'bounce');
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThanOrEqual(1.01);
    }
  });
});

describe('Text Animations', () => {
  it('evaluates fadeIn, fadeOut, bounceIn, bounceOut, and typewriter', () => {
    const fadeStart = evaluateTextAnimation('fadeIn', 1, 0, 4);
    expect(fadeStart.opacity).toBe(0);

    const fadeMid = evaluateTextAnimation('fadeIn', 1, 0.5, 4);
    expect(fadeMid.opacity).toBeCloseTo(0.5, 4);

    const fadeEnd = evaluateTextAnimation('fadeOut', 1, 4, 4);
    expect(fadeEnd.opacity).toBe(0);

    const bounceInStart = evaluateTextAnimation('bounceIn', 0.8, 0, 4);
    expect(bounceInStart.scale).toBeCloseTo(0.25, 2);

    const bounceOutEnd = evaluateTextAnimation('bounceOut', 0.8, 4, 4);
    expect(bounceOutEnd.scale).toBeCloseTo(0.25, 2);

    const typeMid = evaluateTextAnimation('typewriter', 1, 0.7, 4);
    expect(typeMid.visibleCharsRatio).toBeGreaterThan(0);
    expect(typeMid.visibleCharsRatio).toBeLessThan(1);
  });
});

describe('Audio WAV Encoder', () => {
  it('produces valid RIFF/WAVE headers for PCM audio export', async () => {
    const pcm = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const blob = encodeWavBlob([pcm], 44100);
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + pcm.length * 2);

    const ab = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    const view = new DataView(ab);
    const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
    const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
    expect(riff).toBe('RIFF');
    expect(wave).toBe('WAVE');
    expect(view.getUint32(24, true)).toBe(44100);
  });
});

describe('Lazy Loader & Failure Notifications', () => {
  it('pushes loading and success notifications on dynamic import', async () => {
    const push = vi.fn(() => 'n1');
    const update = vi.fn();
    const dismiss = vi.fn();

    const res = await loadSectionWithNotice(
      'test_mod_ok',
      'Test Module',
      async () => ({ ok: true }),
      { push, update, dismiss }
    );

    expect(res.ok).toBe(true);
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ type: 'loading', title: 'Loading Test Module...' }));
    expect(update).toHaveBeenCalledWith('n1', expect.objectContaining({ type: 'success', progress: 100 }));
  });

  it('pushes explicit failure notification with retryAction when module load fails', async () => {
    const push = vi.fn(() => 'n2');
    const update = vi.fn();
    const dismiss = vi.fn();

    await expect(
      loadSectionWithNotice(
        'test_mod_fail',
        'Failing AI Module',
        async () => {
          throw new Error('Network offline');
        },
        { push, update, dismiss }
      )
    ).rejects.toThrow('Network offline');

    expect(update).toHaveBeenCalledWith(
      'n2',
      expect.objectContaining({
        type: 'error',
        title: 'Failed to load Failing AI Module',
        retryAction: expect.any(Function),
      })
    );
  });
});

describe('TimelineAudioPlayer DAW Sync (Cut & Post-Cut Playback)', () => {
  it('stops audio during cut gaps and resumes at exact sourceOffset for post-cut clips', () => {
    const startedCalls: Array<{ when: number; offset: number; dur: number }> = [];
    const stoppedCount = { value: 0 };

    const mockGain = {
      gain: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    };

    const mockAudioCtx = {
      state: 'running',
      currentTime: 10,
      destination: {},
      resume: vi.fn(async () => {}),
      createGain: vi.fn(() => mockGain),
      createBufferSource: vi.fn(() => ({
        buffer: null,
        playbackRate: { value: 1 },
        onended: null as null | (() => void),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn((when: number, offset: number, dur: number) => {
          startedCalls.push({ when, offset, dur });
        }),
        stop: vi.fn(() => {
          stoppedCount.value += 1;
        }),
      })),
    };

    (window as unknown as { AudioContext: unknown }).AudioContext = vi.fn(() => mockAudioCtx);

    const tracks: Track[] = [
      { id: 'track_audio', name: 'Audio', kind: 'audio', muted: false, hidden: false, locked: false },
    ];
    const mockBuffer = { duration: 5.0, numberOfChannels: 1, sampleRate: 22050 } as unknown as AudioBuffer;
    const assets: Record<string, MediaAsset> = {
      a1: {
        id: 'a1',
        name: 'voice.wav',
        kind: 'audio',
        src: 'blob:voice',
        mimeType: 'audio/wav',
        duration: 5.0,
        width: 0,
        height: 0,
        hasAudio: true,
        fileSize: 1000,
        audioBuffer: mockBuffer,
      },
    };

    const clips: TimelineClip[] = [
      {
        ...makeDummyClip(),
        id: 'part_left',
        trackId: 'track_audio',
        assetId: 'a1',
        kind: 'audio',
        startTime: 0,
        duration: 1.5,
        sourceOffset: 0,
      },
      {
        ...makeDummyClip(),
        id: 'part_right',
        trackId: 'track_audio',
        assetId: 'a1',
        kind: 'audio',
        startTime: 3.0,
        duration: 2.0,
        sourceOffset: 3.0,
      },
    ];

    const player = new TimelineAudioPlayer();

    player.sync(0.2, true, tracks, clips, assets);
    expect(startedCalls.length).toBe(1);
    expect(startedCalls[0].offset).toBeCloseTo(0.2, 3);
    expect(startedCalls[0].dur).toBeCloseTo(1.3, 3);

    mockAudioCtx.currentTime = 11.4;
    player.sync(1.6, true, tracks, clips, assets);
    expect(stoppedCount.value).toBe(1);
    expect(startedCalls.length).toBe(1);

    mockAudioCtx.currentTime = 12.85;
    player.sync(3.05, true, tracks, clips, assets);
    expect(startedCalls.length).toBe(2);
    expect(startedCalls[1].offset).toBeCloseTo(3.05, 3);
    expect(startedCalls[1].dur).toBeCloseTo(1.95, 3);

    player.sync(3.2, false, tracks, clips, assets);
    expect(stoppedCount.value).toBe(2);
  });
});
