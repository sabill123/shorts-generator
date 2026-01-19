/**
 * Remotion Closing Scene Component
 *
 * 클로징 씬 (마지막 3초): doopedia 레퍼런스 스타일
 * - 로고 (중앙 상단)
 * - "다음 영상을 기대해주세요" 텍스트
 * - 타이틀 (작게)
 * - 페이드 인/아웃 효과
 */

import React from 'react';
import {
  useCurrentFrame,
  useVideoConfig,
  Img,
  Video,
  interpolate,
  Easing,
} from 'remotion';

interface ClosingSceneProps {
  mediaSrc: string;
  mediaType: 'image' | 'video';
  title: string;
  logoSrc?: string;
  duration?: number; // in seconds, default 3
  overlayOnly?: boolean; // true면 효과만 렌더링 (배경은 타임라인에서 이미 렌더링됨)
}

export const ClosingScene: React.FC<ClosingSceneProps> = ({
  mediaSrc,
  mediaType,
  title,
  logoSrc,
  duration = 3,
  overlayOnly = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const totalFrames = duration * fps;

  // 1. Fade in from previous scene (overlayOnly면 즉시 보임)
  const fadeIn = overlayOnly ? 1 : interpolate(
    frame,
    [0, fps * 0.3],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // 2. Logo scale animation
  const logoScale = interpolate(
    frame,
    [fps * 0.2, fps * 0.6],
    [0.8, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.5)) }
  );

  const logoOpacity = interpolate(
    frame,
    [fps * 0.2, fps * 0.5],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // 3. "다음 영상을 기대해주세요" text animation
  const textOpacity = interpolate(
    frame,
    [fps * 0.5, fps * 0.9],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const textY = interpolate(
    frame,
    [fps * 0.5, fps * 1.0],
    [20, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) }
  );

  // 4. Title fade in (small, below main text)
  const titleOpacity = interpolate(
    frame,
    [fps * 0.8, fps * 1.2],
    [0, 0.8],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // 5. Ken Burns subtle zoom
  const scale = interpolate(
    frame,
    [0, totalFrames],
    [1.1, 1],
    { easing: Easing.out(Easing.quad) }
  );

  // 6. Slight blur on background
  const blur = interpolate(
    frame,
    [0, fps * 0.5],
    [2, 0.5],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Font sizes based on resolution
  const mainTextFontSize = Math.round(height * 0.028); // ~54px at 1920h
  const titleFontSize = Math.round(height * 0.022); // ~42px at 1920h
  const logoWidth = Math.round(width * 0.55); // 55% of width - 크게 키움

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: overlayOnly ? 'transparent' : '#000',
        overflow: 'hidden',
        opacity: fadeIn,
      }}
    >
      {/* Background Media with Ken Burns - overlayOnly면 스킵 (타임라인에서 이미 렌더링) */}
      {!overlayOnly && mediaSrc && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transform: `scale(${scale})`,
            transformOrigin: 'center center',
          }}
        >
          {mediaType === 'video' ? (
            <Video
              src={mediaSrc}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                filter: `blur(${blur}px)`,
              }}
              muted
            />
          ) : (
            <Img
              src={mediaSrc}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                filter: `blur(${blur}px)`,
              }}
            />
          )}
        </div>
      )}

      {/* Dark overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
        }}
      />

      {/* Logo (상단과 중앙의 정중앙 - 크게) */}
      {logoSrc && (
        <div
          style={{
            position: 'absolute',
            top: height * 0.25, // 상단 25% 지점 (상단과 중앙의 정중앙)
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
            opacity: logoOpacity,
            transform: `scale(${logoScale})`,
          }}
        >
          <Img
            src={logoSrc}
            style={{
              width: logoWidth,
              height: 'auto',
              objectFit: 'contain',
            }}
          />
        </div>
      )}

      {/* Main text: "다음 영상을 기대해주세요" */}
      <div
        style={{
          position: 'absolute',
          top: height * 0.75,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          opacity: textOpacity,
          transform: `translateY(${textY}px)`,
        }}
      >
        <div
          style={{
            fontFamily: 'AppleSDGothicNeo, -apple-system, sans-serif',
            fontSize: mainTextFontSize,
            fontWeight: 600,
            color: '#FFFFFF',
            textAlign: 'center',
            textShadow: '0 2px 10px rgba(0, 0, 0, 0.5)',
          }}
        >
          다음 영상을 기대해주세요
        </div>
      </div>

      {/* Title (small, below main text) */}
      {title && (
        <div
          style={{
            position: 'absolute',
            top: height * 0.75 + height * 0.04,
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
            opacity: titleOpacity,
          }}
        >
          <div
            style={{
              fontFamily: 'AppleSDGothicNeo, -apple-system, sans-serif',
              fontSize: titleFontSize,
              fontWeight: 400,
              color: 'rgba(255, 255, 255, 0.8)',
              textAlign: 'center',
              textShadow: '0 1px 5px rgba(0, 0, 0, 0.3)',
            }}
          >
            {title}
          </div>
        </div>
      )}
    </div>
  );
};
