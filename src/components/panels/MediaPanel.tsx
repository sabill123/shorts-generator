import { useState, useCallback, useEffect } from 'react';
import { Plus, Upload, Film, Image, Music, Search, Grid, List, Wand2, Loader2, X, Sparkles, FolderOpen, Trash2, Clock, ChevronDown, ChevronUp } from 'lucide-react';
import { useEditorStore, type MediaItem } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import { imageApi, videoApi, llmApi, mediaApi, workspaceApi, type ProjectSummary } from '../../services/api';
import { toast } from 'sonner';
import * as Dialog from '@radix-ui/react-dialog';
import { motion, AnimatePresence } from 'framer-motion';

export function MediaPanel() {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'video' | 'audio' | 'image'>('all');

  // AI Generation State
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [generateType, setGenerateType] = useState<'image' | 'video'>('image');
  const [generatePrompt, setGeneratePrompt] = useState('');
  const [generateStyle, setGenerateStyle] = useState('cinematic');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState('');

  // Upload progress state
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [uploadProgressPercent, setUploadProgressPercent] = useState(0);

  // Workspace state
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [savedProjects, setSavedProjects] = useState<ProjectSummary[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [isLoadingProject, setIsLoadingProject] = useState<string | null>(null);

  const project = useEditorStore((s) => s.project);
  const addClip = useEditorStore((s) => s.addClip);
  const mediaItems = useEditorStore((s) => s.mediaItems);
  const addMediaItem = useEditorStore((s) => s.addMediaItem);
  const renameProject = useEditorStore((s) => s.renameProject);
  const clearMediaItems = useEditorStore((s) => s.clearMediaItems);

  // Load saved projects from workspace
  const loadSavedProjects = useCallback(async () => {
    setIsLoadingProjects(true);
    try {
      const response = await workspaceApi.listProjects();
      setSavedProjects(response.projects);
    } catch (error) {
      console.error('Failed to load projects:', error);
      toast.error('프로젝트 목록을 불러오는데 실패했습니다');
    } finally {
      setIsLoadingProjects(false);
    }
  }, []);

  // Load a project into the editor
  const loadProjectIntoEditor = useCallback(async (jobId: string) => {
    setIsLoadingProject(jobId);
    try {
      const projectData = await workspaceApi.getProject(jobId);

      // Set project title from plan metadata (keyword/title)
      const projectTitle = projectData.plan?.metadata?.title
        || projectData.plan?.metadata?.topic
        || jobId;
      renameProject(projectTitle);

      // Clear existing media items and clips (prevent duplicates on re-load)
      clearMediaItems();
      useEditorStore.getState().clearAllClips();

      // Get track references
      const videoTrack = project?.tracks.find(t => t.type === 'video');
      const audioTrack = project?.tracks.find(t => t.type === 'audio');
      let subtitleNarrationTrack = project?.tracks.find(t => t.type === 'subtitle' && t.name.includes('Narration'));
      let subtitlePointTrack = project?.tracks.find(t => t.type === 'subtitle' && t.name.includes('Point'));

      // Create subtitle tracks if needed
      if (!subtitleNarrationTrack) {
        const newTrackId = useEditorStore.getState().addTrack('subtitle', 'Subtitles - Narration');
        subtitleNarrationTrack = useEditorStore.getState().getTrackById(newTrackId);
      }
      if (!subtitlePointTrack) {
        const newTrackId = useEditorStore.getState().addTrack('subtitle', 'Subtitles - Point');
        subtitlePointTrack = useEditorStore.getState().getTrackById(newTrackId);
      }

      // ============================================
      // Use BE-provided timeline_data if available
      // This eliminates FE timing calculation entirely
      // ============================================
      if (projectData.timeline_data && projectData.timeline_data.clips?.length > 0) {
        const timelineData = projectData.timeline_data;

        // Create or find BGM track if needed
        let bgmTrack = project?.tracks.find(t => t.name.toLowerCase().includes('bgm'));
        if (!bgmTrack) {
          const bgmTrackId = useEditorStore.getState().addTrack('audio', 'BGM');
          bgmTrack = useEditorStore.getState().getTrackById(bgmTrackId);
        }

        // Add all clips from timeline_data directly (already has correct timing)
        for (const clip of timelineData.clips) {
          const clipData = clip.data as Record<string, unknown>;

          // Determine target track
          let targetTrack = null;
          if (clip.type === 'video' || clip.type === 'image') {
            targetTrack = videoTrack;
          } else if (clip.type === 'audio') {
            const isBGM = clipData.isBGM === true;
            targetTrack = isBGM ? bgmTrack : audioTrack;
          } else if (clip.type === 'subtitle') {
            const subtype = clipData.subtype as string;
            targetTrack = subtype === 'narration' ? subtitleNarrationTrack : subtitlePointTrack;
          }

          if (!targetTrack) continue;

          // Add to media library
          if (clip.type !== 'subtitle' && clipData.src) {
            addMediaItem({
              id: clip.id,
              name: (clipData.name as string) || clip.id,
              type: clip.type,
              path: clipData.src as string,
              thumbnailUrl: clip.type === 'image' ? clipData.src as string : undefined,
              duration: clip.duration,
            });
          }

          // Add clip to timeline with correct typing
          if (clip.type === 'video') {
            addClip(targetTrack.id, {
              type: 'video',
              startTime: clip.startTime,
              duration: clip.duration,
              sourceStart: 0,
              sourceDuration: clip.duration,
              data: {
                type: 'video',
                src: clipData.src as string,
                name: clipData.name as string,
                volume: 0,
                speed: 1,
                visual_style: clipData.visual_style as string | undefined,
              },
              effects: {
                kenBurns: (clip.effects?.ken_burns as { enabled: boolean; direction: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'pan_up' | 'pan_down'; intensity: number }) || { enabled: true, direction: 'zoom_in', intensity: 1.2 },
                sceneTransition: ((clip.effects?.transition_in as string) || 'fade') as 'none' | 'fade' | 'cut' | 'wipe' | 'slide' | 'zoom' | 'dissolve',
              },
            });
          } else if (clip.type === 'image') {
            addClip(targetTrack.id, {
              type: 'image',
              startTime: clip.startTime,
              duration: clip.duration,
              sourceStart: 0,
              sourceDuration: clip.duration,
              data: {
                type: 'image',
                src: clipData.src as string,
                name: clipData.name as string,
                visual_style: clipData.visual_style as string | undefined,
              },
              effects: {
                kenBurns: (clip.effects?.ken_burns as { enabled: boolean; direction: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'pan_up' | 'pan_down'; intensity: number }) || { enabled: true, direction: 'zoom_in', intensity: 1.2 },
                sceneTransition: ((clip.effects?.transition_in as string) || 'fade') as 'none' | 'fade' | 'cut' | 'wipe' | 'slide' | 'zoom' | 'dissolve',
              },
            });
          } else if (clip.type === 'audio') {
            addClip(targetTrack.id, {
              type: 'audio',
              startTime: clip.startTime,
              duration: clip.duration,
              sourceStart: 0,
              sourceDuration: clip.duration,
              data: {
                type: 'audio',
                src: clipData.src as string,
                volume: (clipData.volume as number) ?? 1,
                fadeIn: (clipData.fadeIn as number) || 0,
                fadeOut: (clipData.fadeOut as number) || 0,
                isBGM: clipData.isBGM as boolean | undefined,
              },
            });
          } else if (clip.type === 'subtitle') {
            const subtype = clipData.subtype as string;
            const isNarration = subtype === 'narration';
            const animation = (clipData.animation as string) || (isNarration ? 'word-highlight' : 'pop');

            addClip(targetTrack.id, {
              type: 'subtitle',
              startTime: clip.startTime,
              duration: clip.duration,
              sourceStart: 0,
              sourceDuration: clip.duration,
              data: {
                type: 'subtitle',
                text: clipData.text as string,
                words: (clipData.words as Array<{ text: string; startTime: number; endTime: number }>) || [],
                style: {
                  fontFamily: 'Noto Sans KR',
                  fontSize: isNarration ? 32 : 48,
                  fontWeight: isNarration ? 500 : 800,
                  color: '#FFFFFF',
                  backgroundColor: isNarration ? 'rgba(0, 0, 0, 0.85)' : 'transparent',
                  outlineColor: '#000000',
                  outlineWidth: 3,
                  highlightColor: '#FFD700',
                  yPercent: isNarration ? 88 : 50,
                  alignment: 'center' as const,
                  animation: animation as 'none' | 'fade' | 'pop' | 'shake' | 'glow' | 'neon' | 'slide-up' | 'bounce' | 'typewriter' | 'word-highlight',
                  ...(clipData.style as Record<string, unknown> || {}),
                },
              },
            });
          }
        }

        toast.success('프로젝트를 불러왔습니다!', {
          description: `${projectData.plan.metadata?.title || projectData.job_id} (BE timeline_data 사용)`,
        });
        setShowWorkspace(false);
        return;
      }

      // ============================================
      // Fallback: Legacy loading logic (when timeline_data not available)
      // This will be removed once all projects use timeline_data
      // ============================================
      console.warn('timeline_data not available, using legacy loading logic');

      // Get scene timings from plan
      const scenes = projectData.plan.scenes || [];
      const fallbackDuration = (projectData.plan.metadata?.total_duration || 60) / Math.max(scenes.length, 1);

      // Opening duration is ALWAYS 3 seconds for FE preview/export
      // However, backend plan.json may have different opening duration
      // We need to adjust timing to match FE's 3s opening expectation
      const OPENING_DURATION = 3;
      const openingScene = scenes.find((s: { scene_type?: string }) => s.scene_type === 'opening');
      const actualOpeningDuration = openingScene?.duration || 0;

      // Calculate timing offset to adjust backend timings to FE's 3s opening
      // If backend has 2s opening, we need to add 1s offset to all non-opening scenes
      const timingOffset = actualOpeningDuration > 0 ? OPENING_DURATION - actualOpeningDuration : 0;

      // Helper to get corrected start time from scene
      // Applies timing offset to align with FE's 3s opening duration
      const getCorrectedStartTime = (scene: { scene_type?: string; timing?: { start?: number }; scene_number?: number } | undefined, defaultStart: number) => {
        if (!scene) {
          return defaultStart + timingOffset;
        }
        if (scene.scene_type === 'opening') {
          return 0; // Opening always starts at 0
        }
        const originalStart = scene.timing?.start ?? defaultStart;
        return originalStart + timingOffset;
      };

      // Add video files to media library and timeline (using scene timings)
      // Video files are named scene_X_video.mp4, extract scene number
      for (let i = 0; i < projectData.assets.video.length; i++) {
        const video = projectData.assets.video[i];
        const mediaId = `loaded_${jobId}_video_${i}`;

        // Extract scene number from filename (e.g., scene_1_video.mp4 -> scene_number 1)
        // scenes array: [Opening(scene_number=0), Scene1(scene_number=1), Scene2(scene_number=2), ...]
        // So scene_number directly maps to scenes array index
        const sceneMatch = video.name.match(/scene_(\d+)/);
        const sceneNumber = sceneMatch ? parseInt(sceneMatch[1], 10) : i;
        const scene = scenes.find((s: { scene_number?: number }) => s.scene_number === sceneNumber) || scenes[sceneNumber];
        const startTime = getCorrectedStartTime(scene, sceneNumber * fallbackDuration);
        const duration = scene?.scene_type === 'opening' ? OPENING_DURATION : (scene?.duration ?? fallbackDuration);

        // Add to media library
        addMediaItem({
          id: mediaId,
          name: video.name,
          type: 'video',
          path: video.url,
          duration: duration,
        });

        // Get Ken Burns effect from scene
        const sceneEffects = scene?.effects || {};
        const defaultKenBurns = { enabled: true, direction: 'zoom_in' as const, intensity: 1.2 };
        const kenBurnsConfig = sceneEffects.ken_burns
          ? {
              enabled: sceneEffects.ken_burns.enabled ?? true,
              direction: (sceneEffects.ken_burns.direction || 'zoom_in') as 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'pan_up' | 'pan_down',
              intensity: sceneEffects.ken_burns.intensity ?? 1.2
            }
          : defaultKenBurns;

        // Add to timeline
        if (videoTrack) {
          addClip(videoTrack.id, {
            type: 'video',
            startTime: startTime,
            duration: duration,
            sourceStart: 0,
            sourceDuration: duration,
            data: {
              type: 'video',
              src: video.url,
              name: video.name,
              volume: 0, // Mute video audio (use separate narration audio)
              speed: 1,
              // Mark opening/closing clips for Preview.tsx detection
              visual_style: scene?.scene_type === 'opening' ? 'opening' : scene?.scene_type === 'closing' ? 'closing' : undefined,
            },
            effects: {
              kenBurns: kenBurnsConfig,
              sceneTransition: (sceneEffects.transition_in || 'fade') as 'none' | 'fade' | 'cut' | 'wipe' | 'slide' | 'zoom' | 'dissolve',
            },
          });
        }
      }

      // Add images to media library and timeline (using scene timings)
      for (let i = 0; i < projectData.assets.images.length; i++) {
        const img = projectData.assets.images[i];
        const mediaId = `loaded_${jobId}_img_${i}`;

        // Extract scene number from filename (e.g., scene_2_image.jpg -> scene_number 2)
        // scenes array: [Opening(scene_number=0), Scene1(scene_number=1), Scene2(scene_number=2), ...]
        const sceneMatch = img.name.match(/scene_(\d+)/);
        const sceneNumber = sceneMatch ? parseInt(sceneMatch[1], 10) : i;
        const scene = scenes.find((s: { scene_number?: number }) => s.scene_number === sceneNumber) || scenes[sceneNumber];
        const startTime = getCorrectedStartTime(scene, sceneNumber * fallbackDuration);
        const duration = scene?.scene_type === 'opening' ? OPENING_DURATION : (scene?.duration ?? fallbackDuration);

        // Add to media library
        addMediaItem({
          id: mediaId,
          name: img.name,
          type: 'image',
          path: img.url,
          thumbnailUrl: img.url,
          duration: duration,
        });

        // Get Ken Burns effect from scene
        const sceneEffects = scene?.effects || {};
        const defaultKenBurns = { enabled: true, direction: 'zoom_in' as const, intensity: 1.2 };
        const kenBurnsConfig = sceneEffects.ken_burns
          ? {
              enabled: sceneEffects.ken_burns.enabled ?? true,
              direction: (sceneEffects.ken_burns.direction || 'zoom_in') as 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'pan_up' | 'pan_down',
              intensity: sceneEffects.ken_burns.intensity ?? 1.2
            }
          : defaultKenBurns;

        // Add to timeline
        if (videoTrack) {
          addClip(videoTrack.id, {
            type: 'image',
            startTime: startTime,
            duration: duration,
            sourceStart: 0,
            sourceDuration: duration,
            data: {
              type: 'image',
              src: img.url,
              name: img.name,
              // Mark opening/closing clips for Preview.tsx detection
              visual_style: scene?.scene_type === 'opening' ? 'opening' : scene?.scene_type === 'closing' ? 'closing' : undefined,
            },
            effects: {
              kenBurns: kenBurnsConfig,
              sceneTransition: (sceneEffects.transition_in || 'fade') as 'none' | 'fade' | 'cut' | 'wipe' | 'slide' | 'zoom' | 'dissolve',
            },
          });
        }
      }

      // Separate BGM files from narration files
      const bgmFiles = projectData.assets.audio.filter((a: { name: string }) =>
        a.name.toLowerCase().includes('bgm')
      );
      const narrationFiles = projectData.assets.audio.filter((a: { name: string }) =>
        !a.name.toLowerCase().includes('bgm')
      );

      // Add narration audio files to media library and timeline (using scene timings)
      // Audio files are named scene_X_narration.mp3, extract scene number
      // IMPORTANT: Use actual audio duration, not scene duration, to prevent audio repeat/lag issues
      for (let i = 0; i < narrationFiles.length; i++) {
        const audio = narrationFiles[i];
        const mediaId = `loaded_${jobId}_audio_${i}`;

        // Extract scene number from filename (e.g., scene_1_narration.mp3 -> scene_number 1)
        // scenes array: [Opening(scene_number=0), Scene1(scene_number=1), Scene2(scene_number=2), ...]
        const sceneMatch = audio.name.match(/scene_(\d+)/);
        const sceneNumber = sceneMatch ? parseInt(sceneMatch[1], 10) : i;
        const scene = scenes.find((s: { scene_number?: number }) => s.scene_number === sceneNumber) || scenes[sceneNumber];
        const startTime = getCorrectedStartTime(scene, sceneNumber * fallbackDuration);

        // Get ACTUAL audio file duration (not scene duration)
        // This prevents audio repeating or lagging issues
        const actualAudioDuration = await getMediaDuration(audio.url, 'audio');

        // Add to media library
        addMediaItem({
          id: mediaId,
          name: audio.name,
          type: 'audio',
          path: audio.url,
          duration: actualAudioDuration,
        });

        // Add to timeline with ACTUAL audio duration
        if (audioTrack) {
          addClip(audioTrack.id, {
            type: 'audio',
            startTime: startTime,
            duration: actualAudioDuration, // Use actual audio duration
            sourceStart: 0,
            sourceDuration: actualAudioDuration,
            data: {
              type: 'audio',
              src: audio.url,
              volume: 1,
              fadeIn: 0,
              fadeOut: 0,
            },
          });
        }
      }

      // Add BGM files to dedicated BGM track
      if (bgmFiles.length > 0) {
        // Create or find BGM track
        let bgmTrack = project?.tracks.find(t => t.name.toLowerCase().includes('bgm'));
        if (!bgmTrack) {
          const bgmTrackId = useEditorStore.getState().addTrack('audio', 'BGM');
          bgmTrack = useEditorStore.getState().getTrackById(bgmTrackId);
        }

        // Calculate total project duration for BGM
        const totalDuration = projectData.plan?.metadata?.total_duration ||
          scenes.reduce((acc: number, s: { duration?: number }) => acc + (s.duration ?? fallbackDuration), 0);

        for (let i = 0; i < bgmFiles.length; i++) {
          const bgm = bgmFiles[i];
          const mediaId = `loaded_${jobId}_bgm_${i}`;

          // Add to media library
          addMediaItem({
            id: mediaId,
            name: bgm.name,
            type: 'audio',
            path: bgm.url,
            duration: totalDuration,
          });

          // Add to BGM track with full duration
          if (bgmTrack) {
            addClip(bgmTrack.id, {
              type: 'audio',
              startTime: 0,  // BGM starts from beginning
              duration: totalDuration,  // BGM spans entire video
              sourceStart: 0,
              sourceDuration: totalDuration,
              data: {
                type: 'audio',
                src: bgm.url,
                volume: 0.08,  // BGM volume (8%)
                fadeIn: 0.5,
                fadeOut: 2.0,
                isBGM: true,  // Mark as BGM
              },
            });
          }
        }
      }

      // Helper function to generate word timestamps
      const generateWordTimestamps = (text: string, duration: number) => {
        const words = text.trim().split(/\s+/);
        if (words.length === 0) return [{ text, startTime: 0, endTime: duration }];

        // Calculate word weights (Korean chars take longer)
        const wordWeights = words.map(word => {
          let weight = word.length;
          const koreanChars = (word.match(/[\uac00-\ud7a3]/g) || []).length;
          weight += koreanChars * 0.5;
          return Math.max(1, weight);
        });
        const totalWeight = wordWeights.reduce((a, b) => a + b, 0);
        const padding = Math.min(0.1, duration * 0.05);
        const availableDuration = duration - (padding * 2);

        let currentTime = padding;
        return words.map((word, i) => {
          const wordDuration = (wordWeights[i] / totalWeight) * availableDuration;
          const result = {
            text: word,
            startTime: Math.round(currentTime * 1000) / 1000,
            endTime: Math.round((currentTime + wordDuration) * 1000) / 1000,
          };
          currentTime += wordDuration;
          return result;
        });
      };

      // Add subtitles from plan scenes
      // NOTE: Backend already generates subtitles in scene.subtitles array with proper word-level timestamps
      // We should use those instead of regenerating from scene.narration.text to avoid duplicates
      if (projectData.plan.scenes) {
        for (const scene of scenes) {
          // Skip opening/closing scenes for subtitles (no narration during opening/closing)
          if (scene.scene_type === 'opening' || scene.scene_type === 'closing') continue;

          const sceneTime = getCorrectedStartTime(scene, 0);
          const duration = scene.duration ?? fallbackDuration;

          // Check if backend already generated subtitles for this scene
          const sceneSubtitles = scene.subtitles as Array<{
            type?: string;
            text?: string;
            start_time?: number;
            duration?: number;
            start_offset?: number;
            animation?: string;
            words?: Array<{ text: string; startTime: number; endTime: number }>;
            style?: Record<string, unknown>;
          }> | undefined;

          const hasBackendSubtitles = sceneSubtitles && Array.isArray(sceneSubtitles) && sceneSubtitles.length > 0;

          // Add narration subtitle - only if backend didn't already generate it
          if (!hasBackendSubtitles && scene.narration?.text && subtitleNarrationTrack) {
            const words = generateWordTimestamps(scene.narration.text, duration);
            addClip(subtitleNarrationTrack.id, {
              type: 'subtitle',
              startTime: sceneTime,
              duration: duration,
              sourceStart: 0,
              sourceDuration: duration,
              data: {
                type: 'subtitle',
                text: scene.narration.text,
                words: words,
                style: {
                  fontFamily: 'Noto Sans KR',
                  fontSize: 32,
                  fontWeight: 500,
                  color: '#FFFFFF',
                  backgroundColor: 'rgba(0, 0, 0, 0.85)',
                  outlineColor: '#000000',
                  outlineWidth: 3,
                  highlightColor: '#FFD700',
                  yPercent: 88,
                  alignment: 'center' as const,
                  animation: 'word-highlight' as const,
                },
              },
            });
          }

          // If backend generated subtitles, use those instead
          if (hasBackendSubtitles) {
            for (const sub of sceneSubtitles) {
              if (!sub.text) continue;

              const isNarration = sub.type === 'narration';
              const targetTrack = isNarration ? subtitleNarrationTrack : subtitlePointTrack;
              if (!targetTrack) continue;

              // Use backend-calculated timing or fallback to scene timing
              const subStartTime = sub.start_time ?? (sceneTime + (sub.start_offset ?? 0));
              const subDuration = sub.duration ?? duration;

              // Use backend words if available, otherwise generate
              const words = sub.words && sub.words.length > 0
                ? sub.words
                : isNarration
                  ? generateWordTimestamps(sub.text, subDuration)
                  : [{ text: sub.text, startTime: 0, endTime: subDuration }];

              const animationType = (sub.animation || (isNarration ? 'word-highlight' : 'pop')) as 'none' | 'fade' | 'pop' | 'shake' | 'glow' | 'neon' | 'slide-up' | 'bounce' | 'typewriter' | 'word-highlight';

              addClip(targetTrack.id, {
                type: 'subtitle',
                startTime: subStartTime,
                duration: subDuration,
                sourceStart: 0,
                sourceDuration: subDuration,
                data: {
                  type: 'subtitle',
                  text: sub.text,
                  words: words,
                  style: isNarration ? {
                    fontFamily: 'Noto Sans KR',
                    fontSize: 32,
                    fontWeight: 500,
                    color: '#FFFFFF',
                    backgroundColor: 'rgba(0, 0, 0, 0.85)',
                    outlineColor: '#000000',
                    outlineWidth: 3,
                    highlightColor: '#FFD700',
                    yPercent: 88,
                    alignment: 'center' as const,
                    animation: animationType,
                    ...(sub.style || {}),
                  } : {
                    fontFamily: 'Noto Sans KR',
                    fontSize: 48,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: 'transparent',
                    highlightColor: '#FFD700',
                    yPercent: 50,
                    alignment: 'center' as const,
                    animation: animationType,
                    ...(sub.style || {}),
                  },
                },
              });
            }
          } else {
            // Fallback: Add point subtitle from scene.subtitle (legacy format)
            const pointSubtitle = scene.subtitle as { text: string; animation?: string; duration?: number; start_offset?: number } | undefined;
            if (pointSubtitle?.text && subtitlePointTrack) {
              const pointDuration = pointSubtitle.duration ?? (duration * 0.6);
              const pointStartOffset = pointSubtitle.start_offset ?? 0;
              const animationType = (pointSubtitle.animation || 'pop') as 'none' | 'fade' | 'pop' | 'shake' | 'glow' | 'neon' | 'slide-up' | 'bounce' | 'typewriter' | 'word-highlight';
              addClip(subtitlePointTrack.id, {
                type: 'subtitle',
                startTime: sceneTime + pointStartOffset,
                duration: pointDuration,
                sourceStart: 0,
                sourceDuration: pointDuration,
                data: {
                  type: 'subtitle',
                  text: pointSubtitle.text,
                  words: [{ text: pointSubtitle.text, startTime: 0, endTime: pointDuration }],
                  style: {
                    fontFamily: 'Noto Sans KR',
                    fontSize: 72,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: 'transparent',
                    highlightColor: '#FFD700',
                    yPercent: 50,
                    alignment: 'center' as const,
                    animation: animationType,
                  },
                },
              });
            }
          }
        }
      }

      toast.success('프로젝트를 불러왔습니다!', {
        description: `${projectData.plan.metadata?.title || projectData.job_id}`,
      });
      setShowWorkspace(false);
    } catch (error) {
      console.error('Failed to load project:', error);
      toast.error('프로젝트를 불러오는데 실패했습니다');
    } finally {
      setIsLoadingProject(null);
    }
  }, [project, addClip, addMediaItem, clearMediaItems, renameProject]);

  // Delete a project
  const deleteProject = useCallback(async (jobId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('이 프로젝트를 삭제하시겠습니까?')) return;

    try {
      await workspaceApi.deleteProject(jobId);
      setSavedProjects(prev => prev.filter(p => p.job_id !== jobId));
      toast.success('프로젝트가 삭제되었습니다');
    } catch (error) {
      console.error('Failed to delete project:', error);
      toast.error('프로젝트 삭제에 실패했습니다');
    }
  }, []);

  // Load projects when workspace is opened
  useEffect(() => {
    if (showWorkspace) {
      loadSavedProjects();
    }
  }, [showWorkspace, loadSavedProjects]);

  // Helper to get video/audio duration
  const getMediaDuration = (url: string, type: 'video' | 'audio'): Promise<number> => {
    return new Promise((resolve) => {
      const media = type === 'video' ? document.createElement('video') : document.createElement('audio');
      media.preload = 'metadata';
      media.onloadedmetadata = () => {
        resolve(media.duration || 5);
      };
      media.onerror = () => resolve(5); // Default 5 seconds on error
      media.src = url;
    });
  };

  // Extract audio from video using Web Audio API
  const extractAudioFromVideo = useCallback(async (
    _videoFile: File,
    videoUrl: string
  ): Promise<{ audioUrl: string; duration: number } | null> => {
    return new Promise((resolve) => {
      try {
        setUploadProgress('Extracting audio...');
        setUploadProgressPercent(30);

        const video = document.createElement('video');
        video.src = videoUrl;
        video.muted = true;

        video.onloadedmetadata = async () => {
          try {
            const duration = video.duration;

            // Create a MediaElementSource from the video
            setUploadProgress('Processing audio...');
            setUploadProgressPercent(50);

            // Use OfflineAudioContext for rendering
            const offlineContext = new OfflineAudioContext(
              2, // stereo
              Math.ceil(duration * 44100),
              44100
            );

            // Fetch and decode the video as audio
            const response = await fetch(videoUrl);
            const arrayBuffer = await response.arrayBuffer();

            setUploadProgressPercent(70);

            const audioBuffer = await offlineContext.decodeAudioData(arrayBuffer);

            // Create source and connect to destination
            const source = offlineContext.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(offlineContext.destination);
            source.start();

            setUploadProgress('Encoding audio...');
            setUploadProgressPercent(85);

            // Render the audio
            const renderedBuffer = await offlineContext.startRendering();

            // Convert to WAV blob
            const wavBlob = audioBufferToWav(renderedBuffer);
            const audioUrl = URL.createObjectURL(wavBlob);

            setUploadProgressPercent(100);
            resolve({ audioUrl, duration });
          } catch (error) {
            console.error('Audio processing failed:', error);
            resolve(null);
          }
        };

        video.onerror = () => {
          console.error('Video load failed for audio extraction');
          resolve(null);
        };
      } catch (error) {
        console.error('Audio extraction failed:', error);
        resolve(null);
      }
    });
  }, []);

  // Helper to add item to timeline
  const addItemToTimeline = useCallback((item: MediaItem) => {
    if (!project) return;

    // Image clips go on video track (visual content)
    const trackType = item.type === 'image' ? 'video' : item.type;
    let targetTrack = project.tracks.find((t) => t.type === trackType);
    if (!targetTrack) {
      targetTrack = project.tracks[0];
    }
    if (!targetTrack) return;

    addClip(targetTrack.id, {
      type: item.type,
      startTime: 0,
      duration: item.duration || 5,
      sourceStart: 0,
      sourceDuration: item.duration || 5,
      data:
        item.type === 'video'
          ? { type: 'video', url: item.path, name: item.name, thumbnailUrl: item.thumbnailUrl, volume: 1, speed: 1 }
          : item.type === 'audio'
          ? { type: 'audio', url: item.path, name: item.name, volume: 1, fadeIn: 0, fadeOut: 0 }
          : { type: 'image', url: item.path, name: item.name },
    });
  }, [project, addClip]);

  // Import media files
  const handleImport = useCallback(async () => {
    try {
      // Check if running in Electron
      if (window.electronAPI?.openFile) {
        const filePath = await window.electronAPI.openFile({
          filters: [
            { name: 'Media Files', extensions: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'mp3', 'wav', 'jpg', 'jpeg', 'png', 'gif'] },
          ],
        });

        if (filePath) {
          const fileName = filePath.split('/').pop() || 'Unknown';
          const ext = fileName.split('.').pop()?.toLowerCase() || '';

          let type: MediaItem['type'] = 'video';
          if (['mp3', 'wav', 'aac', 'ogg'].includes(ext)) {
            type = 'audio';
          } else if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) {
            type = 'image';
          }

          // Get duration for video/audio
          let duration = 5;
          if (type === 'video' || type === 'audio') {
            duration = await getMediaDuration(filePath, type);
          }

          const newItem: MediaItem = {
            id: crypto.randomUUID(),
            name: fileName,
            type,
            path: filePath,
            duration,
            size: 0,
          };

          addMediaItem(newItem);

          // Auto-add to timeline
          addItemToTimeline(newItem);
          toast.success('Media added to timeline', { description: fileName });
        }
      } else {
        // Fallback for web mode - use file input
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'video/*,audio/*,image/*';
        input.multiple = true;
        input.onchange = async (e) => {
          const files = (e.target as HTMLInputElement).files;
          if (!files) return;

          setIsUploading(true);
          setUploadProgress('Processing files...');
          setUploadProgressPercent(0);

          try {
            for (let fileIdx = 0; fileIdx < files.length; fileIdx++) {
              const file = files[fileIdx];
              const ext = file.name.split('.').pop()?.toLowerCase() || '';
              let type: MediaItem['type'] = 'video';
              if (['mp3', 'wav', 'aac', 'ogg', 'm4a'].includes(ext)) {
                type = 'audio';
              } else if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(ext)) {
                type = 'image';
              }

              setUploadProgress(`Uploading ${file.name} to server...`);
              setUploadProgressPercent(Math.round((fileIdx / files.length) * 100));

              // Upload file to server for export compatibility
              let serverUrl: string;
              try {
                const uploadResult = await mediaApi.upload(file);
                serverUrl = uploadResult.url;
                setUploadProgress(`Processing ${file.name}...`);
              } catch (uploadError) {
                console.error('Server upload failed, using local blob:', uploadError);
                // Fallback to blob URL (won't work for export)
                serverUrl = URL.createObjectURL(file);
                toast.warning(`${file.name}: 서버 업로드 실패, Export 불가`, {
                  description: 'AI 생성 콘텐츠만 Export 가능합니다.',
                });
              }

              // Create blob URL for preview (faster loading)
              const objectUrl = URL.createObjectURL(file);

              // Get duration for video/audio
              let duration = 5;
              if (type === 'video' || type === 'audio') {
                duration = await getMediaDuration(objectUrl, type);
              }

              const newItem: MediaItem = {
                id: crypto.randomUUID(),
                name: file.name,
                type,
                path: serverUrl, // Server URL for export
                previewUrl: objectUrl, // Blob URL for preview
                thumbnailUrl: type === 'image' ? objectUrl : undefined,
                duration,
                size: file.size,
              };

              addMediaItem(newItem);

              // Auto-add to timeline (video track)
              addItemToTimeline(newItem);

              // If it's a video, also extract and add audio to audio track
              if (type === 'video') {
                setUploadProgress('Extracting audio from video...');

                try {
                  const audioResult = await extractAudioFromVideo(file, objectUrl);

                  if (audioResult) {
                    // Upload extracted audio to server
                    setUploadProgress('Uploading extracted audio...');
                    let audioServerUrl = audioResult.audioUrl; // fallback to blob
                    try {
                      const audioBlob = await fetch(audioResult.audioUrl).then(r => r.blob());
                      const audioFile = new File([audioBlob], `${file.name.replace(/\.[^/.]+$/, '')}_audio.wav`, { type: 'audio/wav' });
                      const uploadResult = await mediaApi.upload(audioFile);
                      audioServerUrl = uploadResult.url;
                    } catch (uploadError) {
                      console.error('Audio upload failed:', uploadError);
                      // Keep blob URL as fallback
                    }

                    // Add audio to audio track
                    const audioTrack = project?.tracks.find((t) => t.type === 'audio');
                    if (audioTrack) {
                      addClip(audioTrack.id, {
                        type: 'audio',
                        startTime: 0,
                        duration: audioResult.duration,
                        sourceStart: 0,
                        sourceDuration: audioResult.duration,
                        data: {
                          type: 'audio',
                          url: audioServerUrl,
                          name: `${file.name} (Audio)`,
                          volume: 1,
                          fadeIn: 0,
                          fadeOut: 0,
                        },
                      });

                      // Also add to media library
                      const audioItem: MediaItem = {
                        id: crypto.randomUUID(),
                        name: `${file.name} (Audio)`,
                        type: 'audio',
                        path: audioServerUrl,
                        previewUrl: audioResult.audioUrl, // Keep blob for preview
                        duration: audioResult.duration,
                        size: 0,
                      };
                      addMediaItem(audioItem);
                    }
                  }
                } catch (audioError) {
                  console.error('Audio extraction failed:', audioError);
                  // Continue without audio - not critical
                }
              }
            }

            setUploadProgress('Complete!');
            setUploadProgressPercent(100);
            toast.success(`${files.length} file(s) added to timeline`);
          } catch (error) {
            console.error('Upload failed:', error);
            toast.error('Failed to process files');
          } finally {
            // Reset after a short delay
            setTimeout(() => {
              setIsUploading(false);
              setUploadProgress('');
              setUploadProgressPercent(0);
            }, 500);
          }
        };
        input.click();
      }
    } catch (error) {
      console.error('Failed to import media:', error);
      toast.error('Failed to import media');
    }
  }, [addItemToTimeline, addMediaItem, project, addClip, extractAudioFromVideo]);

  // Alias for backward compatibility
  const handleAddToTimeline = addItemToTimeline;

  // Generate AI Image
  const handleGenerateImage = useCallback(async () => {
    if (!generatePrompt.trim()) {
      toast.error('Please enter a prompt');
      return;
    }

    setIsGenerating(true);
    setGenerationProgress('Optimizing prompt...');

    try {
      // First, optimize the prompt using LLM
      let optimizedPrompt = generatePrompt;
      try {
        const promptResult = await llmApi.generateImagePrompt(generatePrompt, generateStyle);
        optimizedPrompt = promptResult.prompt;
        setGenerationProgress('Generating image...');
      } catch (e) {
        console.warn('Prompt optimization failed, using original');
      }

      // Generate image using Flux
      const result = await imageApi.generateFlux(optimizedPrompt, {
        width: project?.aspectRatio === '9:16' ? 1080 : project?.aspectRatio === '1:1' ? 1080 : 1920,
        height: project?.aspectRatio === '9:16' ? 1920 : project?.aspectRatio === '1:1' ? 1080 : 1080,
        num_inference_steps: 30,
        guidance_scale: 7.5,
      });

      // Add to media items
      const newItem: MediaItem = {
        id: crypto.randomUUID(),
        name: `AI Image - ${generatePrompt.slice(0, 30)}`,
        type: 'image',
        path: result.image_url,
        thumbnailUrl: result.image_url,
        size: 0,
      };
      addMediaItem(newItem);

      toast.success('Image generated!', {
        description: 'Double-click to add to timeline',
      });

      setGeneratePrompt('');
      setShowGenerateModal(false);
    } catch (error) {
      console.error('Failed to generate image:', error);
      toast.error('Failed to generate image', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setIsGenerating(false);
      setGenerationProgress('');
    }
  }, [generatePrompt, generateStyle, project, addMediaItem]);

  // Generate AI Video
  const handleGenerateVideo = useCallback(async () => {
    if (!generatePrompt.trim()) {
      toast.error('Please enter a prompt');
      return;
    }

    setIsGenerating(true);
    setGenerationProgress('Starting video generation...');

    try {
      toast.info('Video generation started', {
        description: 'This may take 1-3 minutes',
      });

      // Generate video using Veo 3 (via fal.ai)
      const result = await videoApi.generateVeo(generatePrompt, {
        duration: 5,
        aspect_ratio: project?.aspectRatio === '9:16' ? '9:16' : project?.aspectRatio === '1:1' ? '1:1' : '16:9',
      });

      // Add to media items
      const newItem: MediaItem = {
        id: crypto.randomUUID(),
        name: `AI Video - ${generatePrompt.slice(0, 30)}`,
        type: 'video',
        path: result.video_url,
        duration: result.duration,
        size: 0,
      };
      addMediaItem(newItem);

      toast.success('Video generated!', {
        description: `Duration: ${result.duration}s`,
      });

      setGeneratePrompt('');
      setShowGenerateModal(false);
    } catch (error) {
      console.error('Failed to generate video:', error);
      toast.error('Failed to generate video', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setIsGenerating(false);
      setGenerationProgress('');
    }
  }, [generatePrompt, project, addMediaItem]);

  // Handle generate based on type
  const handleGenerate = useCallback(() => {
    if (generateType === 'image') {
      handleGenerateImage();
    } else {
      handleGenerateVideo();
    }
  }, [generateType, handleGenerateImage, handleGenerateVideo]);

  // Filter media items
  const filteredItems = mediaItems.filter((item) => {
    if (filter !== 'all' && item.type !== filter) return false;
    if (searchQuery && !item.name.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  const STYLE_PRESETS = [
    { id: 'cinematic', name: 'Cinematic', description: 'Movie-like quality' },
    { id: 'anime', name: 'Anime', description: 'Japanese animation style' },
    { id: 'photorealistic', name: 'Photorealistic', description: 'Ultra realistic' },
    { id: 'artistic', name: 'Artistic', description: 'Creative and stylized' },
    { id: '3d', name: '3D Render', description: 'CGI/3D graphics' },
    { id: 'minimalist', name: 'Minimalist', description: 'Clean and simple' },
  ];

  const typeIcons: Record<MediaItem['type'], React.ReactNode> = {
    video: <Film className="w-4 h-4" />,
    audio: <Music className="w-4 h-4" />,
    image: <Image className="w-4 h-4" />,
  };

  return (
    <div className="h-full flex flex-col relative">
      {/* Upload Progress Overlay */}
      <AnimatePresence>
        {isUploading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-zinc-900/90 backdrop-blur-sm z-50 flex flex-col items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              className="text-center"
            >
              <Loader2 className="w-10 h-10 text-blue-500 animate-spin mx-auto mb-4" />
              <p className="text-white font-medium mb-2">{uploadProgress}</p>
              <div className="w-48 h-2 bg-zinc-700 rounded-full overflow-hidden">
                <motion.div
                  className="h-full bg-blue-500 rounded-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${uploadProgressPercent}%` }}
                  transition={{ duration: 0.3 }}
                />
              </div>
              <p className="text-zinc-500 text-sm mt-2">{uploadProgressPercent}%</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="p-3 border-b border-white/5 space-y-3">
        {/* Action Buttons */}
        <div className="flex gap-2">
          {/* Import Button */}
          <button
            onClick={handleImport}
            disabled={isUploading}
            className={cn(
              "flex-1 flex items-center justify-center gap-2 h-8 px-3 rounded-md text-[12px] font-medium transition-colors",
              isUploading
                ? "bg-white/5 text-zinc-500 cursor-not-allowed"
                : "bg-violet-600 hover:bg-violet-500 text-white"
            )}
          >
            {isUploading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                Import
              </>
            )}
          </button>

          {/* Workspace Button */}
          <button
            onClick={() => setShowWorkspace(!showWorkspace)}
            className={cn(
              "flex items-center justify-center gap-1.5 h-8 px-3 rounded-md text-[12px] font-medium transition-colors",
              showWorkspace
                ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                : "bg-white/5 hover:bg-white/10 text-zinc-400 border border-white/5"
            )}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {showWorkspace ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {/* Workspace Section */}
        <AnimatePresence>
          {showWorkspace && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="pt-2 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">저장된 프로젝트</span>
                  <button
                    onClick={loadSavedProjects}
                    disabled={isLoadingProjects}
                    className="text-xs text-zinc-500 hover:text-zinc-300"
                  >
                    {isLoadingProjects ? <Loader2 className="w-3 h-3 animate-spin" /> : '새로고침'}
                  </button>
                </div>

                {isLoadingProjects ? (
                  <div className="flex items-center justify-center py-4">
                    <Loader2 className="w-5 h-5 text-zinc-500 animate-spin" />
                  </div>
                ) : savedProjects.length === 0 ? (
                  <div className="text-center py-4 text-xs text-zinc-500">
                    저장된 프로젝트가 없습니다
                  </div>
                ) : (
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {savedProjects.map((proj) => (
                      <motion.div
                        key={proj.job_id}
                        whileHover={{ scale: 1.01 }}
                        onClick={() => loadProjectIntoEditor(proj.job_id)}
                        className={cn(
                          "group flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors",
                          isLoadingProject === proj.job_id
                            ? "bg-amber-600/20 border border-amber-500/30"
                            : "bg-zinc-800/50 hover:bg-zinc-700/50 border border-transparent hover:border-zinc-600"
                        )}
                      >
                        {/* Thumbnail */}
                        <div className="w-12 h-12 rounded-md overflow-hidden bg-zinc-700 flex-shrink-0">
                          {proj.thumbnail_url ? (
                            <img
                              src={proj.thumbnail_url}
                              alt={proj.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Film className="w-5 h-5 text-zinc-500" />
                            </div>
                          )}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-white truncate font-medium">{proj.title}</p>
                          <div className="flex items-center gap-2 text-xs text-zinc-500">
                            <span className="truncate">{proj.topic}</span>
                            <span>•</span>
                            <span>{proj.scene_count}씬</span>
                          </div>
                          <div className="flex items-center gap-1 text-xs text-zinc-600">
                            <Clock className="w-3 h-3" />
                            <span>{new Date(proj.created_at).toLocaleDateString('ko-KR')}</span>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1">
                          {isLoadingProject === proj.job_id ? (
                            <Loader2 className="w-4 h-4 text-amber-400 animate-spin" />
                          ) : (
                            <button
                              onClick={(e) => deleteProject(proj.job_id, e)}
                              className="p-1.5 rounded opacity-0 group-hover:opacity-100 hover:bg-red-500/20 text-zinc-500 hover:text-red-400 transition-all"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
          <input
            type="text"
            placeholder="Search media..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-black/20 border border-white/10 rounded-md text-[12px] text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500/50 transition-colors"
          />
        </div>

        {/* Filters and View Mode */}
        <div className="flex items-center gap-2">
          <div className="flex-1 flex gap-0.5 p-0.5 bg-white/5 rounded-md">
            {(['all', 'video', 'audio', 'image'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  'flex-1 px-2 py-1 text-[11px] rounded transition-colors',
                  filter === f
                    ? 'bg-white/10 text-white'
                    : 'text-zinc-500 hover:text-zinc-300'
                )}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
          <div className="flex gap-0.5 p-0.5 bg-white/5 rounded-md">
            <button
              onClick={() => setViewMode('grid')}
              className={cn(
                'p-1 rounded transition-colors',
                viewMode === 'grid' ? 'bg-white/10 text-white' : 'text-zinc-500 hover:text-zinc-300'
              )}
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={cn(
                'p-1 rounded transition-colors',
                viewMode === 'list' ? 'bg-white/10 text-white' : 'text-zinc-500 hover:text-zinc-300'
              )}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Media List */}
      <div className="flex-1 overflow-y-auto p-2">
        {filteredItems.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-zinc-500">
            <Plus className="w-8 h-8 mb-2" />
            <p className="text-sm">No media files</p>
            <p className="text-xs">Import videos, images, or audio</p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 gap-2">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="group relative aspect-video bg-zinc-800 rounded-lg overflow-hidden cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all"
                onDoubleClick={() => handleAddToTimeline(item)}
              >
                {/* Thumbnail */}
                {item.thumbnailUrl ? (
                  <img
                    src={item.thumbnailUrl}
                    alt={item.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-zinc-600">
                    {typeIcons[item.type]}
                  </div>
                )}

                {/* Overlay */}
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <button
                    onClick={() => handleAddToTimeline(item)}
                    className="p-2 bg-blue-600 rounded-full"
                  >
                    <Plus className="w-4 h-4 text-white" />
                  </button>
                </div>

                {/* Info */}
                <div className="absolute bottom-0 left-0 right-0 p-1.5 bg-gradient-to-t from-black/80 to-transparent">
                  <p className="text-xs text-white truncate">{item.name}</p>
                </div>

                {/* Type Badge */}
                <div className="absolute top-1.5 left-1.5 p-1 bg-black/50 rounded">
                  {typeIcons[item.type]}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-1">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-2 p-2 rounded hover:bg-zinc-800 cursor-pointer group"
                onDoubleClick={() => handleAddToTimeline(item)}
              >
                {/* Icon */}
                <div className="w-8 h-8 bg-zinc-700 rounded flex items-center justify-center shrink-0">
                  {typeIcons[item.type]}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white truncate">{item.name}</p>
                  <p className="text-xs text-zinc-500">
                    {item.type} {item.duration && `• ${formatDuration(item.duration)}`}
                  </p>
                </div>

                {/* Add Button */}
                <button
                  onClick={() => handleAddToTimeline(item)}
                  className="p-1.5 bg-blue-600 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Plus className="w-3 h-3 text-white" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Generate Section */}
      <div className="p-3 border-t border-zinc-800">
        <p className="text-xs text-zinc-500 mb-2">AI Generate</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => {
              setGenerateType('image');
              setShowGenerateModal(true);
            }}
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 bg-gradient-to-r from-purple-600/20 to-blue-600/20 hover:from-purple-600/30 hover:to-blue-600/30 border border-purple-500/30 text-zinc-300 rounded text-xs transition-colors"
          >
            <Sparkles className="w-3 h-3 text-purple-400" />
            Image
          </button>
          <button
            onClick={() => {
              setGenerateType('video');
              setShowGenerateModal(true);
            }}
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 bg-gradient-to-r from-green-600/20 to-blue-600/20 hover:from-green-600/30 hover:to-blue-600/30 border border-green-500/30 text-zinc-300 rounded text-xs transition-colors"
          >
            <Wand2 className="w-3 h-3 text-green-400" />
            Video
          </button>
        </div>
      </div>

      {/* AI Generation Modal */}
      <Dialog.Root open={showGenerateModal} onOpenChange={setShowGenerateModal}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50" />
          <Dialog.Content className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] max-h-[85vh] bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl z-50 overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                {generateType === 'image' ? (
                  <Sparkles className="w-5 h-5 text-purple-400" />
                ) : (
                  <Wand2 className="w-5 h-5 text-green-400" />
                )}
                <Dialog.Title className="text-lg font-semibold text-white">
                  Generate AI {generateType === 'image' ? 'Image' : 'Video'}
                </Dialog.Title>
              </div>
              <Dialog.Close asChild>
                <button className="p-1 text-zinc-500 hover:text-white rounded transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </Dialog.Close>
            </div>

            {/* Content */}
            <div className="p-4 space-y-4 overflow-y-auto max-h-[60vh]">
              {/* Type Toggle */}
              <div className="flex gap-2 p-1 bg-zinc-800 rounded-lg">
                <button
                  onClick={() => setGenerateType('image')}
                  className={cn(
                    'flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-sm transition-colors',
                    generateType === 'image'
                      ? 'bg-purple-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  )}
                >
                  <Image className="w-4 h-4" />
                  Image
                </button>
                <button
                  onClick={() => setGenerateType('video')}
                  className={cn(
                    'flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-sm transition-colors',
                    generateType === 'video'
                      ? 'bg-green-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  )}
                >
                  <Film className="w-4 h-4" />
                  Video
                </button>
              </div>

              {/* Prompt Input */}
              <div>
                <label className="block text-sm text-zinc-400 mb-2">
                  Describe what you want to create
                </label>
                <textarea
                  value={generatePrompt}
                  onChange={(e) => setGeneratePrompt(e.target.value)}
                  placeholder={
                    generateType === 'image'
                      ? 'A serene mountain landscape at sunset with golden light...'
                      : 'A drone shot flying over a futuristic city at night...'
                  }
                  className="w-full h-24 p-3 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 resize-none focus:outline-none focus:border-zinc-600"
                />
                <p className="text-xs text-zinc-500 mt-1 text-right">
                  {generatePrompt.length} characters
                </p>
              </div>

              {/* Style Presets (for images) */}
              {generateType === 'image' && (
                <div>
                  <label className="block text-sm text-zinc-400 mb-2">Style</label>
                  <div className="grid grid-cols-3 gap-2">
                    {STYLE_PRESETS.map((style) => (
                      <button
                        key={style.id}
                        onClick={() => setGenerateStyle(style.id)}
                        className={cn(
                          'p-2 rounded-lg text-left transition-colors',
                          generateStyle === style.id
                            ? 'bg-purple-600/20 border border-purple-500/50 text-white'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                        )}
                      >
                        <p className="text-sm font-medium">{style.name}</p>
                        <p className="text-xs text-zinc-500">{style.description}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Video Duration (for videos) */}
              {generateType === 'video' && (
                <div>
                  <label className="block text-sm text-zinc-400 mb-2">Info</label>
                  <div className="p-3 bg-zinc-800/50 rounded-lg text-sm text-zinc-400">
                    <p>• Video duration: 5 seconds</p>
                    <p>• Aspect ratio: {project?.aspectRatio || '9:16'}</p>
                    <p>• Generation time: 1-3 minutes</p>
                  </div>
                </div>
              )}

              {/* Progress */}
              {isGenerating && generationProgress && (
                <div className="flex items-center gap-2 p-3 bg-zinc-800/50 rounded-lg">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                  <span className="text-sm text-zinc-300">{generationProgress}</span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-2 p-4 border-t border-zinc-800">
              <Dialog.Close asChild>
                <button
                  disabled={isGenerating}
                  className="px-4 py-2 text-sm text-zinc-400 hover:text-white transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
              </Dialog.Close>
              <button
                onClick={handleGenerate}
                disabled={!generatePrompt.trim() || isGenerating}
                className={cn(
                  'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors',
                  !generatePrompt.trim() || isGenerating
                    ? 'bg-zinc-700 text-zinc-400 cursor-not-allowed'
                    : generateType === 'image'
                    ? 'bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white'
                    : 'bg-gradient-to-r from-green-600 to-blue-600 hover:from-green-500 hover:to-blue-500 text-white'
                )}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    Generate
                  </>
                )}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Convert AudioBuffer to WAV Blob
function audioBufferToWav(buffer: AudioBuffer): Blob {
  const numOfChan = buffer.numberOfChannels;
  const length = buffer.length * numOfChan * 2 + 44;
  const bufferArray = new ArrayBuffer(length);
  const view = new DataView(bufferArray);
  const channels: Float32Array[] = [];
  let offset = 0;
  let pos = 0;

  // Write WAV header
  const setUint16 = (data: number) => {
    view.setUint16(pos, data, true);
    pos += 2;
  };
  const setUint32 = (data: number) => {
    view.setUint32(pos, data, true);
    pos += 4;
  };

  // RIFF chunk descriptor
  setUint32(0x46464952); // "RIFF"
  setUint32(length - 8); // file length - 8
  setUint32(0x45564157); // "WAVE"

  // fmt sub-chunk
  setUint32(0x20746d66); // "fmt "
  setUint32(16); // subchunk1 size
  setUint16(1); // audio format (1 = PCM)
  setUint16(numOfChan);
  setUint32(buffer.sampleRate);
  setUint32(buffer.sampleRate * 2 * numOfChan); // byte rate
  setUint16(numOfChan * 2); // block align
  setUint16(16); // bits per sample

  // data sub-chunk
  setUint32(0x61746164); // "data"
  setUint32(length - pos - 4);

  // Write interleaved data
  for (let i = 0; i < numOfChan; i++) {
    channels.push(buffer.getChannelData(i));
  }

  while (offset < buffer.length) {
    for (let i = 0; i < numOfChan; i++) {
      let sample = Math.max(-1, Math.min(1, channels[i][offset]));
      sample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(pos, sample, true);
      pos += 2;
    }
    offset++;
  }

  return new Blob([bufferArray], { type: 'audio/wav' });
}
