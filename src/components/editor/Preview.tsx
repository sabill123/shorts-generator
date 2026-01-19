/**
 * Preview Component - Remotion Player Based
 *
 * Uses @remotion/player to render preview that matches final_video output exactly.
 * All VFX, animations, and audio are identical to the rendered output.
 */

import { useMemo, useCallback, useState, useRef, useEffect } from 'react';
import { Player, PlayerRef } from '@remotion/player';
import { Play, Pause, SkipBack, Volume2, VolumeX, Maximize2 } from 'lucide-react';
import { useEditorStore } from '../../stores/editor-store';
import { ShortformComposition, TimelineData } from '../../remotion/ShortformComposition';
import { PreviewOverlay } from './PreviewOverlay';
import { cn } from '../../lib/utils';
import type { Clip, VideoClipData, ImageClipData, AudioClipData } from '../../types';

/**
 * Preload audio using native HTML5 audio element.
 * Returns a cleanup function to remove the preload element.
 */
function preloadAudio(src: string): () => void {
  const audio = document.createElement('audio');
  audio.preload = 'auto';
  audio.src = src;
  audio.style.display = 'none';
  document.body.appendChild(audio);

  return () => {
    audio.src = '';
    audio.remove();
  };
}

export function Preview() {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<PlayerRef>(null);

  const project = useEditorStore((s) => s.project);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const togglePlayback = useEditorStore((s) => s.togglePlayback);
  const seekToStart = useEditorStore((s) => s.seekToStart);
  const getProjectDuration = useEditorStore((s) => s.getProjectDuration);

  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [showControls, setShowControls] = useState(false);
  const [, setIsFullscreen] = useState(false);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const playerContainerRef = useRef<HTMLDivElement>(null);

  const duration = getProjectDuration();
  const fps = project?.fps || 30;

  // Collect all clips from project tracks with track muted/visible state
  const allClips = useMemo(() => {
    if (!project?.tracks) return [];
    const clips: Clip[] = [];
    project.tracks.forEach(track => {
      // Skip clips from hidden tracks (visible === false)
      if (track.visible === false) return;

      track.clips.forEach(clip => {
        // Add track muted state to clip for audio handling
        const clipWithTrackState = {
          ...clip,
          _trackMuted: track.muted === true,
          _trackVisible: track.visible !== false,
        };
        clips.push(clipWithTrackState as Clip);
      });
    });
    return clips;
  }, [project]);

  // Generate a hash of clips data to detect deep changes
  // This is used as a key to force Remotion Player remount when clips change
  // IMPORTANT: Exclude transform changes to prevent Player remount during drag/resize
  // Transform changes are handled reactively by ShortformComposition props
  const clipsHash = useMemo(() => {
    if (!allClips.length) return '0';
    // Create a simple hash from subtitle texts, clip properties, and track state
    // EXCLUDE transform to prevent remount during overlay manipulation
    return allClips.map(c => {
      const data = c.data as any;
      // Include track muted state in hash for audio clips
      const trackState = `${(c as any)._trackMuted ? 'm' : ''}`;
      // Only include structural changes (id, timing, content) - NOT transform
      return `${c.id}:${c.startTime}:${c.duration}:${data?.text || ''}:${data?.src || ''}:${trackState}`;
    }).join('|');
  }, [allClips]);

  // Preload all audio files to prevent stuttering during playback
  useEffect(() => {
    const audioClips = allClips.filter(c => c.type === 'audio');
    const unpreloadFns: Array<() => void> = [];

    audioClips.forEach(clip => {
      const audioData = clip.data as AudioClipData;
      const src = audioData?.src || audioData?.url;
      if (src) {
        try {
          const unpreload = preloadAudio(src);
          unpreloadFns.push(unpreload);
        } catch (e) {
          console.warn('[Preview] Failed to preload audio:', src, e);
        }
      }
    });

    return () => {
      // Cleanup preloaded audio on unmount
      unpreloadFns.forEach(fn => fn());
    };
  }, [allClips]);

  // Convert to Remotion TimelineData format
  const timelineData: TimelineData = useMemo(() => {
    if (!project) {
      return {
        project: {
          id: '',
          name: 'No Project',
          createdAt: new Date(),
          updatedAt: new Date(),
          aspectRatio: '9:16',
          resolution: '1080p',
          fps: 30,
          duration: 0,
          tracks: [],
        },
        clips: [],
        opening: { enabled: false, duration: 0, title: '' },
        closing: { enabled: false, duration: 0, title: '' },
      };
    }

    // Find opening and closing clips in timeline
    // Check multiple sources: isOpening/isClosing flags, visual_style, scene_type
    // Also check by startTime (opening starts at 0, closing is the last clip)
    const mediaClips = allClips.filter(c => c.type === 'video' || c.type === 'image');
    const sortedMediaClips = [...mediaClips].sort((a, b) => a.startTime - b.startTime);
    const firstMediaClip = sortedMediaClips[0];
    const lastMediaClip = sortedMediaClips[sortedMediaClips.length - 1];

    const openingClip = allClips.find(c => {
      const data = c.data as VideoClipData | ImageClipData;
      return (data as any)?.isOpening === true ||
             (data as any)?.visual_style === 'opening' ||
             (data as any)?.scene_type === 'opening';
    });
    const closingClip = allClips.find(c => {
      const data = c.data as VideoClipData | ImageClipData;
      return (data as any)?.isClosing === true ||
             (data as any)?.visual_style === 'closing' ||
             (data as any)?.scene_type === 'closing';
    });

    // Detection: ONLY use explicit flags (isOpening/isClosing/visual_style/scene_type)
    // Position-based fallback was too aggressive and detected normal content clips as opening/closing
    const hasOpeningByFlag = !!openingClip;
    const hasClosingByFlag = !!closingClip;

    // Check if opening/closing clips already exist in timeline (by explicit flags ONLY)
    // If no flags exist, we assume NO opening/closing in timeline → render separate scenes
    const hasOpeningInTimeline = hasOpeningByFlag;
    const hasClosingInTimeline = hasClosingByFlag;

    // Debug logging
    console.log('[Preview] Opening/Closing detection:', {
      hasOpeningByFlag,
      hasClosingByFlag,
      hasOpeningInTimeline,
      hasClosingInTimeline,
      firstMediaClip: firstMediaClip ? { startTime: firstMediaClip.startTime, duration: firstMediaClip.duration } : null,
      lastMediaClip: lastMediaClip ? { startTime: lastMediaClip.startTime, duration: lastMediaClip.duration } : null,
      closingClip: closingClip ? { startTime: closingClip.startTime, duration: closingClip.duration } : null,
      mediaClipsCount: mediaClips.length,
    });

    // Pass ALL clips to ShortformComposition
    // ShortformComposition will detect existing opening/closing clips and skip duplicate rendering
    // BE ensures closing clips are always pure closing (no narration) - see shorts_director._add_closing_scene
    // NOTE: logoSrc only set if project has explicit opening/closing config (e.g., from doopedia template)
    return {
      project,
      clips: allClips, // Include all clips
      opening: {
        enabled: project.opening?.enabled ?? true, // Enable by default for preview
        duration: openingClip?.duration || firstMediaClip?.duration || 3,
        title: project.opening?.title || project.name || '',
        logoSrc: project.opening?.logoSrc || '',  // Empty by default - no doopedia logo unless explicitly set
      },
      closing: {
        enabled: project.closing?.enabled ?? true, // Enable by default for preview
        // If closing clip exists in timeline, overlay effects on it (duration 0 = no extra time)
        // If no closing clip, add separate closing scene (2s)
        duration: hasClosingInTimeline ? 0 : 2,
        title: project.closing?.title || project.name || '',
        logoSrc: project.closing?.logoSrc || '',  // Empty by default - no doopedia logo unless explicitly set
      },
      // Pass flags for Preview.tsx to know about existing clips
      _hasOpeningInTimeline: hasOpeningInTimeline,
      _hasClosingInTimeline: hasClosingInTimeline,
    };
  }, [project, allClips]);

  // Calculate total frames
  // IMPORTANT: clips already have startTime that includes opening offset (e.g., first content clip starts at 3s)
  // So getProjectDuration() returns the end time of the last clip (already includes opening)
  // We only need to add closing duration
  const closingDuration = timelineData.closing?.enabled ? timelineData.closing?.duration || 0 : 0;
  const durationInFrames = useMemo(() => {
    // duration = max(clip.startTime + clip.duration) which already includes opening
    // We only add closing duration since it comes AFTER all content
    const totalDuration = duration + closingDuration;
    // Add 1 extra frame to ensure closing scene renders completely
    // Without this, the last frame of closing might be cut off
    const frames = Math.max(1, Math.ceil(totalDuration * fps) + 1);
    console.log('[Preview] Duration calc:', { duration, closingDuration, totalDuration, frames, fps });
    return frames;
  }, [duration, closingDuration, fps]);

  // Sync Remotion Player with editor state
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    // When editor currentTime changes (e.g., from timeline scrub), seek player
    const frame = Math.floor(currentTime * fps);
    if (Math.abs(player.getCurrentFrame() - frame) > 1) {
      player.seekTo(frame);
    }
  }, [currentTime, fps]);

  // Sync player playback state
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    if (isPlaying && player.isPlaying() === false) {
      player.play();
    } else if (!isPlaying && player.isPlaying() === true) {
      player.pause();
    }
  }, [isPlaying]);

  // Subscribe to player frame updates for timeline sync
  // IMPORTANT: clipsHash is in deps to re-attach listeners when Player remounts (due to key change)
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const onFrameUpdate = (e: { detail: { frame: number } }) => {
      const time = e.detail.frame / fps;
      const editorTime = useEditorStore.getState().currentTime;
      // Only update if significantly different to avoid feedback loop
      if (Math.abs(time - editorTime) > 0.03) {
        setCurrentTime(time);
      }
    };

    const onPlay = () => {
      const state = useEditorStore.getState();
      if (!state.isPlaying) {
        state.play();
      }
    };

    const onPause = () => {
      const state = useEditorStore.getState();
      if (state.isPlaying) {
        state.pause();
      }
    };

    player.addEventListener('frameupdate', onFrameUpdate as any);
    player.addEventListener('play', onPlay);
    player.addEventListener('pause', onPause);

    return () => {
      player.removeEventListener('frameupdate', onFrameUpdate as any);
      player.removeEventListener('play', onPlay);
      player.removeEventListener('pause', onPause);
    };
  }, [fps, setCurrentTime, clipsHash]); // clipsHash triggers re-attach when Player remounts

  // Sync volume with player
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    if (isMuted) {
      player.mute();
    } else {
      player.unmute();
      player.setVolume(volume);
    }
  }, [volume, isMuted]);

  const handlePlayPause = useCallback(() => {
    togglePlayback();
  }, [togglePlayback]);

  const handleSeekToStart = useCallback(() => {
    seekToStart();
    playerRef.current?.seekTo(0);
  }, [seekToStart]);

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(console.error);
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  const formatTime = (time: number) => {
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    const ms = Math.floor((time % 1) * 100);
    return `${minutes}:${seconds.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;
  };

  // Determine composition size based on aspect ratio
  const compositionSize = useMemo(() => {
    switch (project?.aspectRatio) {
      case '16:9':
        return { width: 1920, height: 1080 };
      case '1:1':
        return { width: 1080, height: 1080 };
      case '4:5':
        return { width: 1080, height: 1350 };
      case '9:16':
      default:
        return { width: 1080, height: 1920 };
    }
  }, [project?.aspectRatio]);

  // Track player container size for overlay positioning
  useEffect(() => {
    const container = playerContainerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      setContainerSize({ width: rect.width, height: rect.height });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  if (!project) {
    return (
      <div className="w-full h-full bg-black flex items-center justify-center text-zinc-500">
        No project loaded
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-full flex flex-col items-center justify-center bg-[#09090b] relative group"
      onMouseEnter={() => setShowControls(true)}
      onMouseLeave={() => setShowControls(false)}
    >
      {/* Remotion Player with Overlay */}
      <div
        ref={playerContainerRef}
        className="relative w-full h-full flex items-center justify-center overflow-hidden"
      >
        <Player
          key={clipsHash} // Force remount when clips content changes (subtitle text, timing, etc.)
          ref={playerRef}
          component={ShortformComposition}
          inputProps={{ timelineData }}
          durationInFrames={durationInFrames}
          compositionWidth={compositionSize.width}
          compositionHeight={compositionSize.height}
          fps={fps}
          style={{
            width: '100%',
            height: '100%',
            maxWidth: (() => {
              const ratio = compositionSize.width / compositionSize.height;
              if (ratio >= 1) return '100%'; // Landscape or square
              return `calc(100vh * ${ratio})`;
            })(),
            maxHeight: (() => {
              const ratio = compositionSize.width / compositionSize.height;
              if (ratio <= 1) return '100%'; // Portrait or square
              return `calc(100vw / ${ratio})`;
            })(),
          }}
          controls={false}
          autoPlay={false}
          loop={false}
          numberOfSharedAudioTags={20}
        />
        {/* Preview Overlay for selecting/moving/resizing clips */}
        {containerSize.width > 0 && (
          <PreviewOverlay
            containerWidth={containerSize.width}
            containerHeight={containerSize.height}
            compositionWidth={compositionSize.width}
            compositionHeight={compositionSize.height}
          />
        )}
      </div>

      {/* Custom Controls Overlay */}
      <div className={cn(
        "absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-col gap-2 px-4 py-3 rounded-2xl bg-[#18181b]/95 backdrop-blur-xl border border-white/10 shadow-2xl transition-all duration-300 z-50",
        showControls || !isPlaying ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
      )}>
        {/* Scrubber Bar */}
        {/* totalDuration includes closing scene so user can scrub to the end */}
        {(() => {
          const totalDuration = duration + closingDuration;
          return (
            <div className="w-[400px] flex items-center gap-3">
              <span className="font-mono text-[10px] text-zinc-400 w-10 text-right">{formatTime(currentTime)}</span>
              <div className="flex-1 relative h-1 group/scrub">
                <div className="absolute inset-0 bg-white/20 rounded-full" />
                <div
                  className="absolute top-0 left-0 h-full bg-violet-500 rounded-full"
                  style={{ width: `${(currentTime / (totalDuration || 1)) * 100}%` }}
                />
                <input
                  type="range" min={0} max={totalDuration || 1} step={0.01}
                  value={currentTime}
                  onChange={(e) => {
                    const time = Number(e.target.value);
                    setCurrentTime(time);
                    playerRef.current?.seekTo(Math.floor(time * fps));
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-white rounded-full shadow-md scale-0 group-hover/scrub:scale-100 transition-transform pointer-events-none"
                  style={{ left: `${(currentTime / (totalDuration || 1)) * 100}%` }}
                />
              </div>
              <span className="font-mono text-[10px] text-zinc-500 w-10">{formatTime(totalDuration)}</span>
            </div>
          );
        })()}

        {/* Transport Controls */}
        <div className="flex items-center justify-between w-full px-1">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <button onClick={handleSeekToStart} className="p-1.5 hover:text-white text-zinc-400 transition-colors">
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                onClick={handlePlayPause}
                className="w-8 h-8 flex items-center justify-center bg-white text-black rounded-full hover:scale-105 active:scale-95 transition-all"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 ml-0.5 fill-current" />}
              </button>
            </div>

            {/* Volume */}
            <div className="flex items-center gap-2 group/vol">
              <button onClick={() => setIsMuted(!isMuted)} className="hover:text-white text-zinc-400">
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <div className="w-0 overflow-hidden group-hover/vol:w-16 transition-all duration-300">
                <input
                  type="range" min={0} max={1} step={0.1}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="w-16 h-1 bg-white/20 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2 [&::-webkit-slider-thumb]:h-2 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:rounded-full"
                />
              </div>
            </div>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-mono text-zinc-500">{project.resolution}</span>
            <button onClick={toggleFullscreen} className="hover:text-white text-zinc-400">
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Keep for compatibility
export function interpolateKeyframes(): number { return 0; }
