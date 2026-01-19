/**
 * Remotion Canvas-based Subtitle Component
 *
 * Preview.tsx의 Canvas 자막 렌더링을 그대로 포팅.
 * CSS 기반 SubtitleClip.tsx를 대체하여 동일한 비주얼을 제공.
 */

import React, { useRef, useEffect } from 'react';
import { useCurrentFrame, useVideoConfig, AbsoluteFill } from 'remotion';
import type { SubtitleClipData } from '../../types';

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

  // Bounce animation
  const renderBounce = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number,
    bgColor: string,
    outlineColor: string,
    outlineWidth: number
  ) => {
    const bouncePhase = (relativeTime * 4) % 1;
    const bounceOffset = Math.sin(bouncePhase * Math.PI) * scaledFontSize * 0.1;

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
  const renderPop = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    const popDuration = 0.3;
    let scale = 1;
    let popAlpha = 1;

    if (relativeTime < popDuration) {
      const popProgress = relativeTime / popDuration;
      const easeOut = 1 - Math.pow(1 - popProgress, 3);
      scale = 1.4 - 0.4 * easeOut;
      popAlpha = Math.min(1, relativeTime / 0.1);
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
  const renderScaleUp = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    const scaleUpDuration = 0.4;
    let scale = 1;
    let scaleAlpha = 1;

    if (relativeTime < scaleUpDuration) {
      const progress = relativeTime / scaleUpDuration;
      // Ease out elastic
      const easeOut = 1 - Math.pow(1 - progress, 3);
      scale = 0.5 + 0.5 * easeOut;
      scaleAlpha = Math.min(1, relativeTime / 0.15);
    }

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
  const renderFadePop = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    const fadeInDuration = 0.25;
    const popDuration = 0.15;
    let scale = 1;
    let fadeAlpha = 1;

    if (relativeTime < fadeInDuration) {
      fadeAlpha = relativeTime / fadeInDuration;
    }

    if (relativeTime < popDuration) {
      const popProgress = relativeTime / popDuration;
      const easeOut = 1 - Math.pow(1 - popProgress, 2);
      scale = 1.15 - 0.15 * easeOut;
    }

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
  const renderGlow = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    const glowSpeed = 2;
    const glowPhase = (relativeTime * glowSpeed) % 1;
    const glowIntensity = Math.sin(glowPhase * Math.PI * 2) * 0.4 + 0.6;

    const entranceDuration = 0.3;
    let entranceScale = 1;
    let entranceAlpha = 1;
    if (relativeTime < entranceDuration) {
      const progress = relativeTime / entranceDuration;
      const easeOut = 1 - Math.pow(1 - progress, 3);
      entranceScale = 0.8 + 0.2 * easeOut;
      entranceAlpha = progress;
    }

    ctx.save();
    ctx.globalAlpha = entranceAlpha;
    ctx.translate(x, y);
    ctx.scale(entranceScale, entranceScale);
    ctx.translate(-x, -y);

    ctx.textAlign = 'center';
    const primaryGlow = style.glowColor || style.highlightColor || '#00FFFF';
    const effectiveGlowIntensity = style.glowIntensity ?? glowIntensity;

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
  const renderSlideUp = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    const slideDuration = 0.3;
    let slideOffset = 0;
    let slideAlpha = 1;

    if (relativeTime < slideDuration) {
      const progress = relativeTime / slideDuration;
      const easeOut = 1 - Math.pow(1 - progress, 3);
      slideOffset = scaledFontSize * 2 * (1 - easeOut);
      slideAlpha = easeOut;
    }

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
  const renderClean = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scaledFontSize: number
  ) => {
    // Fade in + slide up animation
    const entranceDuration = 0.4;
    let slideOffset = 0;
    let cleanAlpha = 1;

    if (relativeTime < entranceDuration) {
      const progress = relativeTime / entranceDuration;
      const easeOut = 1 - Math.pow(1 - progress, 3);
      slideOffset = scaledFontSize * 0.5 * (1 - easeOut);
      cleanAlpha = easeOut;
    }

    // Fade out at the end
    const fadeOutDuration = 0.3;
    if (clipDuration - relativeTime < fadeOutDuration) {
      cleanAlpha *= (clipDuration - relativeTime) / fadeOutDuration;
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
