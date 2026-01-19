/**
 * Remotion Video/Image Clip Component
 *
 * Ken Burns 효과와 씬 전환 효과를 포함한 비디오/이미지 렌더링.
 * Filters, keyframes 렌더링 지원.
 */

import React, { useMemo } from 'react';
import {
  useCurrentFrame,
  useVideoConfig,
  Video,
  Img,
} from 'remotion';
import type { VideoClipData, ImageClipData, ClipEffects, VideoFilter, ClipKeyframes, Keyframe } from '../../types';

interface MediaClipProps {
  type: 'video' | 'image';
  data: VideoClipData | ImageClipData;
  startFrame: number;
  durationInFrames: number;
  sourceStart?: number;
  effects?: ClipEffects;
  keyframes?: ClipKeyframes;
}

// Ken Burns transform calculation
function getKenBurnsTransform(
  direction: string,
  progress: number,
  intensity: number = 1.1
): string {
  const scale = 1 + (intensity - 1) * progress;
  const maxPan = (intensity - 1) * 50;

  switch (direction) {
    case 'zoom_in':
      return `scale(${scale})`;
    case 'zoom_out':
      return `scale(${intensity - (intensity - 1) * progress})`;
    case 'pan_left':
      return `scale(${intensity}) translateX(${maxPan * (1 - progress)}%)`;
    case 'pan_right':
      return `scale(${intensity}) translateX(${-maxPan * (1 - progress)}%)`;
    case 'pan_up':
      return `scale(${intensity}) translateY(${maxPan * (1 - progress)}%)`;
    case 'pan_down':
      return `scale(${intensity}) translateY(${-maxPan * (1 - progress)}%)`;
    default:
      return `scale(${scale})`;
  }
}

// Convert VideoFilter[] to CSS filter string
function getFilterStyle(filters: VideoFilter[] | undefined): string {
  if (!filters || filters.length === 0) return 'none';

  const filterStrings: string[] = [];

  for (const filter of filters) {
    const intensity = filter.intensity || 0;

    switch (filter.type) {
      case 'brightness':
        // intensity: -100 to 100 -> brightness: 0 to 2
        filterStrings.push(`brightness(${1 + intensity / 100})`);
        break;
      case 'contrast':
        // intensity: -100 to 100 -> contrast: 0 to 2
        filterStrings.push(`contrast(${1 + intensity / 100})`);
        break;
      case 'saturation':
        // intensity: -100 to 100 -> saturate: 0 to 2
        filterStrings.push(`saturate(${1 + intensity / 100})`);
        break;
      case 'blur':
        // intensity: 0 to 100 -> blur: 0px to 20px
        filterStrings.push(`blur(${intensity / 5}px)`);
        break;
      case 'grayscale':
        // intensity: 0 to 100 -> grayscale: 0% to 100%
        filterStrings.push(`grayscale(${intensity}%)`);
        break;
      case 'sepia':
        // intensity: 0 to 100 -> sepia: 0% to 100%
        filterStrings.push(`sepia(${intensity}%)`);
        break;
      case 'vignette':
        // Vignette는 CSS filter로 직접 구현 불가, 별도 오버레이 필요
        // 여기서는 약간의 어둡기만 적용
        // filterStrings.push(`brightness(${1 - intensity / 200})`);
        break;
      case 'sharpen':
        // Sharpen은 CSS로 직접 구현 불가
        break;
    }
  }

  return filterStrings.length > 0 ? filterStrings.join(' ') : 'none';
}

// Interpolate keyframe value at current time
function interpolateKeyframes(
  keyframes: Keyframe[] | undefined,
  currentTime: number,
  defaultValue: number
): number {
  if (!keyframes || keyframes.length === 0) return defaultValue;

  // Sort keyframes by time
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);

  // Before first keyframe
  if (currentTime <= sorted[0].time) {
    return sorted[0].value;
  }

  // After last keyframe
  if (currentTime >= sorted[sorted.length - 1].time) {
    return sorted[sorted.length - 1].value;
  }

  // Find surrounding keyframes
  for (let i = 0; i < sorted.length - 1; i++) {
    const kf1 = sorted[i];
    const kf2 = sorted[i + 1];

    if (currentTime >= kf1.time && currentTime <= kf2.time) {
      // Interpolate between kf1 and kf2
      const progress = (currentTime - kf1.time) / (kf2.time - kf1.time);
      return kf1.value + (kf2.value - kf1.value) * progress;
    }
  }

  return defaultValue;
}

// Scene transition style calculation
function getTransitionStyle(
  transitionType: string,
  progress: number
): React.CSSProperties {
  const opacity = progress;

  switch (transitionType) {
    case 'fade':
      return { opacity };
    case 'dissolve':
      return { opacity, filter: `blur(${(1 - progress) * 5}px)` };
    case 'wipe':
    case 'wipe_left':
      return {
        clipPath: `inset(0 ${(1 - progress) * 100}% 0 0)`,
        opacity: 1,
      };
    case 'wipe_right':
      return {
        clipPath: `inset(0 0 0 ${(1 - progress) * 100}%)`,
        opacity: 1,
      };
    case 'slide':
    case 'slide_left':
      return {
        transform: `translateX(${(1 - progress) * 100}%)`,
        opacity: 1,
      };
    case 'slide_right':
      return {
        transform: `translateX(${-(1 - progress) * 100}%)`,
        opacity: 1,
      };
    case 'zoom':
      return {
        transform: `scale(${0.5 + progress * 0.5})`,
        opacity,
      };
    case 'cut':
    default:
      return { opacity: progress > 0 ? 1 : 0 };
  }
}

export const MediaClip: React.FC<MediaClipProps> = ({
  type,
  data,
  startFrame: _startFrame,
  durationInFrames,
  sourceStart = 0,
  effects,
  keyframes,
}) => {
  void _startFrame; // Reserved for future use
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Inside a <Sequence>, useCurrentFrame() already returns frame relative to Sequence start (0-based)
  // So we don't need to subtract startFrame again
  const relativeFrame = frame; // frame is already relative inside Sequence
  const clipProgress = Math.min(1, Math.max(0, relativeFrame / durationInFrames));
  const currentTime = relativeFrame / fps; // Current time in seconds (relative to clip start)

  // Transition duration (in frames)
  const transitionDuration = fps * 0.5; // 0.5 seconds

  // Get user transform from data (set by PreviewOverlay drag/resize)
  const userTransform = (data as any).transform || { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

  // Get filters from data
  const filters = (data as any).filters as VideoFilter[] | undefined;
  const filterStyle = useMemo(() => getFilterStyle(filters), [filters]);

  // Calculate keyframe-based transforms
  const keyframeStyles = useMemo(() => {
    if (!keyframes) return { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 };

    return {
      scale: interpolateKeyframes(keyframes.scale, currentTime, 1),
      x: interpolateKeyframes(keyframes.x, currentTime, 0),
      y: interpolateKeyframes(keyframes.y, currentTime, 0),
      rotation: interpolateKeyframes(keyframes.rotation, currentTime, 0),
      opacity: interpolateKeyframes(keyframes.opacity, currentTime, 1),
    };
  }, [keyframes, currentTime]);

  // Calculate effect styles
  const effectStyles = useMemo(() => {
    // Ken Burns effect
    let kenBurnsTransform = 'none';
    const kenBurnsEnabled = effects?.kenBurns?.enabled !== false;
    if (kenBurnsEnabled) {
      const direction = effects?.kenBurns?.direction || 'zoom_in';
      const intensity = effects?.kenBurns?.intensity || 1.2;
      kenBurnsTransform = getKenBurnsTransform(direction, clipProgress, intensity);
    }

    // Scene transition effect
    let transitionStyle: React.CSSProperties = {};
    const transitionIn = effects?.sceneTransition || 'fade';

    // Start transition (first 0.5 seconds)
    if (relativeFrame < transitionDuration) {
      const transitionProgress = relativeFrame / transitionDuration;
      transitionStyle = getTransitionStyle(transitionIn, transitionProgress);
    }
    // End transition (last 0.5 seconds)
    else if (durationInFrames - relativeFrame < transitionDuration) {
      const transitionProgress = (durationInFrames - relativeFrame) / transitionDuration;
      transitionStyle = getTransitionStyle(transitionIn, transitionProgress);
    }

    return {
      transform: kenBurnsTransform,
      transition: transitionStyle,
    };
  }, [effects, clipProgress, relativeFrame, durationInFrames, transitionDuration]);

  // Get media source
  const src = (data as any).src || (data as any).url || '';

  if (!src) {
    return null;
  }

  // Check if user has applied any transform
  const hasUserTransform = userTransform.x !== 0 || userTransform.y !== 0 ||
                           userTransform.scale !== 1 || userTransform.rotation !== 0;

  // Check if keyframes have any non-default values
  const hasKeyframeTransform = keyframeStyles.scale !== 1 || keyframeStyles.x !== 0 ||
                               keyframeStyles.y !== 0 || keyframeStyles.rotation !== 0;

  // Calculate combined transform for media
  // User transform (position/scale from overlay) + Keyframe animation + Ken Burns effect
  const combinedTransform = useMemo(() => {
    const transforms: string[] = [];

    // User position/scale transform (applied first)
    if (hasUserTransform) {
      // Convert pixel offset to percentage of composition
      const xPercent = (userTransform.x / width) * 100;
      const yPercent = (userTransform.y / height) * 100;
      transforms.push(`translate(${xPercent}%, ${yPercent}%)`);
      transforms.push(`scale(${userTransform.scale})`);
      if (userTransform.rotation !== 0) {
        transforms.push(`rotate(${userTransform.rotation}deg)`);
      }
    }

    // Keyframe-based transforms (applied on top of user transform)
    if (hasKeyframeTransform) {
      const kfXPercent = (keyframeStyles.x / width) * 100;
      const kfYPercent = (keyframeStyles.y / height) * 100;
      if (keyframeStyles.x !== 0 || keyframeStyles.y !== 0) {
        transforms.push(`translate(${kfXPercent}%, ${kfYPercent}%)`);
      }
      if (keyframeStyles.scale !== 1) {
        transforms.push(`scale(${keyframeStyles.scale})`);
      }
      if (keyframeStyles.rotation !== 0) {
        transforms.push(`rotate(${keyframeStyles.rotation}deg)`);
      }
    }

    // Ken Burns transform (applied on top)
    if (effectStyles.transform && effectStyles.transform !== 'none') {
      transforms.push(effectStyles.transform);
    }

    return transforms.length > 0 ? transforms.join(' ') : 'none';
  }, [hasUserTransform, userTransform, hasKeyframeTransform, keyframeStyles, effectStyles.transform, width, height]);

  // Calculate combined opacity (user transform * keyframe opacity)
  const combinedOpacity = (userTransform.opacity ?? 1) * keyframeStyles.opacity;

  // Common container style - apply user transform here
  const containerStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000',
    ...effectStyles.transition,
    opacity: combinedOpacity,
  };

  // Media style with combined transforms and filters
  const mediaStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    transform: combinedTransform,
    transformOrigin: 'center center',
    filter: filterStyle !== 'none' ? filterStyle : undefined,
  };

  // Check if vignette effect is needed
  const hasVignette = filters?.some(f => f.type === 'vignette' && f.intensity > 0);
  const vignetteIntensity = filters?.find(f => f.type === 'vignette')?.intensity || 0;

  // Vignette overlay style
  const vignetteOverlayStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    background: `radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,${vignetteIntensity / 100}) 100%)`,
  };

  if (type === 'video') {
    // Mute video by default - narration audio comes from separate audio track
    const isMuted = (data as VideoClipData).audioMuted !== false;
    return (
      <div style={containerStyle}>
        <Video
          src={src}
          style={mediaStyle}
          startFrom={Math.floor(sourceStart * fps)}
          muted={isMuted}
          volume={isMuted ? 0 : ((data as VideoClipData).volume ?? 1)}
        />
        {hasVignette && <div style={vignetteOverlayStyle} />}
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <Img src={src} style={mediaStyle} />
      {hasVignette && <div style={vignetteOverlayStyle} />}
    </div>
  );
};
