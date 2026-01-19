/**
 * Remotion Shortform Composition
 *
 * 타임라인 데이터를 받아 비디오로 렌더링하는 메인 Composition.
 * Preview.tsx와 동일한 시각적 결과를 내보냄.
 *
 * 구조:
 * - Opening Scene (3초): 로고 + 타이틀 + 흑백→컬러 전환
 * - Content Scenes: 메인 콘텐츠 (비디오/이미지 + 자막)
 * - Closing Scene (2초): 로고 + "다음 영상을 기대해주세요"
 */

import React from 'react';
import {
  useVideoConfig,
  AbsoluteFill,
  Sequence,
} from 'remotion';
import type { Project, Clip, VideoClipData, ImageClipData, AudioClipData, SubtitleClipData } from '../types';
import { MediaClip } from './components/VideoClip';
import { CanvasSubtitle } from './components/CanvasSubtitle';
import { AudioClip } from './components/AudioClip';
import { OpeningScene } from './components/OpeningScene';
import { ClosingScene } from './components/ClosingScene';

// Timeline data structure passed from Python server
export interface TimelineData {
  project: Project;
  clips: Clip[];
  // Opening/Closing scene configuration
  opening?: {
    enabled: boolean;
    duration: number; // seconds
    title: string;
    logoSrc?: string;
  };
  closing?: {
    enabled: boolean;
    duration: number; // seconds
    title: string;
    logoSrc?: string;
  };
}

interface ShortformCompositionProps {
  timelineData: TimelineData;
}

export const ShortformComposition: React.FC<ShortformCompositionProps> = ({
  timelineData,
}) => {
  const { fps } = useVideoConfig();

  const { clips, opening, closing } = timelineData;

  // Debug logging disabled - uncomment for debugging
  // console.log('[Remotion] Timeline data received:', { clipsCount: clips?.length, opening, closing });

  // Default opening/closing settings
  // CHANGED: Default to FALSE - only enable if explicitly set in timeline data
  // This prevents auto-generated opening/closing scenes with doopedia logo
  // NOTE: logoSrc defaults to empty string - only doopedia template should have logo
  const openingConfig = {
    enabled: opening?.enabled ?? false,  // Default FALSE - no auto opening
    duration: opening?.duration ?? 3,
    title: opening?.title || timelineData.project?.name || '',
    logoSrc: opening?.logoSrc || '',  // Empty by default - no doopedia logo
  };

  const closingConfig = {
    enabled: closing?.enabled ?? false,  // Default FALSE - no auto closing
    duration: closing?.duration ?? 3,
    title: closing?.title || timelineData.project?.name || '',
    logoSrc: closing?.logoSrc || '',  // Empty by default - no doopedia logo
  };

  // Calculate time offsets
  const openingDuration = openingConfig.enabled ? openingConfig.duration : 0;
  const closingDuration = closingConfig.enabled ? closingConfig.duration : 0;

  // Separate clips by type and layer order
  const videoClips = clips.filter(c => c.type === 'video');
  const imageClips = clips.filter(c => c.type === 'image');
  const audioClips = clips.filter(c => c.type === 'audio');
  const rawSubtitleClips = clips.filter(c => c.type === 'subtitle');

  // Check if opening/closing clips already exist in timeline (from plan.json)
  // If they exist, we should NOT render separate Opening/ClosingScene components
  // ONLY use explicit flags - position-based detection was too aggressive
  const allMediaClips = [...videoClips, ...imageClips];

  const hasOpeningByFlag = allMediaClips.some(c => {
    const data = c.data as VideoClipData | ImageClipData;
    return (data as any)?.isOpening === true ||
           (data as any)?.visual_style === 'opening' ||
           (data as any)?.scene_type === 'opening';
  });
  const hasClosingByFlag = allMediaClips.some(c => {
    const data = c.data as VideoClipData | ImageClipData;
    return (data as any)?.isClosing === true ||
           (data as any)?.visual_style === 'closing' ||
           (data as any)?.scene_type === 'closing';
  });

  // Only use explicit flags - no position-based fallback
  // If no flags exist, assume NO opening/closing in timeline → render separate scenes
  const hasOpeningClipInTimeline = hasOpeningByFlag;
  const hasClosingClipInTimeline = hasClosingByFlag;

  // ========== SUBTITLE DEDUPLICATION ==========
  // Remove overlapping subtitles on the same track - keep the shorter (sentence-split) one
  const subtitleClips = React.useMemo(() => {
    // Group by trackId
    const subtitlesByTrack: Record<string, typeof rawSubtitleClips> = {};
    for (const sub of rawSubtitleClips) {
      const trackId = sub.trackId || 'default';
      if (!subtitlesByTrack[trackId]) {
        subtitlesByTrack[trackId] = [];
      }
      subtitlesByTrack[trackId].push(sub);
    }

    const deduplicated: typeof rawSubtitleClips = [];
    for (const trackId in subtitlesByTrack) {
      const trackSubs = subtitlesByTrack[trackId];
      // Sort by startTime, then by duration (shorter first)
      trackSubs.sort((a, b) => {
        if (a.startTime !== b.startTime) return a.startTime - b.startTime;
        return a.duration - b.duration;
      });

      const kept: typeof rawSubtitleClips = [];
      for (const sub of trackSubs) {
        const subEnd = sub.startTime + sub.duration;

        // Check overlap with already kept subtitles
        let isOverlapping = false;
        let overlappingIdx = -1;
        for (let i = 0; i < kept.length; i++) {
          const keptEnd = kept[i].startTime + kept[i].duration;
          const overlap = Math.min(subEnd, keptEnd) - Math.max(sub.startTime, kept[i].startTime);

          if (overlap > 0.1) {
            isOverlapping = true;
            overlappingIdx = i;
            break;
          }
        }

        if (isOverlapping) {
          // Keep the shorter one (more granular/sentence-split subtitle)
          if (sub.duration < kept[overlappingIdx].duration) {
            kept[overlappingIdx] = sub;
          }
          // Otherwise skip this subtitle
        } else {
          kept.push(sub);
        }
      }
      deduplicated.push(...kept);
    }

    return deduplicated;
  }, [rawSubtitleClips]);

  // Combine video and image clips as media clips (sorted by startTime)
  const mediaClips = [...videoClips, ...imageClips].sort((a, b) => a.startTime - b.startTime);

  // Find first and last media for opening/closing backgrounds
  // Opening scene uses the first media clip (which should start at openingDuration, e.g., 3s)
  // If no media clips exist, we can't show opening/closing scenes
  const firstMedia = mediaClips[0];
  const lastMedia = mediaClips[mediaClips.length - 1];

  // Get media source from clip data
  const getMediaSrc = (clip: Clip | undefined): string => {
    if (!clip) return '';
    const data = clip.data as VideoClipData | ImageClipData;
    return (data as { src?: string; url?: string }).src || (data as { src?: string; url?: string }).url || '';
  };

  const getMediaType = (clip: Clip | undefined): 'video' | 'image' => {
    if (!clip) return 'image';
    return clip.type === 'video' ? 'video' : 'image';
  };

  // Calculate total content duration from media clips only (excluding BGM, opening/closing)
  // BGM은 전체 영상에 걸쳐있으므로 content duration 계산에서 제외
  // Note: clip.startTime already includes opening offset, so contentEndTime is absolute
  const contentEndTime = mediaClips.length > 0
    ? Math.max(...mediaClips.map(c => c.startTime + c.duration))
    : 0;

  // Debug logging for closing scene issue
  const closingStartFrame = Math.floor(contentEndTime * fps);
  const closingFrames = Math.floor(closingDuration * fps);
  const willRenderClosing = closingConfig.enabled && lastMedia && closingDuration > 0 && contentEndTime > 0;

  console.log('[Remotion] Closing Debug:', {
    closingEnabled: closingConfig.enabled,
    closingDuration,
    closingTitle: closingConfig.title,
    closingLogoSrc: closingConfig.logoSrc,
    lastMedia: lastMedia ? { type: lastMedia.type, src: getMediaSrc(lastMedia) } : null,
    contentEndTime,
    closingStartFrame,
    closingDurationFrames: closingFrames,
    closingEndFrame: closingStartFrame + closingFrames,
    willRenderClosing,
  });

  // Should we render Opening/Closing scenes with effects (logo, text animations)?
  // ALWAYS render if enabled - the scene provides overlay effects on top of media clips
  // If clip exists in timeline with flags, the media is already there; scene adds effects
  // If no clip exists, scene provides both background media AND effects
  const shouldRenderOpeningScene = openingConfig.enabled && firstMedia && openingDuration > 0;
  const shouldRenderClosingScene = closingConfig.enabled && lastMedia && closingDuration > 0 && contentEndTime > 0;

  // Determine if Opening/Closing clips already exist in timeline
  // If they exist, we render effects only (not background media)
  // If they don't exist, we render both background and effects
  const openingClipExistsInTimeline = hasOpeningClipInTimeline;
  const closingClipExistsInTimeline = hasClosingClipInTimeline;

  // Debug: Log clip data to verify flags are being passed correctly
  console.log('[Remotion] Scene rendering decision:', {
    hasOpeningClipInTimeline,
    hasClosingClipInTimeline,
    shouldRenderOpeningScene,
    shouldRenderClosingScene,
    openingOverlayOnly: openingClipExistsInTimeline,
    closingOverlayOnly: closingClipExistsInTimeline,
    mediaClipsCount: mediaClips.length,
    // Log first and last clip data for debugging
    firstClipData: mediaClips[0]?.data ? {
      isOpening: (mediaClips[0].data as any).isOpening,
      isClosing: (mediaClips[0].data as any).isClosing,
      visual_style: (mediaClips[0].data as any).visual_style,
      scene_type: (mediaClips[0].data as any).scene_type,
    } : null,
    lastClipData: mediaClips[mediaClips.length - 1]?.data ? {
      isOpening: (mediaClips[mediaClips.length - 1].data as any).isOpening,
      isClosing: (mediaClips[mediaClips.length - 1].data as any).isClosing,
      visual_style: (mediaClips[mediaClips.length - 1].data as any).visual_style,
      scene_type: (mediaClips[mediaClips.length - 1].data as any).scene_type,
    } : null,
  });

  // Find the opening and closing clips in timeline (for overlay timing)
  const openingClipInTimeline = openingClipExistsInTimeline
    ? mediaClips.find(c => {
        const data = c.data as VideoClipData | ImageClipData;
        return (data as any)?.isOpening === true || (data as any)?.visual_style === 'opening';
      })
    : null;
  const closingClipInTimeline = closingClipExistsInTimeline
    ? mediaClips.find(c => {
        const data = c.data as VideoClipData | ImageClipData;
        return (data as any)?.isClosing === true || (data as any)?.visual_style === 'closing';
      })
    : null;

  // BE ensures closing clips are always pure closing (no narration)
  // See shorts_director._add_closing_scene - it converts narrated "closing" scenes to "summary" type
  // So if closingClipInTimeline exists, it's always a pure closing clip → overlay effects on it

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {/* Layer 1: Media (Video/Image) clips
          Clips already have absolute startTime (includes opening offset from plan.json timing.start)
          No additional offset needed - just use startTime directly */}
      {mediaClips.map((clip, index) => {
        // Check if track is hidden (from Preview.tsx _trackVisible flag)
        const isTrackVisible = (clip as any)._trackVisible !== false;
        if (!isTrackVisible) {
          return null; // Skip video/image if track is hidden
        }

        // Use startTime directly - plan.json timing.start already includes opening offset
        const startFrame = Math.floor(clip.startTime * fps);
        const durationInFrames = Math.max(1, Math.floor(clip.duration * fps)); // Ensure at least 1 frame

        // Skip clips with invalid duration
        if (clip.duration <= 0) {
          return null;
        }

        // If OpeningScene needs to render its own background (no opening clip in timeline),
        // skip the first media clip during opening period since OpeningScene uses it
        if (shouldRenderOpeningScene && !openingClipExistsInTimeline && index === 0 && clip.startTime < openingDuration) {
          return null;
        }

        return (
          <Sequence
            key={clip.id}
            from={startFrame}
            durationInFrames={durationInFrames}
          >
            <MediaClip
              type={clip.type as 'video' | 'image'}
              data={clip.data as VideoClipData | ImageClipData}
              startFrame={startFrame}
              durationInFrames={durationInFrames}
              sourceStart={clip.sourceStart}
              effects={clip.effects}
              keyframes={clip.keyframes}
            />
          </Sequence>
        );
      })}

      {/* Opening Scene effects (logo, text animations)
          Renders as overlay if clip already exists in timeline, or with background if not */}
      {shouldRenderOpeningScene && (
        <Sequence
          from={openingClipInTimeline ? Math.floor(openingClipInTimeline.startTime * fps) : 0}
          durationInFrames={Math.max(1, Math.floor((openingClipInTimeline?.duration || openingDuration) * fps))}
        >
          <OpeningScene
            mediaSrc={getMediaSrc(openingClipInTimeline || firstMedia)}
            mediaType={getMediaType(openingClipInTimeline || firstMedia)}
            title={openingConfig.title}
            logoSrc={openingConfig.logoSrc}
            duration={openingClipInTimeline?.duration || openingDuration}
            overlayOnly={openingClipExistsInTimeline}
          />
        </Sequence>
      )}

      {/* Layer 2: Subtitle clips (rendered on top of media)
          Clips already have absolute startTime (includes opening offset from plan.json timing.start) */}
      {subtitleClips.map(clip => {
        // Check if track is hidden (from Preview.tsx _trackVisible flag)
        const isTrackVisible = (clip as any)._trackVisible !== false;
        if (!isTrackVisible) {
          return null; // Skip subtitle if track is hidden
        }

        // Use startTime directly - plan.json timing.start already includes opening offset
        const startFrame = Math.floor(clip.startTime * fps);
        const durationInFrames = Math.max(1, Math.floor(clip.duration * fps)); // Ensure at least 1 frame
        const subtitleData = clip.data as SubtitleClipData;

        // Skip clips with invalid duration
        if (clip.duration <= 0) {
          return null;
        }

        return (
          <Sequence
            key={clip.id}
            from={startFrame}
            durationInFrames={durationInFrames}
          >
            <CanvasSubtitle
              data={subtitleData}
              startFrame={startFrame}
              durationInFrames={durationInFrames}
            />
          </Sequence>
        );
      })}

      {/* Closing Scene effects (logo, text animations)
          Two cases (BE ensures closing clips are always pure closing - no narration):
          1. Closing clip exists in timeline → overlay effects on the clip
          2. No closing clip in timeline → render after content ends with background
      */}
      {shouldRenderClosingScene && (
        <Sequence
          from={closingClipInTimeline ? Math.floor(closingClipInTimeline.startTime * fps) : Math.floor(contentEndTime * fps)}
          durationInFrames={Math.max(1, Math.floor((closingClipInTimeline?.duration || closingDuration) * fps))}
        >
          <ClosingScene
            mediaSrc={getMediaSrc(closingClipInTimeline || lastMedia)}
            mediaType={getMediaType(closingClipInTimeline || lastMedia)}
            title={closingConfig.title}
            logoSrc={closingConfig.logoSrc}
            duration={closingClipInTimeline?.duration || closingDuration}
            overlayOnly={closingClipExistsInTimeline}
          />
        </Sequence>
      )}

      {/* Layer 3: Audio clips
          BGM spans entire video, narration uses absolute startTime from plan.json */}
      {audioClips.map(clip => {
        const audioData = clip.data as AudioClipData;
        // BGM 판별: 명시적 isBGM 플래그 사용 (서버에서 설정)
        const isBGM = audioData?.isBGM === true;

        // Check if track is muted (from Preview.tsx _trackMuted flag)
        const isTrackMuted = (clip as any)._trackMuted === true;

        // Skip audio if track is muted
        if (isTrackMuted) {
          return null;
        }

        let startFrame: number;
        let durationInFrames: number;

        if (isBGM) {
          // BGM spans entire video including opening and closing
          startFrame = 0;
          // Total duration = contentEndTime (already includes opening) + closing
          durationInFrames = Math.max(1, Math.floor((contentEndTime + closingDuration) * fps));
        } else {
          // Narration/Scene audio: use startTime directly (already includes opening offset)
          startFrame = Math.floor(clip.startTime * fps);
          durationInFrames = Math.max(1, Math.floor(clip.duration * fps)); // Ensure at least 1 frame
        }

        // Skip clips with invalid duration (except BGM which is calculated)
        if (!isBGM && clip.duration <= 0) {
          return null;
        }

        // Skip if calculated duration is still 0 (e.g., empty timeline for BGM)
        if (durationInFrames <= 0) {
          return null;
        }

        return (
          <Sequence
            key={clip.id}
            from={startFrame}
            durationInFrames={durationInFrames}
          >
            <AudioClip
              data={audioData}
              startFrame={startFrame}
              durationInFrames={durationInFrames}
              sourceStart={clip.sourceStart}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
