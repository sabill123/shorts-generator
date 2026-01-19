/**
 * Remotion Root Component
 *
 * Remotion 프로젝트의 진입점. Composition을 등록.
 */

import React from 'react';
import { Composition } from 'remotion';
import { ShortformComposition, TimelineData } from './ShortformComposition';

// Aspect ratio dimensions
const ASPECT_RATIOS = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
} as const;

// Default timeline data for preview (will be overridden by props)
const defaultTimelineData: TimelineData = {
  project: {
    id: 'preview',
    name: 'Preview',
    createdAt: new Date(),
    updatedAt: new Date(),
    aspectRatio: '9:16',
    resolution: '1080p',
    fps: 30,
    duration: 10,
    tracks: [],
  },
  clips: [],
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ShortformComponent = ShortformComposition as React.ComponentType<any>;

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {/* 9:16 Portrait (Short-form default) */}
      <Composition
        id="Shortform-9x16"
        component={ShortformComponent}
        durationInFrames={30 * 60}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          timelineData: defaultTimelineData,
        }}
        calculateMetadata={({ props }) => {
          const timelineData = props.timelineData as TimelineData | undefined;
          const aspectRatio = timelineData?.project?.aspectRatio || '9:16';
          const dims = ASPECT_RATIOS[aspectRatio as keyof typeof ASPECT_RATIOS] || ASPECT_RATIOS['9:16'];
          const fps = timelineData?.project?.fps || 30;
          const duration = timelineData?.project?.duration || 10;

          return {
            durationInFrames: Math.ceil(duration * fps),
            fps,
            width: dims.width,
            height: dims.height,
          };
        }}
      />

      {/* 16:9 Landscape */}
      <Composition
        id="Shortform-16x9"
        component={ShortformComponent}
        durationInFrames={30 * 60}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{
          timelineData: { ...defaultTimelineData, project: { ...defaultTimelineData.project, aspectRatio: '16:9' as const } },
        }}
        calculateMetadata={({ props }) => {
          const timelineData = props.timelineData as TimelineData | undefined;
          const fps = timelineData?.project?.fps || 30;
          const duration = timelineData?.project?.duration || 10;

          return {
            durationInFrames: Math.ceil(duration * fps),
            fps,
            width: 1920,
            height: 1080,
          };
        }}
      />

      {/* 1:1 Square */}
      <Composition
        id="Shortform-1x1"
        component={ShortformComponent}
        durationInFrames={30 * 60}
        fps={30}
        width={1080}
        height={1080}
        defaultProps={{
          timelineData: { ...defaultTimelineData, project: { ...defaultTimelineData.project, aspectRatio: '1:1' as const } },
        }}
        calculateMetadata={({ props }) => {
          const timelineData = props.timelineData as TimelineData | undefined;
          const fps = timelineData?.project?.fps || 30;
          const duration = timelineData?.project?.duration || 10;

          return {
            durationInFrames: Math.ceil(duration * fps),
            fps,
            width: 1080,
            height: 1080,
          };
        }}
      />

      {/* 4:5 Instagram Portrait */}
      <Composition
        id="Shortform-4x5"
        component={ShortformComponent}
        durationInFrames={30 * 60}
        fps={30}
        width={1080}
        height={1350}
        defaultProps={{
          timelineData: { ...defaultTimelineData, project: { ...defaultTimelineData.project, aspectRatio: '4:5' as const } },
        }}
        calculateMetadata={({ props }) => {
          const timelineData = props.timelineData as TimelineData | undefined;
          const fps = timelineData?.project?.fps || 30;
          const duration = timelineData?.project?.duration || 10;

          return {
            durationInFrames: Math.ceil(duration * fps),
            fps,
            width: 1080,
            height: 1350,
          };
        }}
      />
    </>
  );
};
