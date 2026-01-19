/**
 * Remotion Opening Scene Component
 *
 * 오프닝 씬 (0-3초): 클로징과 동일한 완성도 높은 스타일
 * - 로고 (상단-중앙 정중앙, 크게)
 * - 메인 키워드 (크게) + 부제목 (작게, 다음 줄)
 * - 흑백 → 컬러 전환 효과
 * - Ken Burns 줌인 효과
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

export interface OpeningSceneProps {
  mediaSrc: string;
  mediaType: 'image' | 'video';
  title: string;
  logoSrc?: string;
  duration?: number; // in seconds, default 3
  overlayOnly?: boolean; // If true, only show text overlay without media
}

/**
 * 타이틀에서 메인 키워드와 부제목 추출
 * 예: "조선의 진짜 설계자? 정도전의 60초" → 메인: "조선의 진짜 설계자?", 부제목: "정도전의 60초"
 */
function parseTitle(title: string): { mainKeyword: string; subtitle: string } {
  if (!title) return { mainKeyword: '', subtitle: '' };

  // "?" 또는 "!" 뒤에서 분리 (물음표/느낌표 포함)
  const questionMatch = title.match(/^(.+[?!])\s*(.*)$/);
  if (questionMatch && questionMatch[2]) {
    return {
      mainKeyword: questionMatch[1].trim(),
      subtitle: questionMatch[2].trim(),
    };
  }

  // ":" 또는 "-" 로 분리
  const colonMatch = title.match(/^(.+?)[:：\-–—]\s*(.+)$/);
  if (colonMatch) {
    return {
      mainKeyword: colonMatch[1].trim(),
      subtitle: colonMatch[2].trim(),
    };
  }

  // 분리할 수 없으면 전체를 메인 키워드로
  return { mainKeyword: title, subtitle: '' };
}

export const OpeningScene: React.FC<OpeningSceneProps> = ({
  mediaSrc,
  mediaType,
  title,
  logoSrc,
  duration = 3,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const totalFrames = duration * fps;

  // 타이틀 파싱
  const { mainKeyword, subtitle } = parseTitle(title);

  // 1. Grayscale to Color transition (0.5초 ~ 2.5초)
  const grayscale = interpolate(
    frame,
    [fps * 0.5, fps * 2.5],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // 2. Blur effect (처음에만 약간)
  const blur = interpolate(
    frame,
    [0, fps * 0.5],
    [2, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // 3. Ken Burns zoom in
  const scale = interpolate(
    frame,
    [0, totalFrames],
    [1, 1.15],
    { easing: Easing.out(Easing.quad) }
  );

  // 4. Logo scale animation (bounce in)
  const logoScale = interpolate(
    frame,
    [fps * 0.2, fps * 0.7],
    [0.7, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.5)) }
  );

  const logoOpacity = interpolate(
    frame,
    [fps * 0.2, fps * 0.5],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // 5. Main keyword animation (클로징의 메인 텍스트와 동일)
  const mainTextOpacity = interpolate(
    frame,
    [fps * 0.5, fps * 0.9],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const mainTextY = interpolate(
    frame,
    [fps * 0.5, fps * 1.0],
    [20, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) }
  );

  // 6. Subtitle animation (메인 키워드 후 등장)
  const subtitleOpacity = interpolate(
    frame,
    [fps * 0.8, fps * 1.2],
    [0, 0.8],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // 7. Fade out at the end (for smooth transition to content)
  const fadeOut = interpolate(
    frame,
    [totalFrames - fps * 0.3, totalFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Font sizes based on resolution (클로징과 동일한 비율)
  const mainTextFontSize = Math.round(height * 0.032); // ~62px at 1920h - 크게
  const subtitleFontSize = Math.round(height * 0.022); // ~42px at 1920h - 작게
  const logoWidth = Math.round(width * 0.5); // 50% of width - 크게

  // Media filter style
  const mediaFilter = `grayscale(${grayscale}) blur(${blur}px)`;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#000',
        overflow: 'hidden',
        opacity: fadeOut,
      }}
    >
      {/* Background Media with Ken Burns */}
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
              filter: mediaFilter,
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
              filter: mediaFilter,
            }}
          />
        )}
      </div>

      {/* Dark overlay for better text visibility */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
        }}
      />

      {/* Logo (상단과 중앙의 정중앙) */}
      {logoSrc && (
        <div
          style={{
            position: 'absolute',
            top: height * 0.25, // 상단 25% 지점 (상단과 중앙의 중간)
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

      {/* Main Keyword (크게) - 클로징 스타일과 동일 */}
      {mainKeyword && (
        <div
          style={{
            position: 'absolute',
            top: height * 0.72,
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
            opacity: mainTextOpacity,
            transform: `translateY(${mainTextY}px)`,
          }}
        >
          <div
            style={{
              fontFamily: 'Pretendard, AppleSDGothicNeo, -apple-system, sans-serif',
              fontSize: mainTextFontSize,
              fontWeight: 700,
              color: '#FFFFFF',
              textAlign: 'center',
              textShadow: '0 2px 15px rgba(0, 0, 0, 0.7), 0 4px 30px rgba(0, 0, 0, 0.5)',
              padding: '0 40px',
              lineHeight: 1.4,
              maxWidth: '90%',
            }}
          >
            {mainKeyword}
          </div>
        </div>
      )}

      {/* Subtitle (작게, 메인 키워드 아래) - 클로징 스타일과 동일 */}
      {subtitle && (
        <div
          style={{
            position: 'absolute',
            top: height * 0.72 + height * 0.05, // 메인 키워드 아래
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
            opacity: subtitleOpacity,
          }}
        >
          <div
            style={{
              fontFamily: 'Pretendard, AppleSDGothicNeo, -apple-system, sans-serif',
              fontSize: subtitleFontSize,
              fontWeight: 400,
              color: 'rgba(255, 255, 255, 0.8)',
              textAlign: 'center',
              textShadow: '0 1px 5px rgba(0, 0, 0, 0.3)',
            }}
          >
            {subtitle}
          </div>
        </div>
      )}
    </div>
  );
};
