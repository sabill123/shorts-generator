/**
 * Remotion Canvas-based Subtitle Component
 *
 * Preview.tsx의 Canvas 자막 렌더링을 그대로 포팅.
 * CSS 기반 SubtitleClip.tsx를 대체하여 동일한 비주얼을 제공.
 *
 * Remotion Best Practices 적용:
 * - Spring 물리 기반 애니메이션 (damping, stiffness, mass)
 * - 프레임 기반 interpolate 패턴
 * - 적절한 Easing 함수 사용
 */

import React, { useRef, useEffect } from 'react';
import { useCurrentFrame, useVideoConfig, AbsoluteFill, interpolate, Easing } from 'remotion';
import type { SubtitleClipData } from '../../types';

// ============================================================
// Remotion Best Practices: Spring Physics & Easing Utilities
// Based on ~/.claude/skills/remotion-best-practices/rules/timing.md
// ============================================================

/**
 * Spring configuration presets (from Remotion timing.md)
 */
const SPRING_CONFIGS = {
  bouncy: { damping: 8, stiffness: 100, mass: 0.5 },    // 탄성 있는 바운스
  smooth: { damping: 200, stiffness: 100, mass: 1 },    // 부드러운 감속
  snappy: { damping: 20, stiffness: 200, mass: 0.5 },   // 빠르고 정확한
  gentle: { damping: 15, stiffness: 80, mass: 1 },      // 부드러운 진입
} as const;

/**
 * Calculate spring animation value
 * Implements damped harmonic oscillator formula
 *
 * @param frame - Current frame number
 * @param fps - Frames per second
 * @param config - Spring configuration {damping, stiffness, mass}
 * @returns Value between 0 and 1 (may overshoot with low damping)
 */
function springValue(
  frame: number,
  fps: number,
  config: { damping: number; stiffness: number; mass: number } = SPRING_CONFIGS.bouncy
): number {
  const { damping, stiffness, mass } = config;

  // Time in seconds
  const t = frame / fps;

  // Damped harmonic oscillator
  const omega0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));

  let value: number;

  if (zeta < 1) {
    // Underdamped (oscillates)
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    value = 1 - Math.exp(-zeta * omega0 * t) * (
      Math.cos(omegaD * t) + (zeta * omega0 / omegaD) * Math.sin(omegaD * t)
    );
  } else if (zeta === 1) {
    // Critically damped
    value = 1 - (1 + omega0 * t) * Math.exp(-omega0 * t);
  } else {
    // Overdamped
    const s1 = -omega0 * (zeta - Math.sqrt(zeta * zeta - 1));
    const s2 = -omega0 * (zeta + Math.sqrt(zeta * zeta - 1));
    value = 1 - (s2 * Math.exp(s1 * t) - s1 * Math.exp(s2 * t)) / (s2 - s1);
  }

  return Math.max(0, value);
}

/**
 * Easing utility wrapper for Canvas animations
 * Maps progress (0-1) through various easing curves
 */
const easings = {
  // Quadratic
  easeOutQuad: (t: number) => 1 - (1 - t) * (1 - t),
  easeInOutQuad: (t: number) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,

  // Cubic
  easeOutCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,

  // Expo (강한 가속/감속)
  easeOutExpo: (t: number) => t === 1 ? 1 : 1 - Math.pow(2, -10 * t),
  easeInOutExpo: (t: number) =>
    t === 0 ? 0 : t === 1 ? 1 :
    t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,

  // Back (약간 뒤로 갔다가)
  easeOutBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },

  // Elastic (탄성)
  easeOutElastic: (t: number) => {
    if (t === 0 || t === 1) return t;
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },

  // Bounce
  easeOutBounce: (t: number) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
} as const;

interface CanvasSubtitleProps {
  data: SubtitleClipData;
  startFrame: number;
  durationInFrames: number;
}

interface WordTiming {
  text: string;
  startTime: number;
  endTime: number;
}

/**
 * Generate word timings from text when words data is not provided
 * Distributes words evenly across the clip duration
 */
function generateWordsFromText(text: string, duration: number): WordTiming[] {
  if (!text) return [];

  const words = text.split(/\s+/).filter(w => w.length > 0);
  if (words.length === 0) return [];

  const wordDuration = duration / words.length;

  return words.map((word, index) => ({
    text: word,
    startTime: index * wordDuration,
    endTime: (index + 1) * wordDuration,
  }));
}

export const CanvasSubtitle: React.FC<CanvasSubtitleProps> = ({
  data,
  startFrame: _startFrame,
  durationInFrames,
}) => {
  void _startFrame; // Reserved for future use
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const { style, words, text } = data;
  const animation = style?.animation || data.animation;

  // Get user transform from data (set by PreviewOverlay drag/resize)
  const userTransform = (data as any).transform || { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

  // Calculate timing
  // Note: Inside a <Sequence>, useCurrentFrame() already returns frame relative to Sequence start (0-based)
  // So we don't need to subtract startFrame again
  const relativeFrame = frame; // frame is already relative inside Sequence
  const relativeTime = relativeFrame / fps;
  const clipDuration = durationInFrames / fps;
  const clipProgress = Math.min(1, Math.max(0, relativeFrame / durationInFrames));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size
    canvas.width = width;
    canvas.height = height;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Render subtitle
    renderSubtitle(ctx, width, height);
  }, [frame, width, height, data, relativeTime, clipProgress, clipDuration]);

  const renderSubtitle = (
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    // Calculate Y position
    let y: number;
    if (style.yPercent !== undefined) {
      y = canvasHeight * (style.yPercent / 100);
    } else {
      switch (style.position) {
        case 'top': y = canvasHeight * 0.12; break;
        case 'center': y = canvasHeight / 2; break;
        default: y = canvasHeight * 0.88; break;
      }
    }

    ctx.save();

    // Calculate scaled font size
    // - 나레이션 자막: 기본 크기 (0.7 = 30% smaller)
    // - 포인트 자막 (pop/glow/neon/shake/slide-up): 50% 더 큼 (1.05)
    const baseFontSize = style.fontSize || 48;
    const isPointSubtitle = ['pop', 'glow', 'neon', 'shake', 'slide-up', 'bounce', 'scale_up', 'fade_pop'].includes(animation || '');
    const fontMultiplier = isPointSubtitle ? 1.05 : 0.7;  // 포인트: 50% 크게, 나레이션: 30% 작게
    const adjustedFontSize = baseFontSize * fontMultiplier;
    const scaledFontSize = (adjustedFontSize / 1080) * canvasHeight;

    // Force Pretendard font for consistent rendering
    const fontFamily = 'Pretendard, "Apple SD Gothic Neo", system-ui, sans-serif';
    ctx.font = `${style.fontWeight || 600} ${scaledFontSize}px ${fontFamily}`;
    ctx.textBaseline = 'middle';

    // Get text alignment
    const alignment = style.alignment || style.textAlign || 'center';

    // Calculate X position based on alignment
    const x = alignment === 'left' ? canvasWidth * 0.1
      : alignment === 'right' ? canvasWidth * 0.9
        : canvasWidth / 2;

    // Get style properties
    const outlineColor = style.outlineColor || style.strokeColor || '#000000';
    const outlineWidth = style.outlineWidth || style.strokeWidth || 2;
    const bgColor = style.backgroundColor || 'rgba(0, 0, 0, 0.75)';
    const highlightColor = style.highlightColor || '#FFD700';

    // Apply global animation effects (fade in/out)
    let globalAlpha = 1;
    const fadeInDuration = 0.2;
    const fadeOutDuration = 0.2;

    if (animation === 'fade' || animation === 'none') {
      if (relativeTime < fadeInDuration) {
        globalAlpha = relativeTime / fadeInDuration;
      } else if (clipDuration - relativeTime < fadeOutDuration) {
        globalAlpha = (clipDuration - relativeTime) / fadeOutDuration;
      }
      ctx.globalAlpha = globalAlpha;
    }

    // Handle word-by-word animations
    // If words data is missing, generate from text for word-highlight animation
    const effectiveWords = words?.length ? words : generateWordsFromText(text, clipDuration);

    if ((animation === 'word-by-word' || animation === 'word-highlight' || animation === 'word-scale') && effectiveWords?.length) {
      renderWordByWord(ctx, x, y, scaledFontSize, bgColor, highlightColor, outlineColor, outlineWidth, effectiveWords);
    } else if (animation === 'typewriter') {
      renderTypewriter(ctx, x, y, scaledFontSize, bgColor, outlineColor, outlineWidth);
    } else if (animation === 'bounce') {
      renderBounce(ctx, x, y, scaledFontSize, bgColor, outlineColor, outlineWidth);
    } else if (animation === 'pop') {
      renderPop(ctx, x, y, scaledFontSize);
    } else if (animation === 'shake') {
      renderShake(ctx, x, y, scaledFontSize);
    } else if (animation === 'glow') {
      renderGlow(ctx, x, y, scaledFontSize);
    } else if (animation === 'neon') {
      renderNeon(ctx, x, y, scaledFontSize);
    } else if (animation === 'slide-up') {
      renderSlideUp(ctx, x, y, scaledFontSize);
    } else if (animation === 'karaoke') {
      renderKaraoke(ctx, x, y, scaledFontSize, bgColor, highlightColor);
    } else if (animation === 'clean' || animation === 'minimal') {
      // Clean/Minimal preset - 클로징 스타일과 동일 (배경 없이 부드러운 그림자)
      renderClean(ctx, x, y, scaledFontSize);
    } else if (animation === 'scale_up') {
      renderScaleUp(ctx, x, y, scaledFontSize);
    } else if (animation === 'fade_pop') {
      renderFadePop(ctx, x, y, scaledFontSize);
    } else if (animation === 'glitch') {
      renderGlitch(ctx, x, y, scaledFontSize);
    } else if (animation === 'wave') {
      renderWave(ctx, x, y, scaledFontSize);
    } else if (animation === 'split_reveal') {
      renderSplitReveal(ctx, x, y, scaledFontSize);
    } else if (animation === 'elastic_drop') {
      renderElasticDrop(ctx, x, y, scaledFontSize);
    } else if (animation === 'flash') {
      renderFlash(ctx, x, y, scaledFontSize);
    } else if (animation === 'kinetic') {
      renderKinetic(ctx, x, y, scaledFontSize);
    } else if (animation === 'zoom_blur') {
      renderZoomBlur(ctx, x, y, scaledFontSize);
    } else if (animation === '3d_flip' || animation === 'flip') {
      render3DFlip(ctx, x, y, scaledFontSize);
    } else if (animation === 'stamp') {
      renderStamp(ctx, x, y, scaledFontSize);
    } else {
      // Default rendering
      renderDefault(ctx, x, y, scaledFontSize, bgColor, outlineColor, outlineWidth);
    }

    ctx.restore();
  };

  /**
   * Smart line wrapping for subtitles
   * Rules:
   * 1. Maximum 2 lines
   * 2. Top line should be shorter than bottom line (visual balance)
   * 3. Split words as evenly as possible when 2 lines needed
   * 4. If text is too long for 2 lines, split at middle anyway (will be scaled down)
   */
  const smartLineWrap = (
    _ctx: CanvasRenderingContext2D,
    wordMeasurements: { text: string; width: number }[],
    spaceWidth: number,
    maxLineWidth: number
  ): { words: typeof wordMeasurements; startIndex: number }[] => {
    void _ctx; // Reserved for future use
    if (wordMeasurements.length === 0) return [];

    // Calculate total width
    const totalWidth = wordMeasurements.reduce((sum, m, i) =>
      sum + m.width + (i < wordMeasurements.length - 1 ? spaceWidth : 0), 0);

    // If fits in one line, return single line
    if (totalWidth <= maxLineWidth) {
      return [{ words: wordMeasurements, startIndex: 0 }];
    }

    // Need 2 lines: find optimal split point
    const totalWords = wordMeasurements.length;

    // If only 1 word, return single line (can't split)
    if (totalWords <= 1) {
      return [{ words: wordMeasurements, startIndex: 0 }];
    }

    // Find the best split point that minimizes difference between line widths
    // while keeping top line shorter than bottom line
    let bestSplitIndex = Math.floor(totalWords / 2);
    let bestScore = Infinity;

    for (let splitIndex = 1; splitIndex < totalWords; splitIndex++) {
      const topLineWidth = wordMeasurements.slice(0, splitIndex).reduce((sum, m, i) =>
        sum + m.width + (i < splitIndex - 1 ? spaceWidth : 0), 0);
      const bottomLineWidth = wordMeasurements.slice(splitIndex).reduce((sum, m, i) =>
        sum + m.width + (i < wordMeasurements.length - splitIndex - 1 ? spaceWidth : 0), 0);

      // Score: prefer balanced lines with top line slightly shorter
      // Lower score is better
      const widthDiff = Math.abs(topLineWidth - bottomLineWidth);
      const topLongerPenalty = topLineWidth > bottomLineWidth ? 1000 : 0;
      const score = widthDiff + topLongerPenalty;

      if (score < bestScore) {
        bestScore = score;
        bestSplitIndex = splitIndex;
      }
    }

    return [
      { words: wordMeasurements.slice(0, bestSplitIndex), startIndex: 0 },
      { words: wordMeasurements.slice(bestSplitIndex), startIndex: bestSplitIndex }
    ];
  };

  // Word-by-word animation (word-highlight, word-scale)
  const renderWordByWord = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number,
    bgColor: string,
    highlightColor: string,
    outlineColor: string,
    outlineWidth: number,
    wordsData?: WordTiming[]
  ) => {
    const effectiveWords = wordsData || words;
    if (!effectiveWords?.length) return;

    const activeWordIndex = effectiveWords.findIndex(w => w.startTime <= relativeTime && w.endTime >= relativeTime);

    // Debug: Log word-by-word sync info on first frame only
    if (frame === 0) {
      console.log('[WordByWord] Animation sync debug:', {
        animation,
        hasWordsData: !!(words?.length),
        wordsCount: words?.length || 0,
        clipDuration,
        relativeTime,
        text: text?.substring(0, 30) + '...',
        firstWordTiming: effectiveWords?.[0],
        lastWordTiming: effectiveWords?.[effectiveWords.length - 1],
      });
    }

    // Measure all words
    const wordMeasurements = effectiveWords.map(w => {
      const metrics = ctx.measureText(w.text);
      return {
        text: w.text,
        width: metrics.width,
      };
    });

    const spaceWidth = ctx.measureText(' ').width;
    const maxLineWidth = width * 0.75; // 좌우 여백 확보 (화면 밖 넘어감 방지)

    // Use smart line wrapping (max 2 lines, top line shorter)
    const lines = smartLineWrap(ctx, wordMeasurements, spaceWidth, maxLineWidth);

    const lineHeight = scaledFontSize * 1.4;
    const totalHeight = lines.length * lineHeight;
    const paddingX = scaledFontSize * 0.4;
    const paddingY = scaledFontSize * 0.3;
    const borderRadius = scaledFontSize * 0.2;

    // Draw each line
    lines.forEach((line, lineIndex) => {
      const lineY = y - (totalHeight / 2) + (lineIndex + 0.5) * lineHeight;
      const lineTextWidth = line.words.reduce((sum, m, i) =>
        sum + m.width + (i < line.words.length - 1 ? spaceWidth : 0), 0);

      // Draw background box
      const boxWidth = lineTextWidth + paddingX * 2;
      const boxHeight = scaledFontSize + paddingY * 2;
      const boxX = x - boxWidth / 2;
      const boxY = lineY - boxHeight / 2;

      ctx.fillStyle = bgColor;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxWidth, boxHeight, borderRadius);
      ctx.fill();

      // Draw words
      let currentX = x - lineTextWidth / 2;

      line.words.forEach((measurement, wordIndexInLine) => {
        const globalWordIndex = line.startIndex + wordIndexInLine;
        const isActive = globalWordIndex === activeWordIndex;
        const isPast = globalWordIndex < activeWordIndex;

        ctx.save();

        // Word-scale animation
        if (animation === 'word-scale' && isActive) {
          const scaleAmount = 1.15;
          ctx.translate(currentX + measurement.width / 2, lineY);
          ctx.scale(scaleAmount, scaleAmount);
          ctx.translate(-(currentX + measurement.width / 2), -lineY);
        }

        // Set word color
        if (animation === 'word-highlight') {
          if (isActive || isPast) {
            ctx.fillStyle = highlightColor;
          } else {
            ctx.fillStyle = style.color || '#FFFFFF';
          }
        } else if (isActive || isPast) {
          ctx.fillStyle = style.color || '#FFFFFF';
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        }

        // Draw outline
        if (outlineWidth > 0) {
          ctx.strokeStyle = outlineColor;
          ctx.lineWidth = outlineWidth;
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.strokeText(measurement.text, currentX, lineY);
        }

        // Draw text
        ctx.fillText(measurement.text, currentX, lineY);
        ctx.restore();

        currentX += measurement.width + spaceWidth;
      });
    });
  };

  // Typewriter animation
  const renderTypewriter = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number,
    bgColor: string,
    outlineColor: string,
    outlineWidth: number
  ) => {
    const charsToShow = Math.floor(text.length * clipProgress * 1.5);
    const visibleText = text.substring(0, Math.min(charsToShow, text.length));

    if (!visibleText.length) return;

    const metrics = ctx.measureText(visibleText);
    const textWidth = metrics.width;

    const paddingX = scaledFontSize * 0.4;
    const paddingY = scaledFontSize * 0.3;
    const boxWidth = textWidth + paddingX * 2;
    const boxHeight = scaledFontSize + paddingY * 2;
    const boxX = x - boxWidth / 2;
    const boxY = y - boxHeight / 2;
    const borderRadius = scaledFontSize * 0.2;

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, borderRadius);
    ctx.fill();

    ctx.textAlign = 'center';
    if (outlineWidth > 0) {
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = outlineWidth;
      ctx.lineJoin = 'round';
      ctx.strokeText(visibleText, x, y);
    }
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(visibleText, x, y);
  };

  // Bounce animation - Spring 물리 기반 (Remotion Best Practices)
  const renderBounce = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number,
    bgColor: string,
    outlineColor: string,
    outlineWidth: number
  ) => {
    // Spring 기반 바운스 애니메이션
    // bouncy config: { damping: 8, stiffness: 100, mass: 0.5 }
    const bounceSpring = springValue(relativeFrame, fps, SPRING_CONFIGS.bouncy);

    // 초기 바운스 후 지속적인 미세 진동 추가
    const sustainedBounce = relativeTime > 0.5
      ? Math.sin(relativeTime * 6 * Math.PI) * 0.02 * Math.exp(-relativeTime + 0.5)
      : 0;

    // Spring으로 계산된 값을 오프셋으로 변환
    // 처음에 위로 올라갔다가 정착 (overshoot 효과)
    const bounceOffset = (1 - bounceSpring + sustainedBounce) * scaledFontSize * 0.3;

    const metrics = ctx.measureText(text);
    const textWidth = metrics.width;

    const paddingX = scaledFontSize * 0.4;
    const paddingY = scaledFontSize * 0.3;
    const boxWidth = textWidth + paddingX * 2;
    const boxHeight = scaledFontSize + paddingY * 2;
    const boxX = x - boxWidth / 2;
    const boxY = y - boxHeight / 2 - bounceOffset;
    const borderRadius = scaledFontSize * 0.2;

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, borderRadius);
    ctx.fill();

    ctx.textAlign = 'center';
    if (outlineWidth > 0) {
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = outlineWidth;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y - bounceOffset);
    }
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(text, x, y - bounceOffset);
  };

  // Pop animation (trendy style with color shadow/glow) - with line wrap support
  // Remotion Best Practices: easeOutBack으로 자연스러운 팝 효과
  const renderPop = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    const popDurationFrames = Math.round(0.25 * fps); // 0.25초
    let scale = 1;
    let popAlpha = 1;

    if (relativeFrame < popDurationFrames) {
      const popProgress = relativeFrame / popDurationFrames;
      // easeOutBack: 살짝 오버슛했다가 돌아오는 자연스러운 효과
      const easeOut = easings.easeOutBack(popProgress);
      // 1.3배에서 시작해서 1로 (약간의 오버슛 포함)
      scale = 1.3 - 0.3 * Math.min(1, easeOut);
      // 빠른 페이드인
      popAlpha = interpolate(relativeFrame, [0, Math.round(fps * 0.08)], [0, 1], {
        extrapolateRight: 'clamp',
      });
    }

    const pulseGlow = Math.sin(relativeTime * 3) * 0.2 + 0.8;

    ctx.save();
    ctx.globalAlpha = popAlpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);

    ctx.textAlign = 'center';

    // Use glowColor and shadowColor from style
    const glowColor = style.glowColor || style.highlightColor || '#FFD700';
    const shadowColor = style.shadowColor || glowColor;
    const shadowBlur = style.shadowBlur || 20;
    const baseGlow = 12 + (style.glowIntensity ?? 1.5) * 15;

    // Check if text needs line wrapping (max 85% of width)
    const maxLineWidth = width * 0.75; // 좌우 여백 확보 (화면 밖 넘어감 방지)
    const textWidth = ctx.measureText(text).width;

    if (textWidth > maxLineWidth) {
      // Split text into words and use smart line wrap
      const words = text.split(/\s+/).filter(w => w.length > 0);
      const wordMeasurements = words.map(word => ({
        text: word,
        width: ctx.measureText(word).width,
      }));
      const spaceWidth = ctx.measureText(' ').width;
      const lines = smartLineWrap(ctx, wordMeasurements, spaceWidth, maxLineWidth);

      const lineHeight = scaledFontSize * 1.3;
      const totalHeight = lines.length * lineHeight;

      // Render each line
      lines.forEach((line, lineIndex) => {
        const lineY = y - (totalHeight / 2) + (lineIndex + 0.5) * lineHeight;
        const lineText = line.words.map(w => w.text).join(' ');

        // Layer 1: Color shadow
        ctx.shadowColor = shadowColor;
        ctx.shadowBlur = shadowBlur * pulseGlow;
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = 'rgba(255, 255, 255, 0)';
        ctx.fillText(lineText, x, lineY);

        // Layer 2: Multi-layer glow
        for (let i = 2; i >= 1; i--) {
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = baseGlow * i * pulseGlow;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = 'rgba(255, 255, 255, 0)';
          ctx.fillText(lineText, x, lineY);
        }

        // Layer 3: Text outline
        ctx.shadowBlur = 0;
        ctx.strokeStyle = style.outlineColor || 'rgba(0, 0, 0, 0.8)';
        ctx.lineWidth = scaledFontSize * 0.08;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(lineText, x, lineY);

        // Layer 4: Main text
        ctx.fillStyle = style.color || '#FFFFFF';
        ctx.fillText(lineText, x, lineY);
      });
    } else {
      // Single line rendering (original logic)
      // Layer 1: Color shadow (offset down-right for depth)
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = shadowBlur * pulseGlow;
      ctx.shadowOffsetX = 4;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = 'rgba(255, 255, 255, 0)';
      ctx.fillText(text, x, y);

      // Layer 2: Multi-layer glow (centered)
      for (let i = 2; i >= 1; i--) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = baseGlow * i * pulseGlow;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0)';
        ctx.fillText(text, x, y);
      }

      // Layer 3: Text outline (thin, semi-transparent)
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = style.outlineColor || 'rgba(0, 0, 0, 0.8)';
      ctx.lineWidth = scaledFontSize * 0.08;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeText(text, x, y);

      // Layer 4: Main text (white)
      ctx.fillStyle = style.color || '#FFFFFF';
      ctx.fillText(text, x, y);
    }

    ctx.restore();
  };

  // Scale Up animation (for number type point subtitles)
  // Remotion Best Practices: Spring 물리 기반 탄성 스케일 효과
  const renderScaleUp = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // Spring 기반 스케일 애니메이션 (숫자/데이터에 적합한 탄성 효과)
    // bouncy config로 약간의 오버슛 효과
    const springScale = springValue(relativeFrame, fps, {
      damping: 12,      // bouncy보다 약간 높은 damping
      stiffness: 120,   // 빠른 반응
      mass: 0.4,        // 가벼운 느낌
    });

    // 0.5에서 1로 스케일 (Spring이 1을 약간 넘었다가 정착)
    const scale = 0.5 + 0.5 * springScale;

    // 빠른 페이드인
    const scaleAlpha = interpolate(relativeFrame, [0, Math.round(fps * 0.12)], [0, 1], {
      extrapolateRight: 'clamp',
    });

    ctx.save();
    ctx.globalAlpha = scaleAlpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);

    ctx.textAlign = 'center';

    const glowColor = style.glowColor || style.highlightColor || '#7B68EE';
    const baseGlow = 15 + (style.glowIntensity ?? 1.5) * 12;

    // Check if text needs line wrapping
    const maxLineWidth = width * 0.75; // 좌우 여백 확보 (화면 밖 넘어감 방지)
    const textWidth = ctx.measureText(text).width;

    if (textWidth > maxLineWidth) {
      // Split text into words and use smart line wrap
      const words = text.split(/\s+/).filter(w => w.length > 0);
      const wordMeasurements = words.map(word => ({
        text: word,
        width: ctx.measureText(word).width,
      }));
      const spaceWidth = ctx.measureText(' ').width;
      const lines = smartLineWrap(ctx, wordMeasurements, spaceWidth, maxLineWidth);

      const lineHeight = scaledFontSize * 1.3;
      const totalHeight = lines.length * lineHeight;

      lines.forEach((line, lineIndex) => {
        const lineY = y - (totalHeight / 2) + (lineIndex + 0.5) * lineHeight;
        const lineText = line.words.map(w => w.text).join(' ');

        // Glow layers
        for (let i = 2; i >= 1; i--) {
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = baseGlow * i;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = 'rgba(255, 255, 255, 0)';
          ctx.fillText(lineText, x, lineY);
        }

        // Outline
        ctx.shadowBlur = 0;
        ctx.strokeStyle = style.outlineColor || 'rgba(0, 0, 0, 0.8)';
        ctx.lineWidth = scaledFontSize * 0.08;
        ctx.lineJoin = 'round';
        ctx.strokeText(lineText, x, lineY);

        // Main text
        ctx.fillStyle = style.color || '#FFFFFF';
        ctx.fillText(lineText, x, lineY);
      });
    } else {
      // Glow layers
      for (let i = 2; i >= 1; i--) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = baseGlow * i;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0)';
        ctx.fillText(text, x, y);
      }

      // Outline
      ctx.shadowBlur = 0;
      ctx.strokeStyle = style.outlineColor || 'rgba(0, 0, 0, 0.8)';
      ctx.lineWidth = scaledFontSize * 0.08;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);

      // Main text
      ctx.fillStyle = style.color || '#FFFFFF';
      ctx.fillText(text, x, y);
    }

    ctx.restore();
  };

  // Fade Pop animation (for fact type point subtitles)
  // Remotion Best Practices: Smooth spring으로 부드러운 페이드 팝
  const renderFadePop = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // Smooth spring: 부드럽고 안정적인 스케일
    const popSpring = springValue(relativeFrame, fps, SPRING_CONFIGS.smooth);

    // 1.12에서 1로 부드럽게 스케일 다운
    const scale = 1.12 - 0.12 * popSpring;

    // 페이드인은 easeOutCubic으로 자연스럽게
    const fadeAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.2)],
      [0, 1],
      { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) }
    );

    // Subtle pulse
    const pulseGlow = Math.sin(relativeTime * 2.5) * 0.15 + 0.85;

    ctx.save();
    ctx.globalAlpha = fadeAlpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);

    ctx.textAlign = 'center';

    const glowColor = style.glowColor || style.highlightColor || '#00E676';
    const baseGlow = 12 + (style.glowIntensity ?? 1.5) * 10;

    // Check if text needs line wrapping
    const maxLineWidth = width * 0.75; // 좌우 여백 확보 (화면 밖 넘어감 방지)
    const textWidth = ctx.measureText(text).width;

    if (textWidth > maxLineWidth) {
      // Split text into words and use smart line wrap
      const words = text.split(/\s+/).filter(w => w.length > 0);
      const wordMeasurements = words.map(word => ({
        text: word,
        width: ctx.measureText(word).width,
      }));
      const spaceWidth = ctx.measureText(' ').width;
      const lines = smartLineWrap(ctx, wordMeasurements, spaceWidth, maxLineWidth);

      const lineHeight = scaledFontSize * 1.3;
      const totalHeight = lines.length * lineHeight;

      lines.forEach((line, lineIndex) => {
        const lineY = y - (totalHeight / 2) + (lineIndex + 0.5) * lineHeight;
        const lineText = line.words.map(w => w.text).join(' ');

        // Glow layers
        for (let i = 2; i >= 1; i--) {
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = baseGlow * i * pulseGlow;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = 'rgba(255, 255, 255, 0)';
          ctx.fillText(lineText, x, lineY);
        }

        // Outline
        ctx.shadowBlur = 0;
        ctx.strokeStyle = style.outlineColor || 'rgba(0, 0, 0, 0.8)';
        ctx.lineWidth = scaledFontSize * 0.08;
        ctx.lineJoin = 'round';
        ctx.strokeText(lineText, x, lineY);

        // Main text
        ctx.fillStyle = style.color || '#FFFFFF';
        ctx.fillText(lineText, x, lineY);
      });
    } else {
      // Glow layers
      for (let i = 2; i >= 1; i--) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = baseGlow * i * pulseGlow;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0)';
        ctx.fillText(text, x, y);
      }

      // Outline
      ctx.shadowBlur = 0;
      ctx.strokeStyle = style.outlineColor || 'rgba(0, 0, 0, 0.8)';
      ctx.lineWidth = scaledFontSize * 0.08;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);

      // Main text
      ctx.fillStyle = style.color || '#FFFFFF';
      ctx.fillText(text, x, y);
    }

    ctx.restore();
  };

  // Shake animation
  const renderShake = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    const shakeSpeed = 15;
    const shakeAmount = scaledFontSize * 0.08;
    const shakeX = Math.sin(relativeTime * shakeSpeed * Math.PI * 2) * shakeAmount;
    const shakeY = Math.cos(relativeTime * shakeSpeed * Math.PI * 2 + Math.PI / 3) * shakeAmount * 0.5;
    const shakeRotation = Math.sin(relativeTime * shakeSpeed * Math.PI * 2 + Math.PI / 4) * 0.03;

    ctx.save();
    ctx.translate(x + shakeX, y + shakeY);
    ctx.rotate(shakeRotation);
    ctx.translate(-x, -y);

    ctx.textAlign = 'center';
    const shakeGlowColor = '#FF4444';
    const shakeGlowIntensity = Math.abs(Math.sin(relativeTime * shakeSpeed * Math.PI)) * 0.5 + 0.5;

    // Multi-layer glow
    for (let i = 3; i >= 1; i--) {
      ctx.shadowColor = shakeGlowColor;
      ctx.shadowBlur = 20 * i * shakeGlowIntensity;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0)';
      ctx.fillText(text, x, y);
    }

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = scaledFontSize * 0.15;
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeText(text, x, y);

    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(text, x, y);

    ctx.restore();
  };

  // Glow animation - with line wrap support
  // Remotion Best Practices: Gentle spring으로 부드러운 진입
  const renderGlow = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    const glowSpeed = 2;
    const glowPhase = (relativeTime * glowSpeed) % 1;
    const glowIntensityPulse = Math.sin(glowPhase * Math.PI * 2) * 0.4 + 0.6;

    // Gentle spring으로 부드러운 스케일 진입
    const entranceSpring = springValue(relativeFrame, fps, SPRING_CONFIGS.gentle);

    // 0.8에서 1로 부드럽게 스케일
    const entranceScale = 0.8 + 0.2 * entranceSpring;

    // 페이드인은 easeOutQuad로
    const entranceAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.25)],
      [0, 1],
      { extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) }
    );

    ctx.save();
    ctx.globalAlpha = entranceAlpha;
    ctx.translate(x, y);
    ctx.scale(entranceScale, entranceScale);
    ctx.translate(-x, -y);

    ctx.textAlign = 'center';
    const primaryGlow = style.glowColor || style.highlightColor || '#00FFFF';
    const effectiveGlowIntensity = style.glowIntensity ?? glowIntensityPulse;

    // Check if text needs line wrapping
    const maxLineWidth = width * 0.75; // 좌우 여백 확보 (화면 밖 넘어감 방지)
    const textWidth = ctx.measureText(text).width;

    const renderGlowText = (displayText: string, displayY: number) => {
      for (let i = 4; i >= 1; i--) {
        ctx.shadowColor = primaryGlow;
        ctx.shadowBlur = 15 * i * effectiveGlowIntensity;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0)';
        ctx.fillText(displayText, x, displayY);
      }

      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = scaledFontSize * 0.12;
      ctx.lineJoin = 'round';
      ctx.strokeText(displayText, x, displayY);

      ctx.fillStyle = style.color || '#FFFFFF';
      ctx.fillText(displayText, x, displayY);
    };

    if (textWidth > maxLineWidth) {
      const words = text.split(/\s+/).filter(w => w.length > 0);
      const wordMeasurements = words.map(word => ({
        text: word,
        width: ctx.measureText(word).width,
      }));
      const spaceWidth = ctx.measureText(' ').width;
      const lines = smartLineWrap(ctx, wordMeasurements, spaceWidth, maxLineWidth);

      const lineHeight = scaledFontSize * 1.3;
      const totalHeight = lines.length * lineHeight;

      lines.forEach((line, lineIndex) => {
        const lineY = y - (totalHeight / 2) + (lineIndex + 0.5) * lineHeight;
        const lineText = line.words.map(w => w.text).join(' ');
        renderGlowText(lineText, lineY);
      });
    } else {
      renderGlowText(text, y);
    }

    ctx.restore();
  };

  // Neon animation - with line wrap support
  const renderNeon = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    const flickerSpeed = 8;
    const flickerSeed = Math.sin(frame * 0.1) * 10000;
    const flicker = (flickerSeed % 100) > 97 ? 0.7 : 1;
    const neonPulse = Math.sin(relativeTime * flickerSpeed) * 0.2 + 0.8;
    const brightness = flicker * neonPulse;

    const entranceDuration = 0.2;
    let entranceAlpha = 1;
    if (relativeTime < entranceDuration) {
      const flickCount = Math.floor(relativeTime / 0.05);
      entranceAlpha = flickCount % 2 === 0 ? 1 : 0.3;
    }

    ctx.save();
    ctx.globalAlpha = entranceAlpha * brightness;
    ctx.textAlign = 'center';
    const neonColor = style.glowColor || style.highlightColor || '#FF00FF';

    // Check if text needs line wrapping
    const maxLineWidth = width * 0.75; // 좌우 여백 확보 (화면 밖 넘어감 방지)
    const textWidth = ctx.measureText(text).width;

    const renderNeonText = (displayText: string, displayY: number) => {
      for (let i = 5; i >= 1; i--) {
        ctx.shadowColor = neonColor;
        ctx.shadowBlur = 10 * i;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0)';
        ctx.fillText(displayText, x, displayY);
      }

      ctx.shadowBlur = 0;
      ctx.strokeStyle = neonColor;
      ctx.lineWidth = scaledFontSize * 0.08;
      ctx.lineJoin = 'round';
      ctx.strokeText(displayText, x, displayY);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(displayText, x, displayY);
    };

    if (textWidth > maxLineWidth) {
      const words = text.split(/\s+/).filter(w => w.length > 0);
      const wordMeasurements = words.map(word => ({
        text: word,
        width: ctx.measureText(word).width,
      }));
      const spaceWidth = ctx.measureText(' ').width;
      const lines = smartLineWrap(ctx, wordMeasurements, spaceWidth, maxLineWidth);

      const lineHeight = scaledFontSize * 1.3;
      const totalHeight = lines.length * lineHeight;

      lines.forEach((line, lineIndex) => {
        const lineY = y - (totalHeight / 2) + (lineIndex + 0.5) * lineHeight;
        const lineText = line.words.map(w => w.text).join(' ');
        renderNeonText(lineText, lineY);
      });
    } else {
      renderNeonText(text, y);
    }

    ctx.restore();
  };

  // Slide-up animation
  // Remotion Best Practices: Snappy spring으로 빠르고 정확한 슬라이드
  const renderSlideUp = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // Snappy spring: 빠르고 정확한 슬라이드
    const slideSpring = springValue(relativeFrame, fps, SPRING_CONFIGS.snappy);

    // 아래에서 위로 슬라이드 (Spring 기반)
    const slideOffset = scaledFontSize * 1.5 * (1 - slideSpring);

    // 페이드인은 easeOutExpo로 빠르게
    const slideAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.15)],
      [0, 1],
      { extrapolateRight: 'clamp', easing: Easing.out(Easing.exp) }
    );

    ctx.save();
    ctx.globalAlpha = slideAlpha;

    ctx.textAlign = 'center';

    const slideGlow = style.highlightColor || '#00FF00';
    for (let i = 3; i >= 1; i--) {
      ctx.shadowColor = slideGlow;
      ctx.shadowBlur = 12 * i;
      ctx.fillStyle = 'rgba(255, 255, 255, 0)';
      ctx.fillText(text, x, y + slideOffset);
    }

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = scaledFontSize * 0.12;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y + slideOffset);

    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(text, x, y + slideOffset);

    ctx.restore();
  };

  // Clean/Minimal animation - 클로징 스타일 (배경 없이 부드러운 그림자)
  // Remotion Best Practices: interpolate + easing으로 부드러운 진입/퇴장
  const renderClean = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // Fade in + slide up animation using Remotion interpolate
    const entranceFrames = Math.round(fps * 0.4);
    const exitFrames = Math.round(fps * 0.3);

    // 슬라이드 오프셋: easeOutQuad로 부드럽게
    const slideOffset = interpolate(
      relativeFrame,
      [0, entranceFrames],
      [scaledFontSize * 0.5, 0],
      { extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) }
    );

    // 페이드인: easeOutCubic
    let cleanAlpha = interpolate(
      relativeFrame,
      [0, entranceFrames],
      [0, 1],
      { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) }
    );

    // Fade out at the end: easeInQuad
    const fadeOutStart = durationInFrames - exitFrames;
    if (relativeFrame > fadeOutStart) {
      const fadeOutAlpha = interpolate(
        relativeFrame,
        [fadeOutStart, durationInFrames],
        [1, 0],
        { extrapolateLeft: 'clamp', easing: Easing.in(Easing.quad) }
      );
      cleanAlpha *= fadeOutAlpha;
    }

    ctx.save();
    ctx.globalAlpha = cleanAlpha;
    ctx.textAlign = 'center';

    // Layer 1: Soft drop shadow (클로징 스타일)
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;

    // No background - just text with shadow
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(text, x, y + slideOffset);

    // Layer 2: Subtle outer glow for better visibility
    ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4;
    ctx.fillText(text, x, y + slideOffset);

    ctx.restore();
  };

  // ============================================================
  // NEW TRENDY ANIMATIONS - 숏폼 트렌드 애니메이션
  // Remotion Best Practices 적용
  // ============================================================

  // Glitch animation - RGB 분리 + 노이즈 효과 (MZ세대 트렌드)
  const renderGlitch = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // 빠른 등장: snappy spring
    const entranceSpring = springValue(relativeFrame, fps, SPRING_CONFIGS.snappy);
    const entranceAlpha = Math.min(1, entranceSpring);

    // 글리치 강도: 시간에 따라 불규칙하게 변동
    const glitchIntensity = relativeTime < 0.3
      ? Math.sin(relativeFrame * 2) * 0.5 + 0.5  // 초반 강한 글리치
      : Math.random() > 0.85 ? 0.8 : 0.1;  // 이후 간헐적 글리치

    // RGB 오프셋 (글리치 효과)
    const rgbOffsetX = scaledFontSize * 0.04 * glitchIntensity * (Math.sin(relativeFrame * 3) > 0 ? 1 : -1);
    const rgbOffsetY = scaledFontSize * 0.02 * glitchIntensity * (Math.cos(relativeFrame * 5) > 0 ? 1 : -1);

    // 수평 슬라이스 왜곡
    const sliceOffset = glitchIntensity > 0.5
      ? (Math.floor(Math.random() * 10) - 5) * scaledFontSize * 0.05
      : 0;

    ctx.save();
    ctx.globalAlpha = entranceAlpha;
    ctx.textAlign = 'center';

    // Layer 1: Cyan (left offset)
    ctx.fillStyle = 'rgba(0, 255, 255, 0.7)';
    ctx.fillText(text, x - rgbOffsetX + sliceOffset, y + rgbOffsetY);

    // Layer 2: Magenta (right offset)
    ctx.fillStyle = 'rgba(255, 0, 255, 0.7)';
    ctx.fillText(text, x + rgbOffsetX - sliceOffset, y - rgbOffsetY);

    // Layer 3: Outline
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = scaledFontSize * 0.08;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);

    // Layer 4: Main text (white)
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(text, x, y);

    // 간헐적 스캔라인 효과
    if (glitchIntensity > 0.5 && Math.random() > 0.7) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      const lineY = y - scaledFontSize / 2 + Math.random() * scaledFontSize;
      ctx.fillRect(x - width * 0.4, lineY, width * 0.8, 2);
    }

    ctx.restore();
  };

  // Wave animation - 물결치는 효과 (글자별 애니메이션)
  const renderWave = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // 부드러운 등장
    const entranceAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.2)],
      [0, 1],
      { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) }
    );

    ctx.save();
    ctx.globalAlpha = entranceAlpha;
    ctx.textAlign = 'center';

    const waveFrequency = 0.3;
    const waveAmplitude = scaledFontSize * 0.15;
    const waveSpeed = 4;

    // 글자별로 웨이브 적용
    const chars = text.split('');
    const totalWidth = ctx.measureText(text).width;
    let currentX = x - totalWidth / 2;

    const glowColor = style.glowColor || style.highlightColor || '#00BFFF';

    chars.forEach((char, i) => {
      const charWidth = ctx.measureText(char).width;
      const charCenterX = currentX + charWidth / 2;

      // 각 글자에 다른 위상의 사인 웨이브 적용
      const waveOffset = Math.sin((relativeTime * waveSpeed + i * waveFrequency) * Math.PI * 2) * waveAmplitude;

      // Spring 기반 등장 딜레이
      const charDelay = i * 2; // 프레임 딜레이
      const charSpring = springValue(Math.max(0, relativeFrame - charDelay), fps, SPRING_CONFIGS.bouncy);
      const charScale = 0.5 + 0.5 * charSpring;

      ctx.save();
      ctx.translate(charCenterX, y + waveOffset);
      ctx.scale(charScale, charScale);
      ctx.translate(-charCenterX, -(y + waveOffset));

      // Glow
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 15;
      ctx.fillStyle = 'rgba(255, 255, 255, 0)';
      ctx.textAlign = 'left';
      ctx.fillText(char, currentX, y + waveOffset);

      // Outline
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = scaledFontSize * 0.08;
      ctx.lineJoin = 'round';
      ctx.strokeText(char, currentX, y + waveOffset);

      // Main text
      ctx.fillStyle = style.color || '#FFFFFF';
      ctx.fillText(char, currentX, y + waveOffset);

      ctx.restore();

      currentX += charWidth;
    });

    ctx.restore();
  };

  // Split Reveal animation - 좌우에서 분리되었다 합쳐지는 효과
  const renderSplitReveal = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // Spring 기반 분리 → 합체
    const splitSpring = springValue(relativeFrame, fps, {
      damping: 15,
      stiffness: 80,
      mass: 0.8
    });

    // 분리 오프셋 (Spring으로 0에 수렴)
    const splitOffset = (1 - splitSpring) * scaledFontSize * 2;

    // 페이드인
    const fadeAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.15)],
      [0, 1],
      { extrapolateRight: 'clamp', easing: Easing.out(Easing.exp) }
    );

    const glowColor = style.glowColor || style.highlightColor || '#FF6B6B';

    ctx.save();
    ctx.globalAlpha = fadeAlpha;
    ctx.textAlign = 'center';

    // 텍스트를 반으로 나누기
    const halfLength = Math.ceil(text.length / 2);
    const leftHalf = text.substring(0, halfLength);
    const rightHalf = text.substring(halfLength);

    const leftWidth = ctx.measureText(leftHalf).width;
    const rightWidth = ctx.measureText(rightHalf).width;

    // 왼쪽 절반 (왼쪽에서 오는)
    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 20 * (1 - splitSpring) + 5;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = scaledFontSize * 0.08;
    ctx.lineJoin = 'round';
    ctx.textAlign = 'right';
    ctx.strokeText(leftHalf, x - splitOffset, y);
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(leftHalf, x - splitOffset, y);
    ctx.restore();

    // 오른쪽 절반 (오른쪽에서 오는)
    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 20 * (1 - splitSpring) + 5;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = scaledFontSize * 0.08;
    ctx.lineJoin = 'round';
    ctx.textAlign = 'left';
    ctx.strokeText(rightHalf, x + splitOffset, y);
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(rightHalf, x + splitOffset, y);
    ctx.restore();

    ctx.restore();
  };

  // Elastic Drop animation - 위에서 탄성 있게 떨어지는 효과
  const renderElasticDrop = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // Elastic spring: 매우 탄성 있는 드롭
    const dropSpring = springValue(relativeFrame, fps, {
      damping: 5,        // 매우 낮은 damping (많은 바운스)
      stiffness: 150,
      mass: 0.6
    });

    // 위에서 떨어지는 오프셋
    const dropOffset = (1 - dropSpring) * scaledFontSize * 3;

    // 착지 시 스케일 왜곡 (찌그러짐)
    const squashStretch = dropSpring < 0.95
      ? { scaleX: 1 + (1 - dropSpring) * 0.3, scaleY: 1 - (1 - dropSpring) * 0.2 }
      : { scaleX: 1, scaleY: 1 };

    // 빠른 페이드인
    const fadeAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.08)],
      [0, 1],
      { extrapolateRight: 'clamp' }
    );

    const glowColor = style.glowColor || style.highlightColor || '#FFD93D';

    ctx.save();
    ctx.globalAlpha = fadeAlpha;
    ctx.translate(x, y - dropOffset);
    ctx.scale(squashStretch.scaleX, squashStretch.scaleY);
    ctx.translate(-x, -(y - dropOffset));
    ctx.textAlign = 'center';

    // Multi-layer glow
    for (let i = 3; i >= 1; i--) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 15 * i;
      ctx.fillStyle = 'rgba(255, 255, 255, 0)';
      ctx.fillText(text, x, y - dropOffset);
    }

    // Outline
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = scaledFontSize * 0.1;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y - dropOffset);

    // Main text
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(text, x, y - dropOffset);

    ctx.restore();
  };

  // Flash animation - 플래시 + 빠른 등장
  const renderFlash = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // 플래시 타이밍: 매우 빠르게 시작
    const flashDuration = fps * 0.1; // 0.1초 플래시
    const isFlashing = relativeFrame < flashDuration;

    // 플래시 강도
    const flashIntensity = isFlashing
      ? interpolate(relativeFrame, [0, flashDuration], [1, 0], { extrapolateRight: 'clamp' })
      : 0;

    // Spring 기반 스케일
    const scaleSpring = springValue(relativeFrame, fps, SPRING_CONFIGS.snappy);
    const scale = 0.7 + 0.3 * scaleSpring;

    // 페이드인
    const fadeAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.05)],
      [0, 1],
      { extrapolateRight: 'clamp' }
    );

    ctx.save();
    ctx.globalAlpha = fadeAlpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
    ctx.textAlign = 'center';

    // 플래시 배경 (화면 전체 플래시 효과)
    if (flashIntensity > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flashIntensity * 0.8})`;
      ctx.fillRect(x - width * 0.5, y - scaledFontSize * 2, width, scaledFontSize * 4);
    }

    const glowColor = style.glowColor || style.highlightColor || '#FFFFFF';

    // Strong glow during flash
    const glowIntensity = 1 + flashIntensity * 2;
    for (let i = 3; i >= 1; i--) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 20 * i * glowIntensity;
      ctx.fillStyle = 'rgba(255, 255, 255, 0)';
      ctx.fillText(text, x, y);
    }

    // Outline
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = scaledFontSize * 0.08;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);

    // Main text
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(text, x, y);

    ctx.restore();
  };

  // Kinetic animation - 운동감 있는 글자별 등장
  const renderKinetic = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    ctx.save();
    ctx.textAlign = 'center';

    const chars = text.split('');
    const totalWidth = ctx.measureText(text).width;
    let currentX = x - totalWidth / 2;

    const glowColor = style.glowColor || style.highlightColor || '#00FF88';

    chars.forEach((char, i) => {
      const charWidth = ctx.measureText(char).width;
      const charCenterX = currentX + charWidth / 2;

      // 각 글자별 딜레이: staggered spring animation
      const charDelayFrames = i * 3;
      const charRelativeFrame = Math.max(0, relativeFrame - charDelayFrames);
      const charSpring = springValue(charRelativeFrame, fps, SPRING_CONFIGS.bouncy);

      // 랜덤 방향에서 등장 (각 글자별로 다른 방향)
      const directions = [
        { x: 0, y: -1 },   // 위에서
        { x: 0, y: 1 },    // 아래에서
        { x: -1, y: 0 },   // 왼쪽에서
        { x: 1, y: 0 },    // 오른쪽에서
        { x: -0.7, y: -0.7 }, // 왼쪽 위에서
        { x: 0.7, y: -0.7 },  // 오른쪽 위에서
      ];
      const dir = directions[i % directions.length];

      const offsetX = dir.x * (1 - charSpring) * scaledFontSize * 1.5;
      const offsetY = dir.y * (1 - charSpring) * scaledFontSize * 1.5;
      const charScale = charSpring;
      const charRotation = (1 - charSpring) * (dir.x * 0.3); // 약간의 회전

      // 페이드인
      const charAlpha = Math.min(1, charSpring * 1.5);

      ctx.save();
      ctx.globalAlpha = charAlpha;
      ctx.translate(charCenterX + offsetX, y + offsetY);
      ctx.rotate(charRotation);
      ctx.scale(charScale, charScale);
      ctx.translate(-charCenterX, -y);

      // Glow
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 15;
      ctx.fillStyle = 'rgba(255, 255, 255, 0)';
      ctx.textAlign = 'left';
      ctx.fillText(char, currentX, y);

      // Outline
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = scaledFontSize * 0.08;
      ctx.lineJoin = 'round';
      ctx.strokeText(char, currentX, y);

      // Main text
      ctx.fillStyle = style.color || '#FFFFFF';
      ctx.fillText(char, currentX, y);

      ctx.restore();

      currentX += charWidth;
    });

    ctx.restore();
  };

  // Zoom Blur animation - 줌 + 블러 효과 (임팩트용)
  const renderZoomBlur = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // 빠른 줌인
    const zoomSpring = springValue(relativeFrame, fps, {
      damping: 15,
      stiffness: 180,
      mass: 0.5
    });

    // 스케일: 큰 크기에서 정상으로
    const scale = 1.5 - 0.5 * zoomSpring;

    // 블러 효과 (처음에만)
    const blurAmount = (1 - zoomSpring) * 10;

    // 페이드인
    const fadeAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.1)],
      [0, 1],
      { extrapolateRight: 'clamp', easing: Easing.out(Easing.exp) }
    );

    const glowColor = style.glowColor || style.highlightColor || '#FF4081';

    ctx.save();
    ctx.globalAlpha = fadeAlpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
    ctx.textAlign = 'center';

    // 블러 효과 시뮬레이션 (여러 레이어로)
    const blurLayers = Math.ceil(blurAmount);
    for (let i = blurLayers; i >= 0; i--) {
      const layerAlpha = 1 / (blurLayers + 1);
      const offsetScale = 1 + (i / blurLayers) * 0.1 * (1 - zoomSpring);

      ctx.save();
      ctx.globalAlpha = layerAlpha * fadeAlpha;
      ctx.scale(offsetScale, offsetScale);

      if (i === 0) {
        // 마지막 레이어 (메인)
        ctx.globalAlpha = fadeAlpha;

        // Glow
        for (let j = 2; j >= 1; j--) {
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = 20 * j;
          ctx.fillStyle = 'rgba(255, 255, 255, 0)';
          ctx.fillText(text, x, y);
        }

        // Outline
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = scaledFontSize * 0.08;
        ctx.lineJoin = 'round';
        ctx.strokeText(text, x, y);

        // Main text
        ctx.fillStyle = style.color || '#FFFFFF';
        ctx.fillText(text, x, y);
      } else {
        // 블러 레이어
        ctx.fillStyle = `rgba(255, 255, 255, ${0.3 / i})`;
        ctx.fillText(text, x, y);
      }

      ctx.restore();
    }

    ctx.restore();
  };

  // 3D Flip animation - 3D 뒤집기 효과
  const render3DFlip = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // Spring 기반 플립 애니메이션
    const flipSpring = springValue(relativeFrame, fps, {
      damping: 12,
      stiffness: 100,
      mass: 0.7
    });

    // Y축 회전 (0 → π → 0 느낌의 3D 플립)
    // Spring이 0→1로 가면서 Y축 스케일이 -1 → 1로 변함 (플립 효과)
    const flipProgress = flipSpring;
    const scaleX = Math.abs(Math.cos(flipProgress * Math.PI * 0.5));

    // 페이드인
    const fadeAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.1)],
      [0, 1],
      { extrapolateRight: 'clamp' }
    );

    const glowColor = style.glowColor || style.highlightColor || '#9B59B6';

    ctx.save();
    ctx.globalAlpha = fadeAlpha;
    ctx.translate(x, y);
    ctx.scale(scaleX, 1);
    ctx.translate(-x, -y);
    ctx.textAlign = 'center';

    // 3D 효과를 위한 그림자
    const shadowOffset = (1 - flipProgress) * scaledFontSize * 0.2;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = shadowOffset;
    ctx.shadowOffsetY = shadowOffset;

    // Glow
    for (let i = 2; i >= 1; i--) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 15 * i;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0)';
      ctx.fillText(text, x, y);
    }

    // Outline
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = scaledFontSize * 0.08;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);

    // Main text
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(text, x, y);

    ctx.restore();
  };

  // Stamp animation - 도장 찍는 효과
  const renderStamp = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // 빠른 스탬프: 큰 크기에서 빠르게 줄어듦
    const stampDuration = fps * 0.15; // 0.15초
    const stampProgress = Math.min(1, relativeFrame / stampDuration);

    // easeOutExpo로 빠르게 감속
    const easedProgress = easings.easeOutExpo(stampProgress);

    // 스케일: 2.5에서 1로 빠르게
    const scale = 2.5 - 1.5 * easedProgress;

    // 회전: 약간 회전하면서 찍히는 효과
    const rotation = (1 - easedProgress) * 0.1;

    // 투명도: 빠르게 나타남
    const fadeAlpha = interpolate(
      relativeFrame,
      [0, Math.round(fps * 0.05)],
      [0, 1],
      { extrapolateRight: 'clamp' }
    );

    const glowColor = style.glowColor || style.highlightColor || '#E74C3C';

    ctx.save();
    ctx.globalAlpha = fadeAlpha;
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
    ctx.textAlign = 'center';

    // 임팩트 글로우 (찍히는 순간)
    const impactGlow = Math.max(0, 1 - stampProgress * 2);
    if (impactGlow > 0) {
      for (let i = 3; i >= 1; i--) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 30 * i * impactGlow;
        ctx.fillStyle = 'rgba(255, 255, 255, 0)';
        ctx.fillText(text, x, y);
      }
    }

    // 기본 글로우
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 15;
    ctx.fillStyle = 'rgba(255, 255, 255, 0)';
    ctx.fillText(text, x, y);

    // Outline (두꺼운 아웃라인으로 도장 느낌)
    ctx.shadowBlur = 0;
    ctx.strokeStyle = style.outlineColor || 'rgba(0, 0, 0, 0.9)';
    ctx.lineWidth = scaledFontSize * 0.12;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);

    // Main text
    ctx.fillStyle = style.color || '#FFFFFF';
    ctx.fillText(text, x, y);

    ctx.restore();
  };

  // Karaoke animation - word-based timing when words data is available
  const renderKaraoke = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number,
    bgColor: string,
    highlightColor: string
  ) => {
    // Use word timing data if available for accurate sync
    const effectiveWords = words?.length ? words : generateWordsFromText(text, clipDuration);

    // Debug: Log karaoke sync info on first frame only
    if (frame === 0) {
      console.log('[Karaoke] Animation sync debug:', {
        hasWordsData: !!(words?.length),
        wordsCount: words?.length || 0,
        effectiveWordsCount: effectiveWords?.length || 0,
        clipDuration,
        text: text?.substring(0, 30) + '...',
        firstWordTiming: effectiveWords?.[0],
        lastWordTiming: effectiveWords?.[effectiveWords.length - 1],
      });
    }

    const metrics = ctx.measureText(text);
    const textWidth = metrics.width;

    const paddingX = scaledFontSize * 0.4;
    const paddingY = scaledFontSize * 0.3;
    const boxWidth = textWidth + paddingX * 2;
    const boxHeight = scaledFontSize + paddingY * 2;
    const boxX = x - boxWidth / 2;
    const boxY = y - boxHeight / 2;
    const borderRadius = scaledFontSize * 0.2;

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, borderRadius);
    ctx.fill();

    ctx.textAlign = 'center';

    // If we have word timing data, use word-by-word highlighting
    if (effectiveWords?.length > 0) {
      // Measure each word to calculate positions
      const wordMeasurements = effectiveWords.map(w => ({
        text: w.text,
        width: ctx.measureText(w.text).width,
        startTime: w.startTime,
        endTime: w.endTime,
      }));

      const spaceWidth = ctx.measureText(' ').width;
      const totalTextWidth = wordMeasurements.reduce((sum, m, i) =>
        sum + m.width + (i < wordMeasurements.length - 1 ? spaceWidth : 0), 0);

      // Draw each word with appropriate color based on timing
      let currentX = x - totalTextWidth / 2;

      wordMeasurements.forEach((measurement, _index) => {
        void _index; // Reserved for future use
        // Determine if this word should be highlighted
        // Word is highlighted if current time >= word's startTime
        const isHighlighted = relativeTime >= measurement.startTime;
        const isCurrentWord = relativeTime >= measurement.startTime && relativeTime <= measurement.endTime;

        // Calculate partial highlight for current word (smooth transition within word)
        let wordHighlightRatio = 0;
        if (isCurrentWord && measurement.endTime > measurement.startTime) {
          wordHighlightRatio = (relativeTime - measurement.startTime) / (measurement.endTime - measurement.startTime);
        } else if (isHighlighted) {
          wordHighlightRatio = 1;
        }

        // Draw base (unhighlighted) text
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.textAlign = 'left';
        ctx.fillText(measurement.text, currentX, y);

        // Draw highlighted portion using clipping
        if (wordHighlightRatio > 0) {
          ctx.save();
          const clipWidth = measurement.width * wordHighlightRatio;
          ctx.beginPath();
          ctx.rect(currentX, y - scaledFontSize, clipWidth, scaledFontSize * 2);
          ctx.clip();
          ctx.fillStyle = highlightColor;
          ctx.fillText(measurement.text, currentX, y);
          ctx.restore();
        }

        currentX += measurement.width + spaceWidth;
      });
    } else {
      // Fallback: simple linear progress (original behavior)
      // Draw gray base text
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.fillText(text, x, y);

      // Clip and draw highlighted portion
      const fillWidth = textWidth * clipProgress;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - textWidth / 2, y - scaledFontSize, fillWidth, scaledFontSize * 2);
      ctx.clip();

      ctx.fillStyle = highlightColor;
      ctx.fillText(text, x, y);
      ctx.restore();
    }
  };

  // Default rendering with smart line wrapping (max 2 lines)
  const renderDefault = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number,
    bgColor: string,
    outlineColor: string,
    outlineWidth: number
  ) => {
    // Split text into words for line wrapping
    const textWords = text.split(/\s+/).filter(w => w.length > 0);
    if (textWords.length === 0) return;

    // Measure each word
    const wordMeasurements = textWords.map(word => ({
      text: word,
      width: ctx.measureText(word).width,
    }));

    const spaceWidth = ctx.measureText(' ').width;
    const maxLineWidth = width * 0.75; // 좌우 여백 확보 (화면 밖 넘어감 방지)

    // Use smart line wrapping (max 2 lines, top line shorter)
    const lines = smartLineWrap(ctx, wordMeasurements, spaceWidth, maxLineWidth);

    const lineHeight = scaledFontSize * 1.4;
    const totalHeight = lines.length * lineHeight;
    const paddingX = scaledFontSize * 0.4;
    const paddingY = scaledFontSize * 0.3;
    const borderRadius = scaledFontSize * 0.2;

    ctx.textAlign = 'center';

    // Draw each line with its own background box
    lines.forEach((line, lineIndex) => {
      const lineY = y - (totalHeight / 2) + (lineIndex + 0.5) * lineHeight;
      const lineText = line.words.map(w => w.text).join(' ');
      const lineTextWidth = ctx.measureText(lineText).width;

      // Draw background box for this line
      const boxWidth = lineTextWidth + paddingX * 2;
      const boxHeight = scaledFontSize + paddingY * 2;
      const boxX = x - boxWidth / 2;
      const boxY = lineY - boxHeight / 2;

      ctx.fillStyle = bgColor;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxWidth, boxHeight, borderRadius);
      ctx.fill();

      // Draw outline
      if (outlineWidth > 0) {
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = outlineWidth;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(lineText, x, lineY);
      }

      // Draw text
      ctx.fillStyle = style.color || '#FFFFFF';
      ctx.fillText(lineText, x, lineY);
    });
  };

  // Calculate CSS transform from user transform
  const hasUserTransform = userTransform.x !== 0 || userTransform.y !== 0 ||
                           userTransform.scale !== 1 || userTransform.rotation !== 0;

  const cssTransform = hasUserTransform
    ? `translate(${userTransform.x}px, ${userTransform.y}px) scale(${userTransform.scale})${userTransform.rotation !== 0 ? ` rotate(${userTransform.rotation}deg)` : ''}`
    : undefined;

  return (
    <AbsoluteFill style={{
      zIndex: 100,
      transform: cssTransform,
      opacity: userTransform.opacity ?? 1,
    }}>
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          height: '100%',
        }}
      />
    </AbsoluteFill>
  );
};
