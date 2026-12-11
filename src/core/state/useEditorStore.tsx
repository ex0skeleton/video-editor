import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AspectRatioPreset,
  Keyframe,
  MediaAsset,
  NotificationItem,
  ProjectSettings,
  SectionId,
  TimelineClip,
  TimelineMarker,
  Track,
  createDefaultEffects,
  createDefaultTransform,
} from '../types/editor';
import { detectHardwareProfile } from '../engine/hardwareProfiler';
import { HardwareProfile } from '../types/editor';
import { generateId } from '../utils/timecode';
import { encodeWavBlob } from '../engine/audioEngine';

interface TimelineSnapshot {
  tracks: Track[];
  clips: TimelineClip[];
  markers: TimelineMarker[];
}

export interface EditorContextValue {
  settings: ProjectSettings;
  updateSettings: (patch: Partial<ProjectSettings>) => void;
  hardware: HardwareProfile | null;

  activeSection: SectionId;
  setActiveSection: (sec: SectionId) => void;

  tracks: Track[];
  clips: TimelineClip[];
  assets: Record<string, MediaAsset>;
  markers: TimelineMarker[];

  selectedClipId: string | null;
  setSelectedClipId: (id: string | null) => void;
  selectedClip: TimelineClip | null;

  currentTime: number;
  setCurrentTime: (time: number) => void;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  timelineZoom: number; // pixels per second
  setTimelineZoom: (zoom: number) => void;
  totalDuration: number;

  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;

  // Asset actions
  addAsset: (asset: MediaAsset) => void;
  updateAsset: (id: string, patch: Partial<MediaAsset>) => void;
  removeAsset: (id: string) => void;

  // Clip & Timeline actions
  addClip: (clip: Omit<TimelineClip, 'id'> & { id?: string }) => string;
  updateClip: (id: string, patch: Partial<TimelineClip>, recordHistory?: boolean) => void;
  removeClip: (id: string) => void;
  duplicateClip: (id: string) => void;
  splitClipAtPlayhead: (targetId?: string) => boolean;
  extractAudioFromClip: (clipId: string) => boolean;
  addKeyframeAtPlayhead: (clipId: string, property: Keyframe['property'], value: number, easing?: Keyframe['easing']) => void;
  removeKeyframe: (clipId: string, keyframeId: string) => void;

  // Track actions
  toggleTrackFlag: (trackId: string, flag: 'muted' | 'hidden' | 'locked') => void;
  addMarkerAtPlayhead: (label?: string) => void;
  removeMarker: (id: string) => void;

  // Snap helper
  snapTime: (rawTime: number, excludeClipId?: string) => number;

  // Notifications
  notifications: NotificationItem[];
  pushNotification: (item: Omit<NotificationItem, 'id'> & { id?: string }) => string;
  updateNotification: (id: string, patch: Partial<NotificationItem>) => void;
  dismissNotification: (id: string) => void;

  // Modals
  exportModalOpen: boolean;
  setExportModalOpen: (open: boolean) => void;
  settingsModalOpen: boolean;
  setSettingsModalOpen: (open: boolean) => void;

  // Stage canvas ref for thumbnail capture & export preview sync
  previewCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
}

const INITIAL_TRACKS: Track[] = [
  { id: 'track_overlay', name: 'Overlay', kind: 'overlay', muted: false, hidden: false, locked: false },
  { id: 'track_text', name: 'Text / CC', kind: 'text', muted: false, hidden: false, locked: false },
  { id: 'track_video', name: 'Main', kind: 'video', muted: false, hidden: false, locked: false },
  { id: 'track_audio', name: 'Audio', kind: 'audio', muted: false, hidden: false, locked: false },
];

const DEFAULT_SETTINGS: ProjectSettings = {
  name: 'New project',
  aspectRatio: '16:9',
  fps: 30,
  previewQuality: 'auto',
  useWebGL: true,
  useWebGPU: true,
  lowFxGlass: false,
  snapEnabled: true,
  showKeyframeCurve: false,
};

const EditorContext = createContext<EditorContextValue | null>(null);

export function EditorProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<ProjectSettings>(DEFAULT_SETTINGS);
  const [hardware, setHardware] = useState<HardwareProfile | null>(null);
  const [activeSection, setActiveSection] = useState<SectionId>('assets');

  const [tracks, setTracks] = useState<Track[]>(INITIAL_TRACKS);
  const [clips, setClips] = useState<TimelineClip[]>([]);
  const [assets, setAssets] = useState<Record<string, MediaAsset>>({});
  const [markers, setMarkers] = useState<TimelineMarker[]>([]);

  const [past, setPast] = useState<TimelineSnapshot[]>([]);
  const [future, setFuture] = useState<TimelineSnapshot[]>([]);

  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [currentTime, setCurrentTimeState] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [timelineZoom, setTimelineZoom] = useState<number>(80);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tracksRef = useRef(tracks);
  const clipsRef = useRef(clips);
  const markersRef = useRef(markers);
  tracksRef.current = tracks;
  clipsRef.current = clips;
  markersRef.current = markers;

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const pushNotification = useCallback(
    (item: Omit<NotificationItem, 'id'> & { id?: string }) => {
      const id = item.id || generateId('notice');
      setNotifications((prev) => {
        const filtered = prev.filter((n) => n.id !== id);
        return [...filtered.slice(-4), { ...item, id }];
      });
      if (item.autoDismissMs) {
        setTimeout(() => dismissNotification(id), item.autoDismissMs);
      }
      return id;
    },
    [dismissNotification]
  );

  const updateNotification = useCallback(
    (id: string, patch: Partial<NotificationItem>) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, ...patch } : n))
      );
      if (patch.autoDismissMs) {
        setTimeout(() => dismissNotification(id), patch.autoDismissMs);
      }
    },
    [dismissNotification]
  );

  // Detect hardware once on startup (lightweight async probe)
  useEffect(() => {
    let mounted = true;
    detectHardwareProfile().then((profile) => {
      if (!mounted) return;
      setHardware(profile);
      if (profile.isLowEndDevice) {
        setSettings((prev) => ({
          ...prev,
          previewQuality: prev.previewQuality === 'auto' ? 'potato-360p' : prev.previewQuality,
        }));
        pushNotification({
          type: 'info',
          title: 'Low-End / Potato PC Mode Ready',
          detail: `Detected ${profile.cores} CPU threads (${profile.webglRenderer}). Preview auto-tuned to low-stress proxy.`,
          autoDismissMs: 5500,
        });
      }
    });
    return () => {
      mounted = false;
    };
  }, [pushNotification]);

  // Apply low-FX glass class when user toggles Potato Glass reduction
  useEffect(() => {
    document.documentElement.classList.toggle('low-fx-glass', settings.lowFxGlass);
  }, [settings.lowFxGlass]);

  const recordSnapshot = useCallback(() => {
    const snap: TimelineSnapshot = {
      tracks: structuredClone(tracksRef.current),
      clips: structuredClone(clipsRef.current),
      markers: structuredClone(markersRef.current),
    };
    setPast((prev) => [...prev.slice(-29), snap]);
    setFuture([]);
  }, []);

  const undo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const currentSnap: TimelineSnapshot = {
        tracks: structuredClone(tracksRef.current),
        clips: structuredClone(clipsRef.current),
        markers: structuredClone(markersRef.current),
      };
      setFuture((f) => [currentSnap, ...f.slice(0, 29)]);
      setTracks(last.tracks);
      setClips(last.clips);
      setMarkers(last.markers);
      return prev.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      const currentSnap: TimelineSnapshot = {
        tracks: structuredClone(tracksRef.current),
        clips: structuredClone(clipsRef.current),
        markers: structuredClone(markersRef.current),
      };
      setPast((p) => [...p.slice(-29), currentSnap]);
      setTracks(next.tracks);
      setClips(next.clips);
      setMarkers(next.markers);
      return prev.slice(1);
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<ProjectSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const totalDuration = useMemo(() => {
    if (clips.length === 0) return 0;
    return clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
  }, [clips]);

  const setCurrentTime = useCallback((time: number) => {
    setCurrentTimeState(Math.max(0, time));
  }, []);

  const addAsset = useCallback((asset: MediaAsset) => {
    setAssets((prev) => ({ ...prev, [asset.id]: asset }));
  }, []);

  const updateAsset = useCallback((id: string, patch: Partial<MediaAsset>) => {
    setAssets((prev) => {
      const existing = prev[id];
      if (!existing) return prev;
      return { ...prev, [id]: { ...existing, ...patch } };
    });
  }, []);

  const removeAsset = useCallback((id: string) => {
    setAssets((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }, []);

  const addClip = useCallback(
    (clipInput: Omit<TimelineClip, 'id'> & { id?: string }) => {
      recordSnapshot();
      const id = clipInput.id || generateId('clip');
      const newClip: TimelineClip = { ...clipInput, id };
      setClips((prev) => [...prev, newClip]);
      setSelectedClipId(id);
      return id;
    },
    [recordSnapshot]
  );

  const updateClip = useCallback(
    (id: string, patch: Partial<TimelineClip>, recordHistory = false) => {
      if (recordHistory) recordSnapshot();
      setClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    },
    [recordSnapshot]
  );

  const removeClip = useCallback(
    (id: string) => {
      recordSnapshot();
      setClips((prev) => prev.filter((c) => c.id !== id));
      setSelectedClipId((cur) => (cur === id ? null : cur));
    },
    [recordSnapshot]
  );

  const duplicateClip = useCallback(
    (id: string) => {
      const orig = clipsRef.current.find((c) => c.id === id);
      if (!orig) return;
      recordSnapshot();
      const copy: TimelineClip = {
        ...structuredClone(orig),
        id: generateId('clip'),
        name: `${orig.name} (Copy)`,
        startTime: orig.startTime + orig.duration,
      };
      setClips((prev) => [...prev, copy]);
      setSelectedClipId(copy.id);
    },
    [recordSnapshot]
  );

  const splitClipAtPlayhead = useCallback(
    (targetId?: string): boolean => {
      const t = currentTime;
      const candidates = targetId
        ? clipsRef.current.filter((c) => c.id === targetId)
        : selectedClipId
          ? clipsRef.current.filter((c) => c.id === selectedClipId)
          : clipsRef.current.filter((c) => t > c.startTime + 0.05 && t < c.startTime + c.duration - 0.05);

      const target = candidates.find((c) => t > c.startTime + 0.05 && t < c.startTime + c.duration - 0.05);
      if (!target) {
        pushNotification({
          type: 'warning',
          title: 'Cannot split here',
          detail: 'Move the playhead inside a clip (away from its edges) to split.',
          autoDismissMs: 2800,
        });
        return false;
      }

      const track = tracksRef.current.find((tr) => tr.id === target.trackId);
      if (track?.locked) {
        pushNotification({
          type: 'warning',
          title: 'Track is locked',
          detail: `Unlock "${track.name}" before splitting clips on it.`,
          autoDismissMs: 2600,
        });
        return false;
      }

      recordSnapshot();
      const splitOffset = t - target.startTime;
      const rightClipId = generateId('clip');

      const leftClip: TimelineClip = {
        ...structuredClone(target),
        duration: splitOffset,
        transitionOut: { type: 'none', duration: 0 },
        keyframes: target.keyframes.filter((k) => k.time <= splitOffset),
      };

      const rightClip: TimelineClip = {
        ...structuredClone(target),
        id: rightClipId,
        startTime: t,
        duration: target.duration - splitOffset,
        sourceOffset: target.sourceOffset + splitOffset * target.speed,
        transitionIn: { type: 'none', duration: 0 },
        keyframes: target.keyframes
          .filter((k) => k.time >= splitOffset)
          .map((k) => ({ ...k, id: generateId('kf'), time: k.time - splitOffset })),
      };

      setClips((prev) => prev.map((c) => (c.id === target.id ? leftClip : c)).concat(rightClip));
      setSelectedClipId(rightClipId);
      return true;
    },
    [currentTime, selectedClipId, recordSnapshot, pushNotification]
  );

  const extractAudioFromClip = useCallback(
    (clipId: string): boolean => {
      const target = clipsRef.current.find((c) => c.id === clipId);
      if (!target || target.kind !== 'video' || !target.assetId) {
        pushNotification({
          type: 'warning',
          title: 'Select a video clip',
          detail: 'Audio extraction works on video clips that contain an audio stream.',
          autoDismissMs: 2800,
        });
        return false;
      }

      const asset = assets[target.assetId];
      if (!asset?.hasAudio) {
        pushNotification({
          type: 'warning',
          title: 'No audio track detected',
          detail: `"${target.name}" does not contain a playable audio track.`,
          autoDismissMs: 3000,
        });
        return false;
      }

      recordSnapshot();
      const audioTrack = tracksRef.current.find((tr) => tr.kind === 'audio') || tracksRef.current[tracksRef.current.length - 1];
      const extractedId = generateId('clip');

      // Create an independent WAV audio asset when AudioBuffer is available so the
      // extracted audio track never depends on re-decoding the video container.
      let extractedAssetId = target.assetId;
      if (asset.audioBuffer) {
        const ch0 = asset.audioBuffer.getChannelData(0);
        const ch1 = asset.audioBuffer.numberOfChannels > 1 ? asset.audioBuffer.getChannelData(1) : ch0;
        const wavBlob = encodeWavBlob(
          asset.audioBuffer.numberOfChannels > 1 ? [ch0, ch1] : [ch0],
          asset.audioBuffer.sampleRate
        );
        const wavUrl = URL.createObjectURL(wavBlob);
        extractedAssetId = generateId('asset');
        const wavAsset: MediaAsset = {
          id: extractedAssetId,
          name: `${asset.name} (Extracted Audio)`,
          kind: 'audio',
          src: wavUrl,
          mimeType: 'audio/wav',
          duration: asset.audioBuffer.duration,
          width: 0,
          height: 0,
          hasAudio: true,
          waveform: asset.waveform,
          fileSize: wavBlob.size,
          audioBuffer: asset.audioBuffer,
        };
        setAssets((prev) => ({ ...prev, [extractedAssetId]: wavAsset }));
      }

      const audioClip: TimelineClip = {
        id: extractedId,
        trackId: audioTrack.id,
        assetId: extractedAssetId,
        kind: 'audio',
        name: `${target.name} (Audio)`,
        startTime: target.startTime,
        duration: target.duration,
        sourceOffset: target.sourceOffset,
        speed: target.speed,
        volume: target.volume,
        fadeIn: target.fadeIn,
        fadeOut: target.fadeOut,
        denoisedAudioSrc: target.denoisedAudioSrc,
        denoisedActive: target.denoisedActive,
        denoisedWaveform: target.denoisedWaveform,
        transform: createDefaultTransform(),
        effects: createDefaultEffects(),
        transitionIn: { type: 'none', duration: 0 },
        transitionOut: { type: 'none', duration: 0 },
        keyframes: [],
      };

      setClips((prev) =>
        prev.map((c) => (c.id === target.id ? { ...c, audioMuted: true } : c)).concat(audioClip)
      );
      setSelectedClipId(extractedId);
      pushNotification({
        type: 'success',
        title: 'Audio extracted',
        detail: `Detached audio from "${target.name}" onto the Audio track.`,
        autoDismissMs: 2600,
      });
      return true;
    },
    [assets, recordSnapshot, pushNotification]
  );

  const addKeyframeAtPlayhead = useCallback(
    (
      clipId: string,
      property: Keyframe['property'],
      value: number,
      easing: Keyframe['easing'] = 'easeInOut'
    ) => {
      const target = clipsRef.current.find((c) => c.id === clipId);
      if (!target) return;
      recordSnapshot();
      const localTime = Math.max(0, Math.min(target.duration, currentTime - target.startTime));
      const existingIdx = target.keyframes.findIndex(
        (k) => k.property === property && Math.abs(k.time - localTime) < 0.08
      );
      const nextKfs = [...target.keyframes];
      if (existingIdx >= 0) {
        nextKfs[existingIdx] = { ...nextKfs[existingIdx], value, easing };
      } else {
        nextKfs.push({ id: generateId('kf'), time: localTime, property, value, easing });
      }
      setClips((prev) => prev.map((c) => (c.id === clipId ? { ...c, keyframes: nextKfs } : c)));
    },
    [currentTime, recordSnapshot]
  );

  const removeKeyframe = useCallback(
    (clipId: string, keyframeId: string) => {
      recordSnapshot();
      setClips((prev) =>
        prev.map((c) =>
          c.id === clipId
            ? { ...c, keyframes: c.keyframes.filter((k) => k.id !== keyframeId) }
            : c
        )
      );
    },
    [recordSnapshot]
  );

  const toggleTrackFlag = useCallback((trackId: string, flag: 'muted' | 'hidden' | 'locked') => {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, [flag]: !t[flag] } : t))
    );
  }, []);

  const addMarkerAtPlayhead = useCallback(
    (label = 'Marker') => {
      recordSnapshot();
      setMarkers((prev) => [
        ...prev,
        { id: generateId('mk'), time: currentTime, label, color: '#38bdf8' },
      ]);
    },
    [currentTime, recordSnapshot]
  );

  const removeMarker = useCallback(
    (id: string) => {
      recordSnapshot();
      setMarkers((prev) => prev.filter((m) => m.id !== id));
    },
    [recordSnapshot]
  );

  const snapTime = useCallback(
    (rawTime: number, excludeClipId?: string) => {
      const clamped = Math.max(0, rawTime);
      if (!settings.snapEnabled) return clamped;
      const threshold = 10 / Math.max(20, timelineZoom); // ~10px snap window
      const snapPoints: number[] = [0, currentTime, ...markersRef.current.map((m) => m.time)];
      for (const c of clipsRef.current) {
        if (c.id === excludeClipId) continue;
        snapPoints.push(c.startTime, c.startTime + c.duration);
      }
      let best = clamped;
      let bestDist = threshold;
      for (const pt of snapPoints) {
        const d = Math.abs(pt - clamped);
        if (d < bestDist) {
          bestDist = d;
          best = pt;
        }
      }
      return best;
    },
    [settings.snapEnabled, timelineZoom, currentTime]
  );

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  const value = useMemo<EditorContextValue>(
    () => ({
      settings,
      updateSettings,
      hardware,
      activeSection,
      setActiveSection,
      tracks,
      clips,
      assets,
      markers,
      selectedClipId,
      setSelectedClipId,
      selectedClip,
      currentTime,
      setCurrentTime,
      isPlaying,
      setIsPlaying,
      timelineZoom,
      setTimelineZoom,
      totalDuration,
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      undo,
      redo,
      addAsset,
      updateAsset,
      removeAsset,
      addClip,
      updateClip,
      removeClip,
      duplicateClip,
      splitClipAtPlayhead,
      extractAudioFromClip,
      addKeyframeAtPlayhead,
      removeKeyframe,
      toggleTrackFlag,
      addMarkerAtPlayhead,
      removeMarker,
      snapTime,
      notifications,
      pushNotification,
      updateNotification,
      dismissNotification,
      exportModalOpen,
      setExportModalOpen,
      settingsModalOpen,
      setSettingsModalOpen,
      previewCanvasRef,
    }),
    [
      settings,
      updateSettings,
      hardware,
      activeSection,
      tracks,
      clips,
      assets,
      markers,
      selectedClipId,
      selectedClip,
      currentTime,
      setCurrentTime,
      isPlaying,
      timelineZoom,
      totalDuration,
      past.length,
      future.length,
      undo,
      redo,
      addAsset,
      updateAsset,
      removeAsset,
      addClip,
      updateClip,
      removeClip,
      duplicateClip,
      splitClipAtPlayhead,
      extractAudioFromClip,
      addKeyframeAtPlayhead,
      removeKeyframe,
      toggleTrackFlag,
      addMarkerAtPlayhead,
      removeMarker,
      snapTime,
      notifications,
      pushNotification,
      updateNotification,
      dismissNotification,
      exportModalOpen,
      settingsModalOpen,
    ]
  );

  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}

export function useEditorStore(): EditorContextValue {
  const ctx = useContext(EditorContext);
  if (!ctx) throw new Error('useEditorStore must be used inside EditorProvider');
  return ctx;
}
