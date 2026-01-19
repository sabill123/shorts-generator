import { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '../../lib/utils';
import type { SubtitleStyle, SubtitleWord } from '../../types';

interface SubtitleOverlayProps {
  text: string;
  words?: SubtitleWord[];
  currentTime: number;
  startTime: number;
  duration: number;
  style: SubtitleStyle;
  previewMode?: boolean;
}

export function SubtitleOverlay({
  text,
  words,
  currentTime,
  startTime,
  duration,
  style,
  previewMode = false,
}: SubtitleOverlayProps) {
  const isVisible = currentTime >= startTime && currentTime < startTime + duration;

  // Calculate which word is currently active
  const activeWordIndex = useMemo(() => {
    if (!words || !words.length) return -1;

    const relativeTime = currentTime - startTime;
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (relativeTime >= word.startTime && relativeTime < word.endTime) {
        return i;
      }
    }
    // 마지막 단어 이후면 마지막 인덱스 반환
    if (words.length > 0) {
      const lastWord = words[words.length - 1];
      if (relativeTime >= lastWord.endTime) {
        return words.length - 1;
      }
    }
    return -1;
  }, [words, currentTime, startTime]);

  // Get visible words based on animation type
  const visibleWords = useMemo(() => {
    if (!words || !words.length) return [];

    const relativeTime = currentTime - startTime;

    switch (style.animation) {
      case 'word-by-word':
        // Show words as they appear
        return words.filter((word) => relativeTime >= word.startTime);

      case 'typewriter':
        // Character by character
        return words;

      default:
        return words;
    }
  }, [words, currentTime, startTime, style.animation]);

  // Position styles
  const positionStyles: Record<string, string> = {
    top: 'top-[10%]',
    center: 'top-1/2 -translate-y-1/2',
    bottom: 'bottom-[10%]',
  };

  // Text alignment
  const alignStyles: Record<string, string> = {
    left: 'text-left',
    center: 'text-center',
    right: 'text-right',
  };

  if (!isVisible && !previewMode) return null;

  return (
    <div
      className={cn(
        'absolute left-0 right-0 px-4 z-40 pointer-events-none',
        positionStyles[style.position || 'bottom']
      )}
    >
      <div
        className={cn(
          'max-w-[90%] mx-auto px-4 py-2 rounded-lg',
          alignStyles[style.textAlign || 'center']
        )}
        style={{
          backgroundColor: style.backgroundColor || 'transparent',
        }}
      >
        {words && words.length > 0 ? (
          <AnimatedSubtitle
            words={words}
            visibleWords={visibleWords}
            activeWordIndex={activeWordIndex}
            style={style}
            currentTime={currentTime}
            startTime={startTime}
            duration={duration}
          />
        ) : (
          <StaticSubtitle text={text} style={style} currentTime={currentTime} startTime={startTime} duration={duration} />
        )}
      </div>
    </div>
  );
}

interface AnimatedSubtitleProps {
  words: SubtitleWord[];
  visibleWords: SubtitleWord[];
  activeWordIndex: number;
  style: SubtitleStyle;
  currentTime: number;
  startTime: number;
  duration: number;
}

function AnimatedSubtitle({
  words,
  visibleWords,
  activeWordIndex,
  style,
  currentTime,
  startTime,
  duration,
}: AnimatedSubtitleProps) {
  const relativeTime = currentTime - startTime;

  // 공통 텍스트 스타일
  const baseTextStyle = {
    fontFamily: style.fontFamily || 'Inter',
    fontSize: style.fontSize || 48,
    fontWeight: style.fontWeight || 700,
    fontStyle: style.fontStyle || 'normal',
    color: style.color || '#FFFFFF',
    textShadow: style.strokeWidth
      ? `${style.strokeWidth}px ${style.strokeWidth}px ${style.strokeWidth * 2}px ${style.strokeColor || '#000000'}`
      : undefined,
    WebkitTextStroke: style.strokeWidth
      ? `${style.strokeWidth}px ${style.strokeColor || '#000000'}`
      : undefined,
  };

  // Glow 효과용 스타일
  const glowStyle = style.preset === 'glow' ? {
    textShadow: `0 0 10px ${style.highlightColor || '#00FFFF'}, 0 0 20px ${style.highlightColor || '#00FFFF'}, 0 0 30px ${style.highlightColor || '#00FFFF'}`,
  } : {};

  // 페이드 인/아웃 계산
  const fadeInDuration = 0.25;
  const fadeOutDuration = 0.2;
  let opacity = 1;
  if (relativeTime < fadeInDuration) {
    opacity = relativeTime / fadeInDuration;
  } else if (duration - relativeTime < fadeOutDuration) {
    opacity = (duration - relativeTime) / fadeOutDuration;
  }

  return (
    <span style={{ ...baseTextStyle, ...glowStyle, opacity }}>
      <AnimatePresence mode="popLayout">
        {/* Word-by-word: 단어가 하나씩 나타남 */}
        {style.animation === 'word-by-word' && (
          <span className="inline-flex flex-wrap justify-center gap-x-2">
            {visibleWords.map((word, index) => (
              <motion.span
                key={`${index}-${word.text}`}
                initial={{ opacity: 0, y: 20, scale: 0.8 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.9 }}
                transition={{
                  type: 'spring',
                  stiffness: 500,
                  damping: 30,
                }}
                className="inline-block"
              >
                {word.text}
              </motion.span>
            ))}
          </span>
        )}

        {/* Word-highlight: 현재 단어 하이라이트 (노래방 스타일) */}
        {style.animation === 'word-highlight' && (
          <span className="inline-flex flex-wrap justify-center gap-x-2">
            {words.map((word, index) => {
              const isActive = index === activeWordIndex;
              const isPast = index < activeWordIndex;
              return (
                <motion.span
                  key={`${index}-${word.text}`}
                  animate={{
                    color: isActive
                      ? style.highlightColor || '#FFFF00'
                      : isPast
                      ? style.color || '#FFFFFF'
                      : 'rgba(255, 255, 255, 0.5)',
                    scale: isActive ? 1.15 : 1,
                    textShadow: isActive
                      ? `0 0 8px ${style.highlightColor || '#FFFF00'}`
                      : undefined,
                  }}
                  transition={{ duration: 0.1 }}
                  className="inline-block"
                >
                  {word.text}
                </motion.span>
              );
            })}
          </span>
        )}

        {/* Word-scale: 단어가 팝업하면서 나타남 */}
        {style.animation === 'word-scale' && (
          <span className="inline-flex flex-wrap justify-center gap-x-2">
            {visibleWords.map((word, index) => (
              <motion.span
                key={`${index}-${word.text}`}
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  type: 'spring',
                  stiffness: 400,
                  damping: 15,
                }}
                className="inline-block"
              >
                {word.text}
              </motion.span>
            ))}
          </span>
        )}

        {/* Bounce: 위에서 튀어오르며 나타남 */}
        {style.animation === 'bounce' && (
          <span className="inline-flex flex-wrap justify-center gap-x-2">
            {visibleWords.map((word, index) => (
              <motion.span
                key={`${index}-${word.text}`}
                initial={{ opacity: 0, y: -50 }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                transition={{
                  type: 'spring',
                  stiffness: 300,
                  damping: 10,
                }}
                className="inline-block"
              >
                {word.text}
              </motion.span>
            ))}
          </span>
        )}

        {/* Typewriter: 타자기 효과 */}
        {style.animation === 'typewriter' && (
          <TypewriterText
            words={words}
            relativeTime={relativeTime}
            style={style}
          />
        )}

        {/* Fade: 단순 페이드 */}
        {style.animation === 'fade' && (
          <motion.span
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            {words.map((w) => w.text).join(' ')}
          </motion.span>
        )}

        {/* None 또는 기본: 애니메이션 없음 */}
        {(!style.animation || style.animation === 'none') && (
          <span>{words.map((w) => w.text).join(' ')}</span>
        )}
      </AnimatePresence>
    </span>
  );
}

interface TypewriterTextProps {
  words: SubtitleWord[];
  relativeTime: number;
  style: SubtitleStyle;
}

function TypewriterText({ words, relativeTime, style: _style }: TypewriterTextProps) {
  // Calculate visible characters based on word timestamps
  const fullText = words.map((w) => w.text).join(' ');

  // 더 정확한 타이핑 효과를 위해 단어 타임스탬프 사용
  let visibleChars = 0;
  let charIndex = 0;

  for (const word of words) {
    const wordWithSpace = word.text + ' ';
    if (relativeTime >= word.endTime) {
      // 이 단어는 완전히 표시됨
      visibleChars += wordWithSpace.length;
    } else if (relativeTime >= word.startTime) {
      // 이 단어가 현재 타이핑 중
      const wordProgress = (relativeTime - word.startTime) / (word.endTime - word.startTime);
      visibleChars += Math.floor(wordWithSpace.length * wordProgress);
      break;
    } else {
      break;
    }
    charIndex++;
  }

  // 최소 0, 최대 fullText.length
  visibleChars = Math.min(Math.max(0, visibleChars), fullText.length);

  return (
    <span>
      {fullText.slice(0, visibleChars)}
      {visibleChars < fullText.length && (
        <motion.span
          animate={{ opacity: [1, 0] }}
          transition={{ duration: 0.5, repeat: Infinity }}
          className="inline-block w-[3px] h-[1em] bg-current ml-1 align-middle"
        />
      )}
    </span>
  );
}

interface StaticSubtitleProps {
  text: string;
  style: SubtitleStyle;
  currentTime: number;
  startTime: number;
  duration: number;
}

function StaticSubtitle({ text, style, currentTime, startTime, duration }: StaticSubtitleProps) {
  const relativeTime = currentTime - startTime;

  // 페이드 인/아웃 계산
  const fadeInDuration = 0.25;
  const fadeOutDuration = 0.2;
  let opacity = 1;
  if (relativeTime < fadeInDuration) {
    opacity = relativeTime / fadeInDuration;
  } else if (duration - relativeTime < fadeOutDuration) {
    opacity = (duration - relativeTime) / fadeOutDuration;
  }

  // Glow 프리셋 효과
  const glowStyle = style.preset === 'glow' ? {
    textShadow: `0 0 10px ${style.highlightColor || '#00FFFF'}, 0 0 20px ${style.highlightColor || '#00FFFF'}, 0 0 30px ${style.highlightColor || '#00FFFF'}`,
  } : {};

  return (
    <motion.span
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.25 }}
      style={{
        fontFamily: style.fontFamily || 'Inter',
        fontSize: style.fontSize || 48,
        fontWeight: style.fontWeight || 700,
        fontStyle: style.fontStyle || 'normal',
        color: style.color || '#FFFFFF',
        textShadow: style.strokeWidth
          ? `${style.strokeWidth}px ${style.strokeWidth}px ${style.strokeWidth * 2}px ${style.strokeColor || '#000000'}`
          : undefined,
        ...glowStyle,
      }}
    >
      {text}
    </motion.span>
  );
}

// 자막 프리셋 스타일 정의
export const SUBTITLE_PRESETS: Record<string, Partial<SubtitleStyle>> = {
  default: {
    fontFamily: 'Inter',
    fontSize: 48,
    fontWeight: 700,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    position: 'bottom',
    animation: 'fade',
  },
  bold: {
    fontFamily: 'Inter',
    fontSize: 56,
    fontWeight: 900,
    color: '#FFFFFF',
    strokeColor: '#000000',
    strokeWidth: 3,
    position: 'bottom',
    animation: 'word-highlight',
  },
  minimal: {
    fontFamily: 'Inter',
    fontSize: 40,
    fontWeight: 500,
    color: '#FFFFFF',
    backgroundColor: 'transparent',
    strokeColor: '#000000',
    strokeWidth: 1,
    position: 'bottom',
    animation: 'fade',
  },
  mrbeast: {
    fontFamily: 'Impact',
    fontSize: 64,
    fontWeight: 900,
    color: '#FFFFFF',
    strokeColor: '#000000',
    strokeWidth: 4,
    highlightColor: '#FFFF00',
    position: 'center',
    animation: 'word-highlight',
  },
  news: {
    fontFamily: 'Arial',
    fontSize: 44,
    fontWeight: 700,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 180, 0.85)',
    position: 'bottom',
    animation: 'fade',
  },
  karaoke: {
    fontFamily: 'Inter',
    fontSize: 52,
    fontWeight: 700,
    color: '#FFFFFF',
    highlightColor: '#00FF00',
    strokeColor: '#000000',
    strokeWidth: 2,
    position: 'bottom',
    animation: 'word-highlight',
  },
  typewriter: {
    fontFamily: 'Courier New',
    fontSize: 42,
    fontWeight: 500,
    color: '#00FF00',
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    position: 'bottom',
    animation: 'typewriter',
  },
  bounce: {
    fontFamily: 'Comic Sans MS',
    fontSize: 48,
    fontWeight: 700,
    color: '#FFFFFF',
    strokeColor: '#FF6B6B',
    strokeWidth: 3,
    position: 'center',
    animation: 'bounce',
  },
  glow: {
    fontFamily: 'Inter',
    fontSize: 52,
    fontWeight: 700,
    color: '#FFFFFF',
    highlightColor: '#00FFFF',
    position: 'bottom',
    animation: 'fade',
  },
};
