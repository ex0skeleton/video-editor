/**
 * Core Domain Types for FrostCut Studio
 * Defines tracks, clips, keyframes, transitions, effects, captions, and project configuration.
 */

export type SectionId =
  | 'assets'
  | 'text'
  | 'overlays'
  | 'effects'
  | 'transitions'
  | 'captions'
  | 'audio'
  | 'keyframes';

export type MediaKind = 'video' | 'image' | 'audio';

export type TrackKind = 'video' | 'overlay' | 'text' | 'audio';

export type EasingType = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'bounce';

export type KeyframeProperty =
  | 'x'
  | 'y'
  | 'scale'
  | 'rotation'
  | 'opacity'
  | 'blur'
  | 'volume';

export interface Keyframe {
  id: string;
  /** Time relative to the start of the clip on the timeline (in seconds) */
  time: number;
  property: KeyframeProperty;
  value: number;
  easing: EasingType;
}

export type TransitionType =
  | 'none'
  | 'crossDissolve'
  | 'dipToBlack'
  | 'dipToWhite'
  | 'slideLeft'
  | 'slideRight'
  | 'wipeLeft'
  | 'wipeUp'
  | 'zoomIn'
  | 'spinBlur';

export interface ClipTransition {
  type: TransitionType;
  /** Duration in seconds */
  duration: number;
}

export type TextAnimationType =
  | 'none'
  | 'fadeIn'
  | 'fadeOut'
  | 'fadeInOut'
  | 'bounceIn'
  | 'bounceOut'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'typewriter'
  | 'zoomPop'
  | 'glitchFlicker';

export interface TextConfig {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  shadowBlur: number;
  align: 'left' | 'center' | 'right';
  animation: TextAnimationType;
  animationDuration: number;
  isCaption?: boolean;
}

export interface ClipEffects {
  /** Gaussian blur radius in pixels (0 - 40) */
  gaussianBlur: number;
  brightness: number; // -100 to 100
  contrast: number; // -100 to 100
  saturation: number; // -100 to 100
  temperature: number; // -100 to 100
  vignette: number; // 0 to 100
  grayscale: number; // 0 to 100
  sepia: number; // 0 to 100
  /** Chroma key (green/blue screen removal) */
  chromaKeyEnabled: boolean;
  chromaKeyColor: string;
  chromaKeySimilarity: number; // 0 to 100
  chromaKeySmoothness: number; // 0 to 100
  chromaKeySpill: number; // 0 to 100
  /** AI / Edge-aware background removal */
  bgRemovalEnabled: boolean;
  bgRemovalSensitivity: number; // 0 to 100
}

export interface ClipTransform {
  /** Normalized offset from canvas center (-100 to 100 % of canvas width/height) */
  x: number;
  y: number;
  /** Uniform scale multiplier (1 = 100%) */
  scale: number;
  /** Rotation in degrees */
  rotation: number;
  /** Opacity (0 to 1) */
  opacity: number;
  /** Rounded corner radius in px */
  cornerRadius: number;
  blendMode: GlobalCompositeOperation;
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  /** Original object URL or data URL */
  src: string;
  /** Optional downscaled low-quality proxy URL for potato PCs */
  proxySrc?: string;
  mimeType: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  /** Thumbnail preview data URL */
  thumbnailUrl?: string;
  /** Downsampled normalized audio waveform peaks (-1..1 or 0..1) */
  waveform?: number[];
  /** Size in bytes */
  fileSize: number;
  /** Optional cached AudioBuffer for fast audio extraction & AI denoise */
  audioBuffer?: AudioBuffer;
}

export interface TimelineClip {
  id: string;
  trackId: string;
  assetId?: string;
  kind: 'video' | 'image' | 'audio' | 'text' | 'sticker';
  name: string;
  /** Position on the timeline in seconds */
  startTime: number;
  /** Visible duration on the timeline in seconds */
  duration: number;
  /** Offset into the source media asset in seconds */
  sourceOffset: number;
  /** Playback speed multiplier (0.25 to 4) */
  speed: number;
  /** Whether source audio of a video clip is muted (e.g. after Audio Extraction) */
  audioMuted?: boolean;
  volume: number; // 0 to 2
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  /** Optional denoised audio buffer URL when AI Denoise was applied */
  denoisedAudioSrc?: string;
  denoisedActive?: boolean;
  denoisedWaveform?: number[];
  transform: ClipTransform;
  effects: ClipEffects;
  transitionIn: ClipTransition;
  transitionOut: ClipTransition;
  keyframes: Keyframe[];
  text?: TextConfig;
  stickerSymbol?: string;
  colorTag?: string;
}

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
}

export interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  color: string;
}

export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | '4:5';

export type PreviewQualityMode = 'auto' | 'potato-360p' | 'proxy-540p' | 'full';

export interface ProjectSettings {
  name: string;
  aspectRatio: AspectRatioPreset;
  fps: number;
  previewQuality: PreviewQualityMode;
  useWebGL: boolean;
  useWebGPU: boolean;
  lowFxGlass: boolean;
  snapEnabled: boolean;
  showKeyframeCurve: boolean;
}

export interface HardwareProfile {
  cores: number;
  memoryGb: number | null;
  hasWebGPU: boolean;
  gpuAdapterName: string;
  hasWebGL2: boolean;
  webglRenderer: string;
  hasWebCodecs: boolean;
  hasHardwareVideoEncoder: boolean;
  isLowEndDevice: boolean;
  tierLabel: 'High Performance' | 'Balanced' | 'Potato / Low-End Safe';
}

export interface NotificationItem {
  id: string;
  type: 'loading' | 'success' | 'warning' | 'error' | 'info';
  title: string;
  detail?: string;
  /** 0 - 100, or undefined for indeterminate */
  progress?: number;
  retryAction?: () => void;
  autoDismissMs?: number;
}

export function createDefaultTransform(): ClipTransform {
  return {
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    cornerRadius: 0,
    blendMode: 'source-over',
  };
}

export function createDefaultEffects(): ClipEffects {
  return {
    gaussianBlur: 0,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    vignette: 0,
    grayscale: 0,
    sepia: 0,
    chromaKeyEnabled: false,
    chromaKeyColor: '#00d24d',
    chromaKeySimilarity: 32,
    chromaKeySmoothness: 18,
    chromaKeySpill: 25,
    bgRemovalEnabled: false,
    bgRemovalSensitivity: 42,
  };
}
