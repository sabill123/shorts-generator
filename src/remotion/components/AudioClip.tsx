/**
 * Remotion Audio Clip Component
 *
 * 오디오 클립 렌더링 (BGM, 나레이션, 효과음 등).
 * Fade in/out 지원.
 */

import React from 'react';
import {
  useCurrentFrame,
  useVideoConfig,
  Audio,
} from 'remotion';
import type { AudioClipData } from '../../types';

interface AudioClipProps {
  data: AudioClipData;
  startFrame: number;
  durationInFrames: number;
  sourceStart?: number;
}

export const AudioClip: React.FC<AudioClipProps> = ({
  data,
  startFrame: _startFrame,
  durationInFrames,
  sourceStart = 0,
}) => {
  void _startFrame; // Reserved for future use
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Inside a <Sequence>, useCurrentFrame() already returns frame relative to Sequence start (0-based)
  const relativeFrame = frame; // frame is already relative inside Sequence
  const relativeTime = relativeFrame / fps;
  const clipDuration = durationInFrames / fps;

  // Get audio source
  const src = data.src || data.url || '';
  if (!src) return null;

  // Skip if muted
  if (data.muted) return null;

  // Calculate volume with fade in/out
  let volume = data.volume ?? 1;

  // Fade in
  if (data.fadeIn && relativeTime < data.fadeIn) {
    volume *= relativeTime / data.fadeIn;
  }

  // Fade out
  if (data.fadeOut && clipDuration - relativeTime < data.fadeOut) {
    volume *= (clipDuration - relativeTime) / data.fadeOut;
  }

  // Clamp volume
  volume = Math.max(0, Math.min(1, volume));

  // Calculate endAt frame to prevent audio from playing beyond Sequence duration
  // This is critical: Sequence.durationInFrames only controls mounting,
  // but Audio can "overflow" beyond the Sequence boundary without endAt
  const endAtFrame = Math.floor(sourceStart * fps) + durationInFrames;

  return (
    <Audio
      src={src}
      startFrom={Math.floor(sourceStart * fps)}
      endAt={endAtFrame}
      volume={volume}
    />
  );
};
