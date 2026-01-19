import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { v4 as uuid } from 'uuid';
import type {
  Project,
  Track,
  Clip,
  ClipData,
  HistoryEntry,
  HistoryAction,
  AspectRatio,
  Resolution,
  OpeningClosingConfig,
  TemplateType,
} from '../types';

// Media item type for imported files
export interface MediaItem {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'image';
  path: string; // Server URL for export (or blob URL as fallback)
  previewUrl?: string; // Blob URL for local preview (faster loading)
  thumbnailUrl?: string;
  duration?: number;
  size?: number; // Optional for AI-generated assets
}
import {
  saveProject as saveProjectToFile,
  loadProject as loadProjectFromFile,
  addToRecentProjects,
} from '../services/project';

// Deep clone utility for undo/redo
function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

// History snapshot type
interface HistorySnapshot {
  id: string;
  action: HistoryAction;
  description: string;
  timestamp: Date;
  projectState: Project;
  selectedClipIds: string[];
  selectedTrackId: string | null;
}

// Snap settings
interface SnapSettings {
  enabled: boolean;
  snapToClips: boolean;
  snapToPlayhead: boolean;
  snapToMarkers: boolean;
  snapThreshold: number; // pixels
}

// In/Out points
interface InOutPoints {
  inPoint: number | null;
  outPoint: number | null;
}

// Guide overlay settings
interface GuideSettings {
  showSafeZones: boolean;
  showGrid: boolean;
  showCenterGuides: boolean;
  gridSize: number;
}

// Clipboard for copy/paste
interface ClipboardData {
  clips: Clip[];
  copiedAt: number;
}

interface EditorState {
  // Project
  project: Project | null;
  projectPath: string | null;
  isDirty: boolean;

  // Selection
  selectedClipIds: string[];
  selectedTrackId: string | null;

  // Playback
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  isLooping: boolean;

  // Timeline
  zoom: number;
  scrollX: number;

  // Snap settings
  snapSettings: SnapSettings;

  // In/Out points
  inOutPoints: InOutPoints;

  // Guide settings
  guideSettings: GuideSettings;

  // Clipboard
  clipboard: ClipboardData | null;

  // Track heights (per track id)
  trackHeights: Record<string, number>;

  // UI State
  activeTool: EditorTool;
  activePanel: EditorPanel;
  previewMode: PreviewMode;

  // History (improved)
  history: HistoryEntry[];
  historyIndex: number;
  historySnapshots: HistorySnapshot[];
  historySnapshotIndex: number;

  // Media Library
  mediaItems: MediaItem[];
  addMediaItem: (item: MediaItem) => void;
  removeMediaItem: (id: string) => void;
  clearMediaItems: () => void;

  // Actions - Project
  createProject: (
    name: string,
    aspectRatio: AspectRatio,
    resolution: Resolution,
    opening?: OpeningClosingConfig,
    closing?: OpeningClosingConfig,
    template?: TemplateType
  ) => void;
  loadProject: (project: Project, path?: string) => void;
  loadProjectFromData: (data: any) => void;
  loadProjectFromDisk: () => Promise<boolean>;
  saveProject: () => Promise<boolean>;
  saveProjectAs: () => Promise<boolean>;
  closeProject: () => void;
  renameProject: (name: string) => void;
  setAspectRatio: (aspectRatio: AspectRatio) => void;
  setResolution: (resolution: Resolution) => void;
  updateOpeningClosing: (opening?: Partial<OpeningClosingConfig>, closing?: Partial<OpeningClosingConfig>) => void;

  // Actions - Tracks
  addTrack: (type: Track['type'], name?: string) => string;
  removeTrack: (trackId: string) => void;
  updateTrack: (trackId: string, updates: Partial<Track>) => void;
  moveTrack: (trackId: string, newIndex: number) => void;

  // Actions - Clips
  addClip: (trackId: string, clip: Omit<Clip, 'id' | 'trackId'>) => string;
  removeClip: (clipId: string) => void;
  clearAllClips: () => void;
  updateClip: (clipId: string, updates: Partial<Clip>) => void;
  moveClip: (clipId: string, newTrackId: string, newStartTime: number) => void;
  trimClip: (clipId: string, side: 'start' | 'end', newValue: number) => void;
  splitClip: (clipId: string, atTime: number) => [string, string];
  duplicateClip: (clipId: string) => string;

  // Actions - Selection
  selectClip: (clipId: string, addToSelection?: boolean) => void;
  deselectClip: (clipId: string) => void;
  clearSelection: () => void;
  selectTrack: (trackId: string | null) => void;

  // Actions - Playback
  setCurrentTime: (time: number) => void;
  play: () => void;
  pause: () => void;
  togglePlayback: () => void;
  setPlaybackRate: (rate: number) => void;
  seekToStart: () => void;
  seekToEnd: () => void;
  stepForward: (frames?: number) => void;
  stepBackward: (frames?: number) => void;

  // Actions - Timeline
  setZoom: (zoom: number) => void;
  setScrollX: (scrollX: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomToFit: () => void;

  // Actions - UI
  setActiveTool: (tool: EditorTool) => void;
  setActivePanel: (panel: EditorPanel) => void;
  setPreviewMode: (mode: PreviewMode) => void;

  // Actions - History
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  pushSnapshot: (action: HistoryAction, description: string) => void;
  getHistoryList: () => { description: string; isCurrent: boolean }[];

  // Actions - Snap
  setSnapSettings: (settings: Partial<SnapSettings>) => void;
  toggleSnap: () => void;
  getSnapPoint: (time: number, excludeClipId?: string) => number;

  // Actions - In/Out Points
  setInPoint: (time?: number) => void;
  setOutPoint: (time?: number) => void;
  clearInOutPoints: () => void;
  goToInPoint: () => void;
  goToOutPoint: () => void;

  // Actions - Guide Settings
  setGuideSettings: (settings: Partial<GuideSettings>) => void;
  toggleSafeZones: () => void;
  toggleGrid: () => void;

  // Actions - Clipboard
  copySelectedClips: () => void;
  cutSelectedClips: () => void;
  pasteClips: () => void;

  // Actions - Track Heights
  setTrackHeight: (trackId: string, height: number) => void;

  // Actions - Clip Nudge (keyboard precision movement)
  nudgeSelectedClips: (deltaTime: number) => void;

  // Actions - Ripple Edit
  rippleDelete: (clipId: string) => void;
  rippleTrim: (clipId: string, side: 'start' | 'end', newValue: number) => void;

  // Actions - Loop
  toggleLoop: () => void;
  setLooping: (enabled: boolean) => void;

  // Actions - Marquee Selection
  selectClipsInRange: (startTime: number, endTime: number, trackIds?: string[]) => void;

  // Utils
  getClipById: (clipId: string) => Clip | undefined;
  getTrackById: (trackId: string) => Track | undefined;
  getClipsAtTime: (time: number) => Clip[];
  getProjectDuration: () => number;
  getAllSnapPoints: (excludeClipId?: string) => number[];
}

type EditorTool = 'select' | 'cut' | 'trim' | 'slip' | 'text' | 'shape' | 'hand';
type EditorPanel = 'media' | 'effects' | 'subtitles' | 'audio' | 'ai' | 'export';
type PreviewMode = 'fit' | '100%' | '50%' | '25%';

const MAX_HISTORY = 100;

export const useEditorStore = create<EditorState>()(
  subscribeWithSelector((set, get) => ({
    // Initial State
    project: null,
    projectPath: null,
    isDirty: false,

    selectedClipIds: [],
    selectedTrackId: null,

    currentTime: 0,
    isPlaying: false,
    playbackRate: 1,
    isLooping: false,

    zoom: 1,
    scrollX: 0,

    // Snap settings
    snapSettings: {
      enabled: true,
      snapToClips: true,
      snapToPlayhead: true,
      snapToMarkers: true,
      snapThreshold: 10, // pixels
    },

    // In/Out points
    inOutPoints: {
      inPoint: null,
      outPoint: null,
    },

    // Guide settings
    guideSettings: {
      showSafeZones: false,
      showGrid: false,
      showCenterGuides: true,
      gridSize: 50,
    },

    // Clipboard
    clipboard: null,

    // Track heights
    trackHeights: {},

    activeTool: 'select',
    activePanel: 'media',
    previewMode: 'fit',

    history: [],
    historyIndex: -1,
    historySnapshots: [],
    historySnapshotIndex: -1,

    // Media Library
    mediaItems: [],
    addMediaItem: (item) => {
      set((state) => ({
        mediaItems: [...state.mediaItems, item],
      }));
    },
    removeMediaItem: (id) => {
      set((state) => ({
        mediaItems: state.mediaItems.filter((item) => item.id !== id),
      }));
    },
    clearMediaItems: () => {
      set({ mediaItems: [] });
    },

    // Project Actions
    createProject: (name, aspectRatio, resolution, opening, closing, template) => {
      const project: Project = {
        id: uuid(),
        name,
        createdAt: new Date(),
        updatedAt: new Date(),
        aspectRatio,
        resolution,
        fps: 30,
        duration: 0,
        tracks: [
          { id: uuid(), type: 'video', name: 'Video', clips: [] },
          { id: uuid(), type: 'image', name: 'Image', clips: [] },
          { id: uuid(), type: 'audio', name: 'Narration', clips: [] },
          { id: uuid(), type: 'audio', name: 'BGM', clips: [] },
          { id: uuid(), type: 'subtitle', name: 'Subtitles', clips: [] },
          { id: uuid(), type: 'subtitle', name: 'Point Subtitles', clips: [] },
        ],
        // Opening/Closing scene settings (default to disabled)
        opening: opening || { enabled: false, duration: 3 },
        closing: closing || { enabled: false, duration: 2 },
        // Template used for this project
        template: template || null,
      };
      set({
        project,
        projectPath: null,
        isDirty: false,
        history: [],
        historyIndex: -1,
        historySnapshots: [],
        historySnapshotIndex: -1,
        mediaItems: [], // Clear media items for new project
        selectedClipIds: [],
        selectedTrackId: null,
        currentTime: 0,
        isPlaying: false,
      });
      // Push initial snapshot
      get().pushSnapshot('property-change', 'Create project');
    },

    loadProject: (project, path) => {
      set({
        project,
        projectPath: path || null,
        isDirty: false,
        history: [],
        historyIndex: -1,
        historySnapshots: [],
        historySnapshotIndex: -1,
        mediaItems: [], // Clear media items when loading new project (will be populated separately if needed)
        selectedClipIds: [],
        selectedTrackId: null,
        currentTime: 0,
        isPlaying: false,
      });
      // Push initial snapshot
      get().pushSnapshot('property-change', 'Load project');
      // Add to recent projects
      if (path) {
        addToRecentProjects(project.name, path);
      }
    },

    loadProjectFromData: (data: any) => {
      // 1. Create basic project structure
      const projectId = data.job_id || uuid();

      // Support both old format (timeline_data) and new workspace API format (plan)
      const plan = data.plan || {};
      const metadata = data.plan_summary || plan.metadata || {};
      const assets = data.assets || {};

      // 2. Parse Timeline Data - support both formats
      const timelineData = data.timeline_data || plan.timeline || {};
      const rawClips = timelineData.clips || [];
      const scenes = plan.scenes || [];

      // Create default tracks - separate video and image layers
      const tracks: Track[] = [
        { id: uuid(), type: 'video', name: 'Video', clips: [] },
        { id: uuid(), type: 'image', name: 'Image', clips: [] },
        { id: uuid(), type: 'audio', name: 'Narration', clips: [] },
        { id: uuid(), type: 'audio', name: 'BGM', clips: [] },
        { id: uuid(), type: 'subtitle', name: 'Subtitles', clips: [] },
        { id: uuid(), type: 'subtitle', name: 'Point Subtitles', clips: [] }
      ];

      // Distribute clips to tracks from rawClips (old format)
      rawClips.forEach((rawClip: any) => {
        let trackIndex = -1;
        let clipData: any = {};

        if (rawClip.type === 'video') {
          trackIndex = 0; // Video track
          // Support both old format (src/url directly) and new workspace format (data.src/data.url)
          const mediaSrc = rawClip.src || rawClip.url || rawClip.data?.src || rawClip.data?.url;
          // Detect opening/closing from multiple sources: direct flags, data object, visual_style, scene_type
          const visualStyle = rawClip.visual_style || rawClip.data?.visual_style;
          const sceneType = rawClip.scene_type || rawClip.data?.scene_type;
          const isOpeningFlag = rawClip.isOpening || rawClip.data?.isOpening || visualStyle === 'opening' || sceneType === 'opening';
          const isClosingFlag = rawClip.isClosing || rawClip.data?.isClosing || visualStyle === 'closing' || sceneType === 'closing';
          clipData = {
            type: 'video',
            src: mediaSrc,
            url: mediaSrc,
            name: rawClip.name || rawClip.data?.name || 'Video',
            transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
            visual_style: visualStyle,
            scene_type: sceneType,
            isOpening: isOpeningFlag,
            isClosing: isClosingFlag,
          };
        } else if (rawClip.type === 'image') {
          trackIndex = 1; // Image track (separate from video)
          // Support both old format (src/url directly) and new workspace format (data.src/data.url)
          const mediaSrc = rawClip.src || rawClip.url || rawClip.data?.src || rawClip.data?.url;
          // Detect opening/closing from multiple sources: direct flags, data object, visual_style, scene_type
          const visualStyle = rawClip.visual_style || rawClip.data?.visual_style;
          const sceneType = rawClip.scene_type || rawClip.data?.scene_type;
          const isOpeningFlag = rawClip.isOpening || rawClip.data?.isOpening || visualStyle === 'opening' || sceneType === 'opening';
          const isClosingFlag = rawClip.isClosing || rawClip.data?.isClosing || visualStyle === 'closing' || sceneType === 'closing';
          clipData = {
            type: 'image',
            src: mediaSrc,
            url: mediaSrc,
            name: rawClip.name || rawClip.data?.name || 'Image',
            transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
            visual_style: visualStyle,
            scene_type: sceneType,
            isOpening: isOpeningFlag,
            isClosing: isClosingFlag,
          };
        } else if (rawClip.track === 'audio' || rawClip.trackId === 'audio' || rawClip.type === 'audio' || rawClip.track === 'bgm' || rawClip.trackId === 'bgm') {
          // Track indices: video=0, image=1, narration=2, bgm=3, subtitle=4, point=5
          trackIndex = 2; // Narration track by default
          // Check for BGM - support both old format (track/isBGM) and new workspace format (trackId, data.isBGM)
          const isBGM = rawClip.isBGM || rawClip.data?.isBGM || rawClip.track === 'bgm' || rawClip.trackId === 'bgm' || rawClip.name?.toLowerCase().includes('bgm') || rawClip.data?.name?.toLowerCase().includes('bgm');
          if (isBGM) {
            trackIndex = 3; // BGM track
          }
          clipData = {
            type: 'audio',
            src: rawClip.src || rawClip.url || rawClip.data?.src || rawClip.data?.url,
            url: rawClip.src || rawClip.url || rawClip.data?.src || rawClip.data?.url,
            volume: rawClip.volume ?? rawClip.data?.volume ?? 1,
            name: rawClip.name || rawClip.data?.name || 'Audio',
            isBGM: isBGM,
            fadeIn: rawClip.data?.fadeIn,
            fadeOut: rawClip.data?.fadeOut,
          };
        } else if (rawClip.type === 'subtitle') {
          // Support both old format (track) and new workspace format (trackId)
          // Track indices: video=0, image=1, narration=2, bgm=3, subtitle=4, point=5
          const trackName = rawClip.track || rawClip.trackId || '';
          trackIndex = trackName === 'subtitle-point' || trackName.includes('point') ? 5 : 4;
          // Support both old format (text/style directly) and new workspace format (data.text/data.style)
          const subText = rawClip.text || rawClip.data?.text || 'Subtitle';
          const subStyle = rawClip.style || rawClip.data?.style || { fontFamily: 'Pretendard', fontSize: 60, color: '#ffffff', fontWeight: 700 };
          const subWords = rawClip.words || rawClip.data?.words || [];
          clipData = {
            type: 'subtitle',
            text: subText,
            words: subWords,
            style: subStyle,
            animation: rawClip.data?.animation || subStyle.animation || 'word-highlight',
            subtype: rawClip.data?.subtype || (trackName.includes('point') ? 'point' : 'narration'),
          };
        }

        if (trackIndex >= 0) {
          const track = tracks[trackIndex];
          track.clips.push({
            id: uuid(),
            trackId: track.id,
            type: rawClip.type,
            startTime: rawClip.startTime || 0,
            duration: rawClip.duration || 5,
            data: clipData,
            effects: rawClip.effects,
          });
        }
      });

      // If no rawClips but we have scenes and assets, build timeline from them (workspace API format)
      if (rawClips.length === 0 && scenes.length > 0) {
        // Find opening scene to determine starting time offset
        const openingScene = scenes.find((s: any) => s.scene_type === 'opening');
        const openingDuration = openingScene?.duration || 3; // Default 3 seconds for opening

        // Start content after opening (opening clip is added separately)
        let currentTime = 0;

        // Build a map of scene images from assets
        const imageMap: Record<string, string> = {};
        if (assets.images) {
          assets.images.forEach((img: any) => {
            // Extract scene number from filename like "scene_1_image.jpg"
            const match = img.name?.match(/scene_(\d+)/i);
            if (match) {
              imageMap[match[1]] = img.url;
            }
          });
        }

        // Build a map of scene audio from assets
        const audioMap: Record<string, string> = {};
        if (assets.audio) {
          assets.audio.forEach((audio: any) => {
            const match = audio.name?.match(/scene_(\d+)/i);
            if (match) {
              audioMap[match[1]] = audio.url;
            }
          });
        }

        scenes.forEach((scene: any) => {
          const sceneNum = scene.scene_number;
          const sceneType = scene.scene_type;
          const sceneDuration = scene.duration || 5;

          // Check if this is opening/closing scene
          const isOpening = sceneType === 'opening';
          const isClosing = sceneType === 'closing';

          // Calculate scene start time:
          // - Opening: starts at 0
          // - Content scenes: use timing.start if available, otherwise currentTime
          // - Closing: after all content
          let sceneStart: number;
          if (isOpening) {
            sceneStart = 0;
            // After opening, content starts at openingDuration
            currentTime = openingDuration;
          } else if (scene.timing?.start !== undefined) {
            sceneStart = scene.timing.start;
          } else {
            sceneStart = currentTime;
          }

          // 1. Add image/video clip
          let imageUrl = imageMap[sceneNum];

          // For opening/closing, try to find the appropriate image
          if (isOpening && !imageUrl) {
            // Use first available content scene image for opening
            const firstContentScene = scenes.find((s: any) => s.scene_type !== 'opening' && s.scene_type !== 'closing');
            if (firstContentScene) {
              imageUrl = imageMap[firstContentScene.scene_number];
            }
          } else if (isClosing && !imageUrl) {
            // Use last available content scene image for closing
            const contentScenes = scenes.filter((s: any) => s.scene_type !== 'opening' && s.scene_type !== 'closing');
            if (contentScenes.length > 0) {
              const lastContentScene = contentScenes[contentScenes.length - 1];
              imageUrl = imageMap[lastContentScene.scene_number];
            }
          }

          // Track indices: video=0, image=1, narration=2, bgm=3, subtitle=4, point=5
          if (imageUrl) {
            const clipName = isOpening ? 'Opening' : isClosing ? 'Closing' : `Scene ${sceneNum}`;
            tracks[1].clips.push({
              id: uuid(),
              trackId: tracks[1].id,
              type: 'image',
              startTime: sceneStart,
              duration: sceneDuration,
              data: {
                type: 'image',
                src: imageUrl,
                url: imageUrl,
                name: clipName,
                transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
                isOpening,
                isClosing,
                opening_config: scene.opening_config,
                closing_config: scene.closing_config,
              },
              effects: scene.effects,
            });
          }

          // 2. Add narration audio clip (skip for opening/closing)
          if (!isOpening && !isClosing) {
            const audioUrl = audioMap[sceneNum];
            if (audioUrl) {
              tracks[2].clips.push({
                id: uuid(),
                trackId: tracks[2].id,
                type: 'audio',
                startTime: sceneStart,
                duration: sceneDuration,
                data: {
                  type: 'audio',
                  src: audioUrl,
                  url: audioUrl,
                  name: `Narration ${sceneNum}`,
                  volume: 1,
                },
              });
            }
          }

          // 3. Add subtitles from scene.subtitles or scene.narration (skip for opening/closing)
          if (!isOpening && !isClosing) {
            if (scene.subtitles && Array.isArray(scene.subtitles)) {
              scene.subtitles.forEach((sub: any) => {
                const isPoint = sub.type === 'point';
                const trackIdx = isPoint ? 5 : 4;
                const subStart = sceneStart + (sub.start_offset || 0);
                const subDuration = sub.duration || sceneDuration;

                tracks[trackIdx].clips.push({
                  id: uuid(),
                  trackId: tracks[trackIdx].id,
                  type: 'subtitle',
                  startTime: subStart,
                  duration: subDuration,
                  data: {
                    type: 'subtitle',
                    text: sub.text || '',
                    words: [],
                    style: {
                      fontFamily: 'Pretendard',
                      fontSize: isPoint ? 72 : 48,
                      fontWeight: 700,
                      color: '#ffffff',
                      outlineColor: '#000000',
                      outlineWidth: 3,
                      position: sub.position || 'bottom',
                      animation: sub.animation || 'word-highlight',
                      pointType: sub.point_type,
                    },
                  },
                });
              });
            } else if (scene.narration?.text) {
              // Fallback: use narration text as subtitle
              // Track indices: video=0, image=1, narration=2, bgm=3, subtitle=4, point=5
              tracks[4].clips.push({
                id: uuid(),
                trackId: tracks[4].id,
                type: 'subtitle',
                startTime: sceneStart,
                duration: sceneDuration,
                data: {
                  type: 'subtitle',
                  text: scene.narration.text,
                  words: [],
                  style: {
                    fontFamily: 'Pretendard',
                    fontSize: 48,
                    fontWeight: 700,
                    color: '#ffffff',
                    outlineColor: '#000000',
                    outlineWidth: 3,
                    position: 'bottom',
                    animation: 'word-highlight',
                  },
                },
              });
            }
          }

          currentTime = sceneStart + sceneDuration;
        });
      }

      // 3. Populate Media Library from both old format (resources) and new workspace format (assets)
      const resources = data.resources || {};
      const mediaItems: MediaItem[] = [];

      // Add Visuals from old format
      if (resources.visuals) {
        resources.visuals.forEach((visual: any) => {
          if (visual.url) {
            mediaItems.push({
              id: uuid(),
              name: `Scene ${visual.scene_number} - ${visual.visual_style || 'Visual'}`,
              type: visual.type === 'video' ? 'video' : 'image',
              path: visual.url,
              duration: visual.duration,
              thumbnailUrl: visual.type === 'image' ? visual.url : undefined
            });
          }
        });
      }

      // Add Narrations from old format
      if (resources.narrations) {
        resources.narrations.forEach((narration: any) => {
          if (narration.url) {
            mediaItems.push({
              id: uuid(),
              name: `Scene ${narration.scene_number} - Narration`,
              type: 'audio',
              path: narration.url,
              duration: narration.duration,
            });
          }
        });
      }

      // Add assets from new workspace API format
      if (assets.images) {
        assets.images.forEach((img: any, idx: number) => {
          mediaItems.push({
            id: uuid(),
            name: img.name || `Image ${idx + 1}`,
            type: 'image',
            path: img.url,
            thumbnailUrl: img.url,
          });
        });
      }

      if (assets.audio) {
        assets.audio.forEach((audio: any, idx: number) => {
          mediaItems.push({
            id: uuid(),
            name: audio.name || `Audio ${idx + 1}`,
            type: 'audio',
            path: audio.url,
          });
        });
      }

      if (assets.video) {
        assets.video.forEach((video: any, idx: number) => {
          mediaItems.push({
            id: uuid(),
            name: video.name || `Video ${idx + 1}`,
            type: 'video',
            path: video.url,
          });
        });
      }

      const project: Project = {
        id: projectId,
        name: metadata.title || 'Imported Project',
        createdAt: new Date(data.created_at || Date.now()),
        updatedAt: new Date(),
        aspectRatio: (metadata.aspect_ratio || '9:16') as AspectRatio,
        resolution: '1080p',
        fps: 30,
        duration: timelineData.total_duration || 60,
        tracks: tracks,
      };

      set({
        project,
        projectPath: null,
        isDirty: false,
        history: [],
        historyIndex: -1,
        historySnapshots: [],
        historySnapshotIndex: -1,
        mediaItems
      });
      get().pushSnapshot('property-change', 'Load AI Project');
    },

    loadProjectFromDisk: async () => {
      try {
        const result = await loadProjectFromFile();
        if (result) {
          get().loadProject(result.project, result.path);
          return true;
        }
        return false;
      } catch (error) {
        console.error('Failed to load project:', error);
        return false;
      }
    },

    saveProject: async () => {
      const { project, projectPath } = get();
      if (!project) return false;

      try {
        const savedPath = await saveProjectToFile(project, projectPath || undefined);
        if (savedPath) {
          set({ projectPath: savedPath, isDirty: false });
          addToRecentProjects(project.name, savedPath);
          return true;
        }
        return false;
      } catch (error) {
        console.error('Failed to save project:', error);
        return false;
      }
    },

    saveProjectAs: async () => {
      const { project } = get();
      if (!project) return false;

      try {
        const savedPath = await saveProjectToFile(project);
        if (savedPath) {
          set({ projectPath: savedPath, isDirty: false });
          addToRecentProjects(project.name, savedPath);
          return true;
        }
        return false;
      } catch (error) {
        console.error('Failed to save project:', error);
        return false;
      }
    },

    closeProject: () => {
      set({
        project: null,
        projectPath: null,
        isDirty: false,
        selectedClipIds: [],
        selectedTrackId: null,
        currentTime: 0,
        isPlaying: false,
        history: [],
        historyIndex: -1,
        historySnapshots: [],
        historySnapshotIndex: -1,
        mediaItems: [], // Clear media items when closing project
      });
    },

    renameProject: (name: string) => {
      const { project } = get();
      if (!project) return;
      set({
        project: { ...project, name },
        isDirty: true,
      });
    },

    setAspectRatio: (aspectRatio: AspectRatio) => {
      const { project } = get();
      if (!project) return;
      set({
        project: { ...project, aspectRatio },
        isDirty: true,
      });
    },

    setResolution: (resolution: Resolution) => {
      const { project } = get();
      if (!project) return;
      set({
        project: { ...project, resolution },
        isDirty: true,
      });
    },

    updateOpeningClosing: (openingUpdates, closingUpdates) => {
      const { project } = get();
      if (!project) return;

      const newProject = { ...project };

      if (openingUpdates) {
        newProject.opening = {
          ...project.opening,
          enabled: project.opening?.enabled ?? false,
          duration: project.opening?.duration ?? 3,
          ...openingUpdates,
        };
      }

      if (closingUpdates) {
        newProject.closing = {
          ...project.closing,
          enabled: project.closing?.enabled ?? false,
          duration: project.closing?.duration ?? 2,
          ...closingUpdates,
        };
      }

      set({ project: newProject, isDirty: true });
    },

    // Track Actions
    addTrack: (type, name) => {
      const id = uuid();
      const defaultNames: Record<Track['type'], string> = {
        video: 'Video',
        image: 'Image',
        audio: 'Audio',
        subtitle: 'Subtitle',
        overlay: 'Overlay',
      };
      const track: Track = {
        id,
        type,
        name: name || `${defaultNames[type]} ${get().project?.tracks.filter((t) => t.type === type).length || 0 + 1}`,
        clips: [],
      };
      set((state) => ({
        project: state.project
          ? { ...state.project, tracks: [...state.project.tracks, track] }
          : null,
        isDirty: true,
      }));
      get().pushSnapshot('track-add', `Add ${track.name}`);
      return id;
    },

    removeTrack: (trackId) => {
      const track = get().getTrackById(trackId);
      set((state) => ({
        project: state.project
          ? { ...state.project, tracks: state.project.tracks.filter((t) => t.id !== trackId) }
          : null,
        isDirty: true,
      }));
      if (track) {
        get().pushSnapshot('track-remove', `Remove ${track.name}`);
      }
    },

    updateTrack: (trackId, updates) => {
      set((state) => ({
        project: state.project
          ? {
            ...state.project,
            tracks: state.project.tracks.map((t) => (t.id === trackId ? { ...t, ...updates } : t)),
          }
          : null,
        isDirty: true,
      }));
    },

    moveTrack: (trackId, newIndex) => {
      set((state) => {
        if (!state.project) return state;
        const tracks = [...state.project.tracks];
        const currentIndex = tracks.findIndex((t) => t.id === trackId);
        if (currentIndex === -1) return state;
        const [track] = tracks.splice(currentIndex, 1);
        tracks.splice(newIndex, 0, track);
        return { project: { ...state.project, tracks }, isDirty: true };
      });
    },

    // Clip Actions
    addClip: (trackId, clipData) => {
      const id = uuid();
      const clip: Clip = { ...clipData, id, trackId };
      set((state) => ({
        project: state.project
          ? {
            ...state.project,
            tracks: state.project.tracks.map((t) =>
              t.id === trackId ? { ...t, clips: [...t.clips, clip] } : t
            ),
          }
          : null,
        isDirty: true,
      }));
      get().pushSnapshot('clip-add', 'Add clip');
      return id;
    },

    removeClip: (clipId) => {
      const clip = get().getClipById(clipId);
      set((state) => ({
        project: state.project
          ? {
            ...state.project,
            tracks: state.project.tracks.map((t) => ({
              ...t,
              clips: t.clips.filter((c) => c.id !== clipId),
            })),
          }
          : null,
        selectedClipIds: state.selectedClipIds.filter((id) => id !== clipId),
        isDirty: true,
      }));
      if (clip) {
        get().pushSnapshot('clip-remove', 'Remove clip');
      }
    },

    clearAllClips: () => {
      set((state) => ({
        project: state.project
          ? {
            ...state.project,
            tracks: state.project.tracks.map((t) => ({
              ...t,
              clips: [],
            })),
          }
          : null,
        selectedClipIds: [],
        isDirty: true,
      }));
    },

    updateClip: (clipId, updates) => {
      const { project } = get();
      if (!project) return;

      // Check if clip is on a locked track - prevent modification
      for (const track of project.tracks) {
        if (track.locked && track.clips.some(c => c.id === clipId)) {
          console.warn('[updateClip] Cannot modify clip on locked track');
          return;
        }
      }

      set((state) => ({
        project: state.project
          ? {
            ...state.project,
            tracks: state.project.tracks.map((t) => ({
              ...t,
              clips: t.clips.map((c) => (c.id === clipId ? { ...c, ...updates } : c)),
            })),
          }
          : null,
        isDirty: true,
      }));
    },

    moveClip: (clipId, newTrackId, newStartTime) => {
      const clip = get().getClipById(clipId);
      if (!clip) return;

      set((state) => {
        if (!state.project) return state;
        const tracks = state.project.tracks.map((t) => ({
          ...t,
          clips: t.clips.filter((c) => c.id !== clipId),
        }));
        const targetTrack = tracks.find((t) => t.id === newTrackId);
        if (targetTrack) {
          targetTrack.clips.push({ ...clip, trackId: newTrackId, startTime: newStartTime });
        }
        return { project: { ...state.project, tracks }, isDirty: true };
      });
      get().pushSnapshot('clip-move', 'Move clip');
    },

    trimClip: (clipId, side, newValue) => {
      const clip = get().getClipById(clipId);
      if (!clip) return;

      const updates: Partial<Clip> =
        side === 'start'
          ? {
            startTime: newValue,
            duration: clip.duration - (newValue - clip.startTime),
            sourceStart: (clip.sourceStart || 0) + (newValue - clip.startTime),
          }
          : {
            duration: newValue - clip.startTime,
          };

      get().updateClip(clipId, updates);
      get().pushSnapshot('clip-trim', 'Trim clip');
    },

    splitClip: (clipId, atTime) => {
      const clip = get().getClipById(clipId);
      if (!clip) return ['', ''];

      const splitPoint = atTime - clip.startTime;
      const leftDuration = splitPoint;
      const rightDuration = clip.duration - splitPoint;

      // Update original clip (left part)
      get().updateClip(clipId, { duration: leftDuration });

      // Create right part (without pushing another snapshot)
      const id = uuid();
      const rightClip: Clip = {
        id,
        trackId: clip.trackId,
        type: clip.type,
        startTime: atTime,
        duration: rightDuration,
        sourceStart: (clip.sourceStart || 0) + splitPoint,
        sourceDuration: clip.sourceDuration,
        data: { ...clip.data } as ClipData,
      };

      set((state) => ({
        project: state.project
          ? {
            ...state.project,
            tracks: state.project.tracks.map((t) =>
              t.id === clip.trackId ? { ...t, clips: [...t.clips, rightClip] } : t
            ),
          }
          : null,
        isDirty: true,
      }));

      get().pushSnapshot('clip-split', 'Split clip');
      return [clipId, id];
    },

    duplicateClip: (clipId) => {
      const clip = get().getClipById(clipId);
      if (!clip) return '';

      // Find a non-overlapping position for the duplicated clip
      const track = get().project?.tracks.find(t => t.id === clip.trackId);
      let targetStartTime = clip.startTime + clip.duration;

      if (track) {
        // Check for overlaps and find next available slot
        const sortedClips = [...track.clips].sort((a, b) => a.startTime - b.startTime);
        for (const existingClip of sortedClips) {
          if (existingClip.id === clipId) continue;
          const existingEnd = existingClip.startTime + existingClip.duration;
          // If our target overlaps with existing clip, move to after it
          if (targetStartTime < existingEnd && targetStartTime + clip.duration > existingClip.startTime) {
            targetStartTime = existingEnd;
          }
        }
      }

      return get().addClip(clip.trackId, {
        type: clip.type,
        startTime: targetStartTime,
        duration: clip.duration,
        sourceStart: clip.sourceStart,
        sourceDuration: clip.sourceDuration,
        data: { ...clip.data } as ClipData,
      });
    },

    // Selection Actions
    selectClip: (clipId, addToSelection = false) => {
      const { project } = get();
      if (!project) return;

      // Check if clip is on a locked track
      for (const track of project.tracks) {
        if (track.locked && track.clips.some(c => c.id === clipId)) {
          // Clip is on a locked track, don't select it
          return;
        }
      }

      set((state) => ({
        selectedClipIds: addToSelection
          ? [...state.selectedClipIds, clipId]
          : [clipId],
      }));
    },

    deselectClip: (clipId) => {
      set((state) => ({
        selectedClipIds: state.selectedClipIds.filter((id) => id !== clipId),
      }));
    },

    clearSelection: () => {
      set({ selectedClipIds: [] });
    },

    selectTrack: (trackId) => {
      set({ selectedTrackId: trackId });
    },

    // Playback Actions
    setCurrentTime: (time) => {
      const duration = get().getProjectDuration();
      set({ currentTime: Math.max(0, Math.min(time, duration)) });
    },

    play: () => set({ isPlaying: true }),
    pause: () => set({ isPlaying: false }),
    togglePlayback: () => set((state) => ({ isPlaying: !state.isPlaying })),

    setPlaybackRate: (rate) => {
      set({ playbackRate: Math.max(0.25, Math.min(4, rate)) });
    },

    seekToStart: () => set({ currentTime: 0 }),
    seekToEnd: () => set({ currentTime: get().getProjectDuration() }),

    stepForward: (frames = 1) => {
      const fps = get().project?.fps || 30;
      set((state) => ({ currentTime: state.currentTime + frames / fps }));
    },

    stepBackward: (frames = 1) => {
      const fps = get().project?.fps || 30;
      set((state) => ({ currentTime: Math.max(0, state.currentTime - frames / fps) }));
    },

    // Timeline Actions
    setZoom: (zoom) => {
      set({ zoom: Math.max(0.1, Math.min(10, zoom)) });
    },

    setScrollX: (scrollX) => {
      set({ scrollX: Math.max(0, scrollX) });
    },

    zoomIn: () => set((state) => ({ zoom: Math.min(10, state.zoom * 1.2) })),
    zoomOut: () => set((state) => ({ zoom: Math.max(0.1, state.zoom / 1.2) })),

    zoomToFit: () => {
      const duration = get().getProjectDuration();
      // Assuming timeline width of 1000px - this would be dynamic in real implementation
      set({ zoom: duration > 0 ? 1000 / duration / 100 : 1 });
    },

    // UI Actions
    setActiveTool: (tool) => set({ activeTool: tool }),
    setActivePanel: (panel) => set({ activePanel: panel }),
    setPreviewMode: (mode) => set({ previewMode: mode }),

    // History Actions - Snapshot-based undo/redo
    pushSnapshot: (action: HistoryAction, description: string) => {
      const { project, selectedClipIds, selectedTrackId, historySnapshots, historySnapshotIndex } = get();
      if (!project) return;

      const snapshot: HistorySnapshot = {
        id: uuid(),
        action,
        description,
        timestamp: new Date(),
        projectState: deepClone(project),
        selectedClipIds: [...selectedClipIds],
        selectedTrackId,
      };

      // Remove any future history (for redo)
      const newSnapshots = historySnapshots.slice(0, historySnapshotIndex + 1);
      newSnapshots.push(snapshot);

      // Limit history size
      if (newSnapshots.length > MAX_HISTORY) {
        newSnapshots.shift();
      }

      set({
        historySnapshots: newSnapshots,
        historySnapshotIndex: newSnapshots.length - 1,
      });
    },

    undo: () => {
      const { historySnapshots, historySnapshotIndex } = get();
      if (historySnapshotIndex <= 0) return;

      const previousIndex = historySnapshotIndex - 1;
      const previousSnapshot = historySnapshots[previousIndex];

      if (previousSnapshot) {
        set({
          project: deepClone(previousSnapshot.projectState),
          selectedClipIds: [...previousSnapshot.selectedClipIds],
          selectedTrackId: previousSnapshot.selectedTrackId,
          historySnapshotIndex: previousIndex,
          isDirty: true,
        });
      }
    },

    redo: () => {
      const { historySnapshots, historySnapshotIndex } = get();
      if (historySnapshotIndex >= historySnapshots.length - 1) return;

      const nextIndex = historySnapshotIndex + 1;
      const nextSnapshot = historySnapshots[nextIndex];

      if (nextSnapshot) {
        set({
          project: deepClone(nextSnapshot.projectState),
          selectedClipIds: [...nextSnapshot.selectedClipIds],
          selectedTrackId: nextSnapshot.selectedTrackId,
          historySnapshotIndex: nextIndex,
          isDirty: true,
        });
      }
    },

    canUndo: () => get().historySnapshotIndex > 0,
    canRedo: () => get().historySnapshotIndex < get().historySnapshots.length - 1,

    getHistoryList: () => {
      const { historySnapshots, historySnapshotIndex } = get();
      return historySnapshots.map((snapshot, index) => ({
        description: snapshot.description,
        isCurrent: index === historySnapshotIndex,
      }));
    },

    // Legacy method for compatibility (deprecated)
    addToHistory: (action: HistoryAction, _data: unknown, description: string) => {
      // Just push a snapshot instead
      get().pushSnapshot(action, description);
    },

    // Utils
    getClipById: (clipId) => {
      const project = get().project;
      if (!project) return undefined;
      for (const track of project.tracks) {
        const clip = track.clips.find((c) => c.id === clipId);
        if (clip) return clip;
      }
      return undefined;
    },

    getTrackById: (trackId) => {
      return get().project?.tracks.find((t) => t.id === trackId);
    },

    getClipsAtTime: (time) => {
      const project = get().project;
      if (!project) return [];
      const clips: Clip[] = [];
      for (const track of project.tracks) {
        for (const clip of track.clips) {
          if (clip.startTime <= time && clip.startTime + clip.duration > time) {
            clips.push(clip);
          }
        }
      }
      return clips;
    },

    getProjectDuration: () => {
      const project = get().project;
      if (!project) return 0;
      let maxEnd = 0;
      for (const track of project.tracks) {
        for (const clip of track.clips) {
          maxEnd = Math.max(maxEnd, clip.startTime + clip.duration);
        }
      }
      return maxEnd;
    },

    // === SNAP SETTINGS ===
    setSnapSettings: (settings) => {
      set((state) => ({
        snapSettings: { ...state.snapSettings, ...settings },
      }));
    },

    toggleSnap: () => {
      set((state) => ({
        snapSettings: { ...state.snapSettings, enabled: !state.snapSettings.enabled },
      }));
    },

    getAllSnapPoints: (excludeClipId) => {
      const project = get().project;
      if (!project) return [];

      const points: number[] = [0]; // Always snap to start

      // Add playhead position
      points.push(get().currentTime);

      // Add in/out points
      const { inPoint, outPoint } = get().inOutPoints;
      if (inPoint !== null) points.push(inPoint);
      if (outPoint !== null) points.push(outPoint);

      // Add clip boundaries
      for (const track of project.tracks) {
        for (const clip of track.clips) {
          if (clip.id === excludeClipId) continue;
          points.push(clip.startTime);
          points.push(clip.startTime + clip.duration);
        }
      }

      // Remove duplicates and sort
      return [...new Set(points)].sort((a, b) => a - b);
    },

    getSnapPoint: (time, excludeClipId) => {
      const { snapSettings, zoom } = get();
      if (!snapSettings.enabled) return time;

      const snapPoints = get().getAllSnapPoints(excludeClipId);
      const PIXELS_PER_SECOND = 100;
      const threshold = snapSettings.snapThreshold / (PIXELS_PER_SECOND * zoom);

      for (const point of snapPoints) {
        if (Math.abs(time - point) < threshold) {
          return point;
        }
      }

      return time;
    },

    // === IN/OUT POINTS ===
    setInPoint: (time) => {
      const t = time ?? get().currentTime;
      set((state) => ({
        inOutPoints: { ...state.inOutPoints, inPoint: t },
      }));
    },

    setOutPoint: (time) => {
      const t = time ?? get().currentTime;
      set((state) => ({
        inOutPoints: { ...state.inOutPoints, outPoint: t },
      }));
    },

    clearInOutPoints: () => {
      set({ inOutPoints: { inPoint: null, outPoint: null } });
    },

    goToInPoint: () => {
      const { inPoint } = get().inOutPoints;
      if (inPoint !== null) {
        set({ currentTime: inPoint });
      }
    },

    goToOutPoint: () => {
      const { outPoint } = get().inOutPoints;
      if (outPoint !== null) {
        set({ currentTime: outPoint });
      }
    },

    // === GUIDE SETTINGS ===
    setGuideSettings: (settings) => {
      set((state) => ({
        guideSettings: { ...state.guideSettings, ...settings },
      }));
    },

    toggleSafeZones: () => {
      set((state) => ({
        guideSettings: { ...state.guideSettings, showSafeZones: !state.guideSettings.showSafeZones },
      }));
    },

    toggleGrid: () => {
      set((state) => ({
        guideSettings: { ...state.guideSettings, showGrid: !state.guideSettings.showGrid },
      }));
    },

    // === CLIPBOARD ===
    copySelectedClips: () => {
      const { selectedClipIds, project } = get();
      if (!project || selectedClipIds.length === 0) return;

      const clips: Clip[] = [];
      for (const track of project.tracks) {
        for (const clip of track.clips) {
          if (selectedClipIds.includes(clip.id)) {
            clips.push(deepClone(clip));
          }
        }
      }

      set({ clipboard: { clips, copiedAt: get().currentTime } });
    },

    cutSelectedClips: () => {
      const { selectedClipIds } = get();
      get().copySelectedClips();

      // Remove clips
      for (const clipId of selectedClipIds) {
        get().removeClip(clipId);
      }
    },

    pasteClips: () => {
      const { clipboard, currentTime, project } = get();
      if (!clipboard || !project || clipboard.clips.length === 0) return;

      // Calculate time offset from original copy position
      const minStartTime = Math.min(...clipboard.clips.map((c) => c.startTime));
      const timeOffset = currentTime - minStartTime;

      // Paste each clip
      for (const clip of clipboard.clips) {
        // Find appropriate track
        let targetTrack = project.tracks.find((t) => t.id === clip.trackId);
        if (!targetTrack) {
          targetTrack = project.tracks.find((t) => t.type === clip.type.replace('subtitle', 'subtitle').replace('video', 'video'));
        }

        if (targetTrack) {
          get().addClip(targetTrack.id, {
            type: clip.type,
            startTime: clip.startTime + timeOffset,
            duration: clip.duration,
            sourceStart: clip.sourceStart,
            sourceDuration: clip.sourceDuration,
            data: deepClone(clip.data) as ClipData,
          });
        }
      }
    },

    // === TRACK HEIGHTS ===
    setTrackHeight: (trackId, height) => {
      set((state) => ({
        trackHeights: { ...state.trackHeights, [trackId]: Math.max(32, Math.min(200, height)) },
      }));
    },

    // === CLIP NUDGE (keyboard precision movement) ===
    nudgeSelectedClips: (deltaTime) => {
      const { selectedClipIds, project } = get();
      if (selectedClipIds.length === 0 || !project) return;

      // Get all selected clips
      const clips = selectedClipIds
        .map(id => get().getClipById(id))
        .filter((c): c is Clip => c !== undefined);

      if (clips.length === 0) return;

      // Check if any clip would go below 0
      const minStart = Math.min(...clips.map(c => c.startTime));
      if (minStart + deltaTime < 0) {
        // Adjust deltaTime to prevent going below 0
        deltaTime = -minStart;
      }

      if (deltaTime === 0) return;

      // Move all selected clips
      set((state) => {
        if (!state.project) return state;

        const tracks = state.project.tracks.map((track) => ({
          ...track,
          clips: track.clips.map((clip) => {
            if (selectedClipIds.includes(clip.id)) {
              return {
                ...clip,
                startTime: Math.max(0, clip.startTime + deltaTime),
              };
            }
            return clip;
          }),
        }));

        return {
          project: { ...state.project, tracks },
        };
      });

      get().pushSnapshot('nudge', `클립 ${selectedClipIds.length}개 이동`);
    },

    // === RIPPLE EDIT ===
    rippleDelete: (clipId) => {
      const clip = get().getClipById(clipId);
      if (!clip) return;

      const { project } = get();
      if (!project) return;

      const clipDuration = clip.duration;
      const clipStart = clip.startTime;
      const trackId = clip.trackId;

      // Remove the clip first
      get().removeClip(clipId);

      // Shift all clips after this one on the same track
      set((state) => {
        if (!state.project) return state;

        const tracks = state.project.tracks.map((track) => {
          if (track.id !== trackId) return track;

          return {
            ...track,
            clips: track.clips.map((c) => {
              if (c.startTime > clipStart) {
                return { ...c, startTime: c.startTime - clipDuration };
              }
              return c;
            }),
          };
        });

        return { project: { ...state.project, tracks }, isDirty: true };
      });

      get().pushSnapshot('clip-remove', 'Ripple delete');
    },

    rippleTrim: (clipId, side, newValue) => {
      const clip = get().getClipById(clipId);
      if (!clip) return;

      const { project } = get();
      if (!project) return;

      const oldDuration = clip.duration;
      const oldStart = clip.startTime;

      // First, trim the clip
      get().trimClip(clipId, side, newValue);

      // Get updated clip
      const updatedClip = get().getClipById(clipId);
      if (!updatedClip) return;

      const durationDiff = updatedClip.duration - oldDuration;
      const startDiff = updatedClip.startTime - oldStart;

      // Shift subsequent clips
      set((state) => {
        if (!state.project) return state;

        const tracks = state.project.tracks.map((track) => {
          if (track.id !== clip.trackId) return track;

          return {
            ...track,
            clips: track.clips.map((c) => {
              if (c.id === clipId) return c;
              if (side === 'end' && c.startTime > oldStart + oldDuration) {
                return { ...c, startTime: c.startTime + durationDiff };
              }
              if (side === 'start' && c.startTime > oldStart) {
                return { ...c, startTime: c.startTime + startDiff };
              }
              return c;
            }),
          };
        });

        return { project: { ...state.project, tracks }, isDirty: true };
      });
    },

    // === LOOP ===
    toggleLoop: () => {
      set((state) => ({ isLooping: !state.isLooping }));
    },

    setLooping: (enabled) => {
      set({ isLooping: enabled });
    },

    // === MARQUEE SELECTION ===
    selectClipsInRange: (startTime, endTime, trackIds) => {
      const { project } = get();
      if (!project) return;

      const selectedIds: string[] = [];
      const minTime = Math.min(startTime, endTime);
      const maxTime = Math.max(startTime, endTime);

      for (const track of project.tracks) {
        if (trackIds && !trackIds.includes(track.id)) continue;
        // Skip locked tracks - clips on locked tracks cannot be selected
        if (track.locked) continue;

        for (const clip of track.clips) {
          const clipEnd = clip.startTime + clip.duration;
          // Check if clip overlaps with selection range
          if (clip.startTime < maxTime && clipEnd > minTime) {
            selectedIds.push(clip.id);
          }
        }
      }

      set({ selectedClipIds: selectedIds });
    },
  }))
);

// Add the missing method to the type
declare module 'zustand' {
  interface StoreApi<T> {
    addToHistory: (action: HistoryAction, data: any, description: string) => void;
  }
}
